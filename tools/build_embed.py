"""Syncs projects.json into index.html and writes embed.html (a copy with a content-security policy).

Run after editing projects.json if you want index.html itself to carry the latest data.
(The Apps Script loader injects projects.json on its own, so this is only needed for
copies of the page that are not served through Apps Script, such as embed.html.)

Refuses to write anything if the page is broken or mentions a banned word.
"""
import json, re, subprocess, sys, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
html = (root / "index.html").read_text(encoding="utf-8")
data = json.loads((root / "projects.json").read_text(encoding="utf-8"))

BLOCK = re.compile(r'(<script id="pdata" type="application/json">)[\s\S]*?(</script>)')
if not BLOCK.search(html):
    sys.exit('index.html has no <script id="pdata"> block')

for p in data["projects"]:
    if not all(k in p for k in ("title", "type", "tags", "desc")):
        sys.exit("bad project: " + str(p))
    for k in ("url", "site"):
        if p.get(k) and not p[k].startswith("https://"):
            sys.exit("%s link for %s must start with https://" % (k, p["title"]))
titles = {p["title"] for p in data["projects"]}
for t in data.get("featured", []):
    if t not in titles:
        sys.exit("featured project not found: " + t)

payload = json.dumps(data, indent=1).replace("<", "\\u003c")
html = BLOCK.sub(lambda m: m.group(1) + payload + m.group(2), html, count=1)

banned = re.compile(r"claude|anthropic|chatgpt|openai|artificial intelligence", re.I)
m = banned.search(html) or re.search(r"\bAI\b", html)
if m:
    sys.exit("banned word in page: " + m.group(0))

scripts = re.findall(r"<script>(.*?)</script>", html, re.S)
tmp = root / "tools" / "_check.js"
tmp.write_text("\n".join(scripts), encoding="utf-8")
try:
    r = subprocess.run(["node", "--check", str(tmp)], capture_output=True, text=True)
    if r.returncode:
        sys.exit("JS syntax error:\n" + r.stderr)
except FileNotFoundError:
    pass
finally:
    tmp.unlink()

csp = ("<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; "
       "script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; "
       "font-src https://fonts.gstatic.com; img-src data:; connect-src 'none'\">")
embed = html.replace("<head>", "<head>\n" + csp, 1)

(root / "index.html").write_text(html, encoding="utf-8")
(root / "embed.html").write_text(embed, encoding="utf-8")
print("synced index.html and built embed.html with %d projects" % len(data["projects"]))
