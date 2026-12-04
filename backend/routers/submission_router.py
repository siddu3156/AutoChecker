"""Student submissions router for AutoEval application.

Handles submission uploads, retrieval, OCR processing with pdf2image,
OCR corrections by teachers, and submission listings per exam.
"""

from datetime import datetime
import os
import shutil
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from PIL import Image
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from database import get_db
from models import Examination, OcrResult, StudentSubmission, SubmissionStatus, User, UserRole
from auth import get_current_teacher
from Utils.ocr import get_ocr_pipeline, ocr_from_image

router = APIRouter(prefix="/submissions", tags=["Submissions"])

UPLOAD_DIR = os.getenv("UPLOAD_DIR", "uploads")
ALLOWED_EXTENSIONS = {".pdf", ".jpg", ".jpeg", ".png", ".docx"}


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class SubmissionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    exam_id: int
    usn: str
    student_name: Optional[str] = None
    attempt_number: int
    status: str
    created_at: Optional[datetime] = None
    answer_sheet_path: str


class OcrPageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    page_number: int
    extracted_text: str
    corrected_text: Optional[str] = None
    is_corrected: bool = False


class OcrCorrectionRequest(BaseModel):
    pages: List[dict]


# ---------------------------------------------------------------------------
# Helper functions
# ---------------------------------------------------------------------------

def _extract_text_from_docx(file_path: str) -> str:
    """Extract all text from a .docx file using python-docx."""
    try:
        import docx
        doc = docx.Document(file_path)
        paragraphs = [p.text for p in doc.paragraphs]
        for table in doc.tables:
            for row in table.rows:
                for cell in row.cells:
                    paragraphs.append(cell.text)
        return "\n".join(paragraphs).strip()
    except Exception as e:
        raise RuntimeError(f"Failed to extract text from docx: {e}")


def _to_submission_response(sub: StudentSubmission) -> SubmissionResponse:
    """Format StudentSubmission ORM model to Pydantic response."""
    status_val = sub.status.value if hasattr(sub.status, "value") else str(sub.status)
    return SubmissionResponse(
        id=sub.id,
        exam_id=sub.exam_id,
        usn=sub.usn,
        student_name=sub.student_name,
        attempt_number=sub.attempt_number or 1,
        status=status_val,
        created_at=sub.created_at,
        answer_sheet_path=sub.answer_sheet_path,
    )


def _check_exam_teacher_ownership(exam: Examination, current_user: User) -> None:
    """Ensure the user is authorized to view or manage the examination."""
    if current_user.role != UserRole.admin and exam.teacher_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have access to this examination",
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


def _extract_images_from_file(file_path: str, pages_dir: str) -> List[str]:
    """
    Extract individual page images from a PDF or image file and save them to pages_dir.
    Returns list of saved image paths.
    """
    os.makedirs(pages_dir, exist_ok=True)
    ext = os.path.splitext(file_path)[1].lower()
    saved_paths: List[str] = []

    POPPLER_PATH = r"C:\Users\Siddaling\AppData\Local\Microsoft\WinGet\Packages\oschwartz10612.Poppler_Microsoft.Winget.Source_8wekyb3d8bbwe\poppler-25.07.0\Library\bin"

    if ext == ".pdf":
        try:
            from pdf2image import convert_from_path
            pil_pages = convert_from_path(
                file_path, dpi=150,
                poppler_path=POPPLER_PATH if os.path.isdir(POPPLER_PATH) else None,
            )
        except Exception as pe:
            # Fallback to PyMuPDF if poppler is unavailable
            try:
                import fitz
                doc = fitz.open(file_path)
                pil_pages = []
                for page in doc:
                    pix = page.get_pixmap(dpi=150)
                    img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
                    pil_pages.append(img)
            except Exception as fe:
                raise RuntimeError(
                    f"Failed to convert PDF to images via pdf2image ({pe}) and PyMuPDF ({fe})"
                )

        if not pil_pages:
            raise ValueError("PDF contains no pages")

        for idx, page in enumerate(pil_pages):
            page_path = os.path.join(pages_dir, f"page_{idx + 1}.png")
            page.convert("RGB").save(page_path, "PNG")
            saved_paths.append(page_path)

    elif ext in {".jpg", ".jpeg", ".png"}:
        page_path = os.path.join(pages_dir, "page_1.png")
        with Image.open(file_path) as img:
            img.convert("RGB").save(page_path, "PNG")
        saved_paths.append(page_path)
    elif ext == ".docx":
        raise ValueError("DOCX files do not have page images; docx text is extracted directly without OCR images.")
    else:
        raise ValueError(f"Unsupported file type for OCR page extraction: {ext}")

    return saved_paths


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post("/upload", response_model=SubmissionResponse)
async def upload_submission(
    exam_id: int = Form(...),
    usn: str = Form(...),
    student_name: Optional[str] = Form(None),
    answer_sheet: UploadFile = File(..., description="Student answer sheet (.pdf/.jpg/.jpeg/.png/.docx)"),
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """
    Upload a student submission. If a submission for the same exam_id and USN
    already exists, increments the attempt_number instead of overwriting.
    """
    exam = db.query(Examination).filter(Examination.id == exam_id).first()
    if not exam:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Examination with ID {exam_id} not found",
        )

    _check_exam_teacher_ownership(exam, current_teacher)

    ext = _validate_file_extension(answer_sheet.filename)

    # Check for existing submissions with same exam_id + usn to determine attempt number
    existing_submissions = (
        db.query(StudentSubmission)
        .filter(StudentSubmission.exam_id == exam_id, StudentSubmission.usn == usn)
        .all()
    )
    if existing_submissions:
        attempt_number = max((s.attempt_number or 1) for s in existing_submissions) + 1
    else:
        attempt_number = 1

    dest_dir = os.path.join(UPLOAD_DIR, "submissions", str(exam_id))
    os.makedirs(dest_dir, exist_ok=True)
    file_path = os.path.join(dest_dir, f"{usn}_attempt{attempt_number}{ext}")

    with open(file_path, "wb") as f:
        shutil.copyfileobj(answer_sheet.file, f)

    # Associate with current answer key version if present
    ak = exam.current_answer_key
    ak_version_id = ak.id if ak else None

    is_docx = (ext == ".docx")
    initial_status = SubmissionStatus.ocr_done if is_docx else SubmissionStatus.pending

    submission = StudentSubmission(
        exam_id=exam_id,
        usn=usn,
        student_name=student_name,
        answer_sheet_path=file_path,
        original_filename=answer_sheet.filename,
        attempt_number=attempt_number,
        status=initial_status,
        answer_key_version_id=ak_version_id,
    )
    db.add(submission)
    db.flush()

    # For docx submissions, extract text directly and create OcrResult immediately
    if is_docx:
        extracted_text = _extract_text_from_docx(file_path)
        ocr_record = OcrResult(
            submission_id=submission.id,
            page_number=1,
            image_path=file_path,
            extracted_text=extracted_text,
            corrected_text=None,
            is_corrected=False,
        )
        db.add(ocr_record)

    db.commit()
    db.refresh(submission)

    return _to_submission_response(submission)


@router.get("/{submission_id}", response_model=SubmissionResponse)
def get_submission(
    submission_id: int,
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """Retrieve details for a single student submission."""
    submission = db.query(StudentSubmission).filter(StudentSubmission.id == submission_id).first()
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Submission with ID {submission_id} not found",
        )

    _check_exam_teacher_ownership(submission.examination, current_teacher)
    return _to_submission_response(submission)


@router.get("/{submission_id}/ocr", response_model=List[OcrPageResponse])
def get_submission_ocr(
    submission_id: int,
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """
    Retrieve OCR results for a submission. If OCR has not yet been executed,
    converts document pages, runs the OCR pipeline, stores OcrResult records,
    and updates submission status to 'ocr_done'.
    """
    submission = db.query(StudentSubmission).filter(StudentSubmission.id == submission_id).first()
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Submission with ID {submission_id} not found",
        )

    _check_exam_teacher_ownership(submission.examination, current_teacher)

    existing_ocr = (
        db.query(OcrResult)
        .filter(OcrResult.submission_id == submission_id)
        .order_by(OcrResult.page_number)
        .all()
    )

    if existing_ocr:
        return [
            OcrPageResponse(
                page_number=page.page_number,
                extracted_text=page.extracted_text or "",
                corrected_text=page.corrected_text,
                is_corrected=page.is_corrected or False,
            )
            for page in existing_ocr
        ]

    # No OCR done yet; execute OCR pipeline
    if not os.path.exists(submission.answer_sheet_path):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Answer sheet file not found on disk at {submission.answer_sheet_path}",
        )

    ext = os.path.splitext(submission.answer_sheet_path)[1].lower()
    if ext == ".docx":
        extracted_text = _extract_text_from_docx(submission.answer_sheet_path)
        ocr_record = OcrResult(
            submission_id=submission.id,
            page_number=1,
            image_path=submission.answer_sheet_path,
            extracted_text=extracted_text,
            corrected_text=None,
            is_corrected=False,
        )
        db.add(ocr_record)
        submission.status = SubmissionStatus.ocr_done
        db.commit()
        return [
            OcrPageResponse(
                page_number=1,
                extracted_text=extracted_text,
                corrected_text=None,
                is_corrected=False,
            )
        ]

    pages_dir = os.path.join(UPLOAD_DIR, "submissions", str(submission_id), "pages")
    try:
        page_image_paths = _extract_images_from_file(submission.answer_sheet_path, pages_dir)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to prepare submission pages for OCR: {str(e)}",
        )

    # Initialize / verify OCR pipeline
    get_ocr_pipeline()

    created_ocr_records = []
    for idx, page_img_path in enumerate(page_image_paths):
        page_num = idx + 1
        try:
            extracted_text = ocr_from_image(page_img_path)
        except Exception as ocr_err:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail={
                    "error": "OCR extraction failed",
                    "page_number": page_num,
                    "message": str(ocr_err),
                },
            )

        ocr_record = OcrResult(
            submission_id=submission.id,
            page_number=page_num,
            image_path=page_img_path,
            extracted_text=extracted_text,
            corrected_text=None,
            is_corrected=False,
        )
        db.add(ocr_record)
        created_ocr_records.append(ocr_record)

    submission.status = SubmissionStatus.ocr_done
    db.commit()

    return [
        OcrPageResponse(
            page_number=r.page_number,
            extracted_text=r.extracted_text or "",
            corrected_text=r.corrected_text,
            is_corrected=r.is_corrected or False,
        )
        for r in created_ocr_records
    ]


@router.put("/{submission_id}/ocr", response_model=List[OcrPageResponse])
def update_submission_ocr(
    submission_id: int,
    payload: OcrCorrectionRequest,
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """Update corrected text and correction status for OCR pages."""
    submission = db.query(StudentSubmission).filter(StudentSubmission.id == submission_id).first()
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Submission with ID {submission_id} not found",
        )

    _check_exam_teacher_ownership(submission.examination, current_teacher)

    for item in payload.pages:
        page_num = item.get("page_number")
        corrected_text = item.get("corrected_text")

        if page_num is None:
            continue

        ocr_page = (
            db.query(OcrResult)
            .filter(
                OcrResult.submission_id == submission_id,
                OcrResult.page_number == int(page_num),
            )
            .first()
        )
        if ocr_page:
            ocr_page.corrected_text = corrected_text
            ocr_page.is_corrected = True

    db.commit()

    updated_pages = (
        db.query(OcrResult)
        .filter(OcrResult.submission_id == submission_id)
        .order_by(OcrResult.page_number)
        .all()
    )

    return [
        OcrPageResponse(
            page_number=page.page_number,
            extracted_text=page.extracted_text or "",
            corrected_text=page.corrected_text,
            is_corrected=page.is_corrected or False,
        )
        for page in updated_pages
    ]


@router.get("/exam/{exam_id}", response_model=List[SubmissionResponse])
def list_submissions_by_exam(
    exam_id: int,
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """List all student submissions for a specific examination."""
    exam = db.query(Examination).filter(Examination.id == exam_id).first()
    if not exam:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Examination with ID {exam_id} not found",
        )

    _check_exam_teacher_ownership(exam, current_teacher)

    submissions = (
        db.query(StudentSubmission)
        .filter(StudentSubmission.exam_id == exam_id)
        .order_by(StudentSubmission.created_at.desc())
        .all()
    )

    return [_to_submission_response(s) for s in submissions]
