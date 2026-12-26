#!/usr/bin/env python3
"""YOJO Shopping order tracker for Mission 11 (DOM-based XSS).

The vulnerable code runs in the BROWSER: /track's own JavaScript reads the order ID from location.hash and writes it
into the page with innerHTML (the deliberate bug). The #fragment is never sent to the server, so the server never sees
the payload. A client-side filter, "YOJO Shield", lets exactly ONE vector through per container: img, svg or div
(random on startup, or fixed with XSS_VECTOR). <script> is let through but never runs, because browsers do not execute
scripts inserted with innerHTML: that is the lesson of the script hint.

Proof of execution: the page wraps alert/confirm/prompt. When the injected code calls one, the page POSTs its one-time
nonce and the payload it rendered to /solve. The server re-checks that payload with the very same rules (one set of
patterns, used by both Python and the page's JavaScript) and returns the per-session flag only for a working payload."""
import json, os, re, secrets, threading
from collections import OrderedDict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
import labkit as kit

FLAG = os.environ.get("LAB_CODE", "")
ACADEMY_URL = os.environ.get("ACADEMY_URL", "")
MAX_Q = 500

# One source of truth: these pattern strings are compiled here AND shipped to the page for its JavaScript filter.
TAG_PAT = r"<\s*/?\s*([a-z][a-z0-9-]*)"
EVENT_PAT = r"\b(on[a-z]+)\s*="
JS_PAT = r"javascript\s*:"
VECTORS = {  # vector -> allowed tag, allowed event names, "this payload executes when written with innerHTML"
    "img": {"tag": "img", "events": r"^onerror$", "works": r"<img\b[^>]*?\bonerror\s*="},
    "svg": {"tag": "svg", "events": r"^onload$", "works": r"<svg\b[^>]*?\bonload\s*="},
    "div": {"tag": "div", "events": r"^onpointer[a-z]+$", "works": r"<div\b[^>]*?\bonpointer[a-z]+\s*="},
}


def pick_vector():
    v = os.environ.get("XSS_VECTOR", "").strip().lower()
    return v if v in VECTORS else secrets.choice(sorted(VECTORS))


VECTOR = pick_vector()


def classify(q, vector):
    """'blocked' (filter hit), 'exec' (would run when written with innerHTML) or 'inert' (rendered, nothing runs)."""
    v = VECTORS[vector]
    if any(t.lower() not in (v["tag"], "script") for t in re.findall(TAG_PAT, q, re.I)):
        return "blocked"
    if any(not re.search(v["events"], e, re.I) for e in re.findall(EVENT_PAT, q, re.I)):
        return "blocked"
    if re.search(JS_PAT, q, re.I):
        return "blocked"
    return "exec" if re.search(v["works"], q, re.I) else "inert"


class Nonces:
    """One-time page nonces issued by this server. Bounded; oldest drop first."""
    def __init__(self, cap=2000):
        self.d, self.cap, self.lock = OrderedDict(), cap, threading.Lock()

    def add(self):
        n = secrets.token_hex(16)
        with self.lock:
            self.d[n] = True
            while len(self.d) > self.cap:
                self.d.popitem(last=False)
        return n

    def known(self, n):
        with self.lock:
            return n in self.d


NONCES = Nonces()

LAB_CSS = ("form.t{display:flex;gap:.6rem;flex-wrap:wrap;margin:1rem 0}"
       "form.t input{flex:1 1 16rem;min-width:0;padding:.65rem .8rem;border:1px solid var(--line);border-radius:10px;font:inherit}"
       "form.t button{background:var(--blue);color:#fff;border:0;border-radius:10px;padding:.65rem 1.3rem;font-weight:600;cursor:pointer}"
       ".res{background:#fff;border:1px solid var(--line);border-radius:12px;padding:1.1rem 1.2rem;overflow-wrap:anywhere;min-height:3.4rem;margin:1rem 0}"
       ".waf{background:#fdeeee;border:1px solid #f4c9c6;color:#b4322c;border-radius:12px;padding:1.1rem 1.2rem;overflow-wrap:anywhere;margin:1rem 0}"
       ".steps{color:var(--muted);font-size:.92rem}"
       "#flagbox{position:fixed;left:50%;top:1rem;transform:translateX(-50%);z-index:99;background:#0d2a17;color:#d6ffe4;border:2px solid #39d98a;"
       "border-radius:12px;padding:1rem 1.2rem;max-width:min(36rem,calc(100% - 2rem));box-shadow:0 10px 30px rgba(0,0,0,.35)}"
       "#flagbox code{display:block;font:700 1.05rem ui-monospace,monospace;color:#fff;margin:.4rem 0;overflow-wrap:anywhere}#flagbox a{color:#9ff0c4}")

# The page's own script. The hook runs first (in <head>); the tracker reads location.hash and writes it with innerHTML.
HOOK = """(function(){var n=%(nonce)s,AC=%(ac)s,sent=false;
function show(f){var b=document.createElement('div');b.id='flagbox';b.setAttribute('role','alert');
b.innerHTML='<b>DOM XSS executed! Your flag:</b><code></code><span>Copy it and submit it on your Academy mission page.</span>'+(AC?' <a target="_blank" rel="noopener">Open the mission page</a>':'');
b.querySelector('code').textContent=f;if(AC)b.querySelector('a').href=AC;(document.body||document.documentElement).appendChild(b);}
function win(){if(sent)return;sent=true;fetch('/solve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({nonce:n,payload:window.__rendered||''})})
.then(function(r){return r.json()}).then(function(d){if(d.flag){document.readyState==='loading'?document.addEventListener('DOMContentLoaded',function(){show(d.flag)}):show(d.flag)}else{sent=false}}).catch(function(){sent=false});}
['alert','confirm','prompt'].forEach(function(k){var o=window[k];window[k]=function(){var r=o.apply(window,arguments);win();return r;};});})();"""

TRACKER = """(function(){var C=%(cfg)s;
function rx(s,f){return new RegExp(s,f||'i')}
function blocked(q){var m,T=rx(C.tag_pat,'gi'),E=rx(C.event_pat,'gi');
  while((m=T.exec(q))){var t=m[1].toLowerCase();if(t!==C.tag&&t!=='script')return true;}
  while((m=E.exec(q))){if(!rx(C.events).test(m[1]))return true;}
  return rx(C.js_pat).test(q);}
function source(){var h=location.hash.slice(1);try{return decodeURIComponent(h)}catch(e){return h}}
function render(){var q=source().slice(0,%(max)d),out=document.getElementById('out');window.__rendered='';
  if(!q){out.className='res';out.textContent='Enter an order ID to see where your parcel is.';return;}
  if(blocked(q)){out.className='waf';out.textContent='';var b=document.createElement('b');b.textContent='Blocked by YOJO Shield. ';
    var s=document.createElement('span');s.textContent='Your order ID contains a pattern that is not allowed: '+q;out.appendChild(b);out.appendChild(s);return;}
  out.className='res';window.__rendered=q;
  out.innerHTML='Tracking order: <b>'+q+'</b><br><span class="steps">Status: In transit &middot; Expected in 2-3 days</span>';  // VULNERABLE ON PURPOSE: DOM sink
}
document.getElementById('tf').addEventListener('submit',function(e){e.preventDefault();location.hash=encodeURIComponent(document.getElementById('oid').value);});
addEventListener('hashchange',function(){location.reload()});render();})();"""  # reload so svg onload fires like on a fresh visit


def layout(title, body, head=""):
    return kit.page(title, "Shopping", body, cart_count=0, search=False,
                    extra_head=head + f"<style>{LAB_CSS}</style>")


def home():
    body = ("<section class=\"hero\"><div><h1>YOJO Shopping</h1>"
            "<p>Ordered something? Follow your parcel in real time on the order tracking page.</p>"
            "<a class=\"btn btn-lg\" href=\"/track\">Track an order</a></div></section>"
            "<p class=steps>Example: <a href=\"/track#ORD-10482\">/track#ORD-10482</a></p>")
    return layout("YOJO Shopping", body)


def track():
    cfg = {"tag": VECTORS[VECTOR]["tag"], "events": VECTORS[VECTOR]["events"], "tag_pat": TAG_PAT, "event_pat": EVENT_PAT, "js_pat": JS_PAT}
    head = "<script>" + HOOK % {"nonce": json.dumps(NONCES.add()), "ac": json.dumps(ACADEMY_URL)} + "</script>"
    body = ("<h1>Track your order</h1><form class=t id=tf><input id=oid placeholder='Order ID, e.g. ORD-10482' aria-label='Order ID' autocomplete=off>"
            "<button>Track</button></form><div id=out class=res role=status></div>"
            "<script>" + TRACKER % {"cfg": json.dumps(cfg), "max": MAX_Q} + "</script>")
    return layout("Track your order | YOJO Shopping", body, head)


class H(BaseHTTPRequestHandler):
    timeout = 15  # slow or idle connections are dropped instead of holding a thread
    server_version = "YOJO-Lab"
    sys_version = ""
    def log_message(self, *a):
        pass

    def do_GET(self):
        p = urlsplit(self.path).path
        if p == "/healthz":
            return self._send(200, b"ok", "text/plain")
        if p.startswith("/assets/"):
            a = kit.asset_bytes(p.split("/assets/", 1)[1])
            return self._send(200, a[0], a[1]) if a else self._send(404, b"", "text/plain")
        if p in ("/", "/index.html"):
            return self._send(200, home().encode(), "text/html; charset=utf-8")
        if p == "/track":
            return self._send(200, track().encode(), "text/html; charset=utf-8")
        self._send(404, b"not found", "text/plain")

    def do_POST(self):
        if urlsplit(self.path).path != "/solve":
            return self._send(404, b"not found", "text/plain")
        nonce, payload = "", ""
        try:
            n = max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
            if 0 < n <= 4096:
                d = json.loads(self.rfile.read(n))
                nonce, payload = d.get("nonce", ""), d.get("payload", "")
        except (ValueError, AttributeError):
            pass
        if (isinstance(nonce, str) and isinstance(payload, str) and len(payload) <= MAX_Q and NONCES.known(nonce)
                and classify(payload, VECTOR) == "exec" and FLAG):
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
