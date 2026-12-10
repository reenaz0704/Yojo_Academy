#!/usr/bin/env python3
"""YOJO Portal — Broken Access Control: Unprotected Admin Functionality.
You must sign in first (any student account), which gives you a normal session. /admin is only
hidden from the student menu — it has NO server-side ROLE check, so any logged-in user who browses
straight to /admin gets the admin page (with the flag). Stdlib only; session kept in a cookie."""
import os, secrets
import labkit as kit
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

FLAG = os.environ.get("LAB_CODE", "")
USERS = {"student": "student", "riya": "riya123"}   # dummy training accounts
SESS = {}   # cookie -> username


def page(title, body, *a, **k):
    return kit.page_simple(title, "Portal", body)


class H(BaseHTTPRequestHandler):
    timeout = 15  # slow or idle connections are dropped instead of holding a thread
    server_version = "YOJO-Lab"
    sys_version = ""
    def log_message(self, *a): pass

    def _user(self):
        for part in (self.headers.get("Cookie") or "").split(";"):
            k, _, v = part.strip().partition("=")
            if k == "session" and v:
                return SESS.get(v)
        return None

    def _login_page(self, msg=""):
        return page("Sign in",
                    '<div class="authwrap"><div class="panel"><h1>Sign in</h1>' + msg +
                    '<form method="POST" action="/login">'
                    '<div class="field"><label>Username</label><input name="username" value="student"></div>'
                    '<div class="field"><label>Password</label><input name="password" type="password" value="student"></div>'
                    f'<button class="btn btn-primary btn-lg btn-block" type="submit">{kit.icon("shield")} Sign in</button></form>'
                    '<p class="note" style="margin-top:1rem">Demo student account: <code>student</code> / <code>student</code>.</p></div></div>')

    def do_GET(self):
        p = self.path.split("?", 1)[0]
        if p == "/healthz": return self._s(200, b"ok", "text/plain")
        user = self._user()
        if p == "/login":
            if user: return self._s(302, b"", "text/plain", loc="/dashboard")
            return self._s(200, self._login_page().encode(), "text/html; charset=utf-8")
        if p in ("/", "/dashboard"):
            if not user:
                return self._s(302, b"", "text/plain", loc="/login")
            body = (f"<h1>Student Dashboard</h1><div class=card><p>Welcome, <b>{user}</b>. "
                    "From here you can view your courses and grades.</p>"
                    "<p class=u>There is no admin link in your menu — but is the admin page really protected?</p></div>")
            return self._s(200, page("Student Dashboard", body).encode(), "text/html; charset=utf-8")
        if p == "/admin":
            # you must be logged in...
            if not user:
                return self._s(302, b"", "text/plain", loc="/login")
            # VULNERABLE: no server-side ROLE check — any logged-in user (a student) gets in.
            body = ("<h1>Admin Dashboard</h1><div class=card><p>Manage Users &nbsp;|&nbsp; View Accounts &nbsp;|&nbsp; View Logs</p></div>"
                    f"<div class=flag><b>Access granted — you reached an admin-only page as the student '{user}'.</b>"
                    f"<code>FLAG: {FLAG}</code></div>")
            return self._s(200, page("Admin Dashboard", body).encode(), "text/html; charset=utf-8")
        if p == "/logout":
            return self._s(302, b"", "text/plain", loc="/login", setcookie="deleted")
        self._s(404, page("Not found", "<h1>404</h1><div class=card>No such page.</div>").encode(), "text/html; charset=utf-8")

    def do_POST(self):
        if self.path.split("?", 1)[0] != "/login":
            return self._s(404, page("Not found", "<div class=card>No such page.</div>").encode(), "text/html; charset=utf-8")
        n = max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
        from urllib.parse import parse_qs
        form = parse_qs(self.rfile.read(n).decode("utf-8", "replace")) if n else {}
        uname = (form.get("username") or [""])[0].strip()
        pw = (form.get("password") or [""])[0]
        if USERS.get(uname) == pw and pw:
            sid = secrets.token_hex(12); SESS[sid] = uname
            return self._s(302, b"", "text/plain", loc="/dashboard", setcookie=sid)
        return self._s(401, self._login_page('<div class="alert alert-err">' + kit.icon("shield") + "Invalid username or password.</div>").encode(), "text/html; charset=utf-8")

    def _s(self, c, b, ct, loc=None, setcookie=None):
        self.send_response(c); self.send_header("Content-Type", ct); self.send_header("Content-Length", str(len(b)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if loc: self.send_header("Location", loc)
        if setcookie: self.send_header("Set-Cookie", f"session={setcookie}; Path=/; HttpOnly")
        self.end_headers(); self.wfile.write(b)


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
