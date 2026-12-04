"""
Background Evaluation Job System for AutoEval.

Uses an in-memory job store + Python ThreadPoolExecutor so evaluation runs
independently of the HTTP request lifecycle.  No Celery / Redis required.

Job lifecycle:
  pending  -> running  -> done
                       -> failed
"""

from __future__ import annotations

import threading
import traceback
import uuid
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any, Dict, Optional

# ---------------------------------------------------------------------------
# In-memory store  {job_id: JobRecord}
# ---------------------------------------------------------------------------
_JOBS: Dict[str, dict] = {}
_JOBS_LOCK = threading.Lock()

# Max 2 concurrent evaluations (CPU-bound OCR)
_EXECUTOR = ThreadPoolExecutor(max_workers=2, thread_name_prefix="eval_worker")


# ---------------------------------------------------------------------------
# Stage labels (sent to frontend)
# ---------------------------------------------------------------------------
STAGE_LABELS = {
    "pending":          "Job queued – waiting to start…",
    "ocr_qp":           "Extracting question paper text (Tesseract)…",
    "ocr_key":          "Extracting key answer content (Tesseract)…",
    "ocr_student":      "Extracting handwritten text via TrOCR…",
    "sbert":            "Comparing answers using AI (SBERT)…",
    "clip":             "Analysing diagrams (OpenCLIP)…",
    "scoring":          "Calculating question-wise marks…",
    "saving":           "Saving evaluation to database…",
    "done":             "Evaluation complete ✓",
    "failed":           "Evaluation failed",
}


def _make_record(job_id: str, **kwargs) -> dict:
    return {
        "job_id":       job_id,
        "status":       "pending",
        "stage":        "pending",
        "stage_label":  STAGE_LABELS["pending"],
        "progress":     0,
        "result":       None,
        "error":        None,
        "created_at":   datetime.now(timezone.utc).isoformat(),
        "finished_at":  None,
        **kwargs,
    }


def _update(job_id: str, **fields) -> None:
    with _JOBS_LOCK:
        if job_id in _JOBS:
            _JOBS[job_id].update(fields)


def set_stage(job_id: str, stage: str, progress: int = 0, message: Optional[str] = None) -> None:
    now_utc = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    label = message or STAGE_LABELS.get(stage, stage)
    print(f"[{now_utc}] [EvalJob {job_id[:8]}] [{stage.upper()}] ({progress}%) {label}")
    _update(
        job_id,
        stage=stage,
        stage_label=label,
        progress=progress,
    )


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def submit_job(
    *,
    job_id: str,
    teacher,
    usn: str,
    subject: str,
    semester: str,
    max_marks: float,
    question_paper_path: str,
    key_answer_path: str,
    student_answer_paths: list,
    db_session_factory,
) -> str:
    """Submit an evaluation job and return the job_id."""

    record = _make_record(
        job_id,
        usn=usn,
        subject=subject,
        semester=semester,
        max_marks=max_marks,
    )

    with _JOBS_LOCK:
        _JOBS[job_id] = record

    future = _EXECUTOR.submit(
        _run_job,
        job_id=job_id,
        teacher=teacher,
        usn=usn,
        subject=subject,
        semester=semester,
        max_marks=max_marks,
        question_paper_path=question_paper_path,
        key_answer_path=key_answer_path,
        student_answer_paths=student_answer_paths,
        db_session_factory=db_session_factory,
    )
    # Store future so we can inspect it later if needed
    _update(job_id, _future=future)
    return job_id


def get_job(job_id: str) -> Optional[dict]:
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
        if job is None:
            return None
        # Return a copy without the internal _future key
        return {k: v for k, v in job.items() if not k.startswith("_")}


def list_active_jobs(teacher_id: int) -> list:
    with _JOBS_LOCK:
        return [
            {k: v for k, v in j.items() if not k.startswith("_")}
            for j in _JOBS.values()
            if j.get("teacher_id") == teacher_id and j.get("status") in ("pending", "running")
        ]


# ---------------------------------------------------------------------------
# Worker function (runs inside ThreadPoolExecutor thread)
# ---------------------------------------------------------------------------

def _run_job(
    *,
    job_id: str,
    teacher,
    usn: str,
    subject: str,
    semester: str,
    max_marks: float,
    question_paper_path: str,
    key_answer_path: str,
    student_answer_paths: list,
    db_session_factory,
) -> None:
    """
    Execute the full AI evaluation pipeline in a background thread.
    Updates the job record at each stage so the frontend can poll progress.
    """
    now_utc = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    print(f"[{now_utc}] [EvalJob {job_id[:8]}] Started evaluation worker for USN '{usn}', Subject '{subject}'")
    _update(job_id, status="running", teacher_id=getattr(teacher, "id", None))

    db = None
    try:
        # We need a fresh DB session in this thread
        db = db_session_factory()

        from services.evaluation_service import run_ai_evaluation_pipeline

        def progress_callback(stage: str, pct: int, msg: Optional[str] = None):
            set_stage(job_id, stage, pct, message=msg)

        set_stage(job_id, "ocr_qp", 10, "Extracting question paper text (Tesseract)…")

        result = run_ai_evaluation_pipeline(
            teacher=teacher,
            usn=usn,
            subject=subject,
            semester=semester,
            max_marks=max_marks,
            question_paper_path=question_paper_path,
            key_answer_path=key_answer_path,
            student_answer_paths=student_answer_paths,
            db=db,
            _progress_cb=progress_callback,
        )

        set_stage(job_id, "done", 100, "Evaluation complete ✓")
        _update(
            job_id,
            status="done",
            result=result,
            finished_at=datetime.now(timezone.utc).isoformat(),
        )
        fin_utc = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
        print(f"[{fin_utc}] [EvalJob {job_id[:8]}] SUCCESS – submission_id={result.get('submission_id')} – AI marks: {result.get('ai_suggested_marks')}/{result.get('max_marks')}")

    except Exception as exc:
        err_msg = str(exc)
        tb = traceback.format_exc()
        now_utc = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
        print(f"[{now_utc}] [EvalJob {job_id[:8]}] FAILED: {err_msg}\n{tb}")
        set_stage(job_id, "failed", 0, f"Evaluation error: {err_msg}")
        _update(
            job_id,
            status="failed",
            error=err_msg,
            finished_at=datetime.now(timezone.utc).isoformat(),
        )
    finally:
        if db is not None:
            try:
                db.close()
            except Exception:
                pass
