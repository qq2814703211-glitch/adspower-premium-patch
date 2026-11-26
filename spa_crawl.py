#!/usr/bin/env python3
"""Mirror the AdsPower remote SPA (app-global.adspower.net) into spa/.

BFS over static asset references, 8 workers, retries, 404-tolerant.
"""
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

BASE = "https://app-global.adspower.net"
HOST = "app-global.adspower.net"
ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "spa")
PROXY = "http://127.0.0.1:7897"
WORKERS = 8
ATTEMPTS = 3  # 1 try + 2 retries

UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")

# body the SPA server returns (200) for any unknown path -- history fallback
INDEX_BYTES = open(os.path.join(ROOT, "spa_index.html"), "rb").read()

# ---------------------------------------------------------------- extraction
RE_IMPORT_REL = re.compile(r"""(?:import|from)\s*\(?\s*["'](\.[^"'\n]+?)["']""")
RE_ABS_STATIC = re.compile(r"""["'(](\/static\/[^"'\s)\\]{1,300})["')]""")
RE_BARE_STATIC = re.compile(
    r"""["'(]((?:static)\/(?:js|css|img|images|png|gif|svg|jpg|jpeg|webp|fonts|font|media|json|wasm|lottie)\/[^"'\s)\\]{1,300})["')]""")
RE_CSS_URL = re.compile(r"""url\(\s*["']?([^"')]{1,300}?)["']?\s*\)""")
RE_HTML_ATTR = re.compile(r"""(?:src|href)\s*=\s*["']([^"'#]{1,300})["']""")
RE_ANY_REL = re.compile(r"""["'](\.\.?\/[^"'\s]{1,300})["']""")

ASSET_EXT = {
    ".js", ".mjs", ".css", ".png", ".gif", ".svg", ".jpg", ".jpeg", ".webp",
    ".woff", ".woff2", ".ttf", ".otf", ".eot", ".json", ".wasm", ".lottie",
    ".mp3", ".mp4", ".webm", ".ico", ".avif", ".bmp",
}
TEXT_EXT = {".js", ".mjs", ".css", ".html", ".json", ".svg", ".txt"}


def extract(text):
    """Yield raw reference strings found in a text asset."""
    for rx in (RE_IMPORT_REL, RE_ANY_REL, RE_ABS_STATIC, RE_BARE_STATIC,
               RE_CSS_URL, RE_HTML_ATTR):
        for m in rx.finditer(text):
            yield m.group(1)


def resolve(ref, page_url):
    ref = ref.strip().strip('"\'')
    if not ref or ref.startswith(("data:", "blob:", "javascript:", "mailto:",
                                  "tel:", "#", "//fonts.", "http://", "https://")):
        return None
    if ref.startswith("static/"):
        ref = "/" + ref
    # paths that only exist as client-side routes / other apps' assets
    if ref.startswith(("/assets/", "/node_modules/", "/shims/")):
        return None
    url = urllib.parse.urljoin(page_url, ref)
    p = urllib.parse.urlsplit(url)
    if p.netloc != HOST:
        return None
    if p.path.startswith(("/assets/", "/node_modules/", "/shims/")):
        return None
    path = p.path
    if not path or path.endswith("/"):
        path = path + "index.html"
    ext = os.path.splitext(path)[1].lower()
    if ext and ext not in ASSET_EXT:
        return None
    if not ext and not path.endswith("index.html"):
        return None
    return urllib.parse.urlunsplit((p.scheme, p.netloc, path, p.query, ""))


def local_path(url):
    p = urllib.parse.urlsplit(url).path
    if not p or p.endswith("/"):
        p += "index.html"
    return os.path.join(OUT, p.lstrip("/"))


# ---------------------------------------------------------------- fetching
_opener = urllib.request.build_opener(
    urllib.request.ProxyHandler({"http": PROXY, "https": PROXY})
)


def fetch(url):
    last = None
    for attempt in range(ATTEMPTS):
        try:
            req = urllib.request.Request(url, headers={
                "User-Agent": UA,
                "Accept": "*/*",
                "Accept-Language": "en-US,en;q=0.9",
                "Referer": BASE + "/",
            })
            with _opener.open(req, timeout=40) as r:
                return r.status, r.read(), r.headers.get("Content-Type", "")
        except urllib.error.HTTPError as e:
            last = (e.code, b"", "")
            if e.code in (404, 403, 401, 410) and attempt == 0:
                return last  # definitive, don't retry
            if 400 <= e.code < 500:
                return last
        except Exception as e:  # noqa: BLE001 - network flake
            last = (0, b"", repr(e)[:200])
        time.sleep(0.4 * (attempt + 1))
    return last


def main():
    seen = set()
    queue = []
    files = []
    failed = []
    lock = threading.Lock()
    os.makedirs(OUT, exist_ok=True)

    def enqueue(url):
        with lock:
            if url in seen:
                return
            seen.add(url)
            queue.append(url)

    # ---- seeds
    seeded = [
        ("/", os.path.join(ROOT, "spa_index.html")),
        ("/static/js/index.yr5u_m5q.js", os.path.join(ROOT, "spa_index.js")),
        ("/static/js/_bundles.DKYMu7nB.js", os.path.join(ROOT, "_bundles.DKYMu7nB.js")),
        ("/static/js/_3b306.zyEXgTUU.js", os.path.join(ROOT, "_3b306.zyEXgTUU.js")),
        ("/static/js/_fa53b.CCxTGix7.js", os.path.join(ROOT, "_fa53b.CCxTGix7.js")),
    ]
    seeds = {}
    for path, src in seeded:
        if os.path.exists(src):
            url = BASE + path if path != "/" else BASE + "/"
            seeds[url] = open(src, "rb").read()
            seen.add(url)
            queue.append(url)

    # root-level files the runtime requests but that no bundle references literally
    for p in ("/favicon.ico",):
        enqueue(BASE + p)

    fetch_lock = threading.Lock()

    def handle(url):
        """Fetch (or use seed), write, parse, return (url, nbytes, status, refs)."""
        if url in seeds:
            body, status = seeds[url], 200
        else:
            status, body, _ct = fetch(url)
            if status != 200 or not body:
                return url, 0, status, []
            # SPA history fallback: unknown path returns index.html with 200
            if body == INDEX_BYTES:
                return url, 0, 404, []
        dest = local_path(url)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "wb") as f:
            f.write(body)

        refs = []
        ext = os.path.splitext(urllib.parse.urlsplit(url).path)[1].lower()
        if ext in TEXT_EXT or ext == "":
            try:
                text = body.decode("utf-8", "replace")
            except Exception:  # noqa: BLE001
                text = ""
            for raw in extract(text):
                r = resolve(raw, url)
                if r:
                    refs.append(r)
        return url, len(body), status, refs

    total_bytes = 0
    while queue:
        batch = list(queue)
        queue.clear()
        with ThreadPoolExecutor(max_workers=WORKERS) as ex:
            results = list(ex.map(handle, batch))
        new = []
        for url, nbytes, status, refs in results:
            path = os.path.relpath(local_path(url), OUT)
            files.append({"path": path, "bytes": nbytes, "status": status, "url": url})
            if status == 200 and nbytes:
                total_bytes += nbytes
            else:
                failed.append((url, status))
            for r in refs:
                with lock:
                    if r not in seen:
                        seen.add(r)
                        new.append(r)
        queue.extend(new)
        print(f"  batch {len(batch):3d} -> +{len(new):3d} queued | "
              f"files={len(files)} bytes={total_bytes:,}", flush=True)

    # ---- manifest
    files.sort(key=lambda x: x["path"])
    ok = [f for f in files if f["status"] == 200 and f["bytes"]]
    manifest = {
        "base": BASE,
        "count": len(ok),
        "total_bytes": sum(f["bytes"] for f in ok),
        "files": [{"path": f["path"], "bytes": f["bytes"], "status": f["status"]}
                  for f in ok],
        "failed_count": len(failed),
    }
    with open(os.path.join(OUT, "_manifest.json"), "w") as f:
        json.dump(manifest, f, indent=1)

    with open(os.path.join(OUT, "_failed.txt"), "w") as f:
        for url, status in failed:
            f.write(f"{status}\t{url}\n")

    js_dir = os.path.join(OUT, "static/js")
    n_js = len([x for x in os.listdir(js_dir) if x.endswith(".js")]) if os.path.isdir(js_dir) else 0

    print("\n=== RESULT ===")
    print(f"files_ok      : {len(ok)}")
    print(f"total_bytes   : {manifest['total_bytes']:,}")
    print(f"failed        : {len(failed)}")
    print(f"js_files      : {n_js}")
    print(f"entries_total : {len(files)}")


if __name__ == "__main__":
    sys.exit(main())
