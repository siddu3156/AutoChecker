"""Examinations router for AutoEval application.

Manages creation, retrieval, updates, and versioned file uploads for examinations.
All endpoints require teacher credentials.
"""

from datetime import datetime
import json
import os
import shutil
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func
from sqlalchemy.orm import Session

from database import get_db
from models import AnswerKeyVersion, Examination, QuestionPaperVersion, User, UserRole
from auth import get_current_teacher

router = APIRouter(prefix="/exams", tags=["Examinations"])

UPLOAD_DIR = os.getenv("UPLOAD_DIR", "uploads")
ALLOWED_EXTENSIONS = {".pdf", ".jpg", ".jpeg", ".png", ".docx"}


# ---------------------------------------------------------------------------
# Text extraction helpers
# ---------------------------------------------------------------------------

def _extract_text_from_docx(file_path: str) -> str:
    """Extract all text from a .docx file using python-docx."""
    try:
        import docx
        doc = docx.Document(file_path)
        paragraphs = [p.text for p in doc.paragraphs]
        # Also extract text from tables
        for table in doc.tables:
            for row in table.rows:
                for cell in row.cells:
                    paragraphs.append(cell.text)
        return "\n".join(paragraphs).strip()
    except Exception as e:
        raise RuntimeError(f"Failed to extract text from docx: {e}")


def _extract_text_from_pdf(file_path: str) -> str:
    """Extract text from a PDF using PyMuPDF (fitz) or pdfplumber."""
    # Try PyMuPDF first
    try:
        import fitz
        doc = fitz.open(file_path)
        texts = [page.get_text() for page in doc]
        doc.close()
        return "\n".join(texts).strip()
    except Exception as fitz_err:
        pass
    # Fallback: pdfplumber
    try:
        import pdfplumber
        with pdfplumber.open(file_path) as pdf:
            texts = [page.extract_text() or "" for page in pdf.pages]
        return "\n".join(texts).strip()
    except Exception as pp_err:
        raise RuntimeError(f"PDF text extraction failed (PyMuPDF and pdfplumber both failed)")


def _write_sidecar(file_path: str, text: str) -> str:
    """Write extracted text to a sidecar .extracted.txt file, return sidecar path."""
    sidecar_path = file_path + ".extracted.txt"
    with open(sidecar_path, "w", encoding="utf-8") as f:
        f.write(text)
    return sidecar_path


def _extract_and_cache_answer_key_text(file_path: str) -> str:
    """Extract text from an answer key file and write to sidecar. Returns extracted text."""
    ext = os.path.splitext(file_path)[1].lower()
    if ext == ".docx":
        text = _extract_text_from_docx(file_path)
    elif ext == ".pdf":
        text = _extract_text_from_pdf(file_path)
    else:
        # For images we don't attempt text extraction
        text = ""
    _write_sidecar(file_path, text)
    return text


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class ExamCreate(BaseModel):
    name: str
    subject: str
    course: Optional[str] = None
    department: Optional[str] = None
    semester: Optional[str] = None
    max_marks: float
    exam_date: Optional[str] = None
    rubric: Optional[dict] = None


class ExamUpdate(BaseModel):
    name: Optional[str] = None
    subject: Optional[str] = None
    course: Optional[str] = None
    department: Optional[str] = None
    semester: Optional[str] = None
    max_marks: Optional[float] = None
    exam_date: Optional[str] = None
    rubric: Optional[dict] = None


class ExamResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    subject: str
    course: Optional[str] = None
    department: Optional[str] = None
    semester: Optional[str] = None
    max_marks: float
    exam_date: Optional[datetime] = None
    rubric: Optional[dict] = None
    teacher_id: int
    created_at: Optional[datetime] = None
    question_paper_filename: Optional[str] = None
    answer_key_filename: Optional[str] = None


class PaperVersionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    exam_id: int
    version: int
    file_path: str
    original_filename: Optional[str] = None
    uploaded_at: Optional[datetime] = None


# ---------------------------------------------------------------------------
# Helper functions
# ---------------------------------------------------------------------------

def _parse_exam_date(date_str: Optional[str]) -> Optional[datetime]:
    """Parse an ISO date string into a datetime object."""
    if not date_str:
        return None
    try:
        return datetime.fromisoformat(date_str)
    except (ValueError, TypeError):
        try:
            return datetime.strptime(date_str, "%Y-%m-%d")
        except (ValueError, TypeError):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid exam_date format '{date_str}'. Expected ISO format (YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS)",
            )


def _check_exam_ownership(exam: Examination, current_user: User) -> None:
    """Ensure the examination exists and belongs to the current teacher."""
    if current_user.role != UserRole.admin and exam.teacher_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this examination",
        )


def _build_exam_response(exam: Examination) -> ExamResponse:
    """Construct an ExamResponse including current question paper and answer key filenames."""
    qp = exam.current_question_paper
    ak = exam.current_answer_key
    return ExamResponse(
        id=exam.id,
        name=exam.name,
        subject=exam.subject,
        course=exam.course,
        department=exam.department,
        semester=exam.semester,
        max_marks=exam.max_marks,
        exam_date=exam.exam_date,
        rubric=exam.rubric,
        teacher_id=exam.teacher_id,
        created_at=exam.created_at,
        question_paper_filename=qp.original_filename if qp else None,
        answer_key_filename=ak.original_filename if ak else None,
    )


def _validate_file_extension(filename: Optional[str]) -> str:
    """Validate allowed extensions and return normalized extension."""
    if not filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file must have a filename",
        )
    ext = os.path.splitext(filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file extension '{ext}'. Allowed extensions: {sorted(ALLOWED_EXTENSIONS)}",
        )
    return ext


def _save_upload_file(file: UploadFile, dest_path: str) -> None:
    """Save an UploadFile object to a local destination path."""
    dest_dir = os.path.dirname(dest_path)
    os.makedirs(dest_dir, exist_ok=True)
    with open(dest_path, "wb") as f:
        shutil.copyfileobj(file.file, f)


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post("/create", response_model=ExamResponse)
async def create_exam(
    exam_data: str = Form(..., description="JSON string containing ExamCreate metadata"),
    question_paper: Optional[UploadFile] = File(None, description="Initial question paper file (.pdf/.jpg/.jpeg/.png)"),
    answer_key: Optional[UploadFile] = File(None, description="Initial answer key file (.pdf/.jpg/.jpeg/.png)"),
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """
    Create a new examination with optional question paper and answer key uploads.
    Accepts multipart form-data.
    """
    try:
        data_dict = json.loads(exam_data)
        validated_data = ExamCreate(**data_dict)
    except json.JSONDecodeError as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid JSON format for exam_data: {err}",
        )
    except Exception as err:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Validation error for exam_data: {err}",
        )

    parsed_date = _parse_exam_date(validated_data.exam_date)

    exam = Examination(
        teacher_id=current_teacher.id,
        name=validated_data.name,
        subject=validated_data.subject,
        course=validated_data.course,
        department=validated_data.department,
        semester=validated_data.semester,
        max_marks=validated_data.max_marks,
        exam_date=parsed_date,
        rubric=validated_data.rubric,
    )
    db.add(exam)
    db.flush()

    exam_dir = os.path.join(UPLOAD_DIR, "exams", str(exam.id))
    os.makedirs(exam_dir, exist_ok=True)

    if question_paper and question_paper.filename:
        ext = _validate_file_extension(question_paper.filename)
        qp_path = os.path.join(exam_dir, f"qp_v1{ext}")
        _save_upload_file(question_paper, qp_path)

        qp_version = QuestionPaperVersion(
            exam_id=exam.id,
            version=1,
            file_path=qp_path,
            original_filename=question_paper.filename,
        )
        db.add(qp_version)

    if answer_key and answer_key.filename:
        ext = _validate_file_extension(answer_key.filename)
        ak_path = os.path.join(exam_dir, f"ak_v1{ext}")
        _save_upload_file(answer_key, ak_path)

        # Extract and cache text from answer key (docx/pdf)
        try:
            _extract_and_cache_answer_key_text(ak_path)
        except Exception:
            pass  # Non-fatal; extraction may fail for image-only files

        ak_version = AnswerKeyVersion(
            exam_id=exam.id,
            version=1,
            file_path=ak_path,
            original_filename=answer_key.filename,
        )
        db.add(ak_version)

    db.commit()
    db.refresh(exam)

    return _build_exam_response(exam)


@router.get("/list", response_model=List[ExamResponse])
def list_exams(
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """Retrieve all examinations created by the current teacher, ordered by created_at descending."""
    exams = (
        db.query(Examination)
        .filter(Examination.teacher_id == current_teacher.id)
        .order_by(Examination.created_at.desc())
        .all()
    )
    return [_build_exam_response(e) for e in exams]


@router.get("/{exam_id}", response_model=ExamResponse)
def get_exam(
    exam_id: int,
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """Retrieve a single examination by ID, including current file references."""
    exam = db.query(Examination).filter(Examination.id == exam_id).first()
    if not exam:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Examination with ID {exam_id} not found",
        )

    _check_exam_ownership(exam, current_teacher)
    return _build_exam_response(exam)


@router.put("/{exam_id}", response_model=ExamResponse)
def update_exam(
    exam_id: int,
    payload: ExamUpdate,
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """Update metadata fields for an examination (does not modify files)."""
    exam = db.query(Examination).filter(Examination.id == exam_id).first()
    if not exam:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Examination with ID {exam_id} not found",
        )

    _check_exam_ownership(exam, current_teacher)

    if payload.name is not None:
        exam.name = payload.name
    if payload.subject is not None:
        exam.subject = payload.subject
    if payload.course is not None:
        exam.course = payload.course
    if payload.department is not None:
        exam.department = payload.department
    if payload.semester is not None:
        exam.semester = payload.semester
    if payload.max_marks is not None:
        exam.max_marks = payload.max_marks
    if payload.exam_date is not None:
        exam.exam_date = _parse_exam_date(payload.exam_date)
    if payload.rubric is not None:
        exam.rubric = payload.rubric

    db.commit()
    db.refresh(exam)

    return _build_exam_response(exam)


@router.post("/{exam_id}/question-paper", response_model=PaperVersionResponse)
async def upload_question_paper(
    exam_id: int,
    file: UploadFile = File(..., description="New version of the question paper (.pdf/.jpg/.jpeg/.png)"),
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """Upload a new version of the question paper for an examination."""
    exam = db.query(Examination).filter(Examination.id == exam_id).first()
    if not exam:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Examination with ID {exam_id} not found",
        )

    _check_exam_ownership(exam, current_teacher)

    ext = _validate_file_extension(file.filename)
    prev_version = (
        db.query(func.max(QuestionPaperVersion.version))
        .filter(QuestionPaperVersion.exam_id == exam_id)
        .scalar()
        or 0
    )
    new_version = prev_version + 1

    exam_dir = os.path.join(UPLOAD_DIR, "exams", str(exam.id))
    os.makedirs(exam_dir, exist_ok=True)
    file_path = os.path.join(exam_dir, f"qp_v{new_version}{ext}")
    _save_upload_file(file, file_path)

    qp_record = QuestionPaperVersion(
        exam_id=exam.id,
        version=new_version,
        file_path=file_path,
        original_filename=file.filename,
    )
    db.add(qp_record)
    db.commit()
    db.refresh(qp_record)

    return qp_record


@router.post("/{exam_id}/answer-key", response_model=PaperVersionResponse)
async def upload_answer_key(
    exam_id: int,
    file: UploadFile = File(..., description="New version of the answer key (.pdf/.jpg/.jpeg/.png)"),
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """Upload a new version of the answer key for an examination."""
    exam = db.query(Examination).filter(Examination.id == exam_id).first()
    if not exam:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Examination with ID {exam_id} not found",
        )

    _check_exam_ownership(exam, current_teacher)

    ext = _validate_file_extension(file.filename)
    prev_version = (
        db.query(func.max(AnswerKeyVersion.version))
        .filter(AnswerKeyVersion.exam_id == exam_id)
        .scalar()
        or 0
    )
    new_version = prev_version + 1

    exam_dir = os.path.join(UPLOAD_DIR, "exams", str(exam.id))
    os.makedirs(exam_dir, exist_ok=True)
    file_path = os.path.join(exam_dir, f"ak_v{new_version}{ext}")
    _save_upload_file(file, file_path)

    try:
        _extract_and_cache_answer_key_text(file_path)
    except Exception:
        pass  # Non-fatal; extraction may fail for image-only files

    ak_record = AnswerKeyVersion(
        exam_id=exam.id,
        version=new_version,
        file_path=file_path,
        original_filename=file.filename,
    )
    db.add(ak_record)
    db.commit()
    db.refresh(ak_record)

    return ak_record


# ---------------------------------------------------------------------------
# Answer key text endpoint
# ---------------------------------------------------------------------------

@router.get("/{exam_id}/answer-key-text")
def get_answer_key_text(
    exam_id: int,
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """Return extracted text from the current answer key (docx/pdf)."""
    exam = db.query(Examination).filter(Examination.id == exam_id).first()
    if not exam:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Examination with ID {exam_id} not found",
        )

    _check_exam_ownership(exam, current_teacher)

    ak = exam.current_answer_key
    if not ak:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No answer key uploaded for this examination",
        )

    sidecar_path = ak.file_path + ".extracted.txt"

    # Try reading sidecar first
    if os.path.exists(sidecar_path):
        with open(sidecar_path, "r", encoding="utf-8") as f:
            text = f.read()
        return {"text": text}

    # On-the-fly extraction and caching
    if not os.path.exists(ak.file_path):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Answer key file not found on disk",
        )

    try:
        text = _extract_and_cache_answer_key_text(ak.file_path)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to extract text from answer key: {e}",
        )

    return {"text": text}
