#!/usr/bin/env python3
"""YOJO Student Portal — Broken Access Control: Privilege Escalation via Mass Assignment.
You sign in with a dummy student account and can edit your Full Name, Email and Phone through a
JSON API: POST /api/profile/update. The endpoint blindly copies every field from the request body
onto your server-side account (mass assignment), including an administrative `isAdmin` property that
the edit form never exposes. Adding "isAdmin": true to the request stores admin rights SERVER-SIDE
(no cookie), after which /admin/users returns the records and the flag. Stdlib only.

Before exploitation /admin/users is HTTP 403. Reset = a fresh container = fresh account + new flag."""
import os, secrets, json
import labkit as kit
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs

FLAG = os.environ.get("LAB_CODE", "")
USERS = {"riya": "riya123"}   # dummy student account
# server-side account state per session (NOT a cookie)
ACCOUNTS = {}   # session id -> {"user","name","email","phone","isAdmin"}


def _new_account(user):
    return {"user": user, "name": "Riya Sharma", "email": "riya@yojo.test", "phone": "+91 90000 00001", "isAdmin": False}


def page(t, b):
    return kit.page_simple(t, "Portal", b)


def _cookies(header):
    out = {}
    for part in (header or "").split(";"):
        k, _, v = part.strip().partition("=")
        if k:
            out[k] = v
    return out


def _truthy(v):
    return v is True or str(v).strip().lower() in ("true", "1", "yes", "admin", "administrator")


def nav(active=""):
    items = [("Dashboard", "/dashboard"), ("My Profile", "/profile"), ("Edit Profile", "/profile/edit"),
             ("User Management", "/admin/users"), ("Logout", "/logout")]
    links = "".join(
        f'<a href="{href}" class="nav-link"{" style=color:var(--navy);font-weight:600" if active == name else ""}>{name}</a>'
        for name, href in items)
    return f'<nav class="head-nav" style="padding:.4rem 0 1rem">{links}</nav>'


class H(BaseHTTPRequestHandler):
    timeout = 15  # slow or idle connections are dropped instead of holding a thread
    server_version = "YOJO-Lab"
    sys_version = ""
    def log_message(self, *a): pass

    def _acct(self):
        sid = _cookies(self.headers.get("Cookie")).get("session", "")
        return sid, ACCOUNTS.get(sid)

    def _login_page(self, msg=""):
        return page("Sign in",
                    '<div class="authwrap"><div class="panel"><h1>Sign in</h1>' + msg +
                    '<form method="POST" action="/login">'
                    '<div class="field"><label>Username</label><input name="username" value="riya"></div>'
                    '<div class="field"><label>Password</label><input name="password" type="password" value="riya123"></div>'
                    f'<button class="btn btn-primary btn-lg btn-block" type="submit">{kit.icon("shield")} Sign in</button></form>'
                    '<p class="note" style="margin-top:1rem">Demo student account: <code>riya</code> / <code>riya123</code>.</p></div></div>')

    def do_GET(self):
        p = self.path.split("?", 1)[0]
        sid, a = self._acct()
        if p == "/healthz": return self._s(200, b"ok", "text/plain")
        if p == "/login":
            if a: return self._s(302, b"", "text/plain", loc="/dashboard")
            return self._s(200, self._login_page().encode(), "text/html; charset=utf-8")
        if not a and p != "/logout":
            return self._s(302, b"", "text/plain", loc="/login")
        if p in ("/", "/dashboard"):
            body = (nav("Dashboard") +
                    f"<h1>Dashboard</h1><div class=card><p>Welcome back, <b>{a['name']}</b>.</p>"
                    "<p>Courses in progress: 4 &middot; Certificates: 2 &middot; Account type: Student</p></div>")
            return self._s(200, page("Dashboard", body).encode(), "text/html; charset=utf-8")
        if p == "/profile":
            body = (nav("My Profile") + "<h1>My Profile</h1><div class=card>"
                    f'<div class="kv"><span class="muted">Full Name</span><span>{a["name"]}</span></div>'
                    f'<div class="kv"><span class="muted">Email</span><span>{a["email"]}</span></div>'
                    f'<div class="kv"><span class="muted">Phone</span><span>{a["phone"]}</span></div>'
                    f'<div class="kv"><span class="muted">Account type</span><span class="pill {"ok" if a["isAdmin"] else "warn"}">'
                    f'{"Administrator" if a["isAdmin"] else "Student"}</span></div></div>'
                    '<a class="btn btn-ghost" href="/profile/edit">Edit profile</a>')
            return self._s(200, page("My Profile", body).encode(), "text/html; charset=utf-8")
        if p == "/profile/edit":
            body = (nav("Edit Profile") + "<h1>Edit Profile</h1><div class=card>"
                    '<form id="pf" onsubmit="return save(event)">'
                    f'<div class="field"><label>Full Name</label><input id="name" value="{a["name"]}"></div>'
                    f'<div class="field"><label>Email Address</label><input id="email" value="{a["email"]}"></div>'
                    f'<div class="field"><label>Phone Number</label><input id="phone" value="{a["phone"]}"></div>'
                    f'<button class="btn btn-primary btn-lg" type="submit">{kit.icon("check")} Save changes</button></form>'
                    '<div id="msg"></div></div>'
                    '<script>async function save(e){e.preventDefault();var g=function(i){return document.getElementById(i).value;};'
                    'var body=JSON.stringify({name:g("name"),email:g("email"),phone:g("phone")});'
                    'try{var r=await fetch("/api/profile/update",{method:"POST",headers:{"Content-Type":"application/json"},body:body});'
                    'var ok=r.ok;document.getElementById("msg").innerHTML=ok?'
                    '\'<div class="alert alert-ok">Profile updated.</div>\':\'<div class="alert alert-err">Update failed.</div>\';}'
                    'catch(x){document.getElementById("msg").innerHTML=\'<div class="alert alert-err">Update failed.</div>\';}'
                    'return false;}</script>')
            return self._s(200, page("Edit Profile", body).encode(), "text/html; charset=utf-8")
        if p == "/admin/users":
            if not a.get("isAdmin"):   # authorization uses the SERVER-SIDE account flag
                body = (nav("User Management") + "<h1>403 Forbidden</h1><div class=card>"
                        "<p>User management is restricted to administrators. Your account is a standard student account.</p></div>")
                return self._s(403, page("Forbidden", body).encode(), "text/html; charset=utf-8")
            body = (nav("User Management") + "<h1>User Management</h1><div class=card><table>"
                    "<tr><th>Name</th><th>Email</th><th>Role</th></tr>"
                    "<tr><td>Riya Sharma</td><td>riya@yojo.test</td><td>Student</td></tr>"
                    "<tr><td>Arjun Rao</td><td>arjun@yojo.test</td><td>Student</td></tr>"
                    "<tr><td>Neha Iyer</td><td>neha@yojo.test</td><td>Student</td></tr>"
                    "<tr><td>Sai Kumar</td><td>sai@yojo.test</td><td>Student</td></tr></table></div>"
                    f'<div class=flag><b>You escalated to administrator by mass-assigning a hidden property.</b>'
                    f'<code>FLAG: {FLAG}</code></div>')
            return self._s(200, page("User Management", body).encode(), "text/html; charset=utf-8")
        if p == "/logout":
            if sid in ACCOUNTS: del ACCOUNTS[sid]
            return self._s(302, b"", "text/plain", loc="/login", cookie="session=deleted; Path=/")
        self._s(404, page("Not found", "<h1>404</h1>").encode(), "text/html; charset=utf-8")

    def do_POST(self):
        p = self.path.split("?", 1)[0]
        sid, a = self._acct()
        n = max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
        raw = self.rfile.read(n).decode("utf-8", "replace") if n else ""
        if p == "/login":
            form = parse_qs(raw)
            uname = (form.get("username") or [""])[0].strip()
            pw = (form.get("password") or [""])[0]
            if USERS.get(uname) == pw and pw:
                ns = secrets.token_hex(12); ACCOUNTS[ns] = _new_account(uname)
                return self._s(302, b"", "text/plain", loc="/dashboard", cookie=f"session={ns}; Path=/; HttpOnly")
            return self._s(401, self._login_page('<div class="alert alert-err">' + kit.icon("shield") + "Invalid username or password.</div>").encode(), "text/html; charset=utf-8")
        if p == "/api/profile/update":
            if not a:
                return self._s(401, b'{"error":"not authenticated"}', "application/json")
            try:
                data = json.loads(raw or "{}")
                if not isinstance(data, dict): raise ValueError
            except ValueError:
                return self._s(400, b'{"error":"invalid JSON"}', "application/json")
            # VULNERABLE: mass assignment — every supplied field is copied onto the account,
            # including the hidden `isAdmin` property that the edit form never sends.
            for k, v in data.items():
                if k == "isAdmin":
                    a["isAdmin"] = _truthy(v)
                elif k in ("name", "email", "phone", "role", "accountType", "admin"):
                    if k in ("role", "accountType", "admin") and _truthy(v):
                        a["isAdmin"] = True   # other common escalation field names also work
                    if k in ("name", "email", "phone"):
                        a[k] = str(v)
            # the API response exposes the administrative property (default false) so it is
            # discoverable in Burp HTTP history, though the edit form never shows it.
            return self._s(200, json.dumps({"status": "success", "profile": {
                "name": a["name"], "email": a["email"], "phone": a["phone"], "isAdmin": a["isAdmin"]}}).encode(), "application/json")
        self._s(404, b'{"error":"not found"}', "application/json")

    def _s(self, c, b, ct, loc=None, cookie=None):
        self.send_response(c); self.send_header("Content-Type", ct); self.send_header("Content-Length", str(len(b)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if loc: self.send_header("Location", loc)
        if cookie: self.send_header("Set-Cookie", cookie)
        self.end_headers(); self.wfile.write(b)


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
