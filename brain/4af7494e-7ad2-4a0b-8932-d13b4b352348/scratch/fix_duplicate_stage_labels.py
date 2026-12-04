import re

path = r"C:\Users\Siddaling\AutoChecker\frontend\src\pages\ExaminationEvaluation.tsx"

with open(path, "r", encoding="utf-8") as f:
    content = f.read()

# Pattern matching the duplicate block
# Notice there are two STAGE_LABELS blocks and two JOB_STORAGE_KEY declarations
dup_block = """const STAGE_LABELS: Record<string, string> = {
  pending:      'Job queued – waiting to start…',
  ocr_qp:       'Extracting question paper text…',
  ocr_key:      'Extracting key answer content…',
  ocr_student:  'Extracting handwritten text from answer sheet…',
  sbert:        'Comparing answers using AI (SBERT)…',
  clip:         'Analysing diagrams (OpenCLIP)…',
  scoring:      'Calculating question-wise marks…',
  saving:       'Saving evaluation to database…',
  done:         'Evaluation complete ✓',
  failed:       'Evaluation failed',
};

const JOB_STORAGE_KEY = 'ae_active_eval_job';"""

# Let's check with regex or normalized whitespace
pattern = r"const STAGE_LABELS: Record<string, string> = \{[\s\S]*?\};\s*const JOB_STORAGE_KEY = 'ae_active_eval_job';\s*const STAGE_LABELS: Record<string, string> = \{[\s\S]*?\};\s*const JOB_STORAGE_KEY = 'ae_active_eval_job';"

single_declaration = """const STAGE_LABELS: Record<string, string> = {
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

match = re.search(pattern, content)
if match:
    new_content = content[:match.start()] + single_declaration + content[match.end():]
    with open(path, "w", encoding="utf-8") as f:
        f.write(new_content)
    print("SUCCESS: Duplicate STAGE_LABELS and JOB_STORAGE_KEY replaced with single declaration.")
else:
    print("Regex match failed, attempting substring replacement...")
    # Find all occurrences of STAGE_LABELS
    occurrences = [m.start() for m in re.finditer(r"const STAGE_LABELS", content)]
    print(f"Found {len(occurrences)} occurrences of 'const STAGE_LABELS'")
