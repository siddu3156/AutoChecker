"""Scoring module for AutoEval application.

Provides deterministic, evidence-based score calculations combining textual
and diagram similarities, total score aggregations, and graded qualitative feedback.
"""

from typing import List, Dict, Any


def calculate_question_score(
    text_similarity: float,  # 0.0 to 1.0
    diagram_similarity: float,  # 0.0 to 1.0  
    max_marks: float,
    text_weight: float,
    diagram_weight: float,
    question_type: str = "both"  # "text", "diagram", or "both"
) -> Dict[str, float]:
    """
    Calculate the AI-suggested score for an individual question based on text and diagram similarities.

    Logic:
    - Normalizes weights if text_weight + diagram_weight != 1.0
    - If question_type == 'text': uses only text_similarity
    - If question_type == 'diagram': uses only diagram_similarity
    - If question_type == 'both': computes weighted sum
    - Clamps combined_similarity to [0.0, 1.0]
    - Returns suggested marks rounded to 1 decimal place alongside all metrics.
    """
    q_type = (question_type or "both").strip().lower()

    # Clamp raw similarities to [0.0, 1.0]
    text_sim = max(0.0, min(1.0, float(text_similarity)))
    diag_sim = max(0.0, min(1.0, float(diagram_similarity)))

    # Normalize weights
    total_weight = text_weight + diagram_weight
    if total_weight > 0:
        norm_text_weight = text_weight / total_weight
        norm_diag_weight = diagram_weight / total_weight
    else:
        norm_text_weight = 0.5
        norm_diag_weight = 0.5

    # Compute combined similarity based on question_type
    if q_type == "text":
        combined_similarity = text_sim
    elif q_type == "diagram":
        combined_similarity = diag_sim
    else:  # "both" or default
        combined_similarity = (text_sim * norm_text_weight) + (diag_sim * norm_diag_weight)

    # Clamp combined similarity to [0.0, 1.0]
    combined_similarity = max(0.0, min(1.0, combined_similarity))

    # Calculate marks
    ai_suggested_marks = round(combined_similarity * float(max_marks), 1)

    return {
        "text_similarity": round(text_sim, 4),
        "diagram_similarity": round(diag_sim, 4),
        "combined_similarity": round(combined_similarity, 4),
        "ai_suggested_marks": float(ai_suggested_marks),
        "max_marks": float(max_marks),
    }


def calculate_total_score(question_scores: List[Dict[str, Any]]) -> Dict[str, float]:
    """
    Sum ai_suggested_marks and max_marks across all questions.
    Returns: {"ai_total": float, "max_total": float, "percentage": float}
    """
    ai_total = round(sum(float(q.get("ai_suggested_marks", 0.0)) for q in question_scores), 1)
    max_total = round(sum(float(q.get("max_marks", 0.0)) for q in question_scores), 1)

    if max_total > 0:
        percentage = round((ai_total / max_total) * 100.0, 2)
    else:
        percentage = 0.0

    return {
        "ai_total": float(ai_total),
        "max_total": float(max_total),
        "percentage": float(percentage),
    }


def generate_feedback(text_similarity: float, diagram_similarity: float, question_label: str) -> str:
    """
    Generate evidence-based qualitative feedback string based on similarity scores.
    Never invents arbitrary assertions; statements correspond directly to score intervals.
    """
    label = question_label or "the question"
    text_sim = max(0.0, min(1.0, float(text_similarity)))
    diag_sim = max(0.0, min(1.0, float(diagram_similarity)))

    feedback_parts: List[str] = []

    # Textual similarity assessment
    if text_sim >= 0.85:
        feedback_parts.append(
            f"The textual answer for {label} demonstrates comprehensive coverage of expected key concepts and terminology."
        )
    elif text_sim >= 0.70:
        feedback_parts.append(
            f"The textual answer for {label} covers most core concepts accurately with minor gaps in depth."
        )
    elif text_sim >= 0.50:
        feedback_parts.append(
            f"The textual answer for {label} exhibits moderate alignment with the reference; several key explanations are missing."
        )
    elif text_sim >= 0.30:
        feedback_parts.append(
            f"The textual answer for {label} shows limited coverage of key concepts."
        )
    else:
        feedback_parts.append(
            f"The textual answer for {label} shows minimal coverage of required concepts compared to the reference answer."
        )

    # Diagram similarity assessment (if diagram was evaluated)
    if diag_sim > 0.0:
        if diag_sim >= 0.85:
            feedback_parts.append(
                "The submitted diagram closely matches the reference in structure, components, and layout."
            )
        elif diag_sim >= 0.60:
            feedback_parts.append(
                "The submitted diagram captures primary structural elements with minor deviations from the reference."
            )
        else:
            feedback_parts.append(
                "The submitted diagram shows noticeable divergence from the reference illustration."
            )

    return " ".join(feedback_parts)
