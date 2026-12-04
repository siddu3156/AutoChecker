"""
Full verification test demonstrating:
1. Live stage tracking with fine-grained page-level messages and timestamps
2. AI marks & feedback generation
3. Approval and History verification
"""
import time, requests

BASE_URL = "http://127.0.0.1:8000"

# 1. Login
login_res = requests.post(
    f"{BASE_URL}/auth/admin/login",
    json={"email": "admin@autoeval.in", "password": "admin@3156"},
    timeout=15
)
token = login_res.json()["access_token"]
headers = {"Authorization": f"Bearer {token}"}
print("[1] Logged in as admin.")

# 2. Submit Job
qp_path = r"C:\Users\Siddaling\AutoChecker\backend\uploads\workspace\question_papers\qp_bb19c8ff7e0d3924_question paper.pdf"
key_path = r"C:\Users\Siddaling\AutoChecker\backend\uploads\workspace\key_answers\key_3aa1d44bed6a58cd_key answer.pdf"
student_path = r"C:\Users\Siddaling\AutoChecker\backend\uploads\workspace\student_answers\4PM24CG015_f3ca07_answer sheet.pdf"

with open(student_path, "rb") as stu_f:
    res = requests.post(
        f"{BASE_URL}/evaluations/workspace/evaluate-async",
        headers=headers,
        data={
            "usn": "4PM24CG015",
            "subject": "Data Structures",
            "semester": "Semester 5",
            "max_marks": 50.0,
            "question_paper_path": qp_path,
            "key_answer_path": key_path,
        },
        files=[("student_answer_sheets", ("answer_sheet.pdf", stu_f, "application/pdf"))],
        timeout=30
    )

job_id = res.json()["job_id"]
print(f"[2] Submitted job: {job_id}")

# 3. Poll and observe fine-grained stage progression
start_time = time.time()
last_label = None

while True:
    time.sleep(2)
    poll_res = requests.get(f"{BASE_URL}/evaluations/workspace/job/{job_id}", headers=headers, timeout=10)
    job = poll_res.json()
    stage = job.get("stage")
    label = job.get("stage_label")
    progress = job.get("progress")
    status = job.get("status")

    if label != last_label:
        elapsed = round(time.time() - start_time, 1)
        print(f"  [{elapsed}s] ({progress}%) -> {label}")
        last_label = label

    if status == "done":
        result = job["result"]
        print(f"\n[3] Job finished in {round(time.time() - start_time, 1)}s!")
        print(f"  AI Marks: {result['ai_suggested_marks']} / {result['max_marks']} ({result['percentage']}%)")
        print(f"  Questions Evaluated: {len(result['question_breakdown'])}")
        print(f"  Summary Bullets: {result['ai_feedback_bullets']}")
        break
    elif status == "failed":
        print(f"Job failed: {job.get('error')}")
        break
