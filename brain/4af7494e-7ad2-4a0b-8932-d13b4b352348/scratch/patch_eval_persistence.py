path = r"C:\Users\Siddaling\AutoChecker\frontend\src\pages\ExaminationEvaluation.tsx"

with open(path, "r", encoding="utf-8") as f:
    text = f.read()

# 1. Prefer job.stage_label over STAGE_LABELS[job.stage]
old_label_line = "const label = STAGE_LABELS[job.stage] || job.stage_label || job.stage || 'Processing…';"
new_label_line = "const label = job.stage_label || STAGE_LABELS[job.stage] || job.stage || 'Processing…';"

if old_label_line in text:
    text = text.replace(old_label_line, new_label_line, 1)
    print("SUCCESS: Stage label preference updated.")
else:
    # Try normalized
    import re
    text = re.sub(r"const\s+label\s*=\s*STAGE_LABELS\[job\.stage\][\s\S]*?'Processing.*?';", 
                  "const label = job.stage_label || STAGE_LABELS[job.stage] || job.stage || 'Processing…';", text)
    print("Applied regex for stage label preference.")

# 2. Save result to localStorage when done
old_done = """        if (job.status === 'done' && job.result) {
          if (pollRef.current) clearInterval(pollRef.current);
          localStorage.removeItem(JOB_STORAGE_KEY);
          setEvaluating(false);
          setActiveJobId(null);
          setEvaluationResult(job.result);"""

new_done = """        if (job.status === 'done' && job.result) {
          if (pollRef.current) clearInterval(pollRef.current);
          localStorage.removeItem(JOB_STORAGE_KEY);
          try {
            localStorage.setItem('ae_latest_eval_result', JSON.stringify(job.result));
          } catch {}
          setEvaluating(false);
          setActiveJobId(null);
          setEvaluationResult(job.result);"""

if old_done in text:
    text = text.replace(old_done, new_done, 1)
    print("SUCCESS: Result persistence in localStorage added on completion.")
else:
    print("WARNING: old_done block not matched directly, checking...")

# 3. Restore latest evaluated result on mount
old_mount = """  // ── Restore in-flight job on page load ────────────────────────────────────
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
  }, []);"""

new_mount = """  // ── Restore in-flight job or completed result on page load ───────────────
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
    } else {
      // If no active in-flight job, check for completed evaluation result
      const savedResult = localStorage.getItem('ae_latest_eval_result');
      if (savedResult) {
        try {
          const parsed = JSON.parse(savedResult);
          if (parsed && parsed.submission_id) {
            setEvaluationResult(parsed);
            if (parsed.usn) setUsn(parsed.usn);
            if (parsed.subject) setSubject(parsed.subject);
            if (parsed.semester) setSemester(parsed.semester);
          }
        } catch {}
      }
    }
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);"""

if old_mount in text:
    text = text.replace(old_mount, new_mount, 1)
    print("SUCCESS: Added result restoration on mount.")
else:
    print("WARNING: old_mount not matched directly.")

# 4. Clear ae_latest_eval_result on approve or new eval
old_approve_clean = "setEvaluationResult(null);"
new_approve_clean = """setEvaluationResult(null);
        localStorage.removeItem('ae_latest_eval_result');"""
text = text.replace(old_approve_clean, new_approve_clean, 1)

with open(path, "w", encoding="utf-8") as f:
    f.write(text)

print("Finished updating ExaminationEvaluation.tsx")
