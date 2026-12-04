"""Result Sharing router for AutoEval application.

Allows administrators/teachers to securely share evaluated answer sheets via
cryptographically random, SHA-256 hashed, expiring, per-recipient revocable tokens,
dispatch real email invitations, inspect sharing history, resend/revoke links, and
let recipients view evaluation results, feedback, diagrams, and download the original
uploaded answer sheet without exposing internal DB IDs or private file paths.
"""

from datetime import datetime, timedelta, timezone
import base64
import hashlib
import mimetypes
import os
import re
import secrets
from typing import Any, Dict, List, Optional

from cryptography.fernet import Fernet, InvalidToken
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel
from sqlalchemy import desc, or_
from sqlalchemy.orm import Session, joinedload

from auth import get_current_user
from database import get_db
from models import (
    Examination,
    QuestionEvaluation,
    SharedEvaluation,
    StudentSubmission,
    User,
)
from services.email_service import EmailDeliveryError, send_shared_evaluation_email

router = APIRouter(tags=["Result Sharing"])

_BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
_EMAIL_REGEX = re.compile(r"^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$")


# ---------------------------------------------------------------------------
# Internal Helpers
# ---------------------------------------------------------------------------

def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _get_fernet() -> Fernet:
    secret = os.getenv("JWT_SECRET", "change_me_in_production")
    key = base64.urlsafe_b64encode(hashlib.sha256(secret.encode("utf-8")).digest())
    return Fernet(key)


def _encrypt_token(raw_token: str) -> str:
    return _get_fernet().encrypt(raw_token.encode("utf-8")).decode("utf-8")


def _decrypt_token(ciphertext: Optional[str]) -> Optional[str]:
    if not ciphertext:
        return None
    try:
        return _get_fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except InvalidToken:
        return None


def _to_naive_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def _resolve_upload_file(path_str: Optional[str]) -> Optional[str]:
    """Safely resolve a stored upload path relative to backend root or current directory."""
    if not path_str:
        return None
    normalized = path_str.replace("\\", os.sep).replace("/", os.sep)
    candidates = [
        normalized,
        os.path.join(_BACKEND_DIR, normalized),
    ]
    for candidate in candidates:
        abs_candidate = os.path.abspath(candidate)
        if os.path.isfile(abs_candidate):
            return abs_candidate
    return None


def _compute_link_status(share: SharedEvaluation) -> str:
    if share.is_revoked:
        return "Revoked"
    exp = _to_naive_utc(share.expires_at)
    if exp and exp < datetime.utcnow():
        return "Expired"
    return "Active"


def _compute_marks_info(submission: StudentSubmission) -> Dict[str, Any]:
    eval_res = submission.evaluation_result
    exam = submission.examination
    sub_status = submission.status.value if hasattr(submission.status, "value") else str(submission.status)
    is_approved = sub_status.lower() == "approved"

    max_m = (
        eval_res.max_marks
        if eval_res and eval_res.max_marks is not None
        else (exam.max_marks if exam else 50.0)
    )
    ai_m = eval_res.ai_total_marks if eval_res else None
    final_m = eval_res.final_total_marks if eval_res else None

    if is_approved and final_m is not None:
        display_marks = final_m
        marks_type = "Approved Final Marks"
    else:
        display_marks = ai_m if ai_m is not None else final_m
        marks_type = "AI-Suggested Marks"

    pct = None
    if display_marks is not None and max_m and max_m > 0:
        pct = round((display_marks / max_m) * 100.0, 1)
    elif eval_res and getattr(eval_res, "percentage", None) is not None:
        pct = eval_res.percentage

    return {
        "evaluation_status": sub_status.lower(),
        "is_approved": is_approved,
        "marks_type": marks_type,
        "display_marks": display_marks,
        "ai_marks": ai_m,
        "final_marks": final_m,
        "max_marks": max_m,
        "percentage": pct,
    }


def _get_owned_submission(db: Session, submission_id: int, current_user: User) -> StudentSubmission:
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
    return submission


def _to_history_item(share: SharedEvaluation) -> "ShareHistoryItem":
    sub = share.submission
    exam = sub.examination if sub else None
    marks_info = _compute_marks_info(sub) if sub else {}
    return ShareHistoryItem(
        share_id=share.id,
        submission_id=share.submission_id,
        usn=sub.usn if sub else "—",
        subject=exam.subject if exam else "—",
        semester=exam.semester if exam else None,
        recipient_email=share.recipient_email or "—",
        shared_at=share.shared_at,
        last_sent_at=share.last_sent_at,
        viewed_at=share.viewed_at,
        expires_at=share.expires_at,
        revoked_at=share.revoked_at,
        is_revoked=bool(share.is_revoked),
        link_status=_compute_link_status(share),
        email_delivery_status=share.email_delivery_status or "pending",
        email_error=share.email_error,
        marks_type=marks_info.get("marks_type", "AI-Suggested Marks"),
    )


def _validate_share_token(raw_token: str, db: Session) -> SharedEvaluation:
    """Validate incoming public sharing token by SHA-256 hash, revocation, and expiry."""
    if not raw_token or len(raw_token) < 16:
        raise HTTPException(status_code=404, detail="Evaluation result not found or invalid sharing link.")

    token_hash = _hash_token(raw_token)
    share = (
        db.query(SharedEvaluation)
        .filter(
            or_(
                SharedEvaluation.token_hash == token_hash,
                SharedEvaluation.share_token == token_hash,
            )
        )
        .first()
    )
    if not share:
        raise HTTPException(status_code=404, detail="Evaluation result not found or invalid sharing link.")

    if share.is_revoked:
        raise HTTPException(
            status_code=403,
            detail="This shared evaluation link has been revoked by the administrator.",
        )

    exp = _to_naive_utc(share.expires_at)
    if exp and exp < datetime.utcnow():
        raise HTTPException(
            status_code=403,
            detail="This shared evaluation link has expired.",
        )

    return share


def _build_share_urls(request: Request, raw_token: str, include_sheet: bool, has_sheet: bool) -> Dict[str, Optional[str]]:
    frontend_origin = (os.getenv("FRONTEND_ORIGIN") or "http://localhost:5173").rstrip("/")
    backend_origin = str(request.base_url).rstrip("/")
    view_url = f"{frontend_origin}/shared/results/{raw_token}"
    download_url = (
        f"{backend_origin}/shared/results/{raw_token}/answer-sheet"
        if (include_sheet and has_sheet)
        else None
    )
    return {
        "view_url": view_url,
        "download_url": download_url,
        "relative_share_url": f"/shared/results/{raw_token}",
    }


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class ShareOptions(BaseModel):
    include_complete: bool = True
    include_marks: bool = True
    include_remarks: bool = True
    include_ai_feedback: bool = True
    include_answer_sheet: bool = True


class ShareRequest(BaseModel):
    recipient_email: str
    share_options: Optional[ShareOptions] = None
    expires_in_days: int = 30


class ShareHistoryItem(BaseModel):
    share_id: int
    submission_id: int
    usn: str
    subject: str
    semester: Optional[str] = None
    recipient_email: str
    shared_at: Optional[datetime] = None
    last_sent_at: Optional[datetime] = None
    viewed_at: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    revoked_at: Optional[datetime] = None
    is_revoked: bool = False
    link_status: str  # "Active", "Expired", "Revoked"
    email_delivery_status: str  # "sent", "failed", "pending"
    email_error: Optional[str] = None
    marks_type: str


class ShareActionResponse(BaseModel):
    success: bool
    share_id: int
    status: str  # "Active", "Expired", "Revoked"
    email_delivery_status: str
    email_error: Optional[str] = None
    recipient_email: str
    shared_at: Optional[datetime] = None
    last_sent_at: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    share_url: str
    is_revoked: bool = False
    share_options: Optional[Dict[str, Any]] = None
    message: str


class ShareStatusResponse(BaseModel):
    status: str  # "Not Shared", "Active", "Viewed by Recipient", "Expired", "Revoked"
    recipient_email: Optional[str] = None
    shared_at: Optional[datetime] = None
    viewed_at: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    is_revoked: bool = False
    email_delivery_status: Optional[str] = None
    share_options: Optional[Dict[str, Any]] = None
    shares: List[ShareHistoryItem] = []


class SharedQuestionItem(BaseModel):
    question_number: int
    question_label: Optional[str] = None
    max_marks: float
    awarded_marks: float
    text_similarity: Optional[float] = None
    diagram_similarity: Optional[float] = None
    ai_feedback: Optional[str] = None
    has_student_diagram: bool = False
    student_diagram_url: Optional[str] = None
    has_reference_diagram: bool = False
    reference_diagram_url: Optional[str] = None


class StudentSharedResultResponse(BaseModel):
    # Student & Exam Info (no internal DB IDs or private paths)
    usn: str
    student_name: Optional[str] = None
    subject: str
    semester: Optional[str] = None
    evaluation_date: Optional[datetime] = None
    evaluation_status: str
    marks_type: str

    # Marks & Results (only included if options allow)
    ai_suggested_marks: Optional[float] = None
    final_approved_marks: Optional[float] = None
    display_marks: Optional[float] = None
    total_max_marks: Optional[float] = None
    percentage: Optional[float] = None
    teacher_remarks: Optional[str] = None

    # AI Suggestions & Feedback
    ai_feedback_summary: Optional[str] = None
    ai_feedback_bullets: Optional[List[str]] = None
    improvement_suggestions: Optional[str] = None

    # Question Breakdown
    questions: Optional[List[SharedQuestionItem]] = None

    # Answer Sheet
    has_answer_sheet: bool = False
    answer_sheet_url: Optional[str] = None

    # Metadata
    shared_at: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    share_options: Optional[Dict[str, Any]] = None


# ---------------------------------------------------------------------------
# Administrator Sharing Endpoints
# ---------------------------------------------------------------------------

@router.post("/history/{submission_id}/share", response_model=ShareActionResponse)
def share_evaluation_result(
    submission_id: int,
    payload: ShareRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Create a cryptographically random per-recipient sharing token (stored ONLY as SHA-256 hash),
    save sharing metadata in the database, and dispatch an email invitation to the recipient.
    Allows sharing both evaluated (AI-suggested) and approved evaluations, clearly labelling marks type.
    Multiple recipients each retain their own independent access token.
    """
    submission = _get_owned_submission(db, submission_id, current_user)

    sub_status_val = (
        submission.status.value if hasattr(submission.status, "value") else str(submission.status)
    ).lower()
    if sub_status_val in ("pending", "ocr_done"):
        raise HTTPException(
            status_code=400,
            detail="Evaluation is still in progress. Please complete evaluation before sharing.",
        )

    recipient = (payload.recipient_email or "").strip().lower()
    if not _EMAIL_REGEX.match(recipient):
        raise HTTPException(
            status_code=400,
            detail="Please enter a valid recipient email address.",
        )

    opts_dict = (
        payload.share_options.model_dump()
        if payload.share_options
        else {
            "include_complete": True,
            "include_marks": True,
            "include_remarks": True,
            "include_ai_feedback": True,
            "include_answer_sheet": True,
        }
    )

    expires_at = datetime.utcnow() + timedelta(days=max(1, min(payload.expires_in_days, 365)))

    # Reuse existing active (unrevoked, unexpired) share for the exact same recipient & submission
    # so repeated clicks or re-shares don't create duplicate records, while distinct recipients
    # always get their own independent token.
    existing_shares = (
        db.query(SharedEvaluation)
        .filter(
            SharedEvaluation.submission_id == submission.id,
            SharedEvaluation.recipient_email == recipient,
            SharedEvaluation.is_revoked == False,
        )
        .order_by(desc(SharedEvaluation.id))
        .all()
    )
    active_existing = next((s for s in existing_shares if _compute_link_status(s) == "Active"), None)

    reused_token = _decrypt_token(active_existing.encrypted_token) if active_existing else None
    if active_existing and reused_token:
        raw_token = reused_token
        shared_rec = active_existing
        shared_rec.share_options = opts_dict
        shared_rec.expires_at = expires_at
        shared_rec.email_delivery_status = "pending"
        shared_rec.email_error = None
    else:
        raw_token = secrets.token_urlsafe(32)
        token_hash = _hash_token(raw_token)
        shared_rec = SharedEvaluation(
            submission_id=submission.id,
            teacher_id=current_user.id,
            share_token=token_hash,
            token_hash=token_hash,
            encrypted_token=_encrypt_token(raw_token),
            recipient_email=recipient,
            sharing_status="Shared",
            email_delivery_status="pending",
            share_options=opts_dict,
            shared_at=datetime.utcnow(),
            expires_at=expires_at,
            is_revoked=False,
        )
        db.add(shared_rec)

    db.commit()
    db.refresh(shared_rec)

    has_sheet = _resolve_upload_file(submission.answer_sheet_path) is not None
    include_marks = bool(opts_dict.get("include_marks", True))
    include_sheet = bool(opts_dict.get("include_answer_sheet", True))
    urls = _build_share_urls(request, raw_token, include_sheet, has_sheet)

    marks_info = _compute_marks_info(submission)
    exam = submission.examination

    try:
        send_shared_evaluation_email(
            recipient_email=recipient,
            usn=submission.usn,
            subject_name=exam.subject if exam else "Examination",
            semester=exam.semester if exam else None,
            marks_value=marks_info["display_marks"],
            max_marks=marks_info["max_marks"],
            marks_type_label=marks_info["marks_type"],
            view_url=urls["view_url"],
            download_url=urls["download_url"],
            expires_at=shared_rec.expires_at,
            include_marks=include_marks,
        )
    except EmailDeliveryError as mail_err:
        shared_rec.email_delivery_status = "failed"
        shared_rec.email_error = mail_err.detail
        db.commit()
        return JSONResponse(
            status_code=mail_err.status_code,
            content={
                "detail": f"Share saved (#{shared_rec.id}), email failed for {recipient}: {mail_err.detail}",
                "share_id": shared_rec.id,
                "email_delivery_status": "failed",
                "email_error": mail_err.detail,
            },
        )
    except Exception as exc:
        err_msg = f"Unexpected email error ({type(exc).__name__})."
        shared_rec.email_delivery_status = "failed"
        shared_rec.email_error = err_msg
        db.commit()
        return JSONResponse(
            status_code=status.HTTP_502_BAD_GATEWAY,
            content={
                "detail": f"Share saved (#{shared_rec.id}), email failed.",
                "share_id": shared_rec.id,
                "email_delivery_status": "failed",
                "email_error": err_msg,
            },
        )

    shared_rec.email_delivery_status = "sent"
    shared_rec.email_error = None
    shared_rec.last_sent_at = datetime.utcnow()
    db.commit()
    db.refresh(shared_rec)

    return ShareActionResponse(
        success=True,
        share_id=shared_rec.id,
        status="Active",
        email_delivery_status="sent",
        email_error=None,
        recipient_email=recipient,
        shared_at=shared_rec.shared_at,
        last_sent_at=shared_rec.last_sent_at,
        expires_at=shared_rec.expires_at,
        share_url=urls["relative_share_url"],
        is_revoked=False,
        share_options=shared_rec.share_options,
        message=f"Share record saved; invitation email accepted by SMTP provider for {recipient}.",
    )


@router.get("/shares/history", response_model=List[ShareHistoryItem])
def list_sharing_history(
    submission_id: Optional[int] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List all persisted sharing records for the current administrator/teacher."""
    query = (
        db.query(SharedEvaluation)
        .options(
            joinedload(SharedEvaluation.submission).joinedload(StudentSubmission.examination),
            joinedload(SharedEvaluation.submission).joinedload(StudentSubmission.evaluation_result),
        )
        .filter(SharedEvaluation.teacher_id == current_user.id)
    )
    if submission_id is not None:
        query = query.filter(SharedEvaluation.submission_id == submission_id)

    rows = query.order_by(desc(SharedEvaluation.shared_at), desc(SharedEvaluation.id)).all()
    return [_to_history_item(row) for row in rows]


@router.post("/shares/{share_id}/resend", response_model=ShareActionResponse)
def resend_share_invitation(
    share_id: int,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Rotate the recipient's access token cleanly (keeping only SHA-256 hash in DB)
    and resend the sharing invitation email.
    """
    shared_rec = (
        db.query(SharedEvaluation)
        .options(
            joinedload(SharedEvaluation.submission).joinedload(StudentSubmission.examination),
            joinedload(SharedEvaluation.submission).joinedload(StudentSubmission.evaluation_result),
        )
        .filter(
            SharedEvaluation.id == share_id,
            SharedEvaluation.teacher_id == current_user.id,
        )
        .first()
    )
    if not shared_rec:
        raise HTTPException(status_code=404, detail="Sharing record not found.")

    if shared_rec.is_revoked:
        raise HTTPException(
            status_code=400,
            detail="Cannot resend a revoked sharing link. Please create a new share invitation instead.",
        )

    link_st = _compute_link_status(shared_rec)
    if link_st == "Expired":
        raise HTTPException(
            status_code=400,
            detail="This sharing link has expired. Expired links cannot be reused; please create a new share.",
        )

    if not shared_rec.recipient_email or not _EMAIL_REGEX.match(shared_rec.recipient_email):
        raise HTTPException(
            status_code=400,
            detail="This share record has no valid recipient email address.",
        )

    submission = shared_rec.submission
    if not submission:
        raise HTTPException(status_code=404, detail="Associated evaluation submission no longer exists.")

    # Reuse the existing active sharing record and valid link (decrypt stored ciphertext).
    # Only generate a new token for legacy pre-upgrade rows that had no encrypted_token.
    raw_token = _decrypt_token(shared_rec.encrypted_token)
    if not raw_token:
        raw_token = secrets.token_urlsafe(32)
        token_hash = _hash_token(raw_token)
        shared_rec.token_hash = token_hash
        shared_rec.share_token = token_hash
        shared_rec.encrypted_token = _encrypt_token(raw_token)

    shared_rec.email_delivery_status = "pending"
    shared_rec.email_error = None
    db.commit()
    db.refresh(shared_rec)

    opts_dict = shared_rec.share_options or {}
    has_sheet = _resolve_upload_file(submission.answer_sheet_path) is not None
    include_marks = bool(opts_dict.get("include_marks", True))
    include_sheet = bool(opts_dict.get("include_answer_sheet", True))
    urls = _build_share_urls(request, raw_token, include_sheet, has_sheet)

    marks_info = _compute_marks_info(submission)
    exam = submission.examination

    try:
        send_shared_evaluation_email(
            recipient_email=shared_rec.recipient_email,
            usn=submission.usn,
            subject_name=exam.subject if exam else "Examination",
            semester=exam.semester if exam else None,
            marks_value=marks_info["display_marks"],
            max_marks=marks_info["max_marks"],
            marks_type_label=marks_info["marks_type"],
            view_url=urls["view_url"],
            download_url=urls["download_url"],
            expires_at=shared_rec.expires_at,
            include_marks=include_marks,
        )
    except EmailDeliveryError as mail_err:
        shared_rec.email_delivery_status = "failed"
        shared_rec.email_error = mail_err.detail
        db.commit()
        return JSONResponse(
            status_code=mail_err.status_code,
            content={
                "detail": f"Share preserved (#{shared_rec.id}), email failed for {shared_rec.recipient_email}: {mail_err.detail}",
                "share_id": shared_rec.id,
                "email_delivery_status": "failed",
                "email_error": mail_err.detail,
            },
        )

    shared_rec.email_delivery_status = "sent"
    shared_rec.email_error = None
    shared_rec.last_sent_at = datetime.utcnow()
    db.commit()
    db.refresh(shared_rec)

    return ShareActionResponse(
        success=True,
        share_id=shared_rec.id,
        status=_compute_link_status(shared_rec),
        email_delivery_status="sent",
        email_error=None,
        recipient_email=shared_rec.recipient_email,
        shared_at=shared_rec.shared_at,
        last_sent_at=shared_rec.last_sent_at,
        expires_at=shared_rec.expires_at,
        share_url=urls["relative_share_url"],
        is_revoked=False,
        share_options=shared_rec.share_options,
        message=f"Invitation email resent and accepted by SMTP provider for {shared_rec.recipient_email}.",
    )


@router.post("/shares/{share_id}/revoke")
def revoke_single_share(
    share_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Revoke a specific recipient sharing link immediately."""
    shared_rec = (
        db.query(SharedEvaluation)
        .filter(
            SharedEvaluation.id == share_id,
            SharedEvaluation.teacher_id == current_user.id,
        )
        .first()
    )
    if not shared_rec:
        raise HTTPException(status_code=404, detail="Sharing record not found.")

    shared_rec.is_revoked = True
    shared_rec.revoked_at = datetime.utcnow()
    shared_rec.sharing_status = "Revoked"
    shared_rec.encrypted_token = None
    db.commit()

    return {
        "success": True,
        "share_id": shared_rec.id,
        "link_status": "Revoked",
        "message": f"Sharing link for {shared_rec.recipient_email or 'recipient'} has been revoked.",
    }


@router.get("/history/{submission_id}/share-status", response_model=ShareStatusResponse)
def get_evaluation_share_status(
    submission_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieve sharing status and per-recipient share history for an evaluation (never exposes raw tokens)."""
    submission = _get_owned_submission(db, submission_id, current_user)

    shares = (
        db.query(SharedEvaluation)
        .filter(SharedEvaluation.submission_id == submission.id)
        .order_by(desc(SharedEvaluation.shared_at), desc(SharedEvaluation.id))
        .all()
    )

    if not shares:
        return ShareStatusResponse(status="Not Shared", shares=[])

    history_items = [_to_history_item(s) for s in shares]
    active_shares = [s for s in shares if _compute_link_status(s) == "Active"]
    primary = active_shares[0] if active_shares else shares[0]

    link_st = _compute_link_status(primary)
    if link_st == "Active" and primary.viewed_at:
        summary_status = "Viewed by Recipient"
    else:
        summary_status = link_st

    return ShareStatusResponse(
        status=summary_status,
        recipient_email=primary.recipient_email,
        shared_at=primary.shared_at,
        viewed_at=primary.viewed_at,
        expires_at=primary.expires_at,
        is_revoked=bool(primary.is_revoked),
        email_delivery_status=primary.email_delivery_status,
        share_options=primary.share_options,
        shares=history_items,
    )


@router.post("/history/{submission_id}/share/revoke")
def revoke_evaluation_share(
    submission_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Revoke all active sharing links for an evaluation."""
    submission = _get_owned_submission(db, submission_id, current_user)

    now_utc = datetime.utcnow()
    db.query(SharedEvaluation).filter(
        SharedEvaluation.submission_id == submission.id,
        SharedEvaluation.is_revoked == False,
    ).update(
        {
            "is_revoked": True,
            "revoked_at": now_utc,
            "sharing_status": "Revoked",
            "encrypted_token": None,
        },
        synchronize_session=False,
    )

    db.commit()
    return {"success": True, "message": "All active sharing links for this evaluation have been revoked."}


# ---------------------------------------------------------------------------
# Public Recipient Result Endpoints (Secure Hash-Validated Token Access)
# ---------------------------------------------------------------------------

@router.get("/shared/results/{token}", response_model=StudentSharedResultResponse)
def get_shared_evaluation_result(
    token: str,
    db: Session = Depends(get_db),
):
    """
    Public recipient endpoint for shared evaluation result.
    Validates token hash, checks expiry & revocation, updates first viewed timestamp,
    and returns sanitized evaluation data with no internal DB IDs or private file paths.
    """
    share = _validate_share_token(token, db)

    if not share.viewed_at:
        share.viewed_at = datetime.utcnow()
        share.sharing_status = "Viewed by Recipient"
        db.commit()

    submission = share.submission
    if not submission:
        raise HTTPException(status_code=404, detail="Evaluation record not found.")

    exam = submission.examination
    eval_res = submission.evaluation_result
    opts = share.share_options or {}

    include_marks = opts.get("include_marks", True)
    include_remarks = opts.get("include_remarks", True)
    include_ai = opts.get("include_ai_feedback", True)
    include_sheet = opts.get("include_answer_sheet", True)

    marks_info = _compute_marks_info(submission)

    feedback_bullets = []
    if include_ai and eval_res and eval_res.improvement_suggestions:
        lines = eval_res.improvement_suggestions.split("\n")
        feedback_bullets = [l.strip().lstrip("•-* ") for l in lines if l.strip()]

    questions_list = []
    if include_marks and submission.question_evaluations:
        for q in sorted(submission.question_evaluations, key=lambda x: x.question_number):
            if marks_info["is_approved"] and q.teacher_marks is not None:
                q_awarded = q.teacher_marks
            else:
                q_awarded = q.ai_suggested_marks if q.ai_suggested_marks is not None else (q.teacher_marks or 0.0)

            has_stu_diag = _resolve_upload_file(q.student_diagram_path) is not None
            has_ref_diag = _resolve_upload_file(q.reference_diagram_path) is not None

            questions_list.append(
                SharedQuestionItem(
                    question_number=q.question_number,
                    question_label=q.question_label or f"Q{q.question_number}",
                    max_marks=q.max_marks or 0.0,
                    awarded_marks=q_awarded,
                    text_similarity=q.text_similarity,
                    diagram_similarity=q.diagram_similarity,
                    ai_feedback=q.ai_feedback if include_ai else None,
                    has_student_diagram=has_stu_diag,
                    student_diagram_url=(
                        f"/shared/results/{token}/diagrams/{q.question_number}?kind=student"
                        if has_stu_diag
                        else None
                    ),
                    has_reference_diagram=has_ref_diag,
                    reference_diagram_url=(
                        f"/shared/results/{token}/diagrams/{q.question_number}?kind=reference"
                        if has_ref_diag
                        else None
                    ),
                )
            )

    has_sheet = bool(include_sheet and _resolve_upload_file(submission.answer_sheet_path) is not None)

    return StudentSharedResultResponse(
        usn=submission.usn,
        student_name=submission.student_name,
        subject=exam.subject if exam else "Examination",
        semester=exam.semester if exam else None,
        evaluation_date=submission.created_at,
        evaluation_status=marks_info["evaluation_status"],
        marks_type=marks_info["marks_type"],
        ai_suggested_marks=marks_info["ai_marks"] if (include_marks or include_ai) else None,
        final_approved_marks=marks_info["final_marks"] if include_marks else None,
        display_marks=marks_info["display_marks"] if include_marks else None,
        total_max_marks=marks_info["max_marks"] if include_marks else None,
        percentage=marks_info["percentage"] if include_marks else None,
        teacher_remarks=eval_res.teacher_notes if (include_remarks and eval_res) else None,
        ai_feedback_summary=eval_res.ai_feedback_summary if (include_ai and eval_res) else None,
        ai_feedback_bullets=feedback_bullets if include_ai else None,
        improvement_suggestions=eval_res.improvement_suggestions if (include_ai and eval_res) else None,
        questions=questions_list if questions_list else None,
        has_answer_sheet=has_sheet,
        answer_sheet_url=f"/shared/results/{token}/answer-sheet" if has_sheet else None,
        shared_at=share.shared_at,
        expires_at=share.expires_at,
        share_options=opts,
    )


@router.get("/shared/results/{token}/answer-sheet")
def download_shared_answer_sheet(
    token: str,
    db: Session = Depends(get_db),
):
    """
    Download the original uploaded student answer sheet.
    Enforces the exact same token hash, expiry, revocation, and share_options checks.
    """
    share = _validate_share_token(token, db)

    opts = share.share_options or {}
    if not opts.get("include_answer_sheet", True):
        raise HTTPException(status_code=403, detail="Answer sheet download is disabled for this shared result.")

    submission = share.submission
    if not submission or not submission.answer_sheet_path:
        raise HTTPException(status_code=404, detail="Answer sheet file not found.")

    resolved = _resolve_upload_file(submission.answer_sheet_path)
    if not resolved:
        raise HTTPException(status_code=404, detail="Answer sheet file does not exist on server.")

    ext = os.path.splitext(resolved)[1].lower()
    guessed_type, _ = mimetypes.guess_type(resolved)
    media_type = guessed_type or ("application/pdf" if ext == ".pdf" else "application/octet-stream")
    safe_original = os.path.basename(submission.original_filename or f"{submission.usn}_answer_sheet{ext}")

    return FileResponse(
        resolved,
        media_type=media_type,
        filename=safe_original,
        headers={"Content-Disposition": f'attachment; filename="{safe_original}"'},
    )


@router.get("/shared/results/{token}/diagrams/{question_number}")
def get_shared_question_diagram(
    token: str,
    question_number: int,
    kind: str = Query("student", pattern="^(student|reference)$"),
    db: Session = Depends(get_db),
):
    """
    Serve extracted student or reference diagram image solely for this shared evaluation token.
    Never exposes private file paths or internal DB IDs.
    """
    share = _validate_share_token(token, db)

    q_eval = (
        db.query(QuestionEvaluation)
        .filter(
            QuestionEvaluation.submission_id == share.submission_id,
            QuestionEvaluation.question_number == question_number,
        )
        .first()
    )
    if not q_eval:
        raise HTTPException(status_code=404, detail="Diagram record not found.")

    raw_path = q_eval.student_diagram_path if kind == "student" else q_eval.reference_diagram_path
    resolved = _resolve_upload_file(raw_path)
    if not resolved:
        raise HTTPException(status_code=404, detail="Diagram file not available.")

    guessed_type, _ = mimetypes.guess_type(resolved)
    return FileResponse(resolved, media_type=guessed_type or "image/jpeg")
