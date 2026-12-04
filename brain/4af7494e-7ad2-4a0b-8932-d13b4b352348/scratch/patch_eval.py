"""
Patch ExaminationEvaluation.tsx to add async job polling (Part 3 & 4).
"""
import re

path = r"C:\Users\Siddaling\AutoChecker\frontend\src\pages\ExaminationEvaluation.tsx"

with open(path, "r", encoding="utf-8") as f:
    src = f.read()

original = src

# ── 1. Add STAGE_LABELS constant and JOB_STORAGE_KEY after PROGRESS_MESSAGES ──
target_after = "  'Finalizing evaluation...',\n];"
insert_block = """  'Finalizing evaluation...',
];

const STAGE_LABELS: Record<string, string> = {
  pending:      'Job queued – waiting to start…',
  ocr_qp:       'Extracting question paper text (Tesseract)…',
  ocr_key:      'Extracting key answer content (Tesseract)…',
  ocr_student:  'Extracting handwritten text via TrOCR…',
  sbert:        'Comparing answers using AI (SBERT)…',
  clip:         'Analysing diagrams (OpenCLIP)…',
  scoring:      'Calculating question-wise marks…',
  saving:       'Saving evaluation to database…',
  done:         'Evaluation complete ✓',
  failed:       'Evaluation failed',
};

const JOB_STORAGE_KEY = 'ae_active_eval_job';"""

src = src.replace(target_after, insert_block, 1)

# ── 2. Add async job state right after evaluationResult state ──
old_state = "  const [evaluationResult, setEvaluationResult] = useState<EvaluationData | null>(null);"
new_state = """  const [evaluationResult, setEvaluationResult] = useState<EvaluationData | null>(null);

  // ── Async Job Tracking ───────────────────────────────────────────────────
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobStageLabel, setJobStageLabel] = useState('');
  const [jobProgress, setJobProgress] = useState(0);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);"""

src = src.replace(old_state, new_state, 1)

# ── 3. Add polling useEffect after the existing "Update finalMarks" useEffect ──
old_effect = """  // Update finalMarks when new evaluation arrives
  useEffect(() => {
    if (evaluationResult) {
      setFinalMarks(String(evaluationResult.ai_suggested_marks));
      setReviewRemarks('');
      setApproveSuccess('');
    }
  }, [evaluationResult]);"""

new_effect = """  // Update finalMarks when new evaluation arrives
  useEffect(() => {
    if (evaluationResult) {
      setFinalMarks(String(evaluationResult.ai_suggested_marks));
      setReviewRemarks('');
      setApproveSuccess('');
    }
  }, [evaluationResult]);

  // ── Restore in-flight job on page load ────────────────────────────────────
  useEffect(() => {
    const stored = localStorage.getItem(JOB_STORAGE_KEY);
    if (stored) {
      try {
        const { jobId } = JSON.parse(stored);
        if (jobId) {
          setActiveJobId(jobId);
          setEvaluating(true);
          setJobStageLabel('Resuming evaluation job…');
        }
      } catch {}
    }
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  // ── Poll backend when activeJobId is set ──────────────────────────────────
  useEffect(() => {
    if (!activeJobId) return;
    if (pollRef.current) clearInterval(pollRef.current);

    const poll = async () => {
      try {
        const res = await api.get(`/evaluations/workspace/job/${activeJobId}`, { timeout: 10000 });
        const job = res.data;
        const label = STAGE_LABELS[job.stage] || job.stage_label || job.stage || 'Processing…';
        setJobStageLabel(label);
        setJobProgress(job.progress ?? 0);

        if (job.status === 'done' && job.result) {
          if (pollRef.current) clearInterval(pollRef.current);
          localStorage.removeItem(JOB_STORAGE_KEY);
          setEvaluating(false);
          setActiveJobId(null);
          setEvaluationResult(job.result);
          setEvalSuccess('Evaluation completed successfully! Review the AI suggested marks and feedback.');
          if (job.result.stored_question_paper_path) setStoredQpPath(job.result.stored_question_paper_path);
          if (job.result.stored_key_answer_path) setStoredKeyPath(job.result.stored_key_answer_path);
        } else if (job.status === 'failed') {
          if (pollRef.current) clearInterval(pollRef.current);
          localStorage.removeItem(JOB_STORAGE_KEY);
          setEvaluating(false);
          setActiveJobId(null);
          setEvaluationError(job.error || 'Evaluation failed. Please check your files and try again.');
        }
      } catch (err: any) {
        // Network glitch — keep polling; don't stop unless 404
        if (err.response?.status === 404) {
          if (pollRef.current) clearInterval(pollRef.current);
          localStorage.removeItem(JOB_STORAGE_KEY);
          setEvaluating(false);
          setActiveJobId(null);
          setEvaluationError('Evaluation job not found on server. Please try again.');
        }
      }
    };

    poll(); // immediate first check
    pollRef.current = setInterval(poll, 3000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [activeJobId]);"""

src = src.replace(old_effect, new_effect, 1)

# ── 4. Replace handleEvaluate API call with async variant ──
old_call = """      const res = await api.post('/evaluations/workspace/evaluate', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 300000,
      });

      setEvaluationResult(res.data);
      setEvalSuccess('Evaluation completed successfully! Review the suggested marks and feedback on the right.');
      if (res.data.stored_question_paper_path) {
        setStoredQpPath(res.data.stored_question_paper_path);
      }
      if (res.data.stored_key_answer_path) {
        setStoredKeyPath(res.data.stored_key_answer_path);
      }
    } catch (err: any) {
      console.error('Evaluation failed:', err);
      setEvaluationError(err.response?.data?.detail || 'Evaluation failed. Please check the uploaded files and try again.');
    } finally {
      clearInterval(progressTimer);
      setEvaluating(false);
    }"""

new_call = """      const res = await api.post('/evaluations/workspace/evaluate-async', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 60000, // 60s just to upload files and get job_id
      });

      const jobId: string = res.data.job_id;
      // Persist job in localStorage so navigation doesn't lose it
      localStorage.setItem(JOB_STORAGE_KEY, JSON.stringify({ jobId }));
      if (res.data.stored_question_paper_path) setStoredQpPath(res.data.stored_question_paper_path);
      if (res.data.stored_key_answer_path) setStoredKeyPath(res.data.stored_key_answer_path);

      // Start polling (useEffect watches activeJobId)
      setActiveJobId(jobId);
      setJobStageLabel('Job queued – waiting to start…');
      setJobProgress(0);
      // Note: setEvaluating(false) is called by polling effect when done/failed
    } catch (err: any) {
      console.error('Evaluation submission failed:', err);
      setEvaluationError(err.response?.data?.detail || 'Evaluation failed. Please check the uploaded files and try again.');
      setEvaluating(false);
    } finally {
      clearInterval(progressTimer);
      // Do NOT call setEvaluating(false) here — polling effect owns that
    }"""

src = src.replace(old_call, new_call, 1)

# ── 5. Replace PROGRESS_MESSAGES[progressIdx] display with real stage label ──
old_progress_display = "PROGRESS_MESSAGES[progressIdx]"
new_progress_display = "(activeJobId ? (jobStageLabel || STAGE_LABELS.pending) : PROGRESS_MESSAGES[progressIdx])"
src = src.replace(old_progress_display, new_progress_display)

# Verify changes were made
changes = 0
if "JOB_STORAGE_KEY" in src: changes += 1
if "activeJobId" in src: changes += 1
if "evaluate-async" in src: changes += 1
if "pollRef" in src: changes += 1

print(f"Patches applied: {changes}/4")

if changes >= 3:
    with open(path, "w", encoding="utf-8") as f:
        f.write(src)
    print("File updated successfully.")
else:
    print("WARNING: Not all patches applied. Check targets.")
    # Show which failed
    if "JOB_STORAGE_KEY" not in src: print("  MISSING: JOB_STORAGE_KEY")
    if "activeJobId" not in src: print("  MISSING: activeJobId")
    if "evaluate-async" not in src: print("  MISSING: evaluate-async")
    if "pollRef" not in src: print("  MISSING: pollRef")
