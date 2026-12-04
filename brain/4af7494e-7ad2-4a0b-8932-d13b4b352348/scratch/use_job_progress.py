path = r"C:\Users\Siddaling\AutoChecker\frontend\src\pages\ExaminationEvaluation.tsx"

with open(path, "r", encoding="utf-8") as f:
    text = f.read()

target = "{(activeJobId ? (jobStageLabel || STAGE_LABELS.pending) : PROGRESS_MESSAGES[progressIdx])}"
replacement = "{(activeJobId ? `${jobStageLabel || STAGE_LABELS.pending}${jobProgress > 0 ? ` (${jobProgress}%)` : ''}` : PROGRESS_MESSAGES[progressIdx])}"

if target in text:
    text = text.replace(target, replacement, 1)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    print("SUCCESS: Updated progress indicator to use jobProgress.")
else:
    print("ERROR: Target string not found.")
