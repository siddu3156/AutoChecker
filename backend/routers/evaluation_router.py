"""Evaluation router for AutoEval application.

Handles AI-assisted question evaluation using text similarity (SBERT)
and diagram similarity (OpenCLIP), score calculation, teacher mark overrides,
audit trail for corrections, and final approvals.
"""

from datetime import datetime, timezone
import hashlib
import os
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from PIL import Image
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from database import get_db
from models import (
    EvaluationResult,
    EvaluationStatus,
    Examination,
    OcrResult,
    QuestionEvaluation,
    StudentSubmission,
    SubmissionStatus,
    TeacherCorrection,
    User,
    UserRole,
)
from auth import get_current_teacher
from scoring import calculate_question_score, calculate_total_score, generate_feedback
from Utils.similarity import text_similarity
from Utils.image_similarity import image_similarity

router = APIRouter(prefix="/evaluations", tags=["Evaluation"])


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class QuestionConfig(BaseModel):
    question_number: int
    question_label: str
    max_marks: float
    text_weight: float = 0.5
    diagram_weight: float = 0.5
    question_type: str = "both"  # "text", "diagram", or "both"
    reference_answer_text: str
    student_diagram_path: Optional[str] = None
    reference_diagram_path: Optional[str] = None


class EvaluationRequest(BaseModel):
    questions: List[QuestionConfig]


class MarksUpdateRequest(BaseModel):
    question_updates: Optional[List[dict]] = None
    final_total: Optional[float] = None
    teacher_notes: Optional[str] = None


class ApproveRequest(BaseModel):
    teacher_notes: Optional[str] = None


class QuestionEvaluationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    submission_id: int
    question_number: int
    question_label: Optional[str] = None
    student_answer_text: Optional[str] = None
    reference_answer_text: Optional[str] = None
    text_similarity: Optional[float] = None
    diagram_similarity: Optional[float] = None
    text_weight: Optional[float] = None
    diagram_weight: Optional[float] = None
    max_marks: Optional[float] = None
    ai_suggested_marks: Optional[float] = None
    teacher_marks: Optional[float] = None
    ai_feedback: Optional[str] = None
    student_diagram_path: Optional[str] = None
    reference_diagram_path: Optional[str] = None


class CorrectionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    evaluation_id: int
    teacher_id: int
    field_changed: str
    old_value: Optional[str] = None
    new_value: Optional[str] = None
    reason: Optional[str] = None
    changed_at: Optional[datetime] = None


class EvaluationResultResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    submission_id: int
    ai_total_marks: Optional[float] = None
    final_total_marks: Optional[float] = None
    max_marks: Optional[float] = None
    status: str
    ai_feedback_summary: Optional[str] = None
    improvement_suggestions: Optional[str] = None
    teacher_notes: Optional[str] = None
    approved_at: Optional[datetime] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class FullEvaluationResponse(BaseModel):
    submission_id: int
    exam_id: int
    usn: str
    status: str
    attempt_number: int
    questions: List[QuestionEvaluationResponse]
    evaluation_result: Optional[EvaluationResultResponse] = None
    corrections: List[CorrectionResponse] = []


# ---------------------------------------------------------------------------
# Helper functions
# ---------------------------------------------------------------------------

def _check_submission_ownership(submission: StudentSubmission, current_user: User) -> None:
    """Ensure submission belongs to an examination owned by current teacher."""
    if current_user.role != UserRole.admin and submission.examination.teacher_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this submission evaluation",
        )


def _get_ocr_text_for_question(ocr_pages: List[OcrResult], question_num: int) -> str:
    """
    Get the corrected (or raw extracted) OCR text for a question.
    Matches page_number to question_number if available; otherwise returns concatenated OCR text.
    """
    matched_page = next((p for p in ocr_pages if p.page_number == question_num), None)
    if matched_page:
        return (
            matched_page.corrected_text
            if (matched_page.is_corrected and matched_page.corrected_text)
            else (matched_page.extracted_text or "")
        )

    # Fallback: concatenate all available pages
    concatenated = "\n".join(
        (p.corrected_text if (p.is_corrected and p.corrected_text) else (p.extracted_text or ""))
        for p in ocr_pages
    )
    return concatenated.strip()


def _evaluate_diagram_similarity(student_path: Optional[str], ref_path: Optional[str]) -> float:
    """Calculate CLIP image similarity between reference and student diagrams if available."""
    if not student_path or not ref_path:
        return 0.0

    if not os.path.isfile(student_path) or not os.path.isfile(ref_path):
        return 0.0

    try:
        with Image.open(ref_path) as ref_img, Image.open(student_path) as stu_img:
            ref_rgb = ref_img.convert("RGB")
            stu_rgb = stu_img.convert("RGB")
            scores = image_similarity(ref_rgb, [stu_rgb])
            if scores:
                return float(scores[0])
    except Exception as img_err:
        print(f"[Warning] Diagram similarity calculation failed: {img_err}")

    return 0.0


def _build_full_evaluation_response(submission: StudentSubmission, db: Session) -> FullEvaluationResponse:
    """Construct FullEvaluationResponse payload from ORM relationships."""
    eval_res = (
        db.query(EvaluationResult)
        .filter(EvaluationResult.submission_id == submission.id)
        .first()
    )
    questions = (
        db.query(QuestionEvaluation)
        .filter(QuestionEvaluation.submission_id == submission.id)
        .order_by(QuestionEvaluation.question_number)
        .all()
    )
    corrections = []
    if eval_res:
        corrections = (
            db.query(TeacherCorrection)
            .filter(TeacherCorrection.evaluation_id == eval_res.id)
            .order_by(TeacherCorrection.changed_at.desc())
            .all()
        )

    eval_res_dto = None
    if eval_res:
        status_val = eval_res.status.value if hasattr(eval_res.status, "value") else str(eval_res.status)
        eval_res_dto = EvaluationResultResponse(
            id=eval_res.id,
            submission_id=eval_res.submission_id,
            ai_total_marks=eval_res.ai_total_marks,
            final_total_marks=eval_res.final_total_marks,
            max_marks=eval_res.max_marks,
            status=status_val,
            ai_feedback_summary=eval_res.ai_feedback_summary,
            improvement_suggestions=eval_res.improvement_suggestions,
            teacher_notes=eval_res.teacher_notes,
            approved_at=eval_res.approved_at,
            created_at=eval_res.created_at,
            updated_at=eval_res.updated_at,
        )

    sub_status_val = submission.status.value if hasattr(submission.status, "value") else str(submission.status)

    return FullEvaluationResponse(
        submission_id=submission.id,
        exam_id=submission.exam_id,
        usn=submission.usn,
        status=sub_status_val,
        attempt_number=submission.attempt_number or 1,
        questions=[QuestionEvaluationResponse.model_validate(q) for q in questions],
        evaluation_result=eval_res_dto,
        corrections=[CorrectionResponse.model_validate(c) for c in corrections],
    )


# ---------------------------------------------------------------------------
# Workspace Examination Evaluation & Approval Endpoints (PART 4 - 12)
# Registered BEFORE /{submission_id}/evaluate to prevent path collision
# ---------------------------------------------------------------------------

from fastapi import File, Form, UploadFile
import uuid
import shutil
from services.evaluation_service import run_ai_evaluation_pipeline
from models import AuditLog, Folder, FolderEvaluation

WORKSPACE_UPLOAD_BASE = os.path.join("uploads", "workspace")
os.makedirs(os.path.join(WORKSPACE_UPLOAD_BASE, "question_papers"), exist_ok=True)
os.makedirs(os.path.join(WORKSPACE_UPLOAD_BASE, "key_answers"), exist_ok=True)
os.makedirs(os.path.join(WORKSPACE_UPLOAD_BASE, "student_answers"), exist_ok=True)

ALLOWED_EVAL_EXTS = {".pdf", ".png", ".jpg", ".jpeg", ".doc", ".docx"}


class WorkspaceApprovePayload(BaseModel):
    submission_id: int
    final_marks: float
    teacher_notes: Optional[str] = ""
    folder_id: Optional[int] = None


@router.get("/workspace/subjects")
def get_workspace_subjects(
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """Retrieve distinct subject names used by the teacher or defaults."""
    db_subjects = (
        db.query(Examination.subject)
        .filter(Examination.teacher_id == current_teacher.id)
        .distinct()
        .all()
    )
    subjects_set = {s[0] for s in db_subjects if s[0]}

    # Academic default subjects if list is short
    defaults = [
        "Data Structures",
        "Operating Systems",
        "Database Management Systems",
        "Computer Networks",
        "Software Engineering",
        "Artificial Intelligence",
        "Algorithms & Complexity",
        "Machine Learning",
    ]
    for d in defaults:
        subjects_set.add(d)

    return sorted(list(subjects_set))


@router.post("/workspace/evaluate")
def evaluate_workspace(
    usn: str = Form(...),
    subject: str = Form(...),
    semester: str = Form(...),
    max_marks: float = Form(50.0),
    question_paper: Optional[UploadFile] = File(default=None),
    question_paper_path: Optional[str] = Form(default=None),
    key_answer: Optional[UploadFile] = File(default=None),
    key_answer_path: Optional[str] = Form(default=None),
    student_answer_sheets: List[UploadFile] = File(default=[]),
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """
    Main workspace endpoint for AI Examination Evaluation.
    Accepts question paper, rubric, and student answer sheet, runs PaddleOCR,
    SBERT, CLIP, OpenCV preprocessing, and returns structured marks and feedback.
    """
    # 1. Validation
    clean_usn = usn.strip()
    if not clean_usn:
        raise HTTPException(status_code=400, detail="Student USN is required.")
    if not subject.strip():
        raise HTTPException(status_code=400, detail="Subject Name is required.")
    if not semester.strip():
        raise HTTPException(status_code=400, detail="Semester is required.")
    if max_marks is None or max_marks <= 0:
        raise HTTPException(status_code=400, detail="Total Maximum Marks must be a positive number greater than 0.")

    # 2. Save or resolve Question Paper (Content-hashed for cache reuse)
    final_qp_path = question_paper_path
    if question_paper and question_paper.filename:
        ext = os.path.splitext(question_paper.filename)[1].lower()
        if ext not in ALLOWED_EVAL_EXTS:
            raise HTTPException(status_code=400, detail=f"Invalid question paper format {ext}. Allowed: PDF, PNG, JPG, JPEG, DOC, DOCX.")
        qp_bytes = question_paper.file.read()
        qp_hash = hashlib.sha256(qp_bytes).hexdigest()[:16]
        clean_name = os.path.basename(question_paper.filename)
        safe_name = f"qp_{qp_hash}_{clean_name}"
        target_path = os.path.join(WORKSPACE_UPLOAD_BASE, "question_papers", safe_name)
        if not os.path.exists(target_path):
            with open(target_path, "wb") as buffer:
                buffer.write(qp_bytes)
        final_qp_path = target_path

    if not final_qp_path or not os.path.isfile(final_qp_path):
        raise HTTPException(status_code=400, detail="Question paper document is required.")

    # 3. Save or resolve Key Answer / Rubric (Content-hashed for cache reuse)
    final_key_path = key_answer_path
    if key_answer and key_answer.filename:
        ext = os.path.splitext(key_answer.filename)[1].lower()
        if ext not in ALLOWED_EVAL_EXTS:
            raise HTTPException(status_code=400, detail=f"Invalid key answer format {ext}. Allowed: PDF, PNG, JPG, JPEG, DOC, DOCX.")
        key_bytes = key_answer.file.read()
        key_hash = hashlib.sha256(key_bytes).hexdigest()[:16]
        clean_name = os.path.basename(key_answer.filename)
        safe_name = f"key_{key_hash}_{clean_name}"
        target_path = os.path.join(WORKSPACE_UPLOAD_BASE, "key_answers", safe_name)
        if not os.path.exists(target_path):
            with open(target_path, "wb") as buffer:
                buffer.write(key_bytes)
        final_key_path = target_path

    if not final_key_path or not os.path.isfile(final_key_path):
        raise HTTPException(status_code=400, detail="Key answer / evaluation rubric document is required.")

    # 4. Save student answer sheet(s)
    saved_student_paths = []
    if not student_answer_sheets:
        raise HTTPException(status_code=400, detail="Student answer sheet is required.")

    for sheet in student_answer_sheets:
        if sheet and sheet.filename:
            ext = os.path.splitext(sheet.filename)[1].lower()
            if ext not in ALLOWED_EVAL_EXTS:
                raise HTTPException(status_code=400, detail=f"Invalid student answer sheet format {ext}. Allowed: PDF, PNG, JPG, JPEG, DOC, DOCX.")
            safe_name = f"{clean_usn}_{uuid.uuid4().hex[:6]}_{os.path.basename(sheet.filename)}"
            target_path = os.path.join(WORKSPACE_UPLOAD_BASE, "student_answers", safe_name)
            with open(target_path, "wb") as buffer:
                shutil.copyfileobj(sheet.file, buffer)
            saved_student_paths.append(target_path)

    if not saved_student_paths:
        raise HTTPException(status_code=400, detail="At least one student answer sheet must be uploaded.")

    # 5. Execute full AI pipeline
    try:
        result = run_ai_evaluation_pipeline(
            teacher=current_teacher,
            usn=clean_usn,
            subject=subject.strip(),
            semester=semester.strip(),
            max_marks=max_marks,
            question_paper_path=final_qp_path,
            key_answer_path=final_key_path,
            student_answer_paths=saved_student_paths,
            db=db,
        )
        # Attach stored file paths for reuse
        result["stored_question_paper_path"] = final_qp_path
        result["stored_key_answer_path"] = final_key_path
        return result
    except Exception as e:
        print(f"[ERROR] Evaluation pipeline error: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"AI Evaluation failed: {str(e)}")


@router.post("/workspace/approve")
def approve_workspace_evaluation(
    payload: WorkspaceApprovePayload,
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """
    Approve and save teacher final marks, remarks, and audit record.
    """
    submission = (
        db.query(StudentSubmission)
        .filter(StudentSubmission.id == payload.submission_id)
        .first()
    )
    if not submission:
        raise HTTPException(status_code=404, detail="Student submission not found.")

    _check_submission_ownership(submission, current_teacher)

    eval_result = (
        db.query(EvaluationResult)
        .filter(EvaluationResult.submission_id == payload.submission_id)
        .first()
    )
    if not eval_result:
        raise HTTPException(status_code=404, detail="Evaluation result record not found.")

    if eval_result.status == EvaluationStatus.approved:
        return {
            "success": True,
            "message": "Evaluation was already approved.",
            "submission_id": submission.id,
        }

    now = datetime.now(timezone.utc)
    eval_result.final_total_marks = payload.final_marks
    if eval_result.max_marks and eval_result.max_marks > 0:
        eval_result.percentage = round((payload.final_marks / eval_result.max_marks) * 100, 1)
    eval_result.teacher_notes = payload.teacher_notes or ""
    eval_result.status = EvaluationStatus.approved
    eval_result.approved_at = now

    submission.status = SubmissionStatus.approved
    if payload.folder_id:
        target_folder = (
            db.query(Folder)
            .filter(Folder.id == payload.folder_id, Folder.user_id == current_teacher.id)
            .first()
        )
        if target_folder:
            submission.folder_id = target_folder.id
            existing_fe = (
                db.query(FolderEvaluation)
                .filter(FolderEvaluation.folder_id == target_folder.id, FolderEvaluation.submission_id == submission.id)
                .first()
            )
            if not existing_fe:
                db.add(FolderEvaluation(folder_id=target_folder.id, submission_id=submission.id))

    # Write audit event
    audit_entry = AuditLog(
        user_id=current_teacher.id,
        action="evaluation_approved",
        target_table="evaluation_results",
        target_id=eval_result.id,
        details={
            "usn": submission.usn,
            "final_marks": payload.final_marks,
            "ai_marks": eval_result.ai_total_marks,
            "teacher_notes": payload.teacher_notes,
        },
    )
    db.add(audit_entry)
    db.commit()

    return {
        "success": True,
        "message": "Evaluation approved and saved to database successfully.",
        "submission_id": submission.id,
        "usn": submission.usn,
        "final_marks": payload.final_marks,
    }


# ---------------------------------------------------------------------------
# Async Background Evaluation Endpoints
# POST /evaluations/workspace/evaluate-async  → submits job, returns job_id instantly
# GET  /evaluations/workspace/job/{job_id}    → polls job status / result
# ---------------------------------------------------------------------------

from jobs.evaluation_jobs import submit_job, get_job, list_active_jobs
from database import SessionLocal  # raw factory for background thread

class AsyncEvalPayload(BaseModel):
    """Mirrors evaluate_workspace fields but via JSON for the async path."""
    usn: str
    subject: str
    semester: str
    max_marks: float = 50.0
    question_paper_path: Optional[str] = None
    key_answer_path: Optional[str] = None


@router.post("/workspace/evaluate-async")
def evaluate_workspace_async(
    usn: str = Form(...),
    subject: str = Form(...),
    semester: str = Form(...),
    max_marks: float = Form(50.0),
    question_paper: Optional[UploadFile] = File(default=None),
    question_paper_path: Optional[str] = Form(default=None),
    key_answer: Optional[UploadFile] = File(default=None),
    key_answer_path: Optional[str] = Form(default=None),
    student_answer_sheets: List[UploadFile] = File(default=[]),
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """
    Async variant of evaluate_workspace.
    Saves files, submits a background job, returns job_id immediately.
    Frontend polls GET /evaluations/workspace/job/{job_id} for progress and result.
    """
    clean_usn = usn.strip().upper()
    if not clean_usn:
        raise HTTPException(status_code=400, detail="Student USN is required.")
    if not subject.strip():
        raise HTTPException(status_code=400, detail="Subject Name is required.")
    if not semester.strip():
        raise HTTPException(status_code=400, detail="Semester is required.")
    if max_marks <= 0:
        raise HTTPException(status_code=400, detail="Total Maximum Marks must be greater than 0.")

    # Save / resolve Question Paper
    final_qp_path = question_paper_path
    if question_paper and question_paper.filename:
        ext = os.path.splitext(question_paper.filename)[1].lower()
        if ext not in ALLOWED_EVAL_EXTS:
            raise HTTPException(status_code=400, detail=f"Invalid QP format {ext}.")
        qp_bytes = question_paper.file.read()
        qp_hash = hashlib.sha256(qp_bytes).hexdigest()[:16]
        safe_name = f"qp_{qp_hash}_{os.path.basename(question_paper.filename)}"
        target = os.path.join(WORKSPACE_UPLOAD_BASE, "question_papers", safe_name)
        if not os.path.exists(target):
            with open(target, "wb") as f:
                f.write(qp_bytes)
        final_qp_path = target

    if not final_qp_path or not os.path.isfile(final_qp_path):
        raise HTTPException(status_code=400, detail="Question paper is required.")

    # Save / resolve Key Answer
    final_key_path = key_answer_path
    if key_answer and key_answer.filename:
        ext = os.path.splitext(key_answer.filename)[1].lower()
        if ext not in ALLOWED_EVAL_EXTS:
            raise HTTPException(status_code=400, detail=f"Invalid key answer format {ext}.")
        key_bytes = key_answer.file.read()
        key_hash = hashlib.sha256(key_bytes).hexdigest()[:16]
        safe_name = f"key_{key_hash}_{os.path.basename(key_answer.filename)}"
        target = os.path.join(WORKSPACE_UPLOAD_BASE, "key_answers", safe_name)
        if not os.path.exists(target):
            with open(target, "wb") as f:
                f.write(key_bytes)
        final_key_path = target

    if not final_key_path or not os.path.isfile(final_key_path):
        raise HTTPException(status_code=400, detail="Key answer is required.")

    # Save student answer sheets
    saved_student_paths = []
    for sheet in student_answer_sheets:
        if sheet and sheet.filename:
            ext = os.path.splitext(sheet.filename)[1].lower()
            if ext not in ALLOWED_EVAL_EXTS:
                raise HTTPException(status_code=400, detail=f"Invalid student sheet format {ext}.")
            safe_name = f"{clean_usn}_{uuid.uuid4().hex[:6]}_{os.path.basename(sheet.filename)}"
            target = os.path.join(WORKSPACE_UPLOAD_BASE, "student_answers", safe_name)
            with open(target, "wb") as f:
                shutil.copyfileobj(sheet.file, f)
            saved_student_paths.append(target)

    if not saved_student_paths:
        raise HTTPException(status_code=400, detail="At least one student answer sheet is required.")

    job_id = uuid.uuid4().hex

    submit_job(
        job_id=job_id,
        teacher=current_teacher,
        usn=clean_usn,
        subject=subject.strip(),
        semester=semester.strip(),
        max_marks=max_marks,
        question_paper_path=final_qp_path,
        key_answer_path=final_key_path,
        student_answer_paths=saved_student_paths,
        db_session_factory=SessionLocal,
    )

    return {
        "job_id": job_id,
        "status": "pending",
        "message": "Evaluation job submitted. Poll /evaluations/workspace/job/{job_id} for progress.",
        "stored_question_paper_path": final_qp_path,
        "stored_key_answer_path": final_key_path,
    }


@router.get("/workspace/job/{job_id}")
def get_evaluation_job_status(
    job_id: str,
    current_teacher: User = Depends(get_current_teacher),
):
    """Poll evaluation job status and retrieve result when done."""
    job = get_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail=f"Job {job_id} not found. It may have expired or not been created.")
    return job


@router.get("/workspace/active-jobs")
def get_active_jobs(current_teacher: User = Depends(get_current_teacher)):
    """Return all active (pending/running) jobs for the current teacher."""
    return list_active_jobs(current_teacher.id)


# ---------------------------------------------------------------------------
# Individual Submission Endpoints
# ---------------------------------------------------------------------------

@router.post("/{submission_id}/evaluate", response_model=FullEvaluationResponse)
def evaluate_submission(
    submission_id: int,
    payload: EvaluationRequest,
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """
    Evaluate a student submission against provided question rubrics.
    Calculates SBERT text similarity and OpenCLIP diagram similarity,
    stores question evaluations, aggregates total scores, and sets submission status to 'evaluated'.
    """
    submission = db.query(StudentSubmission).filter(StudentSubmission.id == submission_id).first()
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Submission with ID {submission_id} not found",
        )

    _check_submission_ownership(submission, current_teacher)

    if not payload.questions:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Evaluation request must contain at least one question configuration",
        )

    ocr_pages = (
        db.query(OcrResult)
        .filter(OcrResult.submission_id == submission_id)
        .order_by(OcrResult.page_number)
        .all()
    )

    # Delete existing QuestionEvaluations to avoid duplicates on re-eval
    db.query(QuestionEvaluation).filter(QuestionEvaluation.submission_id == submission_id).delete()

    scored_questions: List[Dict[str, Any]] = []
    created_evaluations: List[QuestionEvaluation] = []

    for q_cfg in payload.questions:
        student_text = _get_ocr_text_for_question(ocr_pages, q_cfg.question_number)

        # 1. Text similarity via SBERT singleton
        text_sim = text_similarity(q_cfg.reference_answer_text, student_text)

        # 2. Diagram similarity via OpenCLIP singleton if diagram paths exist
        diag_sim = _evaluate_diagram_similarity(
            q_cfg.student_diagram_path,
            q_cfg.reference_diagram_path,
        )

        # 3. Calculate question score
        score_dict = calculate_question_score(
            text_similarity=text_sim,
            diagram_similarity=diag_sim,
            max_marks=q_cfg.max_marks,
            text_weight=q_cfg.text_weight,
            diagram_weight=q_cfg.diagram_weight,
            question_type=q_cfg.question_type,
        )
        scored_questions.append(score_dict)

        # 4. Generate feedback
        ai_fb = generate_feedback(
            text_similarity=text_sim,
            diagram_similarity=diag_sim,
            question_label=q_cfg.question_label,
        )

        # 5. Persist QuestionEvaluation
        qe = QuestionEvaluation(
            submission_id=submission.id,
            question_number=q_cfg.question_number,
            question_label=q_cfg.question_label,
            student_answer_text=student_text,
            reference_answer_text=q_cfg.reference_answer_text,
            text_similarity=score_dict["text_similarity"],
            diagram_similarity=score_dict["diagram_similarity"],
            text_weight=q_cfg.text_weight,
            diagram_weight=q_cfg.diagram_weight,
            max_marks=q_cfg.max_marks,
            ai_suggested_marks=score_dict["ai_suggested_marks"],
            teacher_marks=score_dict["ai_suggested_marks"],  # Initialized to AI score
            ai_feedback=ai_fb,
            student_diagram_path=q_cfg.student_diagram_path,
            reference_diagram_path=q_cfg.reference_diagram_path,
        )
        db.add(qe)
        created_evaluations.append(qe)

    # Calculate total aggregated score
    totals = calculate_total_score(scored_questions)

    # Create or update EvaluationResult
    eval_result = (
        db.query(EvaluationResult)
        .filter(EvaluationResult.submission_id == submission_id)
        .first()
    )
    if not eval_result:
        eval_result = EvaluationResult(submission_id=submission.id)
        db.add(eval_result)

    eval_result.ai_total_marks = totals["ai_total"]
    eval_result.final_total_marks = totals["ai_total"]
    eval_result.max_marks = totals["max_total"]
    eval_result.status = EvaluationStatus.pending
    eval_result.ai_feedback_summary = (
        f"Evaluation completed across {len(payload.questions)} questions. "
        f"Overall AI score: {totals['ai_total']}/{totals['max_total']} ({totals['percentage']}%)."
    )
    eval_result.improvement_suggestions = (
        f"Review answers with lower textual alignment (<50%) and confirm diagram accuracy."
    )

    submission.status = SubmissionStatus.evaluated
    db.commit()
    db.refresh(submission)

    return _build_full_evaluation_response(submission, db)


@router.get("/{submission_id}", response_model=FullEvaluationResponse)
def get_evaluation(
    submission_id: int,
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """Retrieve full evaluation details, including questions, feedback, totals, and correction history."""
    submission = db.query(StudentSubmission).filter(StudentSubmission.id == submission_id).first()
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Submission with ID {submission_id} not found",
        )

    _check_submission_ownership(submission, current_teacher)
    return _build_full_evaluation_response(submission, db)


@router.put("/{submission_id}/marks", response_model=FullEvaluationResponse)
def update_marks(
    submission_id: int,
    payload: MarksUpdateRequest,
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """
    Teacher mark adjustments. Updates question teacher_marks and/or final total,
    creates TeacherCorrection audit records for every changed value, and sets status to 'reviewed'.
    """
    submission = db.query(StudentSubmission).filter(StudentSubmission.id == submission_id).first()
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Submission with ID {submission_id} not found",
        )

    _check_submission_ownership(submission, current_teacher)

    eval_res = (
        db.query(EvaluationResult)
        .filter(EvaluationResult.submission_id == submission_id)
        .first()
    )
    if not eval_res:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Evaluation must be generated before updating marks",
        )

    # Apply per-question updates
    if payload.question_updates:
        for update_item in payload.question_updates:
            q_num = update_item.get("question_number")
            new_marks = update_item.get("teacher_marks")
            reason = update_item.get("reason", "Teacher mark adjustment")

            if q_num is None or new_marks is None:
                continue

            q_record = (
                db.query(QuestionEvaluation)
                .filter(
                    QuestionEvaluation.submission_id == submission_id,
                    QuestionEvaluation.question_number == int(q_num),
                )
                .first()
            )
            if q_record:
                old_val = str(q_record.teacher_marks)
                new_val = str(float(new_marks))

                if old_val != new_val:
                    q_record.teacher_marks = float(new_marks)
                    correction = TeacherCorrection(
                        evaluation_id=eval_res.id,
                        teacher_id=current_teacher.id,
                        field_changed=f"q{q_record.question_number}_marks",
                        old_value=old_val,
                        new_value=new_val,
                        reason=reason,
                    )
                    db.add(correction)

    # Recalculate or override final total
    if payload.final_total is not None:
        old_total = str(eval_res.final_total_marks)
        new_total = str(float(payload.final_total))
        if old_total != new_total:
            eval_res.final_total_marks = float(payload.final_total)
            correction = TeacherCorrection(
                evaluation_id=eval_res.id,
                teacher_id=current_teacher.id,
                field_changed="final_total_marks",
                old_value=old_total,
                new_value=new_total,
                reason="Manual override of final total",
            )
            db.add(correction)
    else:
        # Sum current question teacher_marks
        q_records = (
            db.query(QuestionEvaluation)
            .filter(QuestionEvaluation.submission_id == submission_id)
            .all()
        )
        if q_records:
            recomputed = round(sum(float(q.teacher_marks or 0.0) for q in q_records), 1)
            eval_res.final_total_marks = recomputed

    if payload.teacher_notes is not None:
        eval_res.teacher_notes = payload.teacher_notes

    eval_res.status = EvaluationStatus.reviewed
    submission.status = SubmissionStatus.reviewed
    db.commit()

    return _build_full_evaluation_response(submission, db)


@router.put("/{submission_id}/approve", response_model=FullEvaluationResponse)
def approve_evaluation(
    submission_id: int,
    payload: Optional[ApproveRequest] = None,
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """Approve evaluation result, set approved_at timestamp, and transition submission status to 'approved'."""
    submission = db.query(StudentSubmission).filter(StudentSubmission.id == submission_id).first()
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Submission with ID {submission_id} not found",
        )

    _check_submission_ownership(submission, current_teacher)

    eval_res = (
        db.query(EvaluationResult)
        .filter(EvaluationResult.submission_id == submission_id)
        .first()
    )
    if not eval_res:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Evaluation must be executed before approval",
        )

    eval_res.status = EvaluationStatus.approved
    eval_res.approved_at = datetime.now(timezone.utc)

    if payload and payload.teacher_notes is not None:
        eval_res.teacher_notes = payload.teacher_notes

    submission.status = SubmissionStatus.approved
    db.commit()

    return _build_full_evaluation_response(submission, db)


@router.post("/{submission_id}/reevaluate", response_model=FullEvaluationResponse)
def reevaluate_submission(
    submission_id: int,
    current_teacher: User = Depends(get_current_teacher),
    db: Session = Depends(get_db),
):
    """
    Reset evaluation status to pending, delete existing QuestionEvaluation records,
    and trigger re-evaluation using preserved question configs.
    """
    submission = db.query(StudentSubmission).filter(StudentSubmission.id == submission_id).first()
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Submission with ID {submission_id} not found",
        )

    _check_submission_ownership(submission, current_teacher)

    existing_qes = (
        db.query(QuestionEvaluation)
        .filter(QuestionEvaluation.submission_id == submission_id)
        .order_by(QuestionEvaluation.question_number)
        .all()
    )

    if not existing_qes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No previous question evaluations found to re-evaluate",
        )

    # Reconstruct configs from existing records
    question_configs = [
        QuestionConfig(
            question_number=q.question_number,
            question_label=q.question_label or f"Q{q.question_number}",
            max_marks=q.max_marks or 0.0,
            text_weight=q.text_weight if q.text_weight is not None else 0.5,
            diagram_weight=q.diagram_weight if q.diagram_weight is not None else 0.5,
            question_type="both",
            reference_answer_text=q.reference_answer_text or "",
            student_diagram_path=q.student_diagram_path,
            reference_diagram_path=q.reference_diagram_path,
        )
        for q in existing_qes
    ]

    # Reset statuses
    submission.status = SubmissionStatus.pending
    eval_res = (
        db.query(EvaluationResult)
        .filter(EvaluationResult.submission_id == submission_id)
        .first()
    )
    if eval_res:
        eval_res.status = EvaluationStatus.pending

    db.commit()

    # Re-evaluate with reconstructed configs
    return evaluate_submission(
        submission_id=submission_id,
        payload=EvaluationRequest(questions=question_configs),
        current_teacher=current_teacher,
        db=db,
    )

