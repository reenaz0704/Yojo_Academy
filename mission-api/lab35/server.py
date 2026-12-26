#!/usr/bin/env python3
"""YOJO Connect — Authentication: Bypassing IP-Based Brute-Force Protection.
The login limiter blocks after 3 consecutive failures from an IP, but ANY successful login
clears the failure counter. By interleaving a valid login to your own account, an attacker keeps
the counter low and brute-forces the target account past the limit. Sign in as the target to get
the flag. Stdlib only; a single shared failure counter models the per-IP limiter."""
import os, secrets
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse
import labkit as kit

FLAG = os.environ.get("LAB_CODE", "")
STORE = "Connect"
LOCK = 3
USERS = {"alex": "Alex2024!", "carlos": "Sunshine#7"}  # alex = your own account; carlos = target
CANDIDATES = ["123456", "password", "qwerty", "letmein", "football", "monkey99",
              "dragon12", "iloveyou", "welcome1", "Sunshine#7", "abc12345", "trustno1",
              "shadow77", "master01", "superman", "baseball"]
FAILS = {"n": 0}
WON = set()

class H(BaseHTTPRequestHandler):
    timeout = 15  # slow or idle connections are dropped instead of holding a thread
    server_version = "YOJO-Lab"
    sys_version = ""
    def log_message(self, *a): pass

    def _send(self, code, body, ct="text/html; charset=utf-8"):
        b = body if isinstance(body, bytes) else body.encode()
        self.send_response(code); self.send_header("Content-Type", ct)
        self.send_header("Content-Length", str(len(b)))
        self.send_header("X-Content-Type-Options", "nosniff"); self.end_headers(); self.wfile.write(b)

    def do_GET(self):
        p = urlparse(self.path).path
        if p == "/healthz": return self._send(200, b"ok", "text/plain")
        if p == "/candidates":
            return self._send(200, "\n".join(CANDIDATES) + "\n", "text/plain; charset=utf-8")
        if p in ("/", "/login"):
            cand = "".join(f"<li>{c}</li>" for c in CANDIDATES)
            body = ('<div class="authwrap"><div class="panel"><h1>Sign in</h1>'
                    '<form method="POST" action="/login">'
                    '<div class="field"><label>Username</label><input name="username" value="carlos"></div>'
                    '<div class="field"><label>Password</label><input name="password" type="password"></div>'
                    f'<button class="btn btn-primary btn-lg btn-block" type="submit">{kit.icon("shield")} Sign in</button></form>'
                    f'<p class="note" style="margin-top:1rem">Login is blocked after {LOCK} failed attempts.</p></div>'
                    '<div class="panel"><h2>Your own account</h2><p class="muted" style="color:var(--muted)">'
                    '<code>alex</code> / <code>Alex2024!</code> &mdash; target is <code>carlos</code>.</p>'
                    '<h2>Authorised test password list</h2><p class="muted" style="color:var(--muted)">Also at '
                    f'<code>/candidates</code>.</p><ol style="columns:2;font:.9rem ui-monospace,monospace">{cand}</ol></div></div>')
            return self._send(200, kit.page_simple("Sign in", STORE, body))
        return self._send(404, kit.page_simple("Not found", STORE, '<div class="empty">Not found.</div>'))

    def do_POST(self):
        if urlparse(self.path).path != "/login":
            return self._send(404, kit.page_simple("Not found", STORE, '<div class="empty">Not found.</div>'))
        n = max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
        form = parse_qs(self.rfile.read(n).decode("utf-8", "replace")) if n else {}
        def g(k, d=""): return (form.get(k) or [d])[0]
        uname, pw = g("username").strip(), g("password")
        if FAILS["n"] >= LOCK:
            return self._send(429, kit.page_simple("Blocked", STORE,
                '<div class="authwrap"><div class="alert alert-err">' + kit.icon("shield") +
                "Too many failed attempts from your address. Try again later.</div></div>"))
        if USERS.get(uname) == pw and pw:
            FAILS["n"] = 0           # VULNERABLE: a successful login clears the IP failure counter
            if uname == "carlos" and uname not in WON:
                WON.add(uname)
                body = ('<div class="panel"><h1>Account Dashboard</h1>'
                        f'<div class="kv"><span class="muted">Signed in as</span><span>carlos</span></div>'
                        '<div class="success">' + kit.icon("check") +
                        '<h2>You brute-forced the target by resetting the limiter with your own logins.</h2>'
                        f'<code>FLAG: {FLAG}</code></div></div>')
                return self._send(200, kit.page_simple("Dashboard", STORE, body))
            return self._send(200, kit.page_simple("Signed in", STORE,
                f'<div class="panel"><h1>Welcome, {uname}</h1></div>'))
        FAILS["n"] += 1
        return self._send(401, kit.page_simple("Sign in", STORE,
            '<div class="authwrap"><div class="alert alert-err">' + kit.icon("shield") + "Invalid credentials.</div></div>"))

if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
