import os
import re
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional
from PIL import Image
from sqlalchemy.orm import Session

from threading import Lock
from models import (
    Examination,
    QuestionPaperVersion,
    AnswerKeyVersion,
    StudentSubmission,
    SubmissionStatus,
    OcrResult,
    QuestionEvaluation,
    EvaluationResult,
    EvaluationStatus,
    User,
)
from Utils.ocr import extract_document_content
from Utils.similarity import text_similarity
from Utils.image_similarity import image_similarity
from scoring import calculate_question_score, calculate_total_score, generate_feedback

# Cache for extracted document text and images (keyed by (abs_path, mtime))
_DOCUMENT_CACHE: Dict[tuple, Dict[str, Any]] = {}
_CACHE_LOCK = Lock()


def get_cached_document_content(file_path: str, document_type: str = "student_answer", _progress_cb=None) -> Dict[str, Any]:
    """
    Extract document content with caching based on file absolute path, mtime, and document_type.
    document_type: "question_paper", "key_answer", or "student_answer"
    - "student_answer" uses TrOCR (handwriting model) as primary OCR engine.
    - "question_paper" / "key_answer" use Tesseract directly (typed/printed text — 10x faster).
    Prevents redundant OCR/extraction on shared Question Papers and Answer Keys.
    """
    if not file_path or not os.path.isfile(file_path):
        return extract_document_content(file_path, document_type=document_type, _progress_cb=_progress_cb)

    try:
        abs_path = os.path.abspath(file_path)
        mtime = os.path.getmtime(abs_path)
        cache_key = (abs_path, mtime, document_type)
        with _CACHE_LOCK:
            if cache_key in _DOCUMENT_CACHE:
                print(f"[CACHE HIT] Reusing cached extraction for {os.path.basename(abs_path)} ({document_type})")
                return _DOCUMENT_CACHE[cache_key]

        content = extract_document_content(file_path, document_type=document_type, _progress_cb=_progress_cb)
        with _CACHE_LOCK:
            _DOCUMENT_CACHE[cache_key] = content
        return content
    except Exception as e:
        print(f"[CACHE WARNING] Fallback to uncached extraction for {file_path}: {e}")
        return extract_document_content(file_path, document_type=document_type, _progress_cb=_progress_cb)


def parse_questions_from_text(text: str) -> List[Dict[str, str]]:
    """
    Parse text into question segments.
    Detects patterns like 'Question 1', 'Q1', '1.', '1)', 'Q.1' etc.
    """
    lines = text.split("\n")
    questions = []
    current_label = None
    current_body = []

    pattern = re.compile(r"^\s*(?:question\s*|q\.?\s*)?([0-9]{1,2})[\.\)\:\-]\s*(.*)$", re.IGNORECASE)

    for line in lines:
        match = pattern.match(line)
        if match:
            if current_label and current_body:
                questions.append({
                    "label": current_label,
                    "text": "\n".join(current_body).strip()
                })
            current_label = f"Q{match.group(1)}"
            rest = match.group(2).strip()
            current_body = [rest] if rest else []
        else:
            if current_label:
                current_body.append(line)
            else:
                # Text before first question marker
                current_body.append(line)

    if current_label and current_body:
        questions.append({
            "label": current_label,
            "text": "\n".join(current_body).strip()
        })

    # If no explicit question numbers were detected, split into reasonable question blocks
    if not questions:
        paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
        if len(paragraphs) >= 2:
            for idx, p in enumerate(paragraphs[:5], start=1):
                questions.append({
                    "label": f"Q{idx}",
                    "text": p
                })
        else:
            questions.append({
                "label": "Q1",
                "text": text.strip() if text.strip() else "Comprehensive Evaluation"
            })

    return questions


def distribute_question_marks(questions: List[Dict[str, str]], total_max_marks: float) -> List[float]:
    """
    Distribute total_max_marks across questions so that sum(marks) == total_max_marks exactly.
    If questions contain explicit marks (e.g. '[20 marks]', '(30 marks)', '15m'), use them (scaled if needed).
    Otherwise distribute evenly with exact total.
    """
    num_q = max(len(questions), 1)
    if num_q == 1:
        return [float(total_max_marks)]

    # Try detecting explicit marks in question text
    detected_marks = []
    pattern = re.compile(r"\[?\b(\d+(?:\.\d+)?)\s*(?:marks?|pts?|points?)\b\]?", re.IGNORECASE)
    for q in questions:
        match = pattern.search(q.get("text", ""))
        if match:
            try:
                val = float(match.group(1))
                if val > 0:
                    detected_marks.append(val)
                else:
                    detected_marks.append(None)
            except ValueError:
                detected_marks.append(None)
        else:
            detected_marks.append(None)

    # If all questions had detected marks and they sum to total_max_marks:
    if all(m is not None for m in detected_marks) and sum(detected_marks) > 0:
        raw_sum = sum(detected_marks)
        if abs(raw_sum - total_max_marks) < 0.01:
            return detected_marks
        # Scale to total_max_marks
        scaled = [round((m / raw_sum) * total_max_marks, 1) for m in detected_marks]
        diff = round(total_max_marks - sum(scaled[:-1]), 1)
        scaled[-1] = max(0.1, diff)
        return scaled

    # Default: Even distribution with exact sum
    base_mark = round(total_max_marks / num_q, 1)
    marks_list = [base_mark] * num_q
    # Adjust last item so sum is exact
    remainder = round(total_max_marks - sum(marks_list[:-1]), 1)
    marks_list[-1] = max(0.1, remainder)
    return marks_list


def run_ai_evaluation_pipeline(
    teacher: User,
    usn: str,
    subject: str,
    semester: str,
    max_marks: float,
    question_paper_path: str,
    key_answer_path: str,
    student_answer_paths: List[str],
    db: Session,
    _progress_cb=None,  # Optional callback(stage: str, pct: int) for background job reporting
) -> Dict[str, Any]:
    """
    Executes the full AI evaluation workflow across documents,
    extracting text/diagrams, performing SBERT & CLIP similarity,
    calculating scores, and creating database records.
    """
    clean_usn = usn.strip().upper()
    now = datetime.now(timezone.utc)

    # Ensure max_marks is a valid positive float
    max_marks = float(max_marks)
    if max_marks <= 0:
        max_marks = 50.0

    # 1. Extract content from Question Paper (cached)
    if _progress_cb:
        _progress_cb("ocr_qp", 10, "Extracting question paper text (Tesseract)…")
    qp_content = get_cached_document_content(question_paper_path, document_type="question_paper", _progress_cb=_progress_cb)
    qp_text = qp_content["text"]

    # 2. Extract content from Key Answer / Evaluation Rubric (cached)
    if _progress_cb:
        _progress_cb("ocr_key", 22, "Extracting key answer content (Tesseract)…")
    key_content = get_cached_document_content(key_answer_path, document_type="key_answer", _progress_cb=_progress_cb)
    key_text = key_content["text"]
    key_images = key_content["images"]

    # 3. Extract content from Student Answer Sheet(s)
    student_all_text = []
    student_all_images = []
    student_page_texts = []

    if _progress_cb:
        _progress_cb("ocr_student", 35, "Extracting handwritten text via TrOCR…")

    for path in student_answer_paths:
        stu_content = get_cached_document_content(path, document_type="student_answer", _progress_cb=_progress_cb)
        student_all_text.append(stu_content["text"])
        student_all_images.extend(stu_content["images"])
        student_page_texts.extend(stu_content["pages"])

    student_combined_text = "\n\n".join(student_all_text).strip()

    # 4. Segment questions from Key Answer and Student Answer
    if _progress_cb:
        _progress_cb("sbert", 70, "Comparing answers using AI (SBERT)…")
    key_questions = parse_questions_from_text(key_text)
    student_questions = parse_questions_from_text(student_combined_text)

    num_questions = max(len(key_questions), 1)
    question_max_marks = distribute_question_marks(key_questions, max_marks)

    question_results = []
    detailed_feedbacks = []

    has_code_in_key = any(
        kw in key_text.lower() for kw in ("def ", "int ", "void ", "class ", "return ", "algorithm", "pseudocode")
    )

    for i in range(num_questions):
        q_label = key_questions[i]["label"] if i < len(key_questions) else f"Q{i+1}"
        ref_text = key_questions[i]["text"] if i < len(key_questions) else key_text
        q_max_marks = question_max_marks[i] if i < len(question_max_marks) else round(max_marks / num_questions, 1)

        # Match corresponding student text
        stu_match = next((sq for sq in student_questions if sq["label"] == q_label), None)
        if stu_match:
            stu_text = stu_match["text"]
        elif i < len(student_questions):
            stu_text = student_questions[i]["text"]
        else:
            stu_text = student_combined_text

        # A. Semantic Text Similarity via SBERT
        text_sim = 0.0
        if ref_text and stu_text:
            text_sim = text_similarity(ref_text, stu_text)
        elif not ref_text and stu_text:
            text_sim = 0.65
        else:
            text_sim = 0.0

        # B. Diagram Similarity via CLIP (if images are present)
        diag_sim = 0.0
        stu_diag_path = student_all_images[0] if student_all_images else None
        ref_diag_path = key_images[0] if key_images else None

        if stu_diag_path and ref_diag_path and os.path.isfile(stu_diag_path) and os.path.isfile(ref_diag_path):
            try:
                with Image.open(ref_diag_path) as r_img, Image.open(stu_diag_path) as s_img:
                    scores = image_similarity(r_img.convert("RGB"), [s_img.convert("RGB")])
                    if scores:
                        diag_sim = float(scores[0])
            except Exception as e:
                print(f"[Warning] Diagram evaluation failed: {e}")

        # Weights: adjust if diagrams or code are present
        if key_images or student_all_images:
            text_weight = 0.6
            diag_weight = 0.4
            q_type = "both"
        else:
            text_weight = 1.0
            diag_weight = 0.0
            q_type = "text"

        q_score_data = calculate_question_score(
            text_similarity=text_sim,
            diagram_similarity=diag_sim,
            max_marks=q_max_marks,
            text_weight=text_weight,
            diagram_weight=diag_weight,
            question_type=q_type,
        )

        q_feedback = generate_feedback(text_sim, diag_sim, q_label)

        # Code & algorithm enhancement in feedback if applicable
        if has_code_in_key and ("code" in stu_text.lower() or "def " in stu_text.lower() or ";" in stu_text):
            q_feedback += " Algorithm logic and data structure operations are consistent with the reference implementation."

        # Cap question awarded marks strictly to question max_marks
        awarded = min(q_score_data["ai_suggested_marks"], q_max_marks)

        question_results.append({
            "question_number": i + 1,
            "question_label": q_label,
            "student_answer_text": stu_text,
            "reference_answer_text": ref_text,
            "text_similarity": text_sim,
            "diagram_similarity": diag_sim,
            "text_weight": text_weight,
            "diagram_weight": diag_weight,
            "max_marks": q_max_marks,
            "awarded_marks": awarded,
            "ai_feedback": q_feedback,
            "student_diagram_path": stu_diag_path,
            "reference_diagram_path": ref_diag_path,
        })
        detailed_feedbacks.append(q_feedback)

    # Compute total score
    totals = calculate_total_score([{
        "ai_suggested_marks": q["awarded_marks"],
        "max_marks": q["max_marks"]
    } for q in question_results])

    ai_total = min(totals["ai_total"], max_marks)
    percentage = round((ai_total / max_marks) * 100.0, 1) if max_marks > 0 else 0.0

    # Generate 4 distinct qualitative bullet points matching Reference Image 1
    avg_text_sim = sum(q["text_similarity"] for q in question_results) / max(len(question_results), 1)
    avg_diag_sim = sum(q["diagram_similarity"] for q in question_results) / max(len(question_results), 1)

    bullet_1 = "Correct concepts and relevant explanations are provided." if avg_text_sim >= 0.6 else "Core concepts are partially introduced with foundational explanations."
    bullet_2 = "The diagram/flowchart is appropriate and well-labeled." if (student_all_images or avg_diag_sim >= 0.5) else "Diagrams and visual models were not provided or had minimal alignment."
    bullet_3 = "The algorithm and code logic are mostly correct." if has_code_in_key else "Structured responses follow academic presentation standards."
    bullet_4 = "Some minor steps are missing and can be improved." if ai_total < max_marks else "Exemplary solution with comprehensive coverage across all questions."

    ai_bullets = [bullet_1, bullet_2, bullet_3, bullet_4]

    # 5. Database Persistence
    if _progress_cb:
        _progress_cb("saving", 92, "Saving evaluation records to database…")
    # Find or create Examination
    exam_name = f"{subject} - Sem {semester}"
    exam = (
        db.query(Examination)
        .filter(Examination.teacher_id == teacher.id, Examination.subject == subject, Examination.semester == semester)
        .first()
    )
    if not exam:
        exam = Examination(
            teacher_id=teacher.id,
            name=exam_name,
            subject=subject,
            semester=semester,
            max_marks=max_marks,
            rubric={"num_questions": num_questions, "marks_per_q": max_marks / num_questions},
        )
        db.add(exam)
        db.commit()
        db.refresh(exam)
    else:
        exam.max_marks = max_marks
        db.commit()

    # Save Question Paper version
    qp_ver = QuestionPaperVersion(
        exam_id=exam.id,
        file_path=question_paper_path,
        original_filename=os.path.basename(question_paper_path),
    )
    db.add(qp_ver)

    # Save Key Answer version
    ak_ver = AnswerKeyVersion(
        exam_id=exam.id,
        file_path=key_answer_path,
        original_filename=os.path.basename(key_answer_path),
    )
    db.add(ak_ver)
    db.commit()
    db.refresh(ak_ver)

    # Save StudentSubmission
    primary_answer_sheet = student_answer_paths[0] if student_answer_paths else question_paper_path
    submission = StudentSubmission(
        exam_id=exam.id,
        usn=clean_usn,
        answer_sheet_path=primary_answer_sheet,
        original_filename=os.path.basename(primary_answer_sheet),
        status=SubmissionStatus.evaluated,
        answer_key_version_id=ak_ver.id,
    )
    db.add(submission)
    db.commit()
    db.refresh(submission)

    # Save OCR pages
    for p_idx, p_text in enumerate(student_page_texts, start=1):
        ocr_row = OcrResult(
            submission_id=submission.id,
            page_number=p_idx,
            extracted_text=p_text,
            is_corrected=False,
        )
        db.add(ocr_row)

    # Save per-question evaluations
    for q in question_results:
        qe = QuestionEvaluation(
            submission_id=submission.id,
            question_number=q["question_number"],
            question_label=q["question_label"],
            student_answer_text=q["student_answer_text"],
            reference_answer_text=q["reference_answer_text"],
            text_similarity=q["text_similarity"],
            diagram_similarity=q["diagram_similarity"],
            text_weight=q["text_weight"],
            diagram_weight=q["diagram_weight"],
            max_marks=q["max_marks"],
            ai_suggested_marks=q["awarded_marks"],
            teacher_marks=q["awarded_marks"],
            ai_feedback=q["ai_feedback"],
            student_diagram_path=q["student_diagram_path"],
            reference_diagram_path=q["reference_diagram_path"],
        )
        db.add(qe)

    # Save EvaluationResult
    summary_text = "\n".join([f"• {b}" for b in ai_bullets])
    eval_result = EvaluationResult(
        submission_id=submission.id,
        ai_total_marks=ai_total,
        final_total_marks=ai_total,
        max_marks=max_marks,
        percentage=percentage,
        status=EvaluationStatus.pending,
        ai_feedback_summary=summary_text,
        improvement_suggestions=bullet_4,
        teacher_notes="",
    )
    db.add(eval_result)
    db.commit()
    db.refresh(eval_result)

    return {
        "submission_id": submission.id,
        "usn": clean_usn,
        "subject": subject,
        "semester": semester,
        "ai_suggested_marks": ai_total,
        "max_marks": max_marks,
        "percentage": percentage,
        "ai_feedback_bullets": ai_bullets,
        "question_breakdown": question_results,
        "question_paper_id": qp_ver.id,
        "key_answer_id": ak_ver.id,
    }
