import os
import subprocess
import urllib.request
import urllib.error
from pathlib import Path

ROOT = Path(os.environ.get("AGENT_ROOT", "/root/agent"))
MARKER = "# CORS также для ошибок 4xx/5xx на канале приложения"
CODE = r'''


# CORS также для ошибок 4xx/5xx на канале приложения (иначе браузер скрывает код ошибки как Failed to fetch).
@app.middleware("http")
async def app_sync_cors_errors_middleware(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/app-sync/"):
        response.headers["Access-Control-Allow-Origin"] = "*"
        response.headers["Access-Control-Allow-Methods"] = "GET, OPTIONS"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, X-Svod-App-Key, If-None-Match"
        response.headers["Access-Control-Expose-Headers"] = "ETag, X-Svod-SHA256, X-Svod-Modified, X-Svod-Projects"
        response.headers["Cache-Control"] = "no-store"
    return response
'''

path = ROOT / "app.py"
text = path.read_text(encoding="utf-8")
if MARKER not in text:
    backup = ROOT / "app.py.before_cors_fix"
    if not backup.exists():
        backup.write_text(text, encoding="utf-8")
    path.write_text(text.rstrip() + CODE, encoding="utf-8")
    print("app.py patched")
else:
    print("app.py already patched")

if os.environ.get("DRY_RUN") != "1":
    subprocess.run(["docker", "compose", "up", "-d", "--build"], cwd=str(ROOT), check=True)
    base = (ROOT / "data/public_base_url.txt").read_text(encoding="utf-8").strip().rstrip("/")
    req = urllib.request.Request(base + "/app-sync/data", headers={"x-svod-app-key": "wrong-test"})
    try:
        urllib.request.urlopen(req, timeout=30)
        raise RuntimeError("Wrong key was unexpectedly accepted")
    except urllib.error.HTTPError as e:
        if e.code != 401 or e.headers.get("access-control-allow-origin") != "*":
            raise RuntimeError(f"Unexpected response: {e.code}, headers={dict(e.headers)}")
    print("CORS fix verified on production VPS")
