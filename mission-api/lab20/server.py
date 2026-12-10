#!/usr/bin/env python3
"""YOJO Customer Portal — Broken Access Control: Insecure Direct Object Reference (IDOR).
A full customer billing/subscription portal. The invoice DETAILS endpoint (/invoice?id=<n>) fetches
by numeric id with NO ownership check — the intended IDOR — so a signed-in customer can read another
customer's confidential invoice by changing the id, which reveals the flag. Every other endpoint
enforces ownership. You are NOT auto-logged-in. Stdlib only; per-session state resets with the
container. Synthetic data only."""
import os, secrets
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs
from html import escape as esc

FLAG = os.environ.get("LAB_CODE", "")
A, J, O = "alex.morgan@example.test", "james.wilson@example.test", "olivia.parker@example.test"

CUSTOMERS = {
    A: {"name": "Alex Morgan", "password": "Alex@123", "cid": "CUST-1001", "phone": "+1 (202) 555-0147",
        "type": "Premium Customer", "since": "January 2026", "invoices": [1001, 1004, 1007]},
    J: {"name": "James Wilson", "password": "James@456", "cid": "CUST-1002", "phone": "+1 (202) 555-0199",
        "type": "Business Customer", "since": "March 2025", "invoices": [1002, 1005, 1008]},
    O: {"name": "Olivia Parker", "password": "Olivia@789", "cid": "CUST-1003", "phone": "+1 (202) 555-0162",
        "type": "Standard Customer", "since": "August 2025", "invoices": [1003, 1006, 1009]},
}
# amounts in rupees. issued/due per invoice.
INVOICES = {
    1001: {"owner": A, "svc": "Cybersecurity Professional Course", "amt": 4999, "status": "Paid", "issued": "2026-01-12", "due": "2026-01-26", "qty": 1},
    1004: {"owner": A, "svc": "Web Application Security Course", "amt": 2499, "status": "Paid", "issued": "2026-03-04", "due": "2026-03-18", "qty": 1},
    1007: {"owner": A, "svc": "Networking Fundamentals", "amt": 1999, "status": "Pending", "issued": "2026-05-21", "due": "2026-06-04", "qty": 1},
    1002: {"owner": J, "svc": "Advanced Penetration Testing", "amt": 7999, "status": "Paid", "issued": "2026-02-02", "due": "2026-02-16", "qty": 1},
    1005: {"owner": J, "svc": "Cloud Security Essentials", "amt": 3499, "status": "Paid", "issued": "2026-03-18", "due": "2026-04-01", "qty": 1},
    1008: {"owner": J, "svc": "DevSecOps Masterclass", "amt": 5999, "status": "Pending", "issued": "2026-06-09", "due": "2026-06-23", "qty": 1},
    1003: {"owner": O, "svc": "Digital Forensics", "amt": 4499, "status": "Paid", "issued": "2026-01-27", "due": "2026-02-10", "qty": 1},
    1006: {"owner": O, "svc": "Threat Intelligence", "amt": 2999, "status": "Overdue", "issued": "2026-04-30", "due": "2026-05-14", "qty": 1},
    1009: {"owner": O, "svc": "Secure Coding", "amt": 1499, "status": "Paid", "issued": "2026-07-14", "due": "2026-07-28", "qty": 1},
}
SUBS = {A: [{"name": "Cybersecurity Professional", "plan": "Monthly", "price": 999, "status": "Active", "renew": "2026-08-01", "auto": True},
            {"name": "Web Security Premium", "plan": "Monthly", "price": 499, "status": "Active", "renew": "2026-08-05", "auto": True}]}
PAYMENTS = {A: [
    {"txn": "TXN-88213", "inv": 1001, "method": "Visa •••• 4242", "date": "2026-01-12", "amt": 4999, "status": "Success"},
    {"txn": "TXN-88490", "inv": 1004, "method": "Visa •••• 4242", "date": "2026-03-04", "amt": 2499, "status": "Success"},
    {"txn": "TXN-88761", "inv": 1007, "method": "UPI alex@ybl", "date": "2026-05-21", "amt": 1999, "status": "Pending"}]}
NOTIFS = {A: [
    {"id": "n1", "icon": "check", "title": "Payment successfully received", "body": "₹2,499 for invoice INV-1004.", "when": "2 days ago"},
    {"id": "n2", "icon": "doc", "title": "New invoice generated", "body": "Invoice INV-1007 is now available.", "when": "5 days ago"},
    {"id": "n3", "icon": "bell", "title": "Upcoming subscription renewal", "body": "Web Security Premium renews on 2026-08-05.", "when": "1 week ago"},
    {"id": "n4", "icon": "star", "title": "Welcome to YOJO Customer Portal", "body": "Your account is ready to use.", "when": "3 weeks ago"}]}

SESS = {}   # sid -> {"email","profile":{},"settings":{},"read":set(),"tickets":[],"theme":"light"}

def rupees(n): return "₹" + format(n, ",")
def initials(name): return "".join(w[0] for w in name.split()[:2]).upper()

FAVICON = ("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E"
           "%3Cpath d='M16 2 28 9v14L16 30 4 23V9z' fill='%230e2047'/%3E%3Cpath d='M11 11.5 16 16l5-4.5M16 16v5.5' "
           "stroke='%235b8bff' stroke-width='2.2' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")

def _ic(d): return f'<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">{d}</svg>'
IC = {
 "grid": _ic('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
 "user": _ic('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>'),
 "doc": _ic('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>'),
 "sub": _ic('<path d="M3 7h18v12H3z"/><path d="M3 11h18"/>'),
 "card": _ic('<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/>'),
 "bell": _ic('<path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
 "cog": _ic('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4 12H1M23 12h-3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>'),
 "help": _ic('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.8.4-1 .9-1 1.7"/><path d="M12 17h.01"/>'),
 "out": _ic('<path d="M15 4h4v16h-4"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h9"/>'),
 "mail": _ic('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>'),
 "lock": _ic('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
 "eye": _ic('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
 "check": _ic('<path d="M20 6 9 17l-5-5"/>'),
 "search": _ic('<circle cx="11" cy="11" r="7"/><path d="m21 21-4-4"/>'),
 "star": _ic('<path d="M12 3l2.9 6 6.1.5-4.6 4 1.4 6-5.8-3.3L6.2 20l1.4-6L3 9.5 9.1 9z"/>'),
 "download": _ic('<path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 21h16"/>'),
 "print": _ic('<path d="M6 9V3h12v6"/><rect x="4" y="9" width="16" height="7" rx="2"/><path d="M8 16h8v5H8z"/>'),
 "arrow": _ic('<path d="M15 6l-6 6 6 6"/>'),
 "wallet": _ic('<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M16 12h3"/>'),
}
LOGO = '<span class="brand">◈ <b>YOJO</b></span>'

CSS = """
:root{--navy:#0e2047;--blue:#2f6bff;--blue-d:#1f52d6;--purple:#7c5cff;--ink:#1b2435;--muted:#6b7589;
--line:#e6eaf2;--bg:#f4f6fb;--card:#fff;--ok:#1a8f4e;--okbg:#e9f8ef;--warn:#c7851c;--warnbg:#fff4e2;
--bad:#d8413a;--badbg:#fdeeee;--side:#0e2047;--sidetx:#aeb9d4;--shadow:0 1px 2px rgba(16,24,51,.04),0 10px 30px rgba(16,24,51,.06)}
:root[data-theme="dark"]{--ink:#e7ecf6;--muted:#9aa6bd;--line:#26304a;--bg:#0b1220;--card:#131c30;--side:#0a111f;--sidetx:#93a0bd;--shadow:0 1px 2px rgba(0,0,0,.3),0 10px 30px rgba(0,0,0,.35)}
*{box-sizing:border-box}body{margin:0;font:15px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:var(--ink);background:var(--bg)}
a{color:var(--blue);text-decoration:none}.ic{width:18px;height:18px;vertical-align:middle}
.brand{color:var(--blue);font-weight:800}.brand b{color:inherit}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:.45rem;border:0;border-radius:10px;padding:.6rem 1rem;font:inherit;font-weight:600;cursor:pointer;transition:all .15s}
.btn-pri{background:var(--blue);color:#fff}.btn-pri:hover{background:var(--blue-d)}
.btn-ghost{background:var(--card);color:var(--ink);border:1px solid var(--line)}.btn-ghost:hover{border-color:var(--blue);color:var(--blue)}
.btn-sm{padding:.35rem .7rem;font-size:.85rem}
.pill{display:inline-flex;align-items:center;gap:.3rem;padding:.2rem .6rem;border-radius:999px;font-size:.78rem;font-weight:700}
.pill.paid,.pill.active,.pill.success{background:var(--okbg);color:var(--ok)}.pill.pending{background:var(--warnbg);color:var(--warn)}.pill.overdue{background:var(--badbg);color:var(--bad)}
/* auth */
.auth{display:grid;grid-template-columns:1.05fr .95fr;min-height:100vh}
.auth-brand{background:linear-gradient(150deg,#0e2047,#17316e 55%,#6b4cff 130%);color:#fff;padding:3rem 3.2rem;display:flex;flex-direction:column;gap:1.4rem;justify-content:center}
.auth-brand .lg{font-size:1.5rem;font-weight:800}.auth-brand h1{font-size:2rem;margin:.4rem 0 0;line-height:1.2}.auth-brand p{color:#d3ddf7;max-width:30rem}
.auth-art{margin-top:1rem;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:1.3rem}
.auth-art .bar{height:9px;border-radius:5px;background:rgba(255,255,255,.25);margin:.5rem 0}.auth-art .bar.b{background:#9db6ff}
.auth-form{display:flex;align-items:center;justify-content:center;padding:2rem;background:var(--bg)}
.auth-card{width:100%;max-width:390px}.auth-card h2{font-size:1.5rem;margin:.2rem 0 .3rem}.auth-card .sub{color:var(--muted);margin:0 0 1.4rem}
.field{margin:0 0 1rem}.field label{display:block;font-size:.85rem;font-weight:600;margin-bottom:.35rem}
.field .wrap{display:flex;align-items:center;border:1px solid var(--line);border-radius:11px;background:var(--card);padding:0 .8rem}
.field .wrap:focus-within{border-color:var(--blue);box-shadow:0 0 0 3px rgba(47,107,255,.14)}
.field .wrap svg{color:var(--muted);flex:none}.field input{flex:1;border:0;outline:none;padding:.72rem .6rem;font:inherit;background:none;color:inherit}
.field .toggle{cursor:pointer;color:var(--muted);background:none;border:0}
.row-between{display:flex;justify-content:space-between;align-items:center;margin:.2rem 0 1.1rem;font-size:.88rem}
.err{background:var(--badbg);border:1px solid #f4c9c6;color:var(--bad);border-radius:11px;padding:.65rem .9rem;margin:0 0 1rem;font-size:.92rem}
.check{display:inline-flex;align-items:center;gap:.4rem;color:var(--muted)}
/* app */
.app{display:grid;grid-template-columns:248px 1fr;min-height:100vh}
.side{background:var(--side);color:var(--sidetx);padding:1.2rem .9rem;display:flex;flex-direction:column;gap:.2rem;position:sticky;top:0;height:100vh}
.side .lg{color:#fff;font-size:1.25rem;font-weight:800;padding:.3rem .6rem 1.2rem}.side .lg .brand{color:#7ea2ff}
.side a{display:flex;align-items:center;gap:.7rem;color:var(--sidetx);padding:.6rem .8rem;border-radius:10px;font-weight:500;font-size:.94rem}
.side a:hover{background:rgba(255,255,255,.07);color:#fff}.side a.on{background:var(--blue);color:#fff}
.side .sp{flex:1}
.topbar{display:flex;align-items:center;gap:1rem;padding:.9rem 1.6rem;background:var(--card);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:5}
.topbar h1{font-size:1.15rem;margin:0;margin-right:auto}
.tsearch{display:flex;align-items:center;gap:.4rem;background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:.35rem .7rem;color:var(--muted);max-width:260px;flex:1}
.tsearch input{border:0;background:none;outline:none;font:inherit;color:inherit;width:100%}
.bell{position:relative;color:var(--muted);display:inline-flex;padding:.35rem}
.bell .badge{position:absolute;top:-2px;right:-2px;background:var(--bad);color:#fff;font-size:.62rem;font-weight:700;min-width:16px;height:16px;border-radius:9px;display:flex;align-items:center;justify-content:center;padding:0 3px}
.avatar{width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,var(--blue),var(--purple));color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:.82rem}
.main{padding:1.6rem 1.8rem;max-width:1120px}
.stats{display:grid;grid-template-columns:repeat(5,1fr);gap:.9rem;margin-bottom:1.3rem}
.stat{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:1rem 1.1rem;box-shadow:var(--shadow)}
.stat .l{color:var(--muted);font-size:.76rem;font-weight:600;text-transform:uppercase;letter-spacing:.03em}
.stat .v{font-size:1.4rem;font-weight:800;color:var(--ink);margin-top:.25rem}
.stat .ii{width:34px;height:34px;border-radius:9px;background:var(--bg);display:inline-flex;align-items:center;justify-content:center;color:var(--blue);float:right}
.grid2{display:grid;grid-template-columns:1.6fr 1fr;gap:1.1rem;margin-bottom:1.1rem}
.panel{background:var(--card);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow);overflow:hidden}
.panel .h{padding:1rem 1.3rem;border-bottom:1px solid var(--line);font-weight:700;display:flex;justify-content:space-between;align-items:center}
.panel .b{padding:1.1rem 1.3rem}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:.8rem 1.3rem;border-bottom:1px solid var(--line);font-size:.93rem}
th{font-size:.74rem;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);background:var(--bg)}
tbody tr:last-child td{border-bottom:0}tbody tr:hover{background:var(--bg)}
.chart{display:flex;align-items:flex-end;gap:.6rem;height:150px;padding:1rem 1.3rem}
.chart .col{flex:1;display:flex;flex-direction:column;align-items:center;gap:.4rem;color:var(--muted);font-size:.75rem}
.chart .bar{width:70%;border-radius:6px 6px 0 0;background:linear-gradient(180deg,var(--blue),var(--purple))}
.qa{display:grid;grid-template-columns:repeat(4,1fr);gap:.8rem;margin-bottom:1.1rem}
.qa a{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:1rem;display:flex;flex-direction:column;gap:.5rem;color:var(--ink);font-weight:600;box-shadow:var(--shadow)}
.qa a:hover{border-color:var(--blue);color:var(--blue);transform:translateY(-2px)}.qa .ii{width:38px;height:38px;border-radius:10px;background:var(--bg);display:flex;align-items:center;justify-content:center;color:var(--blue)}
.act{display:flex;gap:.8rem;padding:.7rem 1.3rem;border-bottom:1px solid var(--line);align-items:flex-start}.act:last-child{border-bottom:0}
.act .d{width:30px;height:30px;border-radius:50%;background:var(--bg);display:flex;align-items:center;justify-content:center;color:var(--blue);flex:none}
.kv{display:flex;justify-content:space-between;gap:1rem;padding:.6rem 0;border-bottom:1px dashed var(--line)}.kv:last-child{border-bottom:0}.kv .k{color:var(--muted)}.kv .v{font-weight:600;text-align:right}
.toolbar{display:flex;gap:.6rem;flex-wrap:wrap;align-items:center;padding:.9rem 1.3rem;border-bottom:1px solid var(--line)}
.toolbar input,.toolbar select{padding:.5rem .7rem;border:1px solid var(--line);border-radius:9px;font:inherit;background:var(--card);color:inherit}
.cards3{display:grid;grid-template-columns:repeat(2,1fr);gap:1.1rem}
.subcard{background:var(--card);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow);padding:1.2rem 1.3rem}
.subcard h3{margin:.2rem 0}.toast{position:fixed;right:1.2rem;bottom:1.2rem;background:var(--ok);color:#fff;padding:.7rem 1.1rem;border-radius:11px;box-shadow:0 10px 30px rgba(0,0,0,.25);font-weight:600}
.tabs{display:flex;gap:.3rem;border-bottom:1px solid var(--line);padding:0 1.3rem}
.tabs a{padding:.8rem .9rem;color:var(--muted);font-weight:600;border-bottom:2px solid transparent}.tabs a.on{color:var(--blue);border-color:var(--blue)}
/* invoice */
.inv{max-width:800px}.inv-card{background:var(--card);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow);overflow:hidden}
.inv-top{background:linear-gradient(120deg,#0e2047,#2f6bff 80%,#7c5cff);color:#fff;padding:1.7rem 1.9rem;display:flex;justify-content:space-between;flex-wrap:wrap;gap:1rem}
.inv-top h2{margin:.2rem 0 0;font-size:1.5rem}.inv-body{padding:1.7rem 1.9rem}
.lineitems{width:100%;border-collapse:collapse;margin:.6rem 0}.lineitems th,.lineitems td{padding:.6rem 0;border-bottom:1px solid var(--line);font-size:.93rem}.lineitems .r{text-align:right}
.totrow{display:flex;justify-content:flex-end;gap:2rem;padding:.3rem 0}.totrow .amount{font-size:1.5rem;font-weight:800;color:var(--ink)}
.tagbad{background:var(--badbg);color:var(--bad);border-radius:999px;padding:.15rem .6rem;font-size:.72rem;font-weight:700;margin-left:.5rem}
.flagbox{margin:1.3rem 0 0;background:linear-gradient(160deg,#0d3321,#0b2a1b);border:2px solid #2fae6b;color:#d6ffe4;border-radius:14px;padding:1.2rem 1.4rem}
.flagbox code{display:block;background:rgba(255,255,255,.08);border:1px dashed #2fae6b;color:#fff;font:700 1.05rem ui-monospace,Menlo,monospace;padding:.7rem .9rem;border-radius:9px;margin-top:.55rem;overflow-wrap:anywhere}
.notif{display:flex;gap:.9rem;padding:1rem 1.3rem;border-bottom:1px solid var(--line);align-items:flex-start}.notif:last-child{border-bottom:0}
.notif.unread{background:rgba(47,107,255,.05)}.notif .d{width:38px;height:38px;border-radius:10px;background:var(--bg);display:flex;align-items:center;justify-content:center;color:var(--blue);flex:none}
.faq{padding:1rem 1.3rem;border-bottom:1px solid var(--line)}.faq summary{font-weight:600;cursor:pointer}
@media(max-width:900px){.auth{grid-template-columns:1fr}.auth-brand{display:none}.app{grid-template-columns:1fr}.side{position:static;height:auto;flex-direction:row;overflow-x:auto}.side .lg,.side .sp{display:none}.stats{grid-template-columns:1fr 1fr}.grid2,.qa,.cards3{grid-template-columns:1fr}.main{padding:1rem}}
"""


def _toast(msg):
    return (f'<div class="toast" id="tst">{IC["check"]} {esc(msg)}</div>'
            '<script>setTimeout(function(){var t=document.getElementById("tst");if(t)t.style.display="none"},2600)</script>')


class H(BaseHTTPRequestHandler):
    timeout = 15  # slow or idle connections are dropped instead of holding a thread
    server_version = "YOJO-Lab"
    sys_version = ""
    def log_message(self, *a): pass

    def _sid(self):
        for part in (self.headers.get("Cookie") or "").split(";"):
            k, _, v = part.strip().partition("=")
            if k == "session" and v:
                return v
        return None

    def _ses(self):
        return SESS.get(self._sid())

    def _s(self, c, b, ct="text/html; charset=utf-8", loc=None, cookie=None):
        b = b if isinstance(b, bytes) else b.encode()
        self.send_response(c); self.send_header("Content-Type", ct); self.send_header("Content-Length", str(len(b)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if loc: self.send_header("Location", loc)
        if cookie: self.send_header("Set-Cookie", cookie)
        self.end_headers(); self.wfile.write(b)

    def _prof(self, ses):
        email = ses["email"]; base = dict(CUSTOMERS[email]); base.update(ses.get("profile", {})); base["email"] = email
        return base

    def _unread(self, ses):
        return [n for n in NOTIFS.get(ses["email"], []) if n["id"] not in ses["read"]]

    # ---------- chrome ----------
    def head(self, title, ses):
        theme = (ses or {}).get("theme", "light")
        return ("<!DOCTYPE html><html lang=en data-theme='%s'><head><meta charset=utf-8>" % theme +
                "<meta name=viewport content='width=device-width,initial-scale=1'>"
                f"<title>{esc(title)} | YOJO Customer Portal</title><link rel=icon href=\"{FAVICON}\">"
                f"<style>{CSS}</style></head><body>")

    def shell(self, title, active, ses, body, toast=""):
        p = self._prof(ses)
        nav = [("Dashboard", "/dashboard", "grid"), ("My Account", "/account", "user"), ("My Invoices", "/invoices", "doc"),
               ("My Subscriptions", "/subscriptions", "sub"), ("Payment History", "/payments", "card"),
               ("Notifications", "/notifications", "bell"), ("Settings", "/settings", "cog"),
               ("Help & Support", "/help", "help"), ("Logout", "/logout", "out")]
        side = '<aside class="side"><div class="lg">◈ <span class="brand">YOJO</span></div>'
        for label, href, icon in nav:
            side += f'<a href="{href}" class="{"on" if active==label else ""}">{IC[icon]} {label}</a>' + ('<div class="sp"></div>' if label == "Help & Support" else "")
        side += '</aside>'
        unread = len(self._unread(ses))
        bell = f'<a class="bell" href="/notifications">{IC["bell"]}' + (f'<span class="badge">{unread}</span>' if unread else '') + '</a>'
        top = ('<div class="topbar">'
               f'<div class="lg" style="font-weight:800;color:var(--navy)"></div><h1>{esc(title)}</h1>'
               f'<div class="tsearch">{IC["search"]}<input placeholder="Search..." disabled></div>'
               f'{bell}<div class="avatar">{initials(p["name"])}</div></div>')
        return self.head(title, ses) + '<div class="app">' + side + '<div style="min-width:0"><div>' + top + '</div><main class="main">' + body + '</main></div></div>' + toast + '</body></html>'

    # ---------- routes ----------
    def do_GET(self):
        u = urlsplit(self.path); p = u.path; q = parse_qs(u.query)
        if p == "/healthz": return self._s(200, b"ok", "text/plain")
        ses = self._ses()
        if p == "/login":
            if ses: return self._s(302, b"", loc="/dashboard")
            return self._s(200, self.login_page())
        if not ses and p not in ("/logout",):
            return self._s(302, b"", loc="/login")
        if p in ("/", "/dashboard"): return self._s(200, self.dashboard(ses))
        if p == "/account": return self._s(200, self.account(ses))
        if p == "/invoices": return self._s(200, self.invoices(ses, q))
        if p == "/invoice": return self._s(*self.invoice(ses, q))
        if p == "/subscriptions": return self._s(200, self.subscriptions(ses))
        if p == "/payments": return self._s(200, self.payments(ses))
        if p == "/notifications": return self._s(200, self.notifications(ses))
        if p == "/settings": return self._s(200, self.settings(ses, q))
        if p == "/help": return self._s(200, self.help_page(ses, q))
        if p == "/logout":
            sid = self._sid()
            if sid in SESS: del SESS[sid]
            return self._s(302, b"", loc="/login", cookie="session=deleted; Path=/")
        return self._s(404, self.shell("Not found", "", ses or {"theme": "light"}, '<div class="panel"><div class="b">Page not found.</div></div>'))

    def do_POST(self):
        p = urlsplit(self.path).path
        n = max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
        form = parse_qs(self.rfile.read(n).decode("utf-8", "replace")) if n else {}
        g = lambda k, d="": (form.get(k) or [d])[0]
        if p == "/login":
            email = g("email").strip().lower(); pw = g("password"); c = CUSTOMERS.get(email)
            if c and c["password"] == pw and pw:
                sid = secrets.token_hex(12); SESS[sid] = {"email": email, "profile": {}, "settings": {}, "read": set(), "tickets": [], "theme": "light"}
                return self._s(302, b"", loc="/dashboard", cookie=f"session={sid}; Path=/; HttpOnly")
            return self._s(401, self.login_page('<div class="err">Invalid email or password. Please try again.</div>'))
        ses = self._ses()
        if not ses: return self._s(302, b"", loc="/login")
        if p == "/account/update":   # own account only (session-bound)
            ses["profile"] = {"name": g("name", CUSTOMERS[ses["email"]]["name"]), "phone": g("phone", ""),
                              "address": g("address", "")}
            return self._s(200, self.account(ses, saved=True))
        if p == "/settings/update":
            ses["theme"] = "dark" if g("theme") == "dark" else "light"
            ses["settings"] = {"lang": g("lang", "English"), "currency": g("currency", "INR"), "tz": g("tz", "UTC"),
                               "email_notif": g("email_notif") == "on", "pay_remind": g("pay_remind") == "on"}
            return self._s(200, self.settings(ses, {}, saved=True))
        if p == "/notifications/read":
            ses["read"].add(g("id")); return self._s(302, b"", loc="/notifications")
        if p == "/notifications/readall":
            for nn in NOTIFS.get(ses["email"], []): ses["read"].add(nn["id"])
            return self._s(302, b"", loc="/notifications")
        if p == "/ticket/create":
            ses["tickets"].append({"id": "TKT-" + secrets.token_hex(2).upper(), "subject": g("subject", "(no subject)"), "status": "Open"})
            return self._s(200, self.help_page(ses, {}, saved=True))
        return self._s(404, b"not found", "text/plain")

    # ---------- pages ----------
    def login_page(self, msg=""):
        return (self.head("Sign in", {"theme": "light"}) +
            '<div class="auth"><div class="auth-brand"><div class="lg">◈ YOJO Customer Portal</div>'
            '<h1>Welcome to YOJO Customer Portal</h1>'
            '<p>Manage your subscriptions, invoices and payments in one secure place.</p>'
            '<div class="auth-art"><div style="font-weight:700">Account overview</div>'
            '<div class="bar b" style="width:80%"></div><div class="bar" style="width:55%"></div>'
            '<div class="bar b" style="width:68%"></div><div class="bar" style="width:40%"></div></div></div>'
            '<div class="auth-form"><div class="auth-card"><h2>Welcome Back</h2>'
            '<p class="sub">Sign in to continue to your portal.</p>' + msg +
            '<form method="POST" action="/login">'
            f'<div class="field"><label>Email address</label><div class="wrap">{IC["mail"]}'
            '<input name="email" type="email" value="alex.morgan@example.test" autocomplete="username"></div></div>'
            f'<div class="field"><label>Password</label><div class="wrap">{IC["lock"]}'
            '<input id="pw" name="password" type="password" placeholder="Enter your password" autocomplete="current-password">'
            '<button type="button" class="toggle" onclick="var x=document.getElementById(\'pw\');x.type=x.type==\'password\'?\'text\':\'password\'">' + IC["eye"] + '</button></div></div>'
            '<div class="row-between"><label class="check"><input type="checkbox" name="remember"> Remember me</label>'
            '<a href="#">Forgot password?</a></div>'
            '<button class="btn btn-pri" style="width:100%" type="submit">Sign In</button></form>'
            '<p class="sub" style="text-align:center;margin-top:1.2rem">Use the credentials shown on your Academy mission page.</p>'
            '</div></div></div></body></html>')

    def dashboard(self, ses):
        p = self._prof(ses); ids = CUSTOMERS[ses["email"]]["invoices"]; invs = [INVOICES[i] for i in ids]
        total = len(ids); paid = sum(1 for v in invs if v["status"] == "Paid"); pending = sum(1 for v in invs if v["status"] != "Paid")
        outstanding = sum(v["amt"] for v in invs if v["status"] != "Paid"); subs = len(SUBS.get(ses["email"], []))
        stat = lambda l, v, ic: f'<div class="stat"><span class="ii">{IC[ic]}</span><div class="l">{l}</div><div class="v">{v}</div></div>'
        stats = ('<div class="stats">' + stat("Total Invoices", total, "doc") + stat("Paid", paid, "check") +
                 stat("Pending", pending, "bell") + stat("Outstanding", rupees(outstanding), "wallet") +
                 stat("Subscriptions", subs, "sub") + '</div>')
        chart_data = [("Feb", 70), ("Mar", 45), ("Apr", 60), ("May", 35), ("Jun", 80), ("Jul", 50)]
        chart = '<div class="panel"><div class="h">Monthly spending</div><div class="chart">' + "".join(
            f'<div class="col"><div class="bar" style="height:{h}%"></div>{m}</div>' for m, h in chart_data) + '</div></div>'
        rows = "".join(f'<tr><td><a href="/invoice?id={i}">INV-{i}</a></td><td>{esc(INVOICES[i]["svc"])}</td>'
                       f'<td>{rupees(INVOICES[i]["amt"])}</td><td><span class="pill {INVOICES[i]["status"].lower()}">{INVOICES[i]["status"]}</span></td></tr>' for i in ids)
        recent = ('<div class="panel"><div class="h">Recent invoices <a class="btn btn-ghost btn-sm" href="/invoices">View all</a></div>'
                  '<table><thead><tr><th>Invoice</th><th>Service</th><th>Amount</th><th>Status</th></tr></thead><tbody>' + rows + '</tbody></table></div>')
        acts = [("check", "Payment received", "₹2,499 · INV-1004 · 2 days ago"), ("doc", "Invoice generated", "INV-1007 · 5 days ago"),
                ("sub", "Subscription renewed", "Web Security Premium · 1 week ago")]
        activity = '<div class="panel"><div class="h">Recent activity</div>' + "".join(
            f'<div class="act"><div class="d">{IC[i]}</div><div><div style="font-weight:600">{t}</div><div style="color:var(--muted);font-size:.85rem">{s}</div></div></div>' for i, t, s in acts) + '</div>'
        reminders = ('<div class="panel"><div class="h">Upcoming payment reminders</div>'
                     '<div class="b"><div class="kv"><span class="k">Networking Fundamentals</span><span class="v">' + rupees(1999) + ' · due 2026-06-04</span></div>'
                     '<div class="kv"><span class="k">Web Security Premium renewal</span><span class="v">' + rupees(499) + ' · 2026-08-05</span></div></div></div>')
        qa = ('<div class="qa">'
              f'<a href="/invoices"><span class="ii">{IC["doc"]}</span>View Invoices</a>'
              f'<a href="/account"><span class="ii">{IC["user"]}</span>Manage Account</a>'
              f'<a href="/subscriptions"><span class="ii">{IC["sub"]}</span>View Subscriptions</a>'
              f'<a href="/payments"><span class="ii">{IC["card"]}</span>Payment History</a></div>')
        body = (f'<div style="margin-bottom:1.1rem"><h2 style="margin:0">Welcome back, {esc(p["name"])}!</h2>'
                '<p style="color:var(--muted);margin:.2rem 0 0">Here is an overview of your account.</p></div>'
                + stats + qa + '<div class="grid2">' + chart + reminders + '</div><div class="grid2">' + recent + activity + '</div>')
        return self.shell("Dashboard", "Dashboard", ses, body)

    def account(self, ses, saved=False):
        p = self._prof(ses)
        addr = ses.get("profile", {}).get("address", "742 Market Street, San Francisco, CA 94103")
        body = ('<div class="grid2"><div class="panel"><div class="h">Profile</div><div class="b" style="text-align:center">'
                f'<div class="avatar" style="width:72px;height:72px;font-size:1.4rem;margin:0 auto 1rem">{initials(p["name"])}</div>'
                f'<div style="font-weight:800;font-size:1.2rem">{esc(p["name"])}</div>'
                f'<div style="color:var(--muted)">{esc(p["type"])}</div>'
                f'<div style="margin-top:.6rem"><span class="pill active">Active</span></div>'
                f'<div class="kv" style="margin-top:1rem"><span class="k">Customer ID</span><span class="v">{p["cid"]}</span></div>'
                f'<div class="kv"><span class="k">Member since</span><span class="v">{p["since"]}</span></div></div></div>'
                '<div class="panel"><div class="h">Edit information</div><div class="b">'
                + (_toast("Profile updated successfully.") if saved else "") +
                '<form method="POST" action="/account/update">'
                f'<div class="field"><label>Full Name</label><div class="wrap"><input name="name" value="{esc(p["name"])}"></div></div>'
                f'<div class="field"><label>Email</label><div class="wrap"><input value="{esc(p["email"])}" disabled></div></div>'
                f'<div class="field"><label>Phone</label><div class="wrap"><input name="phone" value="{esc(p["phone"])}"></div></div>'
                f'<div class="field"><label>Billing Address</label><div class="wrap"><input name="address" value="{esc(addr)}"></div></div>'
                '<div style="display:flex;gap:.6rem"><button class="btn btn-pri" type="submit">Save Changes</button>'
                '<a class="btn btn-ghost" href="/account">Cancel</a></div></form></div></div></div>')
        return self.shell("My Account", "My Account", ses, body)

    def invoices(self, ses, q):
        ids = CUSTOMERS[ses["email"]]["invoices"]
        term = q.get("q", [""])[0].lower(); status = q.get("status", [""])[0]; sort = q.get("sort", ["date"])[0]
        items = [(i, INVOICES[i]) for i in ids]
        if term: items = [(i, v) for i, v in items if term in v["svc"].lower() or term in f"inv-{i}"]
        if status: items = [(i, v) for i, v in items if v["status"] == status]
        items.sort(key=(lambda x: x[1]["amt"]) if sort == "amount" else (lambda x: x[1]["issued"]), reverse=(sort == "amount"))
        rows = "".join(
            f'<tr><td><b>INV-{i}</b></td><td>{esc(v["svc"])}</td><td>{v["issued"]}</td><td>{v["due"]}</td>'
            f'<td style="font-weight:600">{rupees(v["amt"])}</td><td><span class="pill {v["status"].lower()}">{v["status"]}</span></td>'
            f'<td style="display:flex;gap:.4rem"><a class="btn btn-ghost btn-sm" href="/invoice?id={i}">{IC["eye"]} View</a>'
            f'<a class="btn btn-ghost btn-sm" href="/invoice?id={i}">{IC["download"]}</a></td></tr>' for i, v in items) or \
            '<tr><td colspan="7" style="text-align:center;color:var(--muted)">No invoices match your filters.</td></tr>'
        opt = lambda val, cur: f'<option value="{val}"{" selected" if cur==val else ""}>{val or "All statuses"}</option>'
        toolbar = ('<form class="toolbar" method="GET" action="/invoices">'
                   f'<span style="display:flex;align-items:center;gap:.4rem;color:var(--muted)">{IC["search"]}<input name="q" placeholder="Search invoices" value="{esc(term)}"></span>'
                   f'<select name="status">{opt("", status)}{opt("Paid", status)}{opt("Pending", status)}{opt("Overdue", status)}</select>'
                   f'<select name="sort"><option value="date"{" selected" if sort=="date" else ""}>Sort: Date</option><option value="amount"{" selected" if sort=="amount" else ""}>Sort: Amount</option></select>'
                   '<button class="btn btn-pri btn-sm" type="submit">Apply</button></form>')
        body = ('<div class="panel"><div class="h">My Invoices</div>' + toolbar +
                '<table><thead><tr><th>Invoice</th><th>Service</th><th>Issued</th><th>Due</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead>'
                '<tbody>' + rows + '</tbody></table><div class="hint" style="padding:.9rem 1.3rem;color:var(--muted);font-size:.85rem;border-top:1px solid var(--line)">Showing ' + str(len(items)) + ' of ' + str(len(ids)) + ' invoices · Page 1 of 1</div></div>')
        return self.shell("My Invoices", "My Invoices", ses, body)

    def invoice(self, ses, q):
        try: iid = int(q.get("id", ["0"])[0])
        except ValueError: iid = 0
        if iid not in INVOICES:
            return 404, self.shell("Invoice not found", "My Invoices", ses, '<div class="panel"><div class="b">No invoice exists with that id. <a href="/invoices">Back to invoices</a>.</div></div>')
        v = INVOICES[iid]; owner = v["owner"]; oc = CUSTOMERS[owner]; mine = owner == ses["email"]
        # VULNERABLE (IDOR): no check that this invoice belongs to the signed-in customer
        flagbox = ""
        if not mine:
            flagbox = ('<div class="flagbox"><b>Confidential: you opened an invoice that belongs to another customer (IDOR).</b>'
                       f'<code>FLAG: {FLAG}</code></div>')
        subtotal = v["amt"]; tax = round(subtotal * 0.18); total = subtotal + tax
        tag = "" if mine else '<span class="tagbad">not your account</span>'
        body = ('<div class="inv"><div class="inv-card"><div class="inv-top">'
                '<div><div class="lg" style="font-size:1.3rem;font-weight:800">◈ YOJO</div>'
                '<div style="color:#cdd9f3;font-size:.85rem;margin-top:.3rem">YOJO Technologies Pvt Ltd<br>Bengaluru, KA 560001, India</div></div>'
                f'<div style="text-align:right"><div style="color:#cdd9f3">INVOICE</div><h2>INV-{iid}</h2>'
                f'<div style="color:#cdd9f3;font-size:.85rem">Issued {v["issued"]} · Due {v["due"]}</div></div></div>'
                '<div class="inv-body">'
                '<div class="grid2" style="margin-bottom:1rem">'
                f'<div><div style="color:var(--muted);font-size:.82rem;text-transform:uppercase">Billed to {tag}</div>'
                f'<div style="font-weight:700;margin-top:.2rem">{esc(oc["name"])}</div><div style="color:var(--muted)">{esc(owner)}</div>'
                '<div style="color:var(--muted)">742 Market Street, Suite 300</div></div>'
                f'<div style="text-align:right"><div style="color:var(--muted);font-size:.82rem;text-transform:uppercase">Status</div>'
                f'<div style="margin-top:.3rem"><span class="pill {v["status"].lower()}">{v["status"]}</span></div></div></div>'
                '<table class="lineitems"><thead><tr><th>Description</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">Amount</th></tr></thead>'
                f'<tbody><tr><td>{esc(v["svc"])}</td><td class="r">{v["qty"]}</td><td class="r">{rupees(v["amt"])}</td><td class="r">{rupees(v["amt"])}</td></tr></tbody></table>'
                f'<div class="totrow"><span style="color:var(--muted)">Subtotal</span><span>{rupees(subtotal)}</span></div>'
                f'<div class="totrow"><span style="color:var(--muted)">Tax (18% GST)</span><span>{rupees(tax)}</span></div>'
                f'<div class="totrow"><span style="color:var(--muted)">Total</span><span class="amount">{rupees(total)}</span></div>'
                f'{flagbox}'
                '<div style="display:flex;gap:.6rem;margin-top:1.3rem">'
                f'<a class="btn btn-ghost" href="/invoices">{IC["arrow"]} Back to Invoices</a>'
                f'<button class="btn btn-ghost" onclick="window.print()">{IC["print"]} Print</button>'
                f'<a class="btn btn-ghost" href="/invoice?id={iid}">{IC["download"]} Download</a></div>'
                '</div></div></div>')
        return 200, self.shell(f"Invoice INV-{iid}", "My Invoices", ses, body)

    def subscriptions(self, ses):
        subs = SUBS.get(ses["email"], [])
        cards = "".join(
            '<div class="subcard"><div style="display:flex;justify-content:space-between;align-items:center">'
            f'<h3>{esc(s["name"])}</h3><span class="pill active">{s["status"]}</span></div>'
            f'<div style="font-size:1.6rem;font-weight:800;color:var(--ink);margin:.3rem 0">{rupees(s["price"])}<span style="font-size:.9rem;color:var(--muted);font-weight:500">/month</span></div>'
            f'<div class="kv"><span class="k">Plan</span><span class="v">{s["plan"]}</span></div>'
            f'<div class="kv"><span class="k">Renews on</span><span class="v">{s["renew"]}</span></div>'
            f'<div class="kv"><span class="k">Auto-renewal</span><span class="v">{"On" if s["auto"] else "Off"}</span></div>'
            '<div style="display:flex;gap:.6rem;margin-top:1rem"><button class="btn btn-ghost btn-sm">View Details</button>'
            '<button class="btn btn-ghost btn-sm" style="color:var(--bad)">Cancel</button></div></div>' for s in subs)
        return self.shell("My Subscriptions", "My Subscriptions", ses, '<div class="cards3">' + cards + '</div>')

    def payments(self, ses):
        rows = "".join(f'<tr><td><b>{t["txn"]}</b></td><td>INV-{t["inv"]}</td><td>{t["method"]}</td><td>{t["date"]}</td>'
                       f'<td style="font-weight:600">{rupees(t["amt"])}</td><td><span class="pill {t["status"].lower()}">{t["status"]}</span></td>'
                       f'<td><a class="btn btn-ghost btn-sm" href="/invoice?id={t["inv"]}">View Receipt</a></td></tr>' for t in PAYMENTS.get(ses["email"], []))
        body = ('<div class="panel"><div class="h">Payment History</div>'
                '<table><thead><tr><th>Transaction</th><th>Invoice</th><th>Method</th><th>Date</th><th>Amount</th><th>Status</th><th></th></tr></thead>'
                '<tbody>' + rows + '</tbody></table></div>')
        return self.shell("Payment History", "Payment History", ses, body)

    def notifications(self, ses):
        items = NOTIFS.get(ses["email"], [])
        rows = ""
        for nti in items:
            unread = nti["id"] not in ses["read"]
            rows += (f'<div class="notif {"unread" if unread else ""}"><div class="d">{IC[nti["icon"]]}</div>'
                     f'<div style="flex:1"><div style="font-weight:600">{esc(nti["title"])}</div>'
                     f'<div style="color:var(--muted);font-size:.9rem">{esc(nti["body"])}</div>'
                     f'<div style="color:var(--muted);font-size:.78rem">{nti["when"]}</div></div>'
                     + (f'<form method="POST" action="/notifications/read"><input type="hidden" name="id" value="{nti["id"]}"><button class="btn btn-ghost btn-sm">Mark read</button></form>' if unread else f'<span class="pill paid">{IC["check"]}</span>') + '</div>')
        body = ('<div class="panel"><div class="h">Notifications '
                '<form method="POST" action="/notifications/readall"><button class="btn btn-ghost btn-sm">Mark all as read</button></form></div>'
                + rows + '</div>')
        return self.shell("Notifications", "Notifications", ses, body)

    def settings(self, ses, q, saved=False):
        tab = q.get("tab", ["general"])[0]; st = ses.get("settings", {}); theme = ses.get("theme", "light")
        tabs = ('<div class="tabs">' + "".join(f'<a href="/settings?tab={t}" class="{"on" if tab==t else ""}">{t.title()}</a>'
                for t in ("general", "security", "notifications", "appearance")) + '</div>')
        if tab == "security":
            inner = ('<div class="b"><div class="kv"><span class="k">Last login</span><span class="v">Just now · this browser</span></div>'
                     '<div class="kv"><span class="k">Active sessions</span><span class="v">1</span></div>'
                     '<h3 style="font-size:1rem">Change password</h3>'
                     '<div class="field"><label>Current password</label><div class="wrap"><input type="password"></div></div>'
                     '<div class="field"><label>New password</label><div class="wrap"><input type="password"></div></div>'
                     '<button class="btn btn-pri">Update password</button></div>')
        elif tab == "notifications":
            ck = lambda name, on: f'<label class="check" style="display:flex;gap:.5rem;margin:.6rem 0"><input type="checkbox" name="{name}" {"checked" if on else ""}> '
            inner = ('<form method="POST" action="/settings/update" class="b"><input type="hidden" name="theme" value="' + theme + '">'
                     + ck("email_notif", st.get("email_notif", True)) + 'Email notifications</label>'
                     + ck("pay_remind", st.get("pay_remind", True)) + 'Payment reminders</label>'
                     + '<label class="check" style="display:flex;gap:.5rem;margin:.6rem 0"><input type="checkbox" checked> Subscription alerts</label>'
                     + '<button class="btn btn-pri" style="margin-top:.6rem">Save preferences</button></form>')
        elif tab == "appearance":
            inner = ('<form method="POST" action="/settings/update" class="b">'
                     f'<label class="check" style="display:block;margin:.5rem 0"><input type="radio" name="theme" value="light" {"checked" if theme=="light" else ""}> Light mode</label>'
                     f'<label class="check" style="display:block;margin:.5rem 0"><input type="radio" name="theme" value="dark" {"checked" if theme=="dark" else ""}> Dark mode</label>'
                     '<button class="btn btn-pri" style="margin-top:.6rem">Apply theme</button></form>')
        else:
            sel = lambda name, opts, cur: f'<select name="{name}">' + "".join(f'<option {"selected" if o==cur else ""}>{o}</option>' for o in opts) + '</select>'
            inner = ('<form method="POST" action="/settings/update" class="b"><input type="hidden" name="theme" value="' + theme + '">'
                     f'<div class="field"><label>Display name</label><div class="wrap"><input name="display" value="{esc(self._prof(ses)["name"])}"></div></div>'
                     '<div class="field"><label>Language</label>' + sel("lang", ["English", "Hindi", "Spanish"], st.get("lang", "English")) + '</div>'
                     '<div class="field"><label>Currency</label>' + sel("currency", ["INR", "USD", "EUR"], st.get("currency", "INR")) + '</div>'
                     '<div class="field"><label>Time zone</label>' + sel("tz", ["UTC", "IST", "PST"], st.get("tz", "UTC")) + '</div>'
                     '<button class="btn btn-pri">Save Changes</button></form>')
        body = '<div class="panel"><div class="h">Settings</div>' + tabs + inner + '</div>'
        return self.shell("Settings", "Settings", ses, body, toast=_toast("Settings saved.") if saved else "")

    def help_page(self, ses, q, saved=False):
        faqs = [("How do I download an invoice?", "Open any invoice from My Invoices and click Download."),
                ("How do I update my payment method?", "Go to Settings to manage your billing details."),
                ("How do I cancel a subscription?", "Open My Subscriptions and choose Cancel on the plan.")]
        faq = '<div class="panel"><div class="h">Frequently Asked Questions</div>' + "".join(
            f'<div class="faq"><details><summary>{esc(qn)}</summary><div style="color:var(--muted);margin-top:.4rem">{esc(an)}</div></details></div>' for qn, an in faqs) + '</div>'
        tickets = ses.get("tickets", [])
        trows = "".join(f'<div class="kv"><span class="k">{t["id"]} · {esc(t["subject"])}</span><span class="v"><span class="pill pending">{t["status"]}</span></span></div>' for t in tickets) or '<div class="b" style="color:var(--muted)">You have no support tickets yet.</div>'
        ticket = ('<div class="panel"><div class="h">Create Support Ticket</div><div class="b">'
                  + (_toast("Support ticket created.") if saved else "") +
                  '<form method="POST" action="/ticket/create"><div class="field"><label>Subject</label><div class="wrap"><input name="subject" placeholder="Describe your issue"></div></div>'
                  '<button class="btn btn-pri">Submit Ticket</button></form></div></div>'
                  '<div class="panel" style="margin-top:1.1rem"><div class="h">My Support Tickets</div>' + trows + '</div>')
        return self.shell("Help & Support", "Help & Support", ses, '<div class="grid2">' + faq + ticket + '</div>')


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
