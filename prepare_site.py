import io
import os
import shutil
import urllib.request
import zipfile

LIVE_BASE = os.environ.get("LIVE_BASE", "https://svod-kuzbass-m7q2x9.netlify.app").rstrip("/")
BUNDLE_VERSION = "vps-1"
BUNDLE_URL = "https://tmpfiles.org/dl/1798197778.da2674e7ccd4089f/wAAOPRpkx32V/svod-site-vps1.zip"
META_TAG = '<meta name="svod-bundle" content="' + BUNDLE_VERSION + '">'
ASSETS = ["index.html", "manifest.json", "sw.js", "icon-192.png", "icon-512.png", "apple-touch-icon.png"]


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "curl/8.0"})
    with urllib.request.urlopen(req, timeout=90) as r:
        return r.read()


if os.path.exists("dist"):
    shutil.rmtree("dist")
os.makedirs("dist")

live_html = fetch(LIVE_BASE + "/").decode("utf-8", errors="replace")
if META_TAG in live_html:
    # Уже опубликована эта сборка: берём текущую прод-версию, не обращаясь к временной ссылке.
    for name in ASSETS:
        data = fetch(LIVE_BASE + "/" + name)
        with open(os.path.join("dist", name), "wb") as f:
            f.write(data)
else:
    # Первая сборка новой версии: ставим проверенный архив целиком.
    raw_zip = fetch(BUNDLE_URL)
    with zipfile.ZipFile(io.BytesIO(raw_zip)) as z:
        z.extractall("dist")

shutil.copy2("_headers", "dist/_headers")
with open("dist/index.html", "r", encoding="utf-8") as f:
    built_html = f.read()
assert META_TAG in built_html, "В сборке нет нужной версии автообновления VPS"
print("Site prepared:", BUNDLE_VERSION, "files:", len(os.listdir("dist")))
