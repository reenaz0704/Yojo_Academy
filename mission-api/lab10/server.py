#!/usr/bin/env python3
"""YOJO Shopping training site for Mission 10 (Reflected XSS).

/search?q=... reflects the query into the page WITHOUT encoding (the deliberate bug). A simple filter, "YOJO Shield",
lets exactly ONE injection vector through per container: script, img, svg or div, picked at random on startup
(or fixed with XSS_VECTOR). Any other tag or event handler is blocked, so of the four hint payloads only one works.

Proof of execution: the page wraps alert/confirm/prompt. When the injected code really runs and calls one of them,
the wrapper POSTs the page's one-time nonce to /solve. The server hands out the per-session flag only if that nonce
belongs to a page whose reflected query was a working payload for this container's vector. Stdlib only.

UI is the shared labkit YOJO Store look with real product photos (served locally from /assets); the vulnerable
reflection, filter, dialog hook, nonce and /solve flow are unchanged."""
import html, json, os, re, secrets, threading
from collections import OrderedDict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs
import labkit as kit

FLAG = os.environ.get("LAB_CODE", "")
ACADEMY_URL = os.environ.get("ACADEMY_URL", "")
MAX_Q = 500
STORE = "Shopping"

# vector -> (allowed tag, allowed event-handler names, "this payload executes" check)
VECTORS = {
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


def classify(q, vector):
    """'blocked' (filter hit), 'exec' (reflected and would run for this vector) or 'reflected' (harmless)."""
    tag, events, works = VECTORS[vector]
    if any(t.lower() != tag for t in TAG_RE.findall(q)):
        return "blocked"
    if any(not events.match(e) for e in EVENT_RE.findall(q)):
        return "blocked"
    if re.search(r"javascript\s*:", q, re.I):
        return "blocked"
    return "exec" if works.search(q) else "reflected"


class Nonces:
    """page nonce -> was that page's reflection a working payload. Bounded; oldest entries drop first."""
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

# name, price (INR), photo file (served from /assets)
PRODUCTS = [("Aurora Wireless Headphones", "2,999", "headphones.jpg"),
            ("Terra Running Shoes", "3,499", "shoes.jpg"),
            ("Nimbus Leather Handbag", "4,799", "bag.jpg"),
            ("Chrono Heritage Watch", "6,249", "watch.jpg"),
            ("Vega Mirrorless Camera", "54,999", "camera.jpg"),
            ("Metro Leather Jacket", "7,499", "jacket.jpg")]

# Runs before any reflected content. Wraps the dialog functions the payloads call; only real script execution reaches it.
HOOK = """(function(){var m=document.querySelector('meta[name="lab-nonce"]'),n=m&&m.content,sent=false,AC=%s;
function show(f){var b=document.createElement('div');b.id='flagbox';b.setAttribute('role','alert');
b.innerHTML='<b>XSS executed! Your flag:</b><code></code><span>Copy it and submit it on your Academy mission page.</span>'+(AC?' <a target="_blank" rel="noopener">Open the mission page</a>':'');
b.querySelector('code').textContent=f;if(AC)b.querySelector('a').href=AC;(document.body||document.documentElement).appendChild(b);}
function win(){if(sent||!n)return;sent=true;fetch('/solve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({nonce:n})})
.then(function(r){return r.json()}).then(function(d){if(d.flag){document.readyState==='loading'?document.addEventListener('DOMContentLoaded',function(){show(d.flag)}):show(d.flag)}}).catch(function(){});}
['alert','confirm','prompt'].forEach(function(k){var o=window[k];window[k]=function(){var r=o.apply(window,arguments);win();return r;};});})();"""

LAB_CSS = ("#flagbox{position:fixed;left:50%;top:1rem;transform:translateX(-50%);z-index:99;background:#0d2a17;color:#d6ffe4;"
           "border:2px solid #39d98a;border-radius:12px;padding:1rem 1.2rem;max-width:min(36rem,calc(100% - 2rem));box-shadow:0 10px 30px rgba(0,0,0,.35)}"
           "#flagbox code{display:block;font:700 1.05rem ui-monospace,monospace;color:#fff;margin:.4rem 0;overflow-wrap:anywhere}#flagbox a{color:#9ff0c4}"
           ".waf{background:#fdeeee;border:1px solid #f4c9c6;color:#b4322c;border-radius:12px;padding:1rem 1.2rem;margin:1rem 0;overflow-wrap:anywhere}"
           ".res{background:#fff;border:1px solid var(--line);border-radius:12px;padding:1rem 1.2rem;margin:1rem 0;overflow-wrap:anywhere}")


def layout(body, nonce=""):
    meta = f'<meta name="lab-nonce" content="{nonce}">' if nonce else ""
    hook = f"<script>{HOOK % json.dumps(ACADEMY_URL)}</script>" if nonce else ""
    return kit.page("Search", STORE, body, cart_count=0, search_action="/search",
                    extra_head=meta + hook + f"<style>{LAB_CSS}</style>")


def cards(items):
    out = ""
    for n, p, f in items:
        out += ('<article class="pcard">'
                f'<div class="pcard-img"><img class="pimg" src="/assets/{f}" alt="{html.escape(n)}" loading="lazy"></div>'
                '<div class="pcard-body">'
                f'<span class="pname">{html.escape(n)}</span>'
                f'<div class="prate">{kit.stars(4.6, 120)}</div>'
                f'<div class="pprice"><span class="price-now">&#8377;{p}</span></div>'
                f'<div class="pstock ok">{kit.icon("check")}In stock</div>'
                f'<button class="btn btn-primary" type="button">{kit.icon("cart")} Add to Cart</button>'
                '</div></article>')
    return '<div class="grid">' + out + "</div>"


def home():
    hero = ('<section class="hero"><div><h1>YOJO Shopping</h1>'
            '<p>Everyday essentials and premium picks, delivered fast. Search our catalogue above.</p></div>'
            f'<div class="hero-art"><img src="/assets/{PRODUCTS[0][2]}" alt="featured"></div></section>')
    return layout(hero + '<div class="sec-head"><h2>Featured products</h2></div>' + cards(PRODUCTS))


def search(q):
    q = q[:MAX_Q]
    verdict = classify(q, VECTOR)
    nonce = NONCES.add(verdict == "exec")
    if verdict == "blocked":
        top = ('<div class="waf" role=alert><b>Blocked by YOJO Shield.</b> Your search contains a pattern that is not allowed: '
               f"<code>{html.escape(q)}</code></div>")
        found = []
    else:
        top = f'<div class="res">Showing results for: {q}</div>'  # VULNERABLE ON PURPOSE: raw reflection of user input
        found = [p for p in PRODUCTS if q.strip().lower() in p[0].lower()] if q.strip() else []
    body = "<h1>Search results</h1>" + top + (cards(found) if found else '<p class="note">No products matched your search.</p>')
    return layout(body, nonce)


class H(BaseHTTPRequestHandler):
    timeout = 15  # slow or idle connections are dropped instead of holding a thread
    server_version = "YOJO-Lab"
    sys_version = ""
    def log_message(self, *a):
        pass

    def do_GET(self):
        u = urlsplit(self.path)
        if u.path == "/healthz":
            return self._send(200, b"ok", "text/plain")
        if u.path.startswith("/assets/"):
            a = kit.asset_bytes(u.path.split("/assets/", 1)[1])
            if a:
                return self._send(200, a[0], a[1])
            return self._send(404, b"", "text/plain")
        if u.path in ("/", "/index.html"):
            return self._send(200, home().encode(), "text/html; charset=utf-8")
        if u.path == "/search":
            q = parse_qs(u.query, keep_blank_values=True).get("q", [""])[0]
            return self._send(200, search(q).encode(), "text/html; charset=utf-8")
        self._send(404, b"not found", "text/plain")

    def do_POST(self):
        if urlsplit(self.path).path != "/solve":
            return self._send(404, b"not found", "text/plain")
        try:
            n = max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
            nonce = json.loads(self.rfile.read(min(n, 256)) or b"{}").get("nonce", "") if 0 < n <= 256 else ""
        except (ValueError, AttributeError):
            nonce = ""
        if isinstance(nonce, str) and NONCES.ok(nonce) and FLAG:
            return self._send(200, json.dumps({"flag": FLAG}).encode(), "application/json")
        self._send(403, b'{"error":"no executed payload for this page"}', "application/json")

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
