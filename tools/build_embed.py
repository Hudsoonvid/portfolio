"""Bakes projects.json into index.html -> embed.html. Refuses to build if the page is broken."""
import json, re, subprocess, sys, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
html = (root / "index.html").read_text(encoding="utf-8")
data = json.loads((root / "projects.json").read_text(encoding="utf-8"))

for el in ('id="grid"', 'id="filters"', 'id="name"'):
    if el not in html:
        sys.exit("missing page element: " + el)
for p in data["projects"]:
    if not all(k in p for k in ("title", "type", "tags", "desc")):
        sys.exit("bad project: " + str(p))


def js(o):
    # escape "<" so project text can never close the script tag
    return json.dumps(o).replace("<", "\\u003c")


meta = {k: data[k] for k in ("name", "tagline", "about", "github")}
baked = "<script>window.PORTFOLIO_META=%s;window.PORTFOLIO_PROJECTS=%s;</script>\n" % (js(meta), js(data["projects"]))
marker = "<script>\nfunction esc"
if marker not in html:
    sys.exit("script marker not found")
out = html.replace(marker, baked + marker, 1)
csp = ("<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; "
       "script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:\">")
out = out.replace("<head>", "<head>\n" + csp, 1)

scripts = re.findall(r"<script>(.*?)</script>", out, re.S)
tmp = root / "tools" / "_check.js"
tmp.write_text("\n".join(scripts), encoding="utf-8")
try:
    r = subprocess.run(["node", "--check", str(tmp)], capture_output=True, text=True)
    if r.returncode:
        tmp.unlink()
        sys.exit("JS syntax error:\n" + r.stderr)
except FileNotFoundError:
    pass
tmp.unlink()

(root / "embed.html").write_text(out, encoding="utf-8")
print("built embed.html with", len(data["projects"]), "projects")
