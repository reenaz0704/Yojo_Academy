#!/usr/bin/env python3
"""YOJO Shop — Business Logic: Weak Isolation on a Password-Change Endpoint.
POST /my-account/change-password decides whose password to change from a client `username`
field (not the session) and never enforces that `current-password` was supplied or correct.
A logged-in shopper can set username=administrator and reset the admin password, then log in
as administrator — whose dashboard shows the flag. Stdlib only; per-session state by cookie."""
import os, secrets
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs

FLAG = os.environ.get("LAB_CODE", "")
USERS = {"shopper1": "Tulip42!", "administrator": secrets.token_hex(12)}  # admin pw is unknown to the student
SESSIONS = {}  # session cookie -> username

CSS = """*{box-sizing:border-box}body{margin:0;font:16px/1.6 Arial,Helvetica,sans-serif;color:#1d2633;background:#f4f6f9}
header{background:#0e2047;color:#fff;padding:1rem 1.25rem;display:flex;gap:1rem;align-items:center}
header b{font-size:1.25rem;margin-right:auto}header span.u{font-size:.85rem;color:#f6a609}
main{max-width:46rem;margin:auto;padding:1.5rem 1.25rem}h1{color:#0e2047;font-size:1.4rem}
.card{background:#fff;border:1px solid #e2e8f3;border-radius:10px;padding:1.2rem 1.4rem;margin:1rem 0}
label{display:block;margin:.6rem 0 .2rem;font-size:.9rem;color:#445}
input{width:100%;padding:.5rem;border:1px solid #cdd6e5;border-radius:8px;font-size:1rem}
button{background:#1f5fd1;color:#fff;border:0;border-radius:8px;padding:.6rem 1rem;font-size:1rem;cursor:pointer;margin-top:.8rem}
.flag{background:#0d2a17;color:#d6ffe4;border:2px solid #39d98a;border-radius:10px;padding:1rem 1.2rem;margin:1rem 0}
.flag code{display:block;color:#fff;background:transparent;font:700 1.05rem ui-monospace,monospace;margin-top:.4rem;overflow-wrap:anywhere}
.err{background:#2a0d0d;color:#ffd6d6;border:2px solid #d95c5c;border-radius:10px;padding:.7rem 1.1rem;margin:1rem 0}
.ok{background:#0e1f3a;color:#cfe0ff;border:1px solid #2e4e86;border-radius:10px;padding:.7rem 1.1rem;margin:1rem 0}
footer{text-align:center;color:#78839a;padding:2rem;font-size:.9rem}a{color:#1f5fd1}code{background:#eef1f6;padding:.1rem .3rem;border-radius:4px}"""

def page(title, body, user=None):
    u = f"<span class=u>Signed in as {user}</span>" if user else ""
    return ("<!DOCTYPE html><html lang=en><head><meta charset=utf-8>"
            "<meta name=viewport content='width=device-width,initial-scale=1'>"
            f"<title>{title} | YOJO Shop</title><style>{CSS}</style></head><body>"
            f"<header><b>YOJO Shop — Account</b>{u}</header>"
            f"<main>{body}</main><footer>&copy; YOJO Shop</footer></body></html>")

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

    def _user(self):
        return SESSIONS.get(self._cookie())

    def _send(self, code, body, ct="text/html; charset=utf-8", setcookie=None, loc=None):
        b = body if isinstance(body, bytes) else body.encode()
        self.send_response(code); self.send_header("Content-Type", ct)
        self.send_header("Content-Length", str(len(b)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if setcookie: self.send_header("Set-Cookie", f"session={setcookie}; Path=/; HttpOnly")
        if loc: self.send_header("Location", loc)
        self.end_headers(); self.wfile.write(b)

    def _login_form(self, msg=""):
        return page("Sign in",
                    f"<h1>Sign in</h1>{msg}<div class=card><form method=POST action=/login>"
                    "<label>Username</label><input name=username value=shopper1>"
                    "<label>Password</label><input name=password type=password>"
                    "<button type=submit>Sign in</button></form>"
                    "<p class=u>Demo shopper account: <code>shopper1</code> / <code>Tulip42!</code></p></div>")

    def do_GET(self):
        p = self.path.split("?", 1)[0]
        if p == "/healthz": return self._send(200, b"ok", "text/plain")
        user = self._user()
        if p in ("/", "/login"):
            if user: return self._send(302, b"", loc="/admin" if user == "administrator" else "/my-account")
            return self._send(200, self._login_form())
        if p == "/my-account":
            if not user: return self._send(302, b"", loc="/login")
            body = (f"<h1>My account</h1><div class=card><p>Welcome back, <b>{user}</b>.</p>"
                    "<h2 style='font-size:1.1rem'>Change password</h2>"
                    "<form method=POST action=/my-account/change-password>"
                    f"<input type=hidden name=username value={user}>"
                    "<label>Current password</label><input name=current-password type=password>"
                    "<label>New password</label><input name=new-password type=password>"
                    "<button type=submit>Update password</button></form></div>")
            return self._send(200, page("My account", body, user))
        if p == "/admin":
            if user != "administrator":
                return self._send(403, page("Forbidden", "<h1>403</h1><div class=err>Administrators only.</div>", user))
            body = ("<h1>Administrator dashboard</h1><div class=card><p>Manage store, users and orders.</p></div>"
                    f"<div class=flag><b>You took over the administrator account via the password-change endpoint.</b>"
                    f"<code>FLAG: {FLAG}</code></div>")
            return self._send(200, page("Admin", body, user))
        return self._send(404, page("Not found", "<h1>404</h1>", user))

    def do_POST(self):
        p = self.path.split("?", 1)[0]
        user = self._user()
        n = max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
        form = parse_qs(self.rfile.read(n).decode("utf-8", "replace"), keep_blank_values=True) if n else {}
        has = lambda k: k in form
        def g(k, d=""): return (form.get(k) or [d])[0]
        if p == "/login":
            uname, pw = g("username").strip(), g("password")
            if USERS.get(uname) == pw and pw != "":
                sid = secrets.token_hex(12); SESSIONS[sid] = uname
                return self._send(302, b"", loc="/admin" if uname == "administrator" else "/my-account", setcookie=sid)
            return self._send(401, self._login_form("<div class=err>Invalid username or password.</div>"))
        if p == "/my-account/change-password":
            if not user:
                return self._send(401, page("Sign in required", "<div class=err>Please sign in first.</div>"))
            target = g("username").strip() or user   # VULNERABLE: whose password changes comes from the body
            newpw = g("new-password")
            if target not in USERS:
                return self._send(400, page("My account", "<div class=err>Unknown account.</div>", user))
            if not newpw:
                return self._send(400, page("My account", "<div class=err>New password required.</div>", user))
            # VULNERABLE: current-password is never required or verified before changing the target account.
            USERS[target] = newpw
            msg = (f"<div class=ok>Password updated for <b>{target}</b>."
                   + ("" if target == user else " You can now sign in as that account.") + "</div>")
            return self._send(200, page("My account", msg +
                              "<div class=card><p><a href=/login>Go to sign in</a></p></div>", user))
        return self._send(404, page("Not found", "<h1>404</h1>", user))

if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
