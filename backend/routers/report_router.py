"""Report generation router for AutoEval application.

Generates downloadable PDF evaluation reports for approved student submissions.
"""

import io
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from database import get_db
from models import EvaluationResult, QuestionEvaluation, StudentSubmission, User, UserRole
from auth import get_current_user

router = APIRouter(prefix="/reports", tags=["Reports"])


def _check_access(submission: StudentSubmission, current_user: User) -> None:
    """Ensure the requesting user owns (or is admin of) the exam."""
    if current_user.role != UserRole.admin and submission.examination.teacher_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this report",
        )


def _fmt(val: Optional[float], decimals: int = 1) -> str:
    if val is None:
        return "—"
    return f"{val:.{decimals}f}"


@router.get("/{submission_id}/pdf")
def download_pdf_report(
    submission_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Generate and stream a PDF evaluation report for a student submission.
    Uses reportlab if available; falls back to a plain-text response.
    """
    submission = db.query(StudentSubmission).filter(StudentSubmission.id == submission_id).first()
    if not submission:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Submission with ID {submission_id} not found",
        )

    _check_access(submission, current_user)

    exam = submission.examination
    eval_res: Optional[EvaluationResult] = submission.evaluation_result
    questions = (
        db.query(QuestionEvaluation)
        .filter(QuestionEvaluation.submission_id == submission_id)
        .order_by(QuestionEvaluation.question_number)
        .all()
    )

    sub_status = submission.status.value if hasattr(submission.status, "value") else str(submission.status)
    eval_status = ""
    if eval_res:
        eval_status = eval_res.status.value if hasattr(eval_res.status, "value") else str(eval_res.status)

    generated_at = datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")
    exam_date_str = exam.exam_date.strftime("%Y-%m-%d") if exam and exam.exam_date else "—"

    # ------------------------------------------------------------------ #
    # Try to build a proper PDF with reportlab                             #
    # ------------------------------------------------------------------ #
    try:
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
        from reportlab.lib.units import cm
        from reportlab.lib import colors
        from reportlab.platypus import (
            SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable
        )

        buf = io.BytesIO()
        doc = SimpleDocTemplate(
            buf,
            pagesize=A4,
            leftMargin=2 * cm,
            rightMargin=2 * cm,
            topMargin=2 * cm,
            bottomMargin=2 * cm,
        )

        BLUE = colors.HexColor("#2563A6")
        GREY = colors.HexColor("#64748B")
        LIGHT = colors.HexColor("#F8FAFC")
        styles = getSampleStyleSheet()

        H1 = ParagraphStyle("H1", parent=styles["Heading1"], textColor=BLUE, fontSize=18, spaceAfter=4)
        H2 = ParagraphStyle("H2", parent=styles["Heading2"], textColor=BLUE, fontSize=13, spaceBefore=12, spaceAfter=4)
        NORMAL = styles["Normal"]
        SMALL = ParagraphStyle("Small", parent=NORMAL, fontSize=9, textColor=GREY)
        MONO = ParagraphStyle("Mono", parent=NORMAL, fontName="Courier", fontSize=9)

        story = []

        # Header
        story.append(Paragraph("AutoEval", H1))
        story.append(Paragraph("Student Evaluation Report", SMALL))
        story.append(HRFlowable(width="100%", thickness=1, color=BLUE, spaceAfter=10))

        # Exam Details
        story.append(Paragraph("Examination Details", H2))
        exam_data = [
            ["Examination Name", exam.name if exam else "—"],
            ["Subject", exam.subject if exam else "—"],
            ["Course / Semester", f"{exam.course or '—'} · {exam.semester or '—'}" if exam else "—"],
            ["Examination Date", exam_date_str],
            ["Maximum Marks", _fmt(exam.max_marks, 0) if exam else "—"],
        ]
        t = Table(exam_data, colWidths=[5 * cm, None])
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (0, -1), LIGHT),
            ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 10),
            ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.white, LIGHT]),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E5E7EB")),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ]))
        story.append(t)

        # Student Details
        story.append(Paragraph("Student Information", H2))
        student_data = [
            ["USN / Student ID", submission.usn],
            ["Attempt Number", str(submission.attempt_number or 1)],
            ["Submission Status", sub_status.replace("_", " ").title()],
        ]
        t2 = Table(student_data, colWidths=[5 * cm, None])
        t2.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (0, -1), LIGHT),
            ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 10),
            ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.white, LIGHT]),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E5E7EB")),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ]))
        story.append(t2)

        # Score Summary
        if eval_res:
            story.append(Paragraph("Score Summary", H2))
            pct = "—"
            if eval_res.final_total_marks is not None and eval_res.max_marks:
                pct = f"{(eval_res.final_total_marks / eval_res.max_marks) * 100:.1f}%"
            score_data = [
                ["AI Suggested Marks", _fmt(eval_res.ai_total_marks)],
                ["Teacher Final Marks", _fmt(eval_res.final_total_marks)],
                ["Maximum Marks", _fmt(eval_res.max_marks)],
                ["Percentage", pct],
                ["Evaluation Status", eval_status.replace("_", " ").title()],
            ]
            if eval_res.approved_at:
                score_data.append(["Approved At", eval_res.approved_at.strftime("%Y-%m-%d %H:%M UTC")])

            t3 = Table(score_data, colWidths=[5 * cm, None])
            t3.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (0, -1), LIGHT),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 10),
                ("ROWBACKGROUNDS", (0, 0), (-1, -1), [colors.white, LIGHT]),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E5E7EB")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]))
            story.append(t3)

        # Question-wise Results
        if questions:
            story.append(Paragraph("Question-wise Evaluation", H2))
            q_header = ["Q#", "Label", "Max", "AI Suggested", "Teacher Marks", "Text Sim", "Feedback"]
            q_rows = [q_header]
            for q in questions:
                q_rows.append([
                    str(q.question_number),
                    q.question_label or "—",
                    _fmt(q.max_marks, 0),
                    _fmt(q.ai_suggested_marks),
                    _fmt(q.teacher_marks) if q.teacher_marks is not None else "—",
                    f"{(q.text_similarity or 0) * 100:.0f}%" if q.text_similarity is not None else "—",
                    (q.ai_feedback or "")[:80],
                ])
            qt = Table(q_rows, colWidths=[1.2 * cm, 2 * cm, 1.5 * cm, 2.5 * cm, 2.5 * cm, 2 * cm, None])
            qt.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), BLUE),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT]),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#E5E7EB")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]))
            story.append(qt)

        # AI Feedback Summary
        if eval_res and eval_res.ai_feedback_summary:
            story.append(Paragraph("AI Feedback Summary", H2))
            story.append(Paragraph(eval_res.ai_feedback_summary, NORMAL))

        # Teacher Notes
        if eval_res and eval_res.teacher_notes:
            story.append(Paragraph("Teacher Notes", H2))
            story.append(Paragraph(eval_res.teacher_notes, NORMAL))

        # Improvement Suggestions
        if eval_res and eval_res.improvement_suggestions:
            story.append(Paragraph("Improvement Suggestions", H2))
            story.append(Paragraph(eval_res.improvement_suggestions, NORMAL))

        # Footer
        story.append(Spacer(1, 0.5 * cm))
        story.append(HRFlowable(width="100%", thickness=0.5, color=GREY, spaceBefore=6))
        story.append(Paragraph(f"Generated by AutoEval · {generated_at}", SMALL))

        doc.build(story)
        buf.seek(0)

        filename = f"AutoEval_Report_{submission.usn}_Attempt{submission.attempt_number or 1}.pdf"
        return StreamingResponse(
            buf,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    except ImportError:
        pass

    # ------------------------------------------------------------------ #
    # Fallback: plain-text report                                          #
    # ------------------------------------------------------------------ #
    lines = [
        "AutoEval – Student Evaluation Report",
        "=" * 50,
        f"Generated: {generated_at}",
        "",
        "EXAMINATION",
        f"  Name     : {exam.name if exam else '—'}",
        f"  Subject  : {exam.subject if exam else '—'}",
        f"  Date     : {exam_date_str}",
        f"  Max Marks: {_fmt(exam.max_marks, 0) if exam else '—'}",
        "",
        "STUDENT",
        f"  USN    : {submission.usn}",
        f"  Attempt: {submission.attempt_number or 1}",
        f"  Status : {sub_status}",
        "",
    ]

    if eval_res:
        pct = "—"
        if eval_res.final_total_marks is not None and eval_res.max_marks:
            pct = f"{(eval_res.final_total_marks / eval_res.max_marks) * 100:.1f}%"
        lines += [
            "RESULTS",
            f"  AI Suggested : {_fmt(eval_res.ai_total_marks)}",
            f"  Final Marks  : {_fmt(eval_res.final_total_marks)}",
            f"  Max Marks    : {_fmt(eval_res.max_marks)}",
            f"  Percentage   : {pct}",
            f"  Status       : {eval_status}",
            "",
        ]

    if questions:
        lines.append("QUESTION-WISE BREAKDOWN")
        for q in questions:
            lines.append(
                f"  Q{q.question_number} ({q.question_label or '—'}): "
                f"AI={_fmt(q.ai_suggested_marks)} / Teacher={_fmt(q.teacher_marks)} / Max={_fmt(q.max_marks, 0)}"
            )
            if q.ai_feedback:
                lines.append(f"    Feedback: {q.ai_feedback[:120]}")
        lines.append("")

    if eval_res and eval_res.teacher_notes:
        lines += ["TEACHER NOTES", f"  {eval_res.teacher_notes}", ""]

    text = "\n".join(lines)
    filename = f"AutoEval_Report_{submission.usn}_Attempt{submission.attempt_number or 1}.txt"
    return StreamingResponse(
        io.StringIO(text),
        media_type="text/plain",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
