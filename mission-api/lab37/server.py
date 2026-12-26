#!/usr/bin/env python3
"""YOJO Connect — Authentication: Password Brute-Force via Password-Change.
The change-password endpoint returns distinguishable responses — "current password is incorrect"
vs "new passwords do not match" — and applies no attempt limit, and it trusts the username in the
body. Submitting mismatched new passwords turns it into a password oracle: a "do not match"
response means the current password was correct. Brute-force the target's current password, then
change it to get the flag. Stdlib only; a session is required (your own account)."""
import os, secrets, json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse
import labkit as kit

FLAG = os.environ.get("LAB_CODE", "")
STORE = "Connect"
USERS = {"wiener": "peter", "carlos": "Elephant#3"}  # carlos current password is in the list below
CANDIDATES = ["Summer2024", "Password1", "Elephant#3", "Qwerty!23", "Welcome#1", "Hunter22",
              "Dragon#90", "Shadow!7", "Master$1", "Falcon#8", "Orange!4", "Purple$2",
              "Sunset#5", "River!99", "Maple#33", "Cobalt!1"]
SESS = {}  # cookie -> username

class H(BaseHTTPRequestHandler):
    timeout = 15  # slow or idle connections are dropped instead of holding a thread
    server_version = "YOJO-Lab"
    sys_version = ""
    def log_message(self, *a): pass

    def _cookie(self):
        for part in (self.headers.get("Cookie") or "").split(";"):
            k, _, v = part.strip().partition("=")
            if k == "session" and v:
                return v
        return None

    def _send(self, code, body, ct="text/html; charset=utf-8", setcookie=None, loc=None):
        b = body if isinstance(body, bytes) else body.encode()
        self.send_response(code); self.send_header("Content-Type", ct)
        self.send_header("Content-Length", str(len(b)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if setcookie: self.send_header("Set-Cookie", f"session={setcookie}; Path=/; HttpOnly")
        if loc: self.send_header("Location", loc)
        self.end_headers(); self.wfile.write(b)

    def do_GET(self):
        p = urlparse(self.path).path
        if p == "/healthz": return self._send(200, b"ok", "text/plain")
        if p == "/candidates":
            return self._send(200, "\n".join(CANDIDATES) + "\n", "text/plain; charset=utf-8")
        user = SESS.get(self._cookie())
        if p in ("/", "/login"):
            body = ('<div class="authwrap"><div class="panel"><h1>Sign in</h1>'
                    '<form method="POST" action="/login">'
                    '<div class="field"><label>Username</label><input name="username" value="wiener"></div>'
                    '<div class="field"><label>Password</label><input name="password" type="password" value="peter"></div>'
                    f'<button class="btn btn-primary btn-lg btn-block" type="submit">{kit.icon("shield")} Sign in</button></form>'
                    '<p class="note" style="margin-top:1rem">Your account: <code>wiener</code>/<code>peter</code>. Target: <code>carlos</code>.</p></div></div>')
            return self._send(200, kit.page_simple("Sign in", STORE, body))
        if p == "/my-account":
            if not user:
                return self._send(302, b"", loc="/login")
            cand = "".join(f"<li>{c}</li>" for c in CANDIDATES)
            body = (f'<div class="panel"><h1>My Account</h1><p>Signed in as <b>{user}</b>.</p>'
                    '<h2 style="font-size:1.1rem">Change password</h2>'
                    '<form method="POST" action="/my-account/change-password">'
                    f'<div class="field"><label>Username</label><input name="username" value="{user}"></div>'
                    '<div class="field"><label>Current password</label><input name="current-password" type="password"></div>'
                    '<div class="field"><label>New password</label><input name="new-password-1" type="password"></div>'
                    '<div class="field"><label>Confirm new password</label><input name="new-password-2" type="password"></div>'
                    f'<button class="btn btn-primary btn-lg" type="submit">{kit.icon("check")} Update password</button></form></div>'
                    '<div class="panel"><h2>Authorised test password list</h2><p class="muted" style="color:var(--muted)">Also at '
                    f'<code>/candidates</code>.</p><ol style="columns:2;font:.9rem ui-monospace,monospace">{cand}</ol></div>')
            return self._send(200, kit.page_simple("My Account", STORE, body))
        return self._send(404, kit.page_simple("Not found", STORE, '<div class="empty">Not found.</div>'))

    def do_POST(self):
        p = urlparse(self.path).path
        user = SESS.get(self._cookie())
        n = max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
        form = parse_qs(self.rfile.read(n).decode("utf-8", "replace"), keep_blank_values=True) if n else {}
        def g(k, d=""): return (form.get(k) or [d])[0]
        if p == "/login":
            uname, pw = g("username").strip(), g("password")
            if USERS.get(uname) == pw and pw:
                sid = secrets.token_hex(12); SESS[sid] = uname
                return self._send(302, b"", loc="/my-account", setcookie=sid)
            return self._send(401, kit.page_simple("Sign in", STORE,
                '<div class="authwrap"><div class="alert alert-err">' + kit.icon("shield") + "Invalid credentials.</div></div>"))
        if p == "/my-account/change-password":
            if not user:
                return self._send(401, json.dumps({"error": "Not authenticated"}), "application/json")
            target = g("username").strip() or user   # VULNERABLE: target account from the body
            cur = g("current-password")
            n1, n2 = g("new-password-1"), g("new-password-2")
            if USERS.get(target) != cur:
                # distinguishable response #1 (no throttle): reveals the current password is wrong
                return self._send(401, json.dumps({"error": "Current password is incorrect"}), "application/json")
            if n1 != n2:
                # distinguishable response #2: current was CORRECT (the oracle), password unchanged
                return self._send(400, json.dumps({"error": "New passwords do not match"}), "application/json")
            USERS[target] = n1
            out = {"status": "success", "message": f"Password updated for {target}"}
            if target == "carlos":
                out["flag"] = FLAG
            return self._send(200, json.dumps(out), "application/json")
        return self._send(404, kit.page_simple("Not found", STORE, '<div class="empty">Not found.</div>'))

if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
