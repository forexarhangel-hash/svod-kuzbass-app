import os
import shutil
import urllib.request

LIVE_BASE = os.environ.get("LIVE_BASE", "https://svod-kuzbass-m7q2x9.netlify.app").rstrip("/")
BUNDLE_VERSION = "vps-2"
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
    # Эта версия уже на проде — берём опубликованные файлы без повторного патчинга.
    for name in ASSETS:
        with open(os.path.join("dist", name), "wb") as f:
            f.write(fetch(LIVE_BASE + "/" + name))
else:
    # Берём живой index.html и заменяем только слой работы с данными.
    pos = live_html.rfind("(async function(){")
    assert pos > 0, "Не найден стартовый скрипт приложения"
    live_html = live_html[:pos] + "if(false)(async function(){" + live_html[pos + len("(async function(){"):] 
    if 'name="svod-bundle"' not in live_html:
        live_html = live_html.replace("<title>Свод добычи Кузбасса</title>", META_TAG + "<title>Свод добычи Кузбасса</title>", 1)
    else:
        import re
        live_html = re.sub(r'<meta name="svod-bundle" content="[^"]+">', META_TAG, live_html, count=1)
    override_js = open("vps_override.js", "r", encoding="utf-8").read()
    script_tag = "\n<script>\n" + override_js + "\n</script>\n"
    live_html = live_html.replace("</body>", script_tag + "</body>", 1)
    with open("dist/index.html", "w", encoding="utf-8") as f:
        f.write(live_html)
    for name in ASSETS[1:]:
        with open(os.path.join("dist", name), "wb") as f:
            f.write(fetch(LIVE_BASE + "/" + name))

shutil.copy2("sw_vps.js", "dist/sw.js")
shutil.copy2("_headers", "dist/_headers")
with open("dist/index.html", "r", encoding="utf-8") as f:
    built = f.read()
assert META_TAG in built
print("Site prepared:", BUNDLE_VERSION, "files:", len(os.listdir("dist")))
