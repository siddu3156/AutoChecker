"""Authentication router for AutoEval application.

Handles admin and teacher login, teacher registration, Google OAuth authentication,
logout with audit logging, and password reset.

STUB NOTICE:
- Email sending (verification + password reset) requires SMTP configuration.
  Tokens are currently logged to console only.
- Google OAuth (verify_google_token) requires GOOGLE_CLIENT_ID env var.
"""

import uuid
import logging
from datetime import datetime, timezone, timedelta
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from database import get_db
from models import AuditLog, GoogleOAuthAccount, User, UserRole
from auth import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_google_token,
    verify_password,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["Authentication"])


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class AdminLoginRequest(BaseModel):
    email: str
    password: str


class TeacherLoginRequest(BaseModel):
    email: EmailStr
    password: str


class TeacherRegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8, description="Password must be at least 8 characters long")


class GoogleAuthRequest(BaseModel):
    id_token: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str
    user_id: int
    email: str
    name: Optional[str] = None


class LogoutResponse(BaseModel):
    message: str


# --- Auth schemas ---

class VerifyEmailRequest(BaseModel):
    token: str


class RequestPasswordResetRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str = Field(..., min_length=8)


# ---------------------------------------------------------------------------
# Helper functions
# ---------------------------------------------------------------------------

def _log_audit_event(
    db: Session,
    action: str,
    user_id: Optional[int] = None,
    target_table: str = "users",
    target_id: Optional[int] = None,
    details: Optional[dict] = None,
    ip_address: Optional[str] = None,
) -> None:
    """Helper to record security and authentication audit events."""
    audit_entry = AuditLog(
        user_id=user_id,
        action=action,
        target_table=target_table,
        target_id=target_id,
        details=details or {},
        ip_address=ip_address,
    )
    db.add(audit_entry)
    db.commit()


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post("/admin/login", response_model=TokenResponse)
def admin_login(
    request: Request,
    credentials: AdminLoginRequest,
    db: Session = Depends(get_db),
):
    """Authenticate an administrator and return a JWT access token."""
    user = db.query(User).filter(User.email == credentials.email).first()
    client_ip = request.client.host if request.client else None

    if not user or not user.hashed_password or not verify_password(credentials.password, user.hashed_password):
        _log_audit_event(
            db,
            action="admin_login_failed",
            target_table="users",
            details={"email": credentials.email, "reason": "invalid_credentials"},
            ip_address=client_ip,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if user.role != UserRole.admin:
        _log_audit_event(
            db,
            action="admin_login_failed",
            user_id=user.id,
            target_table="users",
            target_id=user.id,
            details={"email": user.email, "reason": "insufficient_role"},
            ip_address=client_ip,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated",
        )

    _log_audit_event(
        db,
        action="admin_login",
        user_id=user.id,
        target_table="users",
        target_id=user.id,
        details={"role": "admin", "email": user.email},
        ip_address=client_ip,
    )

    access_token = create_access_token(
        data={"sub": str(user.id), "role": "admin", "email": user.email}
    )

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        role="admin",
        user_id=user.id,
        email=user.email,
        name=user.name or "Administrator",
    )


@router.post("/login", response_model=TokenResponse)
@router.post("/teacher/login", response_model=TokenResponse)
def teacher_login(
    request: Request,
    credentials: TeacherLoginRequest,
    db: Session = Depends(get_db),
):
    """Authenticate a teacher and return a JWT access token."""
    user = db.query(User).filter(User.email == credentials.email).first()
    client_ip = request.client.host if request.client else None

    if not user or not user.hashed_password or not verify_password(credentials.password, user.hashed_password):
        _log_audit_event(
            db,
            action="teacher_login_failed",
            target_table="users",
            details={"email": credentials.email, "reason": "invalid_credentials"},
            ip_address=client_ip,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if user.role != UserRole.teacher:
        _log_audit_event(
            db,
            action="teacher_login_failed",
            user_id=user.id,
            target_table="users",
            target_id=user.id,
            details={"email": user.email, "reason": "not_a_teacher"},
            ip_address=client_ip,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Teacher access required",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated",
        )

    _log_audit_event(
        db,
        action="teacher_login",
        user_id=user.id,
        target_table="users",
        target_id=user.id,
        details={"role": "teacher", "email": user.email},
        ip_address=client_ip,
    )

    access_token = create_access_token(
        data={"sub": str(user.id), "role": user.role.value, "email": user.email}
    )

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        role=user.role.value,
        user_id=user.id,
        email=user.email,
        name=user.name or (user.email.split('@')[0].replace('.', ' ').title()),
    )


@router.post("/teacher/register", response_model=TokenResponse)
def teacher_register(
    request: Request,
    payload: TeacherRegisterRequest,
    db: Session = Depends(get_db),
):
    """Register a new teacher account and return a JWT access token."""
    existing_user = db.query(User).filter(User.email == payload.email).first()
    client_ip = request.client.host if request.client else None

    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email is already registered",
        )

    hashed_pw = hash_password(payload.password)
    now = datetime.now(timezone.utc)
    user = User(
        email=payload.email,
        hashed_password=hashed_pw,
        role=UserRole.teacher,
        is_email_verified=True,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    _log_audit_event(
        db,
        action="teacher_register",
        user_id=user.id,
        target_table="users",
        target_id=user.id,
        details={"role": "teacher", "email": user.email},
        ip_address=client_ip,
    )

    access_token = create_access_token(
        data={"sub": str(user.id), "role": user.role.value, "email": user.email}
    )

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        role=user.role.value,
        user_id=user.id,
        email=user.email,
        name=user.name or (user.email.split('@')[0].replace('.', ' ').title()),
    )


@router.get("/google/client-id")
def get_google_client_id():
    """Return the configured public Google OAuth Client ID for frontend initialization."""
    from auth import GOOGLE_CLIENT_ID
    if not GOOGLE_CLIENT_ID or GOOGLE_CLIENT_ID.startswith("placeholder"):
        return {"client_id": None, "configured": False}
    return {"client_id": GOOGLE_CLIENT_ID, "configured": True}


@router.post("/google", response_model=TokenResponse)
def google_auth(
    request: Request,
    payload: GoogleAuthRequest,
    db: Session = Depends(get_db),
):
    """Authenticate via Google OAuth ID token. Handles account creation and linking."""
    google_data = verify_google_token(payload.id_token)
    google_sub = google_data.get("sub")
    email = google_data.get("email")
    google_name = google_data.get("name")
    client_ip = request.client.host if request.client else None

    if not google_sub or not email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Google token: missing sub or email",
        )

    now = datetime.now(timezone.utc)

    # Check for existing Google account link
    google_account = db.query(GoogleOAuthAccount).filter(GoogleOAuthAccount.google_sub == google_sub).first()

    if google_account:
        user = google_account.user
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is deactivated",
            )

        # Update display name if available from Google
        if google_name and (not user.name or user.name != google_name):
            user.name = google_name
            db.commit()

        _log_audit_event(
            db,
            action="google_login",
            user_id=user.id,
            target_table="users",
            target_id=user.id,
            details={"email": user.email, "google_sub": google_sub},
            ip_address=client_ip,
        )

        access_token = create_access_token(
            data={"sub": str(user.id), "role": user.role.value, "email": user.email}
        )

        return TokenResponse(
            access_token=access_token,
            token_type="bearer",
            role=user.role.value,
            user_id=user.id,
            email=user.email,
            name=user.name or google_name or "Professor",
        )

    # Google account not found by google_sub; check if an account with this email exists
    user = db.query(User).filter(User.email == email).first()

    if user:
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is deactivated",
            )

        # Link google account to existing user if not already linked
        if not user.google_account:
            new_account = GoogleOAuthAccount(
                user_id=user.id,
                google_sub=google_sub,
                google_email=email,
            )
            db.add(new_account)

        if google_name and (not user.name or user.name != google_name):
            user.name = google_name

        # Email is verified by Google
        user.is_email_verified = True
        db.commit()
        db.refresh(user)

        _log_audit_event(
            db,
            action="google_account_linked",
            user_id=user.id,
            target_table="users",
            target_id=user.id,
            details={"email": user.email, "google_sub": google_sub},
            ip_address=client_ip,
        )
    else:
        # Create new teacher user with GoogleOAuthAccount
        user = User(
            email=email,
            name=google_name,
            hashed_password=None,
            role=UserRole.teacher,
            is_email_verified=True,
            is_active=True,
        )
        db.add(user)
        db.flush()

        new_account = GoogleOAuthAccount(
            user_id=user.id,
            google_sub=google_sub,
            google_email=email,
        )
        db.add(new_account)
        db.commit()
        db.refresh(user)

        _log_audit_event(
            db,
            action="google_register",
            user_id=user.id,
            target_table="users",
            target_id=user.id,
            details={"email": user.email, "google_sub": google_sub},
            ip_address=client_ip,
        )

    access_token = create_access_token(
        data={"sub": str(user.id), "role": user.role.value, "email": user.email}
    )

    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        role=user.role.value,
        user_id=user.id,
        email=user.email,
        name=user.name or google_name or "Professor",
    )


@router.post("/logout", response_model=LogoutResponse)
def logout(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Log out the current user and write an audit log entry."""
    client_ip = request.client.host if request.client else None
    _log_audit_event(
        db,
        action="logout",
        user_id=current_user.id,
        target_table="users",
        target_id=current_user.id,
        details={"email": current_user.email},
        ip_address=client_ip,
    )
    return LogoutResponse(message="Successfully logged out")


# ---------------------------------------------------------------------------
# Password change endpoint
# ---------------------------------------------------------------------------

class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: str = Field(..., min_length=8, description="New password (minimum 8 characters)")


class MessageResponse(BaseModel):
    message: str


@router.put("/password", response_model=MessageResponse)
def change_password(
    payload: PasswordChangeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Allow a teacher to change their own password."""
    if not current_user.hashed_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password change is not available for Google-only accounts",
        )
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Current password is incorrect",
        )
    current_user.hashed_password = hash_password(payload.new_password)
    db.commit()
    return MessageResponse(message="Password updated successfully")


class ProfileResponse(BaseModel):
    id: int
    email: str
    role: str
    name: Optional[str] = None


@router.get("/me", response_model=ProfileResponse)
def get_me(
    current_user: User = Depends(get_current_user),
):
    """Return basic profile of the current user."""
    default_name = "Administrator" if current_user.role == UserRole.admin else "Professor"
    return ProfileResponse(
        id=current_user.id,
        email=current_user.email,
        role=current_user.role.value if hasattr(current_user.role, "value") else str(current_user.role),
        name=current_user.name or default_name,
    )


# ---------------------------------------------------------------------------
# Password reset endpoints
# ---------------------------------------------------------------------------

@router.post("/request-password-reset")
def request_password_reset(
    payload: RequestPasswordResetRequest,
    db: Session = Depends(get_db),
):
    """
    Initiate a password reset.

    STUB: Real email sending requires SMTP configuration. The reset token is
    logged to console only. Always returns a success-like message to avoid
    email enumeration attacks.
    """
    user = db.query(User).filter(User.email == payload.email).first()
    if user:
        reset_token = str(uuid.uuid4())
        user.password_reset_token = reset_token
        user.password_reset_expires = datetime.now(timezone.utc) + timedelta(hours=1)
        db.commit()

        # STUB: replace with real SMTP email sending in production
        logger.info(
            "[STUB] Password reset token for %s: %s  "
            "(In production this would be emailed via SMTP)",
            payload.email,
            reset_token,
        )
        print(f"[STUB] Password reset token for {payload.email}: {reset_token}")

    return {"message": "If this email exists, a reset link was sent."}


@router.post("/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
):
    """Reset password using a valid, unexpired token."""
    now = datetime.now(timezone.utc)
    user = db.query(User).filter(User.password_reset_token == payload.token).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset token",
        )

    expires = user.password_reset_expires
    if expires:
        if expires.tzinfo is None:
            expires = expires.replace(tzinfo=timezone.utc)
        if now > expires:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired reset token",
            )

    user.hashed_password = hash_password(payload.new_password)
    user.password_reset_token = None
    user.password_reset_expires = None
    db.commit()
    return {"message": "Password reset successful"}
