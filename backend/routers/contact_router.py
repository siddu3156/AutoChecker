from datetime import datetime, timedelta, timezone
import re
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc
from sqlalchemy.orm import Session

from database import get_db
from models import ContactEnquiry
from services.email_service import EmailDeliveryError, send_contact_enquiry_email

router = APIRouter(prefix="/contact", tags=["Contact"])


class ContactRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: Optional[str] = None
    institution_email: Optional[str] = None
    institution_name: str = Field(..., min_length=2, max_length=255)
    subject: str = Field(..., min_length=2, max_length=255)
    enquiry_type: str = Field(..., min_length=2, max_length=100)
    message: str = Field(..., min_length=10, max_length=5000)


EMAIL_REGEX = re.compile(
    r"^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$"
)


@router.post("")
def submit_contact_enquiry(
    payload: ContactRequest,
    db: Session = Depends(get_db),
):
    """
    Save the Contact Us enquiry in the database, then dispatch a real email notification
    to CONTACT_RECEIVER_EMAIL via SMTP.
    Only returns success if BOTH saving and SMTP acceptance succeed.
    If email delivery fails, preserves the enquiry with status 'failed' and returns an error.
    """
    name = payload.full_name.strip()
    raw_email = payload.email or payload.institution_email or ""
    email = raw_email.strip().lower()
    inst = payload.institution_name.strip()
    subj = payload.subject.strip()
    enq_type = payload.enquiry_type.strip()
    msg = payload.message.strip()

    if not EMAIL_REGEX.match(email):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide a valid email address (e.g. faculty@institution.edu).",
        )

    now_utc = datetime.now(timezone.utc)
    recent_cutoff = datetime.utcnow() - timedelta(minutes=10)

    # 1. Deduplicate repeated clicks & reuse preserved failed enquiry on retry
    existing_sent = (
        db.query(ContactEnquiry)
        .filter(
            ContactEnquiry.email == email,
            ContactEnquiry.subject == subj,
            ContactEnquiry.message == msg,
            ContactEnquiry.email_status == "sent",
            ContactEnquiry.created_at >= datetime.utcnow() - timedelta(seconds=60),
        )
        .order_by(desc(ContactEnquiry.id))
        .first()
    )
    if existing_sent:
        return {
            "success": True,
            "enquiry_id": existing_sent.id,
            "email_status": "sent",
            "status_label": "Request saved, email sent.",
            "message": "Your enquiry has already been saved and accepted by the mail provider for delivery. Our team will get back to you within 24 hours.",
        }

    enquiry = (
        db.query(ContactEnquiry)
        .filter(
            ContactEnquiry.email == email,
            ContactEnquiry.subject == subj,
            ContactEnquiry.message == msg,
            ContactEnquiry.email_status == "failed",
            ContactEnquiry.created_at >= recent_cutoff,
        )
        .order_by(desc(ContactEnquiry.id))
        .first()
    )

    if enquiry:
        enquiry.full_name = name
        enquiry.institution_name = inst
        enquiry.enquiry_type = enq_type
        enquiry.email_status = "pending"
        enquiry.email_error = None
    else:
        enquiry = ContactEnquiry(
            full_name=name,
            email=email,
            institution_name=inst,
            subject=subj,
            enquiry_type=enq_type,
            message=msg,
            email_status="pending",
        )
        db.add(enquiry)

    db.commit()
    db.refresh(enquiry)

    # 2. Dispatch real SMTP notification email
    try:
        queue_reply = send_contact_enquiry_email(
            full_name=name,
            sender_email=email,
            institution_name=inst,
            subject=subj,
            enquiry_type=enq_type,
            message=msg,
            submitted_at=now_utc,
        )
    except EmailDeliveryError as mail_err:
        enquiry.email_status = "failed"
        enquiry.email_error = mail_err.detail
        db.commit()
        return JSONResponse(
            status_code=mail_err.status_code,
            content={
                "detail": f"Request saved (#{enquiry.id}), email failed: {mail_err.detail}",
                "enquiry_id": enquiry.id,
                "email_status": "failed",
                "status_label": "Request saved, email failed.",
            },
        )
    except Exception as exc:
        err_detail = f"Unexpected email delivery error ({type(exc).__name__})."
        enquiry.email_status = "failed"
        enquiry.email_error = err_detail
        db.commit()
        return JSONResponse(
            status_code=status.HTTP_502_BAD_GATEWAY,
            content={
                "detail": f"Request saved (#{enquiry.id}), email failed. Please retry.",
                "enquiry_id": enquiry.id,
                "email_status": "failed",
                "status_label": "Request saved, email failed.",
            },
        )

    # 3. Record delivery acceptance (never expose receiver email in public response)
    enquiry.email_status = "sent"
    enquiry.email_error = None
    enquiry.sent_at = datetime.utcnow()
    db.commit()

    return {
        "success": True,
        "enquiry_id": enquiry.id,
        "email_status": "sent",
        "status_label": "Request saved, email sent.",
        "provider_accepted": True,
        "provider_reply": queue_reply,
        "message": "Request saved, email sent (accepted by mail provider for delivery). Our team will get back to you within 24 hours.",
    }


@router.post("/{enquiry_id}/retry")
def retry_contact_enquiry_email(
    enquiry_id: int,
    db: Session = Depends(get_db),
):
    """Retry email delivery for a previously preserved Contact Us enquiry."""
    enquiry = db.query(ContactEnquiry).filter(ContactEnquiry.id == enquiry_id).first()
    if not enquiry:
        raise HTTPException(status_code=404, detail="Enquiry not found.")

    if enquiry.email_status == "sent":
        return {
            "success": True,
            "enquiry_id": enquiry.id,
            "message": "Your message has been submitted successfully. Our team will get back to you within 24 hours.",
        }

    try:
        send_contact_enquiry_email(
            full_name=enquiry.full_name,
            sender_email=enquiry.email,
            institution_name=enquiry.institution_name,
            subject=enquiry.subject,
            enquiry_type=enquiry.enquiry_type,
            message=enquiry.message,
            submitted_at=enquiry.created_at or datetime.now(timezone.utc),
        )
    except EmailDeliveryError as mail_err:
        enquiry.email_status = "failed"
        enquiry.email_error = mail_err.detail
        db.commit()
        raise HTTPException(
            status_code=mail_err.status_code,
            detail=f"Retry failed: {mail_err.detail}",
        )

    enquiry.email_status = "sent"
    enquiry.email_error = None
    enquiry.sent_at = datetime.utcnow()
    db.commit()

    return {
        "success": True,
        "enquiry_id": enquiry.id,
        "message": "Your message has been submitted successfully. Our team will get back to you within 24 hours.",
    }
