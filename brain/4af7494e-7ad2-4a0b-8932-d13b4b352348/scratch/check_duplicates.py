import re
from collections import Counter

for filepath in [
    r"C:\Users\Siddaling\AutoChecker\frontend\src\pages\ExaminationEvaluation.tsx",
    r"C:\Users\Siddaling\AutoChecker\frontend\src\pages\EvaluationHistory.tsx"
]:
    with open(filepath, "r", encoding="utf-8") as f:
        text = f.read()

    declarations = re.findall(r"^(?:const|let|var|function|interface)\s+([A-Za-z0-9_]+)", text, re.MULTILINE)
    counts = Counter(declarations)
    dups = {k: v for k, v in counts.items() if v > 1}
    print(f"{filepath}:")
    print(f"  Duplicates: {dups}")
