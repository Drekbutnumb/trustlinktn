import base64, pathlib, re

root = pathlib.Path(".")
MIME = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "woff2": "font/woff2", "svg": "image/svg+xml", "webp": "image/webp"}
cache = {}

def data_uri(path):
    path = path.replace("../assets/", "assets/")
    if path not in cache:
        f = root / path
        ext = path.rsplit(".", 1)[1].lower()
        cache[path] = f"data:{MIME[ext]};base64," + base64.b64encode(f.read_bytes()).decode()
    return cache[path]

ASSET = re.compile(r"(?:\.\./)?assets/[\w./-]+\.(?:jpg|jpeg|png|woff2|svg|webp)")

def inline_assets(text):
    return ASSET.sub(lambda m: data_uri(m.group(0)), text)

g = (root / "gallery.html").read_text()
g = re.sub(r'<link rel="stylesheet" href="([^"]+)">', lambda m: "<style>\n" + (root / m.group(1)).read_text() + "\n</style>", g)
loader = g[g.index("<script>\n(async () => {"):g.index("</script>", g.index("<script>\n(async () => {")) + len("</script>")]
sections = "".join((root / f"alt/part{n}.html").read_text() for n in ["9a", 1, 2, 7, 3, 4, 8, 5, 9, 6])
scripts = "\n".join(f"<script>\n{(root / p).read_text()}\n</script>" for p in ["deck.js"] + [f"alt/part{n}.js" for n in ["9a", 1, 2, 7, 3, 4, 8, 5, 9, 6]])
assert "</script" not in "".join((root / p).read_text() for p in ["deck.js"] + [f"alt/part{n}.js" for n in ["9a", 1, 2, 7, 3, 4, 8, 5, 9, 6]])
g = g.replace(loader, scripts)
g = g.replace('<div id="crumbs"></div>', sections + '<div id="crumbs"></div>', 1)
g = inline_assets(g)
left = ASSET.findall(g)
out = root / "TrustLinkTN-alternative-slides.html"
out.write_text(g)
print(f"{out}: {len(g)/1e6:.1f} MB, {g.count('<section')} slides, {len(cache)} assets inlined, unresolved: {left[:3]}")
