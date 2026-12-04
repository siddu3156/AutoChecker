"""Folder management router for AutoEval application.

Allows educators to organize their evaluated answer sheets into account-isolated folders,
rename folders, associate evaluations to folders (as a reference/copy), and delete folders.
"""

from datetime import datetime
import io
import re
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session
from sqlalchemy import func, desc
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

from database import get_db
from models import (
    Folder,
    FolderEvaluation,
    StudentSubmission,
    Examination,
    EvaluationResult,
    QuestionEvaluation,
    OcrResult,
    TeacherCorrection,
    User,
)
from auth import get_current_user

router = APIRouter(prefix="/folders", tags=["Folders"])


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class FolderCreateRequest(BaseModel):
    name: str


class FolderRenameRequest(BaseModel):
    name: str


class FolderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    evaluation_count: int = 0
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class AddEvaluationsRequest(BaseModel):
    submission_ids: List[int]


class FolderEvaluationItem(BaseModel):
    id: int
    submission_id: int
    usn: str
    subject: Optional[str] = None
    semester: Optional[str] = None
    folder_name: Optional[str] = None
    date: Optional[datetime] = None
    max_marks: Optional[float] = None
    ai_score: Optional[float] = None
    final_marks: Optional[float] = None
    percentage: Optional[float] = None
    status: str
    added_at: Optional[datetime] = None


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("", response_model=List[FolderResponse])
def get_user_folders(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Retrieve all folders owned by the authenticated account.
    Returns folder metadata and count of associated evaluations.
    """
    folders = (
        db.query(Folder)
        .filter(Folder.user_id == current_user.id)
        .order_by(Folder.name.asc())
        .all()
    )

    folder_ids = [f.id for f in folders]
    counts_map = {}
    if folder_ids:
        grouped_counts = (
            db.query(FolderEvaluation.folder_id, func.count(FolderEvaluation.id))
            .join(StudentSubmission, FolderEvaluation.submission_id == StudentSubmission.id)
            .join(Examination, StudentSubmission.exam_id == Examination.id)
            .filter(
                FolderEvaluation.folder_id.in_(folder_ids),
                Examination.teacher_id == current_user.id,
            )
            .group_by(FolderEvaluation.folder_id)
            .all()
        )
        counts_map = {fid: cnt for fid, cnt in grouped_counts}

    results = [
        FolderResponse(
            id=f.id,
            name=f.name,
            evaluation_count=counts_map.get(f.id, 0),
            created_at=f.created_at,
            updated_at=f.updated_at,
        )
        for f in folders
    ]

    return results


@router.post("", response_model=FolderResponse)
def create_folder(
    payload: FolderCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a new account-isolated folder."""
    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Folder name is required.")

    existing = (
        db.query(Folder)
        .filter(Folder.user_id == current_user.id, Folder.name.ilike(clean_name))
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=400,
            detail=f"A folder named '{clean_name}' already exists in your account.",
        )

    folder = Folder(
        user_id=current_user.id,
        name=clean_name,
    )
    db.add(folder)
    db.commit()
    db.refresh(folder)

    return FolderResponse(
        id=folder.id,
        name=folder.name,
        evaluation_count=0,
        created_at=folder.created_at,
        updated_at=folder.updated_at,
    )


@router.put("/{folder_id}", response_model=FolderResponse)
def rename_folder(
    folder_id: int,
    payload: FolderRenameRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Rename a folder owned by current user."""
    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Folder name is required.")

    folder = (
        db.query(Folder)
        .filter(Folder.id == folder_id, Folder.user_id == current_user.id)
        .first()
    )
    if not folder:
        raise HTTPException(status_code=404, detail="Folder not found or access denied.")

    duplicate = (
        db.query(Folder)
        .filter(
            Folder.user_id == current_user.id,
            Folder.name.ilike(clean_name),
            Folder.id != folder_id,
        )
        .first()
    )
    if duplicate:
        raise HTTPException(
            status_code=400,
            detail=f"Another folder named '{clean_name}' already exists in your account.",
        )

    folder.name = clean_name
    folder.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(folder)

    count = (
        db.query(func.count(FolderEvaluation.id))
        .join(StudentSubmission, FolderEvaluation.submission_id == StudentSubmission.id)
        .join(Examination, StudentSubmission.exam_id == Examination.id)
        .filter(
            FolderEvaluation.folder_id == folder.id,
            Examination.teacher_id == current_user.id,
        )
        .scalar()
        or 0
    )

    return FolderResponse(
        id=folder.id,
        name=folder.name,
        evaluation_count=count,
        created_at=folder.created_at,
        updated_at=folder.updated_at,
    )


@router.delete("/{folder_id}")
def delete_folder(
    folder_id: int,
    delete_evaluations: bool = Query(False, description="Whether to also permanently delete contained evaluations"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Delete a folder.
    - If delete_evaluations=False (default): removes the folder and its associations.
      Original evaluations remain completely intact in History.
    - If delete_evaluations=True: permanently deletes the folder and all associated evaluations.
    """
    folder = (
        db.query(Folder)
        .filter(Folder.id == folder_id, Folder.user_id == current_user.id)
        .first()
    )
    if not folder:
        raise HTTPException(status_code=404, detail="Folder not found or access denied.")

    if delete_evaluations:
        # Get associated submissions
        assocs = (
            db.query(FolderEvaluation)
            .filter(FolderEvaluation.folder_id == folder.id)
            .all()
        )
        for a in assocs:
            sub = (
                db.query(StudentSubmission)
                .join(Examination, StudentSubmission.exam_id == Examination.id)
                .filter(
                    StudentSubmission.id == a.submission_id,
                    Examination.teacher_id == current_user.id,
                )
                .first()
            )
            if sub:
                db.query(TeacherCorrection).filter(
                    TeacherCorrection.evaluation_id.in_(
                        db.query(EvaluationResult.id).filter(EvaluationResult.submission_id == sub.id)
                    )
                ).delete(synchronize_session=False)

                db.query(EvaluationResult).filter(EvaluationResult.submission_id == sub.id).delete(synchronize_session=False)
                db.query(QuestionEvaluation).filter(QuestionEvaluation.submission_id == sub.id).delete(synchronize_session=False)
                db.query(OcrResult).filter(OcrResult.submission_id == sub.id).delete(synchronize_session=False)
                db.delete(sub)

    # Deleting folder will cascade delete FolderEvaluation rows
    db.delete(folder)
    db.commit()

    return {
        "success": True,
        "message": (
            f"Folder '{folder.name}' and its contained evaluations were permanently deleted."
            if delete_evaluations
            else f"Folder '{folder.name}' deleted. Evaluations safely remain in History."
        ),
    }


@router.get("/{folder_id}/evaluations", response_model=List[FolderEvaluationItem])
def get_folder_evaluations(
    folder_id: int,
    search: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Retrieve all evaluations associated with this folder.
    Supports search by student USN or subject.
    """
    folder = (
        db.query(Folder)
        .filter(Folder.id == folder_id, Folder.user_id == current_user.id)
        .first()
    )
    if not folder:
        raise HTTPException(status_code=404, detail="Folder not found or access denied.")

    query = (
        db.query(StudentSubmission, FolderEvaluation.added_at)
        .join(FolderEvaluation, FolderEvaluation.submission_id == StudentSubmission.id)
        .join(Examination, StudentSubmission.exam_id == Examination.id)
        .filter(
            FolderEvaluation.folder_id == folder.id,
            Examination.teacher_id == current_user.id,
        )
    )

    if search and search.strip():
        s = f"%{search.strip()}%"
        query = query.filter(
            (StudentSubmission.usn.ilike(s)) | (Examination.subject.ilike(s))
        )

    rows = query.order_by(desc(FolderEvaluation.added_at), desc(StudentSubmission.created_at)).all()

    results = []
    for sub, added_at in rows:
        eval_res = sub.evaluation_result
        status_str = sub.status.value if hasattr(sub.status, "value") else str(sub.status)
        exam = sub.examination
        max_m = eval_res.max_marks if eval_res and eval_res.max_marks is not None else (
            exam.max_marks if exam else None
        )

        pct = None
        if eval_res:
            if getattr(eval_res, "percentage", None) is not None:
                pct = eval_res.percentage
            elif max_m and max_m > 0:
                eff = eval_res.final_total_marks if eval_res.final_total_marks is not None else eval_res.ai_total_marks
                if eff is not None:
                    pct = round((eff / max_m) * 100.0, 1)

        results.append(
            FolderEvaluationItem(
                id=sub.id,
                submission_id=sub.id,
                usn=sub.usn,
                subject=exam.subject if exam else None,
                semester=exam.semester if exam else None,
                folder_name=folder.name,
                date=sub.created_at,
                max_marks=max_m,
                ai_score=eval_res.ai_total_marks if eval_res else None,
                final_marks=eval_res.final_total_marks if eval_res else None,
                percentage=pct,
                status=status_str,
                added_at=added_at,
            )
        )

    return results


@router.post("/{folder_id}/add-evaluations")
def add_evaluations_to_folder(
    folder_id: int,
    payload: AddEvaluationsRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Associate one or more evaluations with a folder (Copy/Reference, NOT move).
    Does NOT remove them from History.
    """
    folder = (
        db.query(Folder)
        .filter(Folder.id == folder_id, Folder.user_id == current_user.id)
        .first()
    )
    if not folder:
        raise HTTPException(status_code=404, detail="Target folder not found or access denied.")

    if not payload.submission_ids:
        raise HTTPException(status_code=400, detail="No evaluations selected to add.")

    added_count = 0
    already_present = 0

    for sub_id in payload.submission_ids:
        # Verify submission belongs to this user
        sub = (
            db.query(StudentSubmission)
            .join(Examination, StudentSubmission.exam_id == Examination.id)
            .filter(
                StudentSubmission.id == sub_id,
                Examination.teacher_id == current_user.id,
            )
            .first()
        )
        if not sub:
            continue

        existing_assoc = (
            db.query(FolderEvaluation)
            .filter(
                FolderEvaluation.folder_id == folder.id,
                FolderEvaluation.submission_id == sub.id,
            )
            .first()
        )
        if existing_assoc:
            already_present += 1
            continue

        assoc = FolderEvaluation(
            folder_id=folder.id,
            submission_id=sub.id,
        )
        db.add(assoc)
        added_count += 1

    db.commit()

    msg = f"{added_count} evaluation(s) added to '{folder.name}' successfully."
    if already_present > 0:
        msg += f" ({already_present} evaluation(s) were already in this folder)."

    return {
        "success": True,
        "folder_id": folder.id,
        "folder_name": folder.name,
        "added_count": added_count,
        "already_present_count": already_present,
        "message": msg,
    }


@router.delete("/{folder_id}/evaluations/{submission_id}")
def remove_evaluation_from_folder(
    folder_id: int,
    submission_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Remove an evaluation's association from a folder.
    Does NOT delete the original evaluation record from database or History.
    """
    folder = (
        db.query(Folder)
        .filter(Folder.id == folder_id, Folder.user_id == current_user.id)
        .first()
    )
    if not folder:
        raise HTTPException(status_code=404, detail="Folder not found or access denied.")

    assoc = (
        db.query(FolderEvaluation)
        .filter(
            FolderEvaluation.folder_id == folder.id,
            FolderEvaluation.submission_id == submission_id,
        )
        .first()
    )
    if not assoc:
        raise HTTPException(status_code=404, detail="Evaluation is not associated with this folder.")

    db.delete(assoc)
    db.commit()

    return {
        "success": True,
        "message": f"Evaluation removed from folder '{folder.name}'. It remains in your main History.",
    }


@router.get("/{folder_id}/export/excel")
def export_folder_evaluations_excel(
    folder_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Export all evaluations assigned to this folder as a styled Microsoft Excel workbook (.xlsx).
    Columns:
      1. Student USN
      2. Student Name
      3. Subject
      4. Semester
      5. Evaluation Date (DD/MM/YYYY)
      6. AI Suggested Marks
      7. Final Approved Marks
      8. Maximum Marks
      9. Percentage
      10. Evaluation Status
      11. Teacher Remarks
      12. AI Feedback
    """
    folder = (
        db.query(Folder)
        .filter(Folder.id == folder_id, Folder.user_id == current_user.id)
        .first()
    )
    if not folder:
        raise HTTPException(status_code=404, detail="Folder not found or access denied.")

    rows = (
        db.query(StudentSubmission, FolderEvaluation.added_at)
        .join(FolderEvaluation, FolderEvaluation.submission_id == StudentSubmission.id)
        .join(Examination, StudentSubmission.exam_id == Examination.id)
        .filter(
            FolderEvaluation.folder_id == folder.id,
            Examination.teacher_id == current_user.id,
        )
        .order_by(desc(FolderEvaluation.added_at), desc(StudentSubmission.created_at))
        .all()
    )

    if not rows:
        raise HTTPException(
            status_code=400,
            detail=f"Folder '{folder.name}' does not contain any evaluations to export. Add evaluations to this folder first.",
        )

    # Create Workbook
    wb = openpyxl.Workbook()
    ws = wb.active
    # Sheet name max length in Excel is 31 chars
    safe_sheet_title = re.sub(r'[\/\\:\*\?\[\]]', '_', folder.name)[:31]
    ws.title = safe_sheet_title or "Evaluations"

    # AutoEval theme styling
    font_family = "Segoe UI"
    title_font = Font(name=font_family, size=15, bold=True, color="0B1B45")
    subtitle_font = Font(name=font_family, size=10, bold=True, color="E6005C")
    header_font = Font(name=font_family, size=11, bold=True, color="FFFFFF")
    header_fill = PatternFill(start_color="0B1B45", end_color="0B1B45", fill_type="solid")

    zebra_fill_even = PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")
    zebra_fill_odd = PatternFill(start_color="FFF0F6", end_color="FFF0F6", fill_type="solid") # subtle light magenta

    thin_border_side = Side(border_style="thin", color="E2E8F0")
    thin_border = Border(
        left=thin_border_side,
        right=thin_border_side,
        top=thin_border_side,
        bottom=thin_border_side,
    )

    align_center = Alignment(horizontal="center", vertical="center", wrap_text=True)
    align_left = Alignment(horizontal="left", vertical="center", wrap_text=True)
    align_right = Alignment(horizontal="right", vertical="center")

    now_indian = datetime.now().strftime("%d/%m/%Y")

    # Title Block
    ws.append(["AutoEval – Examination Evaluation Report"])
    ws.cell(row=1, column=1).font = title_font
    ws.merge_cells("A1:L1")
    ws.row_dimensions[1].height = 28

    ws.append([f"Folder: {folder.name}   |   Exported: {now_indian}   |   Total Evaluations: {len(rows)}"])
    ws.cell(row=2, column=1).font = subtitle_font
    ws.merge_cells("A2:L2")
    ws.row_dimensions[2].height = 20

    ws.append([]) # Row 3 is empty separator

    # Header Row (Row 4)
    headers = [
        "Student USN",
        "Student Name",
        "Subject",
        "Semester",
        "Evaluation Date",
        "AI Suggested Marks",
        "Final Approved Marks",
        "Maximum Marks",
        "Percentage",
        "Evaluation Status",
        "Teacher Remarks",
        "AI Feedback",
    ]
    ws.append(headers)
    header_row_idx = 4
    ws.row_dimensions[header_row_idx].height = 26

    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=header_row_idx, column=col_idx)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = align_center
        cell.border = thin_border

    # Data Rows
    current_row_idx = 5
    for sub, added_at in rows:
        eval_res = sub.evaluation_result
        exam = sub.examination
        max_m = (
            eval_res.max_marks
            if eval_res and eval_res.max_marks is not None
            else (exam.max_marks if exam else 50.0)
        )
        ai_marks = eval_res.ai_total_marks if eval_res else None
        final_marks = eval_res.final_total_marks if eval_res else None

        pct = None
        if eval_res:
            if getattr(eval_res, "percentage", None) is not None:
                pct = eval_res.percentage
            elif max_m and max_m > 0:
                eff = final_marks if final_marks is not None else ai_marks
                if eff is not None:
                    pct = round((eff / max_m) * 100.0, 1)

        date_str = sub.created_at.strftime("%d/%m/%Y") if sub.created_at else "—"
        status_str = (
            sub.status.value.upper()
            if hasattr(sub.status, "value")
            else str(sub.status).upper()
        )

        teacher_remarks = eval_res.teacher_notes if (eval_res and eval_res.teacher_notes) else "—"
        ai_feedback = "—"
        if eval_res:
            if eval_res.ai_feedback_summary:
                ai_feedback = eval_res.ai_feedback_summary
            elif eval_res.improvement_suggestions:
                ai_feedback = eval_res.improvement_suggestions

        pct_display = f"{pct:.1f}%" if pct is not None else "—"

        row_data = [
            sub.usn,
            sub.student_name or "—",
            exam.subject if exam else "—",
            exam.semester if exam else "—",
            date_str,
            ai_marks if ai_marks is not None else "—",
            final_marks if final_marks is not None else "—",
            max_m if max_m is not None else "—",
            pct_display,
            status_str,
            teacher_remarks,
            ai_feedback,
        ]

        ws.append(row_data)
        ws.row_dimensions[current_row_idx].height = 22
        is_odd = (current_row_idx % 2 == 1)
        row_fill = zebra_fill_odd if is_odd else zebra_fill_even

        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=current_row_idx, column=col_idx)
            cell.fill = row_fill
            cell.border = thin_border
            cell.font = Font(name=font_family, size=10, color="0F172A")

            # Alignment according to data type
            if col_idx in [1, 2, 3]:
                cell.alignment = align_left
            elif col_idx in [4, 5, 10]:
                cell.alignment = align_center
            elif col_idx in [6, 7, 8, 9]:
                cell.alignment = align_center
            else:
                cell.alignment = align_left

        current_row_idx += 1

    last_row_idx = current_row_idx - 1

    # Auto Filter on headers
    ws.auto_filter.ref = f"A{header_row_idx}:L{last_row_idx}"

    # Auto Column Widths
    for col in ws.columns:
        max_len = 0
        col_letter = get_column_letter(col[0].column)
        for cell in col:
            # Skip merged banner rows for width calculation
            if cell.row < header_row_idx:
                continue
            val_str = str(cell.value or "")
            if len(val_str) > max_len:
                max_len = len(val_str)
        ws.column_dimensions[col_letter].width = max(max_len + 4, 14)

    # Fix specific wide column widths
    ws.column_dimensions["A"].width = 16  # USN
    ws.column_dimensions["B"].width = 20  # Name
    ws.column_dimensions["C"].width = 24  # Subject
    ws.column_dimensions["D"].width = 14  # Semester
    ws.column_dimensions["E"].width = 16  # Date
    ws.column_dimensions["K"].width = 30  # Teacher Remarks
    ws.column_dimensions["L"].width = 35  # AI Feedback

    # Stream out workbook as .xlsx
    stream = io.BytesIO()
    wb.save(stream)
    stream.seek(0)

    # Filename format: Folder_Name_DD-MM-YYYY.xlsx
    file_date = datetime.now().strftime("%d-%m-%Y")
    clean_folder_name = re.sub(r'[^a-zA-Z0-9_\-]', '_', folder.name).strip('_')
    filename = f"{clean_folder_name}_{file_date}.xlsx"

    return StreamingResponse(
        stream,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Access-Control-Expose-Headers": "Content-Disposition",
        },
    )

