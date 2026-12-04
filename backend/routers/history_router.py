"""Evaluation history router for AutoEval application.

Provides paginated historical evaluation records, CSV exports,
detailed single-record views, delete operations, folder assignments,
and strict account-level isolation for all users (teachers and administrators).
"""

import csv
from datetime import datetime
import io
import json
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict
from sqlalchemy import asc, desc
from sqlalchemy.orm import Session, joinedload, selectinload

from database import get_db
from models import (
    EvaluationResult,
    Examination,
    Folder,
    FolderEvaluation,
    OcrResult,
    QuestionEvaluation,
    SharedEvaluation,
    StudentSubmission,
    TeacherCorrection,
    User,
    UserRole,
)
from auth import get_current_user

router = APIRouter(prefix="/history", tags=["History"])


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class HistoryItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    submission_id: int
    usn: str
    exam_id: int
    exam_name: str
    subject: Optional[str] = None
    semester: Optional[str] = None
    folder_id: Optional[int] = None
    folder_name: Optional[str] = None
    folder_names: Optional[List[str]] = None
    attempt_number: int
    date: Optional[datetime] = None
    max_marks: Optional[float] = None
    ai_score: Optional[float] = None
    final_marks: Optional[float] = None
    percentage: Optional[float] = None
    status: str
    answer_sheet_link: str


class PaginatedHistoryResponse(BaseModel):
    total: int
    page: int
    page_size: int
    items: List[HistoryItem]


class QuestionBreakdownItem(BaseModel):
    question_number: int
    question_label: Optional[str] = None
    max_marks: float
    awarded_marks: float
    text_similarity: Optional[float] = None
    diagram_similarity: Optional[float] = None
    ai_feedback: Optional[str] = None


class DetailedHistoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    submission_id: int
    usn: str
    exam_id: int
    exam_name: str
    subject: str
    semester: Optional[str] = None
    folder_id: Optional[int] = None
    folder_name: Optional[str] = None
    folder_names: Optional[List[str]] = None
    attempt_number: int
    date: Optional[datetime] = None
    max_marks: Optional[float] = None
    ai_score: Optional[float] = None
    final_marks: Optional[float] = None
    percentage: Optional[float] = None
    status: str
    answer_sheet_link: str
    ai_feedback_summary: Optional[str] = None
    improvement_suggestions: Optional[str] = None
    ai_feedback_bullets: Optional[List[str]] = None
    teacher_notes: Optional[str] = None
    approved_at: Optional[datetime] = None
    questions: Optional[List[QuestionBreakdownItem]] = None


class UpdateFolderPayload(BaseModel):
    folder_id: Optional[int] = None


# ---------------------------------------------------------------------------
# Helper functions
# ---------------------------------------------------------------------------

def _to_history_item(submission: StudentSubmission) -> HistoryItem:
    """Format StudentSubmission and its EvaluationResult into a HistoryItem."""
    eval_res = submission.evaluation_result
    status_str = submission.status.value if hasattr(submission.status, "value") else str(submission.status)
    exam_name = submission.examination.name if submission.examination else "Evaluation"
    max_m = eval_res.max_marks if eval_res and eval_res.max_marks is not None else (
        submission.examination.max_marks if submission.examination else None
    )

    folder_names = [fa.folder.name for fa in (submission.folder_associations or []) if fa.folder]
    if not folder_names and submission.folder:
        folder_names = [submission.folder.name]
    folder_name = ", ".join(folder_names) if folder_names else None

    pct = None
    if eval_res:
        if getattr(eval_res, "percentage", None) is not None:
            pct = eval_res.percentage
        elif max_m and max_m > 0:
            eff = eval_res.final_total_marks if eval_res.final_total_marks is not None else eval_res.ai_total_marks
            if eff is not None:
                pct = round((eff / max_m) * 100.0, 1)

    return HistoryItem(
        id=submission.id,
        submission_id=submission.id,
        usn=submission.usn,
        exam_id=submission.exam_id,
        exam_name=exam_name,
        subject=submission.examination.subject if submission.examination else None,
        semester=submission.examination.semester if submission.examination else None,
        folder_id=submission.folder_id,
        folder_name=folder_name,
        folder_names=folder_names,
        attempt_number=submission.attempt_number or 1,
        date=submission.created_at,
        max_marks=max_m,
        ai_score=eval_res.ai_total_marks if eval_res else None,
        final_marks=eval_res.final_total_marks if eval_res else None,
        percentage=pct,
        status=status_str,
        answer_sheet_link=submission.answer_sheet_path,
    )


def _build_history_query(
    db: Session,
    current_user: User,
    usn: Optional[str] = None,
    subject: Optional[str] = None,
    semester: Optional[str] = None,
    folder_id: Optional[int] = None,
    exam_id: Optional[int] = None,
    submission_status: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
):
    """
    Build filtered query for submissions.
    Strict account-level isolation: every user (including admin) sees ONLY their own examinations!
    """
    query = db.query(StudentSubmission).join(
        Examination, StudentSubmission.exam_id == Examination.id
    ).filter(
        Examination.teacher_id == current_user.id
    )

    if usn and usn.strip():
        query = query.filter(StudentSubmission.usn.ilike(f"%{usn.strip()}%"))

    if subject and subject.strip():
        query = query.filter(Examination.subject.ilike(f"%{subject.strip()}%"))

    if semester and semester.strip():
        query = query.filter(Examination.semester == semester.strip())

    if folder_id is not None:
        if folder_id == 0 or folder_id == -1:
            # Unfiled submissions: not in folder_evaluations
            query = query.outerjoin(
                FolderEvaluation, FolderEvaluation.submission_id == StudentSubmission.id
            ).filter(FolderEvaluation.id.is_(None))
        else:
            query = query.join(
                FolderEvaluation, FolderEvaluation.submission_id == StudentSubmission.id
            ).filter(FolderEvaluation.folder_id == folder_id)

    if exam_id:
        query = query.filter(StudentSubmission.exam_id == exam_id)

    if submission_status and submission_status.strip():
        query = query.filter(StudentSubmission.status == submission_status.strip())

    if date_from:
        try:
            dt_from = datetime.fromisoformat(date_from)
            query = query.filter(StudentSubmission.created_at >= dt_from)
        except ValueError:
            pass

    if date_to:
        try:
            dt_to = datetime.fromisoformat(date_to)
            query = query.filter(StudentSubmission.created_at <= dt_to)
        except ValueError:
            pass

    return query


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("", response_model=PaginatedHistoryResponse)
def get_history(
    usn: Optional[str] = Query(None, description="Filter by USN"),
    subject: Optional[str] = Query(None, description="Filter by subject"),
    semester: Optional[str] = Query(None, description="Filter by semester"),
    folder_id: Optional[int] = Query(None, description="Filter by folder ID (0 for unfiled)"),
    exam_id: Optional[int] = Query(None, description="Filter by Examination ID"),
    submission_status: Optional[str] = Query(None, alias="status", description="Filter by submission status"),
    date_from: Optional[str] = Query(None, description="Filter start date (ISO format)"),
    date_to: Optional[str] = Query(None, description="Filter end date (ISO format)"),
    sort_by: Optional[str] = Query("created_at", description="Sort field: created_at, usn, status, etc."),
    order: Optional[str] = Query("desc", description="Sort direction: asc or desc"),
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(50, ge=1, le=100, description="Items per page"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Retrieve paginated evaluation history records for the authenticated account.
    Strict account-level isolation applied.
    """
    query = _build_history_query(
        db=db,
        current_user=current_user,
        usn=usn,
        subject=subject,
        semester=semester,
        folder_id=folder_id,
        exam_id=exam_id,
        submission_status=submission_status,
        date_from=date_from,
        date_to=date_to,
    )

    total = query.count()

    # Determine sort attribute
    sort_map = {
        "created_at": StudentSubmission.created_at,
        "date": StudentSubmission.created_at,
        "usn": StudentSubmission.usn,
        "status": StudentSubmission.status,
        "id": StudentSubmission.id,
        "attempt_number": StudentSubmission.attempt_number,
    }
    sort_attr = sort_map.get(sort_by, StudentSubmission.created_at)

    if (order or "desc").lower() == "asc":
        query = query.order_by(asc(sort_attr))
    else:
        query = query.order_by(desc(sort_attr))

    offset = (page - 1) * page_size
    records = (
        query.options(
            joinedload(StudentSubmission.evaluation_result),
            joinedload(StudentSubmission.examination),
            joinedload(StudentSubmission.folder),
            selectinload(StudentSubmission.folder_associations).joinedload(FolderEvaluation.folder),
        )
        .offset(offset)
        .limit(page_size)
        .all()
    )

    items = [_to_history_item(sub) for sub in records]

    return PaginatedHistoryResponse(
        total=total,
        page=page,
        page_size=page_size,
        items=items,
    )


@router.get("/export/csv")
def export_history_csv(
    usn: Optional[str] = Query(None),
    subject: Optional[str] = Query(None),
    semester: Optional[str] = Query(None),
    folder_id: Optional[int] = Query(None),
    exam_id: Optional[int] = Query(None),
    submission_status: Optional[str] = Query(None, alias="status"),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    sort_by: Optional[str] = Query("created_at"),
    order: Optional[str] = Query("desc"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Export filtered evaluation history as a downloadable CSV file."""
    query = _build_history_query(
        db=db,
        current_user=current_user,
        usn=usn,
        subject=subject,
        semester=semester,
        folder_id=folder_id,
        exam_id=exam_id,
        submission_status=submission_status,
        date_from=date_from,
        date_to=date_to,
    )

    submissions = query.order_by(desc(StudentSubmission.created_at)).all()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Submission ID",
        "USN",
        "Subject",
        "Semester",
        "Folder",
        "Date",
        "Max Marks",
        "AI Score",
        "Final Marks",
        "Status",
    ])

    for sub in submissions:
        eval_res = sub.evaluation_result
        status_str = sub.status.value if hasattr(sub.status, "value") else str(sub.status)
        subj = sub.examination.subject if sub.examination else ""
        sem = sub.examination.semester if sub.examination else ""
        fold = sub.folder.name if sub.folder else "Unfiled"
        date_str = sub.created_at.strftime("%Y-%m-%d %H:%M:%S") if sub.created_at else ""
        max_m = eval_res.max_marks if eval_res and eval_res.max_marks is not None else (
            sub.examination.max_marks if sub.examination else ""
        )
        ai_score = eval_res.ai_total_marks if eval_res and eval_res.ai_total_marks is not None else ""
        final_marks = eval_res.final_total_marks if eval_res and eval_res.final_total_marks is not None else ""

        writer.writerow([
            sub.id,
            sub.usn,
            subj,
            sem,
            fold,
            date_str,
            max_m,
            ai_score,
            final_marks,
            status_str,
        ])

    csv_data = output.getvalue()
    output.close()

    return StreamingResponse(
        io.StringIO(csv_data),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="evaluation_history.csv"'},
    )


@router.get("/{submission_id}", response_model=DetailedHistoryResponse)
def get_submission_detail(
    submission_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieve full evaluation and question breakdown details for a single submission."""
    submission = (
        db.query(StudentSubmission)
        .join(Examination, StudentSubmission.exam_id == Examination.id)
        .filter(
            StudentSubmission.id == submission_id,
            Examination.teacher_id == current_user.id,
        )
        .first()
    )
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Evaluation record not found or access denied.",
        )

    eval_res = submission.evaluation_result
    status_str = submission.status.value if hasattr(submission.status, "value") else str(submission.status)
    exam = submission.examination

    max_m = eval_res.max_marks if eval_res and eval_res.max_marks is not None else (
        exam.max_marks if exam else None
    )

    # Questions breakdown
    q_models = (
        db.query(QuestionEvaluation)
        .filter(QuestionEvaluation.submission_id == submission.id)
        .order_by(QuestionEvaluation.question_number.asc())
        .all()
    )
    questions = [
        QuestionBreakdownItem(
            question_number=q.question_number,
            question_label=q.question_label,
            max_marks=q.max_marks or 0.0,
            awarded_marks=q.ai_suggested_marks or 0.0,
            text_similarity=q.text_similarity,
            diagram_similarity=q.diagram_similarity,
            ai_feedback=q.ai_feedback,
        )
        for q in q_models
    ]

    # AI feedback bullets from improvement_suggestions JSON or raw text
    bullets = []
    if eval_res and eval_res.improvement_suggestions:
        try:
            parsed = json.loads(eval_res.improvement_suggestions)
            if isinstance(parsed, list):
                bullets = [str(x) for x in parsed]
            else:
                bullets = [str(parsed)]
        except Exception:
            bullets = [s.strip("- *") for s in eval_res.improvement_suggestions.split("\n") if s.strip()]

    # Folder names
    folder_names = [fa.folder.name for fa in (submission.folder_associations or []) if fa.folder]
    if not folder_names and submission.folder:
        folder_names = [submission.folder.name]
    folder_name = ", ".join(folder_names) if folder_names else None

    pct = None
    if eval_res:
        if getattr(eval_res, "percentage", None) is not None:
            pct = eval_res.percentage
        elif max_m and max_m > 0:
            eff = eval_res.final_total_marks if eval_res.final_total_marks is not None else eval_res.ai_total_marks
            if eff is not None:
                pct = round((eff / max_m) * 100.0, 1)

    return DetailedHistoryResponse(
        submission_id=submission.id,
        usn=submission.usn,
        exam_id=submission.exam_id,
        exam_name=exam.name if exam else "Evaluation",
        subject=exam.subject if exam else "",
        semester=exam.semester if exam else "",
        folder_id=submission.folder_id,
        folder_name=folder_name,
        folder_names=folder_names,
        attempt_number=submission.attempt_number or 1,
        date=submission.created_at,
        max_marks=max_m,
        ai_score=eval_res.ai_total_marks if eval_res else None,
        final_marks=eval_res.final_total_marks if eval_res else None,
        percentage=pct,
        status=status_str,
        answer_sheet_link=submission.answer_sheet_path,
        ai_feedback_summary=eval_res.ai_feedback_summary if eval_res else None,
        improvement_suggestions=eval_res.improvement_suggestions if eval_res else None,
        ai_feedback_bullets=bullets,
        teacher_notes=eval_res.teacher_notes if eval_res else None,
        approved_at=eval_res.approved_at if eval_res else None,
        questions=questions,
    )


@router.put("/{submission_id}/folder")
def update_submission_folder(
    submission_id: int,
    payload: UpdateFolderPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Assign an evaluation to a folder or unfile it (folder_id=None)."""
    submission = (
        db.query(StudentSubmission)
        .join(Examination, StudentSubmission.exam_id == Examination.id)
        .filter(
            StudentSubmission.id == submission_id,
            Examination.teacher_id == current_user.id,
        )
        .first()
    )
    if not submission:
        raise HTTPException(status_code=404, detail="Evaluation record not found or access denied.")

    if payload.folder_id:
        folder = (
            db.query(Folder)
            .filter(Folder.id == payload.folder_id, Folder.user_id == current_user.id)
            .first()
        )
        if not folder:
            raise HTTPException(status_code=404, detail="Target folder not found or access denied.")
        submission.folder_id = folder.id
    else:
        submission.folder_id = None

    db.commit()
    return {
        "success": True,
        "submission_id": submission.id,
        "folder_id": submission.folder_id,
        "folder_name": submission.folder.name if submission.folder else None,
    }


@router.delete("/{submission_id}")
def delete_submission(
    submission_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete an individual evaluated paper and all associated assessment records according to existing database relationships."""
    query = (
        db.query(StudentSubmission)
        .join(Examination, StudentSubmission.exam_id == Examination.id)
        .filter(StudentSubmission.id == submission_id)
    )
    if current_user.role != UserRole.admin:
        query = query.filter(Examination.teacher_id == current_user.id)

    submission = query.first()
    if not submission:
        raise HTTPException(status_code=404, detail="Evaluation record not found or access denied.")

    usn_str = submission.usn

    # 1. Delete associated share tokens / shared evaluations
    db.query(SharedEvaluation).filter(SharedEvaluation.submission_id == submission.id).delete(synchronize_session=False)

    # 2. Delete associated folder associations
    db.query(FolderEvaluation).filter(FolderEvaluation.submission_id == submission.id).delete(synchronize_session=False)

    # 3. Delete teacher corrections associated with evaluation results of this submission
    eval_res_ids = [er[0] for er in db.query(EvaluationResult.id).filter(EvaluationResult.submission_id == submission.id).all()]
    if eval_res_ids:
        db.query(TeacherCorrection).filter(TeacherCorrection.evaluation_id.in_(eval_res_ids)).delete(synchronize_session=False)

    # 4. Delete evaluation results, question evaluations, and OCR records
    db.query(EvaluationResult).filter(EvaluationResult.submission_id == submission.id).delete(synchronize_session=False)
    db.query(QuestionEvaluation).filter(QuestionEvaluation.submission_id == submission.id).delete(synchronize_session=False)
    db.query(OcrResult).filter(OcrResult.submission_id == submission.id).delete(synchronize_session=False)

    # 5. Delete submission record
    db.delete(submission)
    db.commit()

    return {
        "success": True,
        "message": f"Evaluation for USN {usn_str} permanently deleted successfully.",
        "deleted_id": submission_id,
    }
