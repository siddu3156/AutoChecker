import requests, json

login = requests.post("http://127.0.0.1:8000/auth/admin/login", json={"email": "admin@autoeval.in", "password": "admin@3156"}).json()
headers = {"Authorization": f"Bearer {login['access_token']}"}
res = requests.get("http://127.0.0.1:8000/evaluations/workspace/job/20060d9514fe4067a130368e5de693f2", headers=headers)
print("HTTP Status Code:", res.status_code)
job = res.json()
print("Job Keys:", list(job.keys()))
print("Status:", job.get("status"))
print("Stage:", job.get("stage"))
print("Stage Label:", job.get("stage_label"))
print("Progress:", job.get("progress"))
print("Error:", job.get("error"))
result = job.get("result")
if result:
    print("Result Keys:", list(result.keys()))
    print("submission_id:", result.get("submission_id"))
    print("ai_suggested_marks:", result.get("ai_suggested_marks"))
    print("max_marks:", result.get("max_marks"))
    print("percentage:", result.get("percentage"))
    print("question_breakdown length:", len(result.get("question_breakdown", [])))
    print("ai_feedback_bullets:", result.get("ai_feedback_bullets"))
else:
    print("Result is None!")
