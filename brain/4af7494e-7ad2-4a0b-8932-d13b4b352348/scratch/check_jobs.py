import requests

login = requests.post("http://127.0.0.1:8000/auth/admin/login", json={"email": "admin@autoeval.in", "password": "admin@3156"}).json()
headers = {"Authorization": f"Bearer {login['access_token']}"}

for jid in ["f97e0c3ac86047ec83c31f63d8151b4f", "257a6a4d8110431cb5b7282ceef8775d"]:
    res = requests.get(f"http://127.0.0.1:8000/evaluations/workspace/job/{jid}", headers=headers)
    if res.status_code == 200:
        d = res.json()
        print(f"Job {jid[:8]}: status={d.get('status')} | stage={d.get('stage')} | {d.get('progress')}% | label='{d.get('stage_label')}'")
    else:
        print(f"Job {jid[:8]}: HTTP {res.status_code}")
