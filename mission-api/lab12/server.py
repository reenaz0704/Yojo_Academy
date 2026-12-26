#!/usr/bin/env python3
"""YOJO Shopping product page for Mission 12 (Stored XSS).

Visitors post reviews (POST /review). They are kept in this container's memory (one container per student session)
and /product prints every saved review WITHOUT encoding it (the deliberate bug): a saved payload runs for every visitor,
on every page load. A filter, "YOJO Shield", checks reviews when they are submitted and lets exactly ONE vector through
per container: script, img, svg or div (random on startup, or fixed with XSS_VECTOR).

Proof of execution: the product page wraps alert/confirm/prompt. When saved review code calls one, the page POSTs its
one-time nonce to /solve. The flag is returned only if that page was rendered with a stored review that is a working
payload for this container's vector. POST /reset deletes the student's reviews. Stdlib only."""
import html, json, os, re, secrets, threading
from collections import OrderedDict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs
import labkit as kit

FLAG = os.environ.get("LAB_CODE", "")
ACADEMY_URL = os.environ.get("ACADEMY_URL", "")
MAX_TEXT, MAX_NAME, MAX_REVIEWS = 500, 40, 50

VECTORS = {  # vector -> (allowed tag, allowed event-handler names, "this payload executes" check)
    "script": ("script", re.compile(r"^$"), re.compile(r"<script\b[^>]*>.*?</script\s*>", re.I | re.S)),
    "img": ("img", re.compile(r"^onerror$", re.I), re.compile(r"<img\b[^>]*?\bonerror\s*=", re.I)),
    "svg": ("svg", re.compile(r"^onload$", re.I), re.compile(r"<svg\b[^>]*?\bonload\s*=", re.I)),
    "div": ("div", re.compile(r"^onpointer[a-z]+$", re.I), re.compile(r"<div\b[^>]*?\bonpointer[a-z]+\s*=", re.I)),
}
TAG_RE = re.compile(r"<\s*/?\s*([a-z][a-z0-9-]*)", re.I)
EVENT_RE = re.compile(r"\b(on[a-z]+)\s*=", re.I)


def pick_vector():
    v = os.environ.get("XSS_VECTOR", "").strip().lower()
    return v if v in VECTORS else secrets.choice(sorted(VECTORS))


VECTOR = pick_vector()


def classify(text, vector):
    """'blocked' (filter hit), 'exec' (would run when the page prints it) or 'stored' (harmless)."""
    tag, events, works = VECTORS[vector]
    if any(t.lower() != tag for t in TAG_RE.findall(text)):
        return "blocked"
    if any(not events.match(e) for e in EVENT_RE.findall(text)):
        return "blocked"
    if re.search(r"javascript\s*:", text, re.I):
        return "blocked"
    return "exec" if works.search(text) else "stored"


SEED = [("Priya", 5, "Great sound and the battery easily lasts a week. Totally worth it."),
        ("Rahul", 4, "Comfortable for long calls. The case feels a little cheap."),
        ("Meera", 5, "Delivered in two days, pairing was instant. Recommended!")]


class Store:
    """Reviews saved in this container only. Seed reviews are always shown first and cannot be deleted."""
    def __init__(self):
        self.items, self.lock = [], threading.Lock()

    def add(self, name, stars, text):
        with self.lock:
            self.items.append((name, stars, text))
            del self.items[:-MAX_REVIEWS]

    def all(self):
        with self.lock:
            return SEED + list(self.items)

    def mine(self):
        with self.lock:
            return list(self.items)

    def reset(self):
        with self.lock:
            self.items.clear()


STORE = Store()


class Nonces:
    """page nonce -> did that page print a stored working payload. Bounded; oldest drop first."""
    def __init__(self, cap=2000):
        self.d, self.cap, self.lock = OrderedDict(), cap, threading.Lock()

    def add(self, ok):
        n = secrets.token_hex(16)
        with self.lock:
            self.d[n] = ok
            while len(self.d) > self.cap:
                self.d.popitem(last=False)
        return n

    def ok(self, n):
        with self.lock:
            return bool(self.d.get(n))


NONCES = Nonces()

LAB_CSS = ("h2{color:var(--navy);font-size:1.15rem;margin-top:1.4rem}"
       ".prod{background:#fff;border:1px solid var(--line);border-radius:14px;padding:1.3rem}"
       ".price{color:var(--navy);font-weight:800;font-size:1.3rem}.stars{color:#f5a623;letter-spacing:.1em}"
       ".rev{background:#fff;border:1px solid var(--line);border-radius:12px;padding:.9rem 1.1rem;margin:.7rem 0;overflow-wrap:anywhere}"
       ".rev .who{font-weight:700}.rev .mine{font-size:.72rem;background:#eef4ff;color:var(--blue);border-radius:99px;padding:.1rem .55rem;margin-left:.4rem}"
       "form.r{background:#fff;border:1px solid var(--line);border-radius:12px;padding:1.1rem;display:grid;gap:.7rem}"
       "form.r input,form.r textarea,form.r select{font:inherit;padding:.6rem .7rem;border:1px solid var(--line);border-radius:10px;width:100%}"
       "form.r textarea{min-height:5.5rem;resize:vertical}form.r label{display:grid;gap:.25rem;font-weight:600;font-size:.92rem}"
       ".btn.alt{background:#eef1f6;color:var(--ink)}.row{display:flex;gap:.6rem;flex-wrap:wrap;align-items:center}"
       ".waf{background:#fdeeee;border:1px solid #f4c9c6;color:#b4322c;border-radius:12px;padding:.9rem 1.1rem;margin:.7rem 0;overflow-wrap:anywhere}"
       ".ok{background:#e9f8ef;border:1px solid #b6e6c8;color:#1a7a44;border-radius:12px;padding:.8rem 1.1rem;margin:.7rem 0}"
       "#flagbox{position:fixed;left:50%;top:1rem;transform:translateX(-50%);z-index:99;background:#0d2a17;color:#d6ffe4;border:2px solid #39d98a;"
       "border-radius:12px;padding:1rem 1.2rem;max-width:min(36rem,calc(100% - 2rem));box-shadow:0 10px 30px rgba(0,0,0,.35)}"
       "#flagbox code{display:block;font:700 1.05rem ui-monospace,monospace;color:#fff;margin:.4rem 0;overflow-wrap:anywhere}#flagbox a{color:#9ff0c4}")

# Runs before any review is printed. Wraps the dialog functions the payloads call; only real script execution reaches it.
HOOK = """(function(){var n=%(nonce)s,AC=%(ac)s,sent=false;
function show(f){var b=document.createElement('div');b.id='flagbox';b.setAttribute('role','alert');
b.innerHTML='<b>Stored XSS executed! Your flag:</b><code></code><span>Copy it and submit it on your Academy mission page.</span>'+(AC?' <a target="_blank" rel="noopener">Open the mission page</a>':'');
b.querySelector('code').textContent=f;if(AC)b.querySelector('a').href=AC;(document.body||document.documentElement).appendChild(b);}
function win(){if(sent)return;sent=true;fetch('/solve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({nonce:n})})
.then(function(r){return r.json()}).then(function(d){if(d.flag){document.readyState==='loading'?document.addEventListener('DOMContentLoaded',function(){show(d.flag)}):show(d.flag)}else{sent=false}}).catch(function(){sent=false});}
['alert','confirm','prompt'].forEach(function(k){var o=window[k];window[k]=function(){var r=o.apply(window,arguments);win();return r;};});})();"""


def layout(title, body, head=""):
    return kit.page(title, "Shopping", body, cart_count=0, search=False,
                    extra_head=head + f"<style>{LAB_CSS}</style>")


def home():
    body = ("<section class=\"hero\"><div><h1>YOJO Shopping</h1>"
            "<p>Our best seller this week — read customer reviews and leave your own.</p>"
            "<a class=\"btn btn-lg\" href=\"/product\">View Aurora Headphones</a></div>"
            "<div class=\"hero-art\"><img src=\"/assets/headphones.jpg\" alt=\"headphones\"></div></section>")
    return layout("YOJO Shopping", body)


def product(notice="", draft_name="", draft_text=""):
    reviews = STORE.all()
    mine_from = len(SEED)
    ok = any(classify(t, VECTOR) == "exec" for _, _, t in reviews[mine_from:])
    head = "<script>" + HOOK % {"nonce": json.dumps(NONCES.add(ok)), "ac": json.dumps(ACADEMY_URL)} + "</script>"
    items = "".join(
        f"<article class=rev><div><span class=who>{html.escape(n)}</span>{'<span class=mine>your review</span>' if i >= mine_from else ''}"
        f" <span class=stars aria-label='{s} out of 5 stars'>{'&#9733;' * s}{'&#9734;' * (5 - s)}</span></div>"
        f"<div>{t}</div></article>"  # VULNERABLE ON PURPOSE: the stored review text is printed raw
        for i, (n, s, t) in enumerate(reviews))
    body = ('<section class="prod" style="display:grid;grid-template-columns:200px 1fr;gap:1.3rem;align-items:center">'
            '<img src="/assets/headphones.jpg" alt="Aurora Wireless Headphones" style="width:200px;height:200px;object-fit:cover;border-radius:12px">'
            "<div><span class=stars>&#9733;&#9733;&#9733;&#9733;&#9734;</span><h1>Aurora Wireless Headphones</h1>"
            "<p class=price>&#8377;2,999</p><p>Bluetooth 5.3, 40-hour battery, fast charging, foldable design.</p></div></section>"
            f"<h2>Customer reviews ({len(reviews)})</h2>{notice}{items}"
            "<h2>Write a review</h2><form class=r method=post action='/review'>"
            f"<label>Your name<input name=name maxlength={MAX_NAME} required value=\"{html.escape(draft_name, quote=True)}\"></label>"
            "<label>Rating<select name=stars><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></label>"
            f"<label>Review<textarea name=text maxlength={MAX_TEXT} required>{html.escape(draft_text)}</textarea></label>"
            "<div class=row><button class=btn>Post review</button></div></form>"
            "<form method=post action='/reset' class=row style='margin-top:.8rem'><button class='btn alt'>Delete my reviews</button>"
            "<span style='color:#56627a;font-size:.9rem'>Removes every review you posted in this lab.</span></form>")
    return layout("Aurora Wireless Headphones | YOJO Shopping", body, head)


class H(BaseHTTPRequestHandler):
    timeout = 15  # slow or idle connections are dropped instead of holding a thread
    server_version = "YOJO-Lab"
    sys_version = ""
    def log_message(self, *a):
        pass

    def do_GET(self):
        p0 = urlsplit(self.path).path
        if p0.startswith("/assets/"):
            a = kit.asset_bytes(p0.split("/assets/",1)[1])
            return self._send(200,a[0],a[1]) if a else self._send(404,b"","text/plain")
        u = urlsplit(self.path)
        if u.path == "/healthz":
            return self._send(200, b"ok", "text/plain")
        if u.path in ("/", "/index.html"):
            return self._send(200, home().encode(), "text/html; charset=utf-8")
        if u.path == "/product":
            q = parse_qs(u.query)
            notice = {"posted": "<div class=ok role=status>Thanks! Your review was posted.</div>",
                      "reset": "<div class=ok role=status>Your reviews were deleted.</div>"}.get(q.get("m", [""])[0], "")
            return self._send(200, product(notice).encode(), "text/html; charset=utf-8")
        self._send(404, b"not found", "text/plain")

    def _form(self):
        n = max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
        if not 0 <= n <= 8192:
            return None
        return parse_qs(self.rfile.read(n).decode("utf-8", "replace"), keep_blank_values=True)

    def do_POST(self):
        p = urlsplit(self.path).path
        if p == "/review":
            f = self._form()
            if f is None:
                return self._send(413, b"too large", "text/plain")
            name = f.get("name", [""])[0].strip()[:MAX_NAME] or "Anonymous"
            text = f.get("text", [""])[0].strip()[:MAX_TEXT]
            try:
                stars = min(5, max(1, int(f.get("stars", ["5"])[0])))
            except ValueError:
                stars = 5
            if not text:
                return self._send(200, product("<div class=waf role=alert>Write something in your review first.</div>", name).encode(), "text/html; charset=utf-8")
            if classify(text, VECTOR) == "blocked":
                notice = ("<div class=waf role=alert><b>Blocked by YOJO Shield.</b> Your review contains a pattern that is not allowed, so it was not saved: "
                          f"<code>{html.escape(text)}</code></div>")
                return self._send(200, product(notice, name, text).encode(), "text/html; charset=utf-8")
            STORE.add(name, stars, text)
            return self._redirect("/product?m=posted")
        if p == "/reset":
            self._form()
            STORE.reset()
            return self._redirect("/product?m=reset")
        if p == "/solve":
            try:
                n = max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
                nonce = json.loads(self.rfile.read(n) or b"{}").get("nonce", "") if 0 < n <= 256 else ""
            except (ValueError, AttributeError):
                nonce = ""
            if isinstance(nonce, str) and NONCES.ok(nonce) and FLAG:
                return self._send(200, json.dumps({"flag": FLAG}).encode(), "application/json")
            return self._send(403, b'{"error":"no stored payload executed on this page"}', "application/json")
        self._send(404, b"not found", "text/plain")

    def _redirect(self, where):
        self.send_response(303)
        self.send_header("Location", where)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _send(self, code, body, ctype):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", "8080"))), H).serve_forever()
