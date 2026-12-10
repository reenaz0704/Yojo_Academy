#!/usr/bin/env python3
"""YOJO Connect — Authentication: Flawed Password Reset Logic.
The reset endpoint validates that a reset token exists but changes the password of whatever
account the request body names, never binding the token to an account. So a valid token issued
for your own account can reset a different account's password. Take over the admin account and
sign in to get the flag. Stdlib only; per-session not needed (reset is token-driven)."""
import os, secrets
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse
import labkit as kit

FLAG = os.environ.get("LAB_CODE", "")
STORE = "Connect"
USERS = {"wiener": "peter", "carlos": secrets.token_hex(10)}  # carlos pw unknown to the student
TOKENS = {}   # token -> username it was ISSUED for (server fails to enforce this binding)

def _form(token="", msg=""):
    tfield = (f'<input type="hidden" name="temp-forgot-password-token" value="{token}">'
              if token else
              '<div class="field"><label>Reset token</label><input name="temp-forgot-password-token"></div>')
    return ('<div class="authwrap">' + msg + '<div class="panel"><h1>Reset password</h1>'
            '<form method="POST" action="/forgot-password">' + tfield +
            '<div class="field"><label>Username</label><input name="username" value="wiener"></div>'
            '<div class="field"><label>New password</label><input name="new-password-1" type="password"></div>'
            '<div class="field"><label>Confirm new password</label><input name="new-password-2" type="password"></div>'
            f'<button class="btn btn-primary btn-lg btn-block" type="submit">{kit.icon("check")} Set new password</button>'
            '</form></div></div>')

class H(BaseHTTPRequestHandler):
    timeout = 15  # slow or idle connections are dropped instead of holding a thread
    server_version = "YOJO-Lab"
    sys_version = ""
    def log_message(self, *a): pass

    def _send(self, code, body, ct="text/html; charset=utf-8", loc=None):
        b = body if isinstance(body, bytes) else body.encode()
        self.send_response(code); self.send_header("Content-Type", ct)
        self.send_header("Content-Length", str(len(b)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if loc: self.send_header("Location", loc)
        self.end_headers(); self.wfile.write(b)

    def do_GET(self):
        u = urlparse(self.path); p = u.path
        if p == "/healthz": return self._send(200, b"ok", "text/plain")
        if p in ("/", "/login"):
            body = ('<div class="authwrap"><div class="panel"><h1>Sign in</h1>'
                    '<form method="POST" action="/login">'
                    '<div class="field"><label>Username</label><input name="username" value="carlos"></div>'
                    '<div class="field"><label>Password</label><input name="password" type="password"></div>'
                    f'<button class="btn btn-primary btn-lg btn-block" type="submit">{kit.icon("shield")} Sign in</button></form>'
                    '<p class="note" style="margin-top:1rem"><a href="/forgot-password">Forgot your password?</a></p></div>'
                    '<div class="panel"><p class="muted" style="color:var(--muted)">Your own test account: '
                    '<code>wiener</code> / <code>peter</code>. Target account: <code>carlos</code>.</p></div></div>')
            return self._send(200, kit.page_simple("Sign in", STORE, body))
        if p == "/forgot-password":
            token = parse_qs(u.query).get("temp-forgot-password-token", [""])[0]
            if token:
                return self._send(200, kit.page_simple("Reset password", STORE, _form(token)))
            body = ('<div class="authwrap"><div class="panel"><h1>Forgot password</h1>'
                    '<p>Enter your username and we will issue a reset token.</p>'
                    '<form method="POST" action="/forgot-password">'
                    '<div class="field"><label>Username</label><input name="username" value="wiener"></div>'
                    f'<button class="btn btn-primary btn-lg btn-block" type="submit">{kit.icon("shield")} Send reset token</button>'
                    '</form></div></div>')
            return self._send(200, kit.page_simple("Forgot password", STORE, body))
        return self._send(404, kit.page_simple("Not found", STORE, '<div class="empty">Not found.</div>'))

    def do_POST(self):
        p = urlparse(self.path).path
        n = max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
        form = parse_qs(self.rfile.read(n).decode("utf-8", "replace")) if n else {}
        def g(k, d=""): return (form.get(k) or [d])[0]
        if p == "/forgot-password":
            token, uname = g("temp-forgot-password-token").strip(), g("username").strip()
            if not token:  # step 1: issue a token for the named account (own account)
                tok = secrets.token_hex(16); TOKENS[tok] = uname
                mbox = ('<div class="alert alert-ok">' + kit.icon("check") +
                        f'<div>Reset email sent. Your reset link:<br><code style="word-break:break-all">'
                        f'/forgot-password?temp-forgot-password-token={tok}</code></div></div>')
                return self._send(200, kit.page_simple("Reset password", STORE, _form(tok, mbox)))
            # step 2: perform the reset
            if token not in TOKENS:
                return self._send(400, kit.page_simple("Reset password", STORE,
                    _form("", '<div class="alert alert-err">' + kit.icon("shield") + "Invalid or expired token.</div>")))
            if g("new-password-1") != g("new-password-2") or not g("new-password-1"):
                return self._send(400, kit.page_simple("Reset password", STORE,
                    _form(token, '<div class="alert alert-err">' + kit.icon("shield") + "Passwords do not match.</div>")))
            if uname not in USERS:
                return self._send(400, kit.page_simple("Reset password", STORE,
                    _form(token, '<div class="alert alert-err">Unknown account.</div>')))
            # VULNERABLE: changes the account from the body, not the account the token was issued for
            USERS[uname] = g("new-password-1")
            msg = ('<div class="alert alert-ok">' + kit.icon("check") +
                   f'Password updated for <b>{uname}</b>. You can now sign in as that account.</div>')
            return self._send(200, kit.page_simple("Done", STORE, '<div class="authwrap">' + msg +
                '<div class="panel"><a class="btn btn-primary" href="/login">Go to sign in</a></div></div>'))
        if p == "/login":
            uname, pw = g("username").strip(), g("password")
            if USERS.get(uname) == pw and pw:
                if uname == "carlos":
                    body = ('<div class="panel"><h1>Administrator Console</h1>'
                            f'<div class="kv"><span class="muted">Signed in as</span><span>carlos <span class="pill ok">admin</span></span></div>'
                            '<div class="success">' + kit.icon("check") +
                            '<h2>You reset another account via an unbound token and took it over.</h2>'
                            f'<code>FLAG: {FLAG}</code></div></div>')
                    return self._send(200, kit.page_simple("Admin", STORE, body))
                return self._send(200, kit.page_simple("Signed in", STORE,
                    f'<div class="panel"><h1>Welcome, {uname}</h1></div>'))
            return self._send(401, kit.page_simple("Sign in", STORE,
                '<div class="authwrap"><div class="alert alert-err">' + kit.icon("shield") + "Invalid credentials.</div></div>"))
        return self._send(404, kit.page_simple("Not found", STORE, '<div class="empty">Not found.</div>'))

if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
