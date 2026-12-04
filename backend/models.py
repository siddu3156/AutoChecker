from sqlalchemy import (
    Column, Integer, String, Text, Float, Boolean,
    DateTime, ForeignKey, Enum, JSON
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from database import Base
import enum


# ---------------------------------------------------------------------------
# Enums
# ---------------------------------------------------------------------------

class UserRole(str, enum.Enum):
    admin = "admin"
    teacher = "teacher"


class SubmissionStatus(str, enum.Enum):
    pending = "pending"
    ocr_done = "ocr_done"
    evaluated = "evaluated"
    reviewed = "reviewed"
    approved = "approved"


class EvaluationStatus(str, enum.Enum):
    pending = "pending"
    reviewed = "reviewed"
    approved = "approved"


# ---------------------------------------------------------------------------
# Users
# ---------------------------------------------------------------------------

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    name = Column(String(255), nullable=True)              # Display name
    hashed_password = Column(String(255), nullable=True)   # NULL for Google-only accounts
    role = Column(Enum(UserRole), nullable=False, default=UserRole.teacher)
    is_active = Column(Boolean, default=True)
    trial_used = Column(Boolean, default=False)            # Free trial tracking
    trial_start_date = Column(DateTime(timezone=True), nullable=True)
    trial_end_date = Column(DateTime(timezone=True), nullable=True)
    is_email_verified = Column(Boolean, default=False)
    email_verification_token = Column(String(255), nullable=True)
    password_reset_token = Column(String(255), nullable=True)
    password_reset_expires = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    # Relationships
    google_account = relationship("GoogleOAuthAccount", back_populates="user", uselist=False)
    examinations = relationship("Examination", back_populates="teacher")
    audit_logs = relationship("AuditLog", back_populates="user")


class GoogleOAuthAccount(Base):
    __tablename__ = "google_oauth_accounts"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, unique=True)
    google_sub = Column(String(255), unique=True, nullable=False, index=True)  # Unique subject ID from Google
    google_email = Column(String(255), nullable=False)
    verified_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="google_account")


# ---------------------------------------------------------------------------
# Examinations
# ---------------------------------------------------------------------------

class Examination(Base):
    __tablename__ = "examinations"

    id = Column(Integer, primary_key=True, index=True)
    teacher_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    name = Column(String(255), nullable=False)
    subject = Column(String(255), nullable=False)
    course = Column(String(255))
    department = Column(String(255))
    semester = Column(String(50))
    max_marks = Column(Float, nullable=False)
    exam_date = Column(DateTime(timezone=True))
    rubric = Column(JSON)                                  # Question-wise rubric config
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    teacher = relationship("User", back_populates="examinations")
    submissions = relationship("StudentSubmission", back_populates="examination")
    question_paper_versions = relationship("QuestionPaperVersion", back_populates="examination")
    answer_key_versions = relationship("AnswerKeyVersion", back_populates="examination")

    @property
    def current_question_paper(self):
        if self.question_paper_versions:
            return max(self.question_paper_versions, key=lambda v: v.version)
        return None

    @property
    def current_answer_key(self):
        if self.answer_key_versions:
            return max(self.answer_key_versions, key=lambda v: v.version)
        return None


class QuestionPaperVersion(Base):
    """Versioned question paper uploads per examination."""
    __tablename__ = "question_paper_versions"

    id = Column(Integer, primary_key=True, index=True)
    exam_id = Column(Integer, ForeignKey("examinations.id"), nullable=False)
    version = Column(Integer, nullable=False, default=1)
    file_path = Column(String(512), nullable=False)
    original_filename = Column(String(255))
    uploaded_at = Column(DateTime(timezone=True), server_default=func.now())

    examination = relationship("Examination", back_populates="question_paper_versions")


class AnswerKeyVersion(Base):
    """Versioned answer key uploads per examination."""
    __tablename__ = "answer_key_versions"

    id = Column(Integer, primary_key=True, index=True)
    exam_id = Column(Integer, ForeignKey("examinations.id"), nullable=False)
    version = Column(Integer, nullable=False, default=1)
    file_path = Column(String(512), nullable=False)
    original_filename = Column(String(255))
    uploaded_at = Column(DateTime(timezone=True), server_default=func.now())

    examination = relationship("Examination", back_populates="answer_key_versions")


# ---------------------------------------------------------------------------
# Folders & Folder Associations (Many-to-Many Account-specific)
# ---------------------------------------------------------------------------

class Folder(Base):
    __tablename__ = "folders"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User", backref="folders")
    submissions = relationship("StudentSubmission", back_populates="folder")
    folder_evaluations = relationship("FolderEvaluation", back_populates="folder", cascade="all, delete-orphan")


class FolderEvaluation(Base):
    """Many-to-many reference associating student submissions with folders."""
    __tablename__ = "folder_evaluations"

    id = Column(Integer, primary_key=True, index=True)
    folder_id = Column(Integer, ForeignKey("folders.id", ondelete="CASCADE"), nullable=False, index=True)
    submission_id = Column(Integer, ForeignKey("student_submissions.id", ondelete="CASCADE"), nullable=False, index=True)
    added_at = Column(DateTime(timezone=True), server_default=func.now())

    folder = relationship("Folder", back_populates="folder_evaluations")
    submission = relationship("StudentSubmission", back_populates="folder_associations")


# ---------------------------------------------------------------------------
# Student Submissions
# ---------------------------------------------------------------------------

class StudentSubmission(Base):
    __tablename__ = "student_submissions"

    id = Column(Integer, primary_key=True, index=True)
    exam_id = Column(Integer, ForeignKey("examinations.id"), nullable=False)
    folder_id = Column(Integer, ForeignKey("folders.id"), nullable=True, index=True)
    usn = Column(String(50), nullable=False, index=True)
    student_name = Column(String(255), nullable=True)
    answer_sheet_path = Column(String(512), nullable=False)
    original_filename = Column(String(255))
    attempt_number = Column(Integer, default=1)
    status = Column(Enum(SubmissionStatus), default=SubmissionStatus.pending)
    answer_key_version_id = Column(Integer, ForeignKey("answer_key_versions.id"))  # Links to the key used
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    examination = relationship("Examination", back_populates="submissions")
    folder = relationship("Folder", back_populates="submissions")
    folder_associations = relationship("FolderEvaluation", back_populates="submission", cascade="all, delete-orphan")
    answer_key_version = relationship("AnswerKeyVersion")
    ocr_pages = relationship("OcrResult", back_populates="submission", order_by="OcrResult.page_number")
    question_evaluations = relationship("QuestionEvaluation", back_populates="submission")
    evaluation_result = relationship("EvaluationResult", back_populates="submission", uselist=False)


class OcrResult(Base):
    __tablename__ = "ocr_results"

    id = Column(Integer, primary_key=True, index=True)
    submission_id = Column(Integer, ForeignKey("student_submissions.id"), nullable=False)
    page_number = Column(Integer, nullable=False)
    image_path = Column(String(512))                       # Path to the page image
    extracted_text = Column(Text)                          # Raw OCR output
    corrected_text = Column(Text)                          # Teacher-corrected text
    is_corrected = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    submission = relationship("StudentSubmission", back_populates="ocr_pages")


# ---------------------------------------------------------------------------
# Evaluation
# ---------------------------------------------------------------------------

class QuestionEvaluation(Base):
    """Per-question evaluation scores."""
    __tablename__ = "question_evaluations"

    id = Column(Integer, primary_key=True, index=True)
    submission_id = Column(Integer, ForeignKey("student_submissions.id"), nullable=False)
    question_number = Column(Integer, nullable=False)
    question_label = Column(String(50))                    # e.g. "1a", "2b"
    student_answer_text = Column(Text)
    reference_answer_text = Column(Text)
    text_similarity = Column(Float)                        # 0.0 to 1.0
    diagram_similarity = Column(Float)                     # 0.0 to 1.0
    text_weight = Column(Float, default=0.5)
    diagram_weight = Column(Float, default=0.5)
    max_marks = Column(Float)
    ai_suggested_marks = Column(Float)
    teacher_marks = Column(Float)
    ai_feedback = Column(Text)
    student_diagram_path = Column(String(512))
    reference_diagram_path = Column(String(512))

    submission = relationship("StudentSubmission", back_populates="question_evaluations")


class EvaluationResult(Base):
    """Overall evaluation result per submission."""
    __tablename__ = "evaluation_results"

    id = Column(Integer, primary_key=True, index=True)
    submission_id = Column(Integer, ForeignKey("student_submissions.id"), nullable=False, unique=True)
    ai_total_marks = Column(Float)
    final_total_marks = Column(Float)
    max_marks = Column(Float)
    percentage = Column(Float, nullable=True)
    status = Column(Enum(EvaluationStatus), default=EvaluationStatus.pending)
    ai_feedback_summary = Column(Text)
    improvement_suggestions = Column(Text)
    teacher_notes = Column(Text)
    approved_at = Column(DateTime(timezone=True))
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    submission = relationship("StudentSubmission", back_populates="evaluation_result")
    corrections = relationship("TeacherCorrection", back_populates="evaluation")


class TeacherCorrection(Base):
    """Audit trail of every correction a teacher makes."""
    __tablename__ = "teacher_corrections"

    id = Column(Integer, primary_key=True, index=True)
    evaluation_id = Column(Integer, ForeignKey("evaluation_results.id"), nullable=False)
    teacher_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    field_changed = Column(String(100), nullable=False)    # e.g. "final_total_marks", "q1_marks"
    old_value = Column(Text)
    new_value = Column(Text)
    reason = Column(Text)
    changed_at = Column(DateTime(timezone=True), server_default=func.now())

    evaluation = relationship("EvaluationResult", back_populates="corrections")
    teacher = relationship("User")


# ---------------------------------------------------------------------------
# Audit Logs
# ---------------------------------------------------------------------------

class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    action = Column(String(100), nullable=False)           # e.g. "login", "upload", "approve"
    target_table = Column(String(100))
    target_id = Column(Integer)
    details = Column(JSON)
    ip_address = Column(String(50))
    timestamp = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="audit_logs")


# ---------------------------------------------------------------------------
# Result Sharing (Secure, Expiring, Revocable Links)
# ---------------------------------------------------------------------------

class SharedEvaluation(Base):
    """Secure evaluation sharing record (stores only SHA-256 hash of token)."""
    __tablename__ = "shared_evaluations"

    id = Column(Integer, primary_key=True, index=True)
    submission_id = Column(Integer, ForeignKey("student_submissions.id", ondelete="CASCADE"), nullable=False, index=True)
    teacher_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    # NOTE: share_token kept for backward schema compatibility; populated ONLY with token_hash (never plaintext)
    share_token = Column(String(128), unique=True, nullable=False, index=True)
    token_hash = Column(String(128), unique=True, nullable=True, index=True)
    # Authenticated symmetric ciphertext so active link can be reused on Resend without storing raw token
    encrypted_token = Column(Text, nullable=True)
    recipient_email = Column(String(255), nullable=True, index=True)
    sharing_status = Column(String(50), default="Shared")  # "Shared", "Viewed by Student", "Revoked", "Expired"
    email_delivery_status = Column(String(50), default="pending")  # "pending", "sent", "failed"
    email_error = Column(Text, nullable=True)
    share_options = Column(JSON, nullable=True)            # e.g. {"include_marks": True, "include_ai": True, "include_sheet": True, ...}
    shared_at = Column(DateTime(timezone=True), server_default=func.now())
    last_sent_at = Column(DateTime(timezone=True), nullable=True)
    viewed_at = Column(DateTime(timezone=True), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=True)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    is_revoked = Column(Boolean, default=False)

    submission = relationship("StudentSubmission", backref="shared_records")
    teacher = relationship("User")


# ---------------------------------------------------------------------------
# Contact Enquiries
# ---------------------------------------------------------------------------

class ContactEnquiry(Base):
    """Stores public Contact Us enquiries and their real email delivery status."""
    __tablename__ = "contact_enquiries"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(150), nullable=False)
    email = Column(String(255), nullable=False, index=True)
    institution_name = Column(String(255), nullable=False)
    subject = Column(String(255), nullable=False)
    enquiry_type = Column(String(100), nullable=False)
    message = Column(Text, nullable=False)
    email_status = Column(String(50), nullable=False, default="pending")  # "pending", "sent", "failed"
    email_error = Column(Text, nullable=True)
    sent_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

