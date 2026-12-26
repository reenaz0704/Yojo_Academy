#!/usr/bin/env python3
"""YOJO Connect — Authentication: Persistent Authentication Cookie Brute-Force.
The "stay-logged-in" cookie is base64("username:md5(password)") — derived from the password
instead of an unpredictable token. An attacker who understands the format from their own cookie
can forge the target's cookie by brute-forcing its weak password offline, then access the target
account. Flag returned on the target's account page via a forged cookie. Stdlib only."""
import os, base64, hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse
import labkit as kit

FLAG = os.environ.get("LAB_CODE", "")
STORE = "Connect"
USERS = {"wiener": "peter", "carlos": "monkey99"}  # carlos has a weak, guessable password
CANDIDATES = ["123456", "password", "qwerty", "abc123", "monkey99", "letmein",
              "dragon", "sunshine", "princess", "football", "welcome", "shadow",
              "master", "superman", "trustno1", "iloveyou"]

def token_for(user, pw):
    return base64.b64encode(f"{user}:{hashlib.md5(pw.encode()).hexdigest()}".encode()).decode()

class H(BaseHTTPRequestHandler):
    timeout = 15  # slow or idle connections are dropped instead of holding a thread
    server_version = "YOJO-Lab"
    sys_version = ""
    def log_message(self, *a): pass

    def _stay(self):
        for part in (self.headers.get("Cookie") or "").split(";"):
            k, _, v = part.strip().partition("=")
            if k == "stay-logged-in" and v:
                return v
        return None

    def _send(self, code, body, ct="text/html; charset=utf-8", setcookie=None, loc=None):
        b = body if isinstance(body, bytes) else body.encode()
        self.send_response(code); self.send_header("Content-Type", ct)
        self.send_header("Content-Length", str(len(b)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if setcookie: self.send_header("Set-Cookie", f"stay-logged-in={setcookie}; Path=/")
        if loc: self.send_header("Location", loc)
        self.end_headers(); self.wfile.write(b)

    def _valid(self, token):
        try:
            user, _, h = base64.b64decode(token.encode()).decode().partition(":")
        except Exception:
            return None
        if user in USERS and hashlib.md5(USERS[user].encode()).hexdigest() == h:
            return user
        return None

    def do_GET(self):
        p = urlparse(self.path).path
        if p == "/healthz": return self._send(200, b"ok", "text/plain")
        if p == "/candidates":
            return self._send(200, "\n".join(CANDIDATES) + "\n", "text/plain; charset=utf-8")
        if p in ("/", "/login"):
            cand = "".join(f"<li>{c}</li>" for c in CANDIDATES)
            body = ('<div class="authwrap"><div class="panel"><h1>Sign in</h1>'
                    '<form method="POST" action="/login">'
                    '<div class="field"><label>Username</label><input name="username" value="wiener"></div>'
                    '<div class="field"><label>Password</label><input name="password" type="password" value="peter"></div>'
                    '<div class="checkrow"><input type="checkbox" name="stay-logged-in" value="on" checked><label>Stay logged in</label></div>'
                    f'<button class="btn btn-primary btn-lg btn-block" type="submit">{kit.icon("shield")} Sign in</button></form>'
                    '<p class="note" style="margin-top:1rem">Your account: <code>wiener</code>/<code>peter</code>. Target: <code>carlos</code>.</p></div>'
                    '<div class="panel"><h2>Authorised test password list</h2><p class="muted" style="color:var(--muted)">Also at '
                    f'<code>/candidates</code>.</p><ol style="columns:2;font:.9rem ui-monospace,monospace">{cand}</ol></div></div>')
            return self._send(200, kit.page_simple("Sign in", STORE, body))
        if p == "/my-account":
            tok = self._stay()
            user = self._valid(tok) if tok else None
            if not user:
                return self._send(401, kit.page_simple("Sign in required", STORE,
                    '<div class="authwrap"><div class="alert alert-err">' + kit.icon("shield") +
                    "No valid persistent session. Please sign in.</div></div>"))
            if user == "carlos":
                body = ('<div class="panel"><h1>My Account &mdash; carlos</h1>'
                        '<div class="kv"><span class="muted">Signed in as</span><span>carlos</span></div>'
                        '<div class="success">' + kit.icon("check") +
                        '<h2>You forged the persistent cookie for another account.</h2>'
                        f'<code>FLAG: {FLAG}</code></div></div>')
                return self._send(200, kit.page_simple("My Account", STORE, body))
            body = (f'<div class="panel"><h1>My Account &mdash; {user}</h1>'
                    f'<p>You are persistently signed in as {user}.</p>'
                    '<p class="muted" style="color:var(--muted)">Tip: inspect your <code>stay-logged-in</code> cookie value.</p></div>')
            return self._send(200, kit.page_simple("My Account", STORE, body))
        return self._send(404, kit.page_simple("Not found", STORE, '<div class="empty">Not found.</div>'))

    def do_POST(self):
        if urlparse(self.path).path != "/login":
            return self._send(404, kit.page_simple("Not found", STORE, '<div class="empty">Not found.</div>'))
        n = max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
        form = parse_qs(self.rfile.read(n).decode("utf-8", "replace")) if n else {}
        def g(k, d=""): return (form.get(k) or [d])[0]
        uname, pw = g("username").strip(), g("password")
        if USERS.get(uname) == pw and pw:
            ck = token_for(uname, pw) if g("stay-logged-in") == "on" else None
            return self._send(302, b"", loc="/my-account", setcookie=ck)
        return self._send(401, kit.page_simple("Sign in", STORE,
            '<div class="authwrap"><div class="alert alert-err">' + kit.icon("shield") + "Invalid credentials.</div></div>"))

if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
