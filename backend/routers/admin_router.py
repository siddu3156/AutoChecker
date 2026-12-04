"""Administrator router for AutoEval application.

Provides system-wide administration endpoints for teacher management,
platform-level metrics and statistics, and security audit log browsing.
All endpoints require administrator credentials.
"""

from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func
from sqlalchemy.orm import Session

from database import get_db
from models import (
    AuditLog,
    EvaluationResult,
    EvaluationStatus,
    Examination,
    StudentSubmission,
    SubmissionStatus,
    User,
    UserRole,
)
from auth import get_current_admin

router = APIRouter(prefix="/admin", tags=["Admin"])


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class TeacherSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    is_active: bool
    created_at: Optional[datetime] = None
    exam_count: int
    submission_count: int


class TeacherStatusResponse(BaseModel):
    message: str
    user_id: int
    is_active: bool


class AdminStatsResponse(BaseModel):
    total_teachers: int
    total_exams: int
    total_submissions: int
    pending_reviews: int
    approved_results: int


class AuditLogItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: Optional[int] = None
    user_email: Optional[str] = None
    action: str
    target_table: Optional[str] = None
    target_id: Optional[int] = None
    details: Optional[Dict[str, Any]] = None
    ip_address: Optional[str] = None
    timestamp: Optional[datetime] = None


class PaginatedAuditLogsResponse(BaseModel):
    total: int
    page: int
    page_size: int
    items: List[AuditLogItem]


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("/teachers", response_model=List[TeacherSummary])
def list_teachers(
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """List all teacher accounts along with their total exam count and submission count."""
    teachers = (
        db.query(User)
        .filter(User.role == UserRole.teacher)
        .order_by(User.created_at.desc())
        .all()
    )

    result = []
    for t in teachers:
        exam_count = (
            db.query(func.count(Examination.id))
            .filter(Examination.teacher_id == t.id)
            .scalar()
            or 0
        )
        submission_count = (
            db.query(func.count(StudentSubmission.id))
            .join(Examination, StudentSubmission.exam_id == Examination.id)
            .filter(Examination.teacher_id == t.id)
            .scalar()
            or 0
        )
        result.append(
            TeacherSummary(
                id=t.id,
                email=t.email,
                is_active=t.is_active if t.is_active is not None else True,
                created_at=t.created_at,
                exam_count=exam_count,
                submission_count=submission_count,
            )
        )

    return result


@router.post("/teachers/{user_id}/deactivate", response_model=TeacherStatusResponse)
def deactivate_teacher(
    user_id: int,
    request: Request,
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """Deactivate a teacher account and write an audit log entry."""
    teacher = (
        db.query(User)
        .filter(User.id == user_id, User.role == UserRole.teacher)
        .first()
    )
    if not teacher:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Teacher account with user ID {user_id} not found",
        )

    teacher.is_active = False

    audit_entry = AuditLog(
        user_id=current_admin.id,
        action="teacher_deactivated",
        target_table="users",
        target_id=teacher.id,
        details={"teacher_email": teacher.email, "deactivated_by": current_admin.email},
        ip_address=request.client.host if request.client else None,
    )
    db.add(audit_entry)
    db.commit()

    return TeacherStatusResponse(
        message="Teacher deactivated successfully",
        user_id=teacher.id,
        is_active=False,
    )


@router.post("/teachers/{user_id}/activate", response_model=TeacherStatusResponse)
def activate_teacher(
    user_id: int,
    request: Request,
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """Activate a teacher account and write an audit log entry."""
    teacher = (
        db.query(User)
        .filter(User.id == user_id, User.role == UserRole.teacher)
        .first()
    )
    if not teacher:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Teacher account with user ID {user_id} not found",
        )

    teacher.is_active = True

    audit_entry = AuditLog(
        user_id=current_admin.id,
        action="teacher_activated",
        target_table="users",
        target_id=teacher.id,
        details={"teacher_email": teacher.email, "activated_by": current_admin.email},
        ip_address=request.client.host if request.client else None,
    )
    db.add(audit_entry)
    db.commit()

    return TeacherStatusResponse(
        message="Teacher activated successfully",
        user_id=teacher.id,
        is_active=True,
    )


@router.get("/stats", response_model=AdminStatsResponse)
def get_system_stats(
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """Retrieve system-wide aggregated counts and metrics."""
    total_teachers = (
        db.query(func.count(User.id))
        .filter(User.role == UserRole.teacher)
        .scalar()
        or 0
    )

    total_exams = (
        db.query(func.count(Examination.id))
        .scalar()
        or 0
    )

    total_submissions = (
        db.query(func.count(StudentSubmission.id))
        .scalar()
        or 0
    )

    # Pending reviews: submissions not yet approved, or evaluations pending review
    pending_submissions = (
        db.query(func.count(StudentSubmission.id))
        .filter(StudentSubmission.status != SubmissionStatus.approved)
        .scalar()
        or 0
    )

    # Approved results: evaluation results marked as approved
    approved_results = (
        db.query(func.count(EvaluationResult.id))
        .filter(EvaluationResult.status == EvaluationStatus.approved)
        .scalar()
        or 0
    )

    return AdminStatsResponse(
        total_teachers=total_teachers,
        total_exams=total_exams,
        total_submissions=total_submissions,
        pending_reviews=pending_submissions,
        approved_results=approved_results,
    )


@router.get("/audit-logs", response_model=PaginatedAuditLogsResponse)
def list_audit_logs(
    action: Optional[str] = Query(None, description="Filter by audit action"),
    user_id: Optional[int] = Query(None, description="Filter by user ID"),
    date_from: Optional[str] = Query(None, description="Filter from timestamp (ISO format)"),
    date_to: Optional[str] = Query(None, description="Filter to timestamp (ISO format)"),
    page: int = Query(1, ge=1, description="Page number"),
    page_size: int = Query(20, ge=1, le=100, description="Items per page"),
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """Retrieve paginated security and system audit logs with optional filtering."""
    query = db.query(AuditLog)

    if action:
        query = query.filter(AuditLog.action.ilike(f"%{action.strip()}%"))

    if user_id:
        query = query.filter(AuditLog.user_id == user_id)

    if date_from:
        try:
            dt_from = datetime.fromisoformat(date_from)
            query = query.filter(AuditLog.timestamp >= dt_from)
        except ValueError:
            pass

    if date_to:
        try:
            dt_to = datetime.fromisoformat(date_to)
            query = query.filter(AuditLog.timestamp <= dt_to)
        except ValueError:
            pass

    total = query.count()
    offset = (page - 1) * page_size
    logs = (
        query.order_by(AuditLog.timestamp.desc())
        .offset(offset)
        .limit(page_size)
        .all()
    )

    items = []
    for l in logs:
        user_email = l.user.email if l.user else None
        items.append(
            AuditLogItem(
                id=l.id,
                user_id=l.user_id,
                user_email=user_email,
                action=l.action,
                target_table=l.target_table,
                target_id=l.target_id,
                details=l.details if isinstance(l.details, dict) else None,
                ip_address=l.ip_address,
                timestamp=l.timestamp,
            )
        )

    return PaginatedAuditLogsResponse(
        total=total,
        page=page,
        page_size=page_size,
        items=items,
    )
