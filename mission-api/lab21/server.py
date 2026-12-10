#!/usr/bin/env python3
"""YOJO Portal — Broken Access Control: HTTP Method-Based Bypass.
The authorization check is wired to POST only. The same route also accepts PUT, which is
unchecked, so PUT /announcements/update succeeds (with the flag). Stdlib only."""
import os, json
import labkit as kit
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
FLAG=os.environ.get("LAB_CODE","")
def page(t, b, *a, **k):
    return kit.page_simple(t, "Portal", b)
class H(BaseHTTPRequestHandler):
    timeout = 15  # slow or idle connections are dropped instead of holding a thread
    server_version = "YOJO-Lab"
    sys_version = ""
    def log_message(self,*a): pass
    def do_GET(self):
        if self.path=="/healthz": return self._s(200,b"ok","text/plain")
        if self.path in ("/","/announcements"):
            body=("<h1>Announcement Management</h1><div class=card>"
                  "<p>Update endpoint: <code>/announcements/update</code></p>"
                  "<form method=POST action=/announcements/update>"
                  "<label style='display:block;margin:.4rem 0 .2rem;color:var(--muted)'>Announcement text</label>"
                  "<textarea name=text rows=3 style='width:100%;padding:.6rem;border:1px solid var(--line);border-radius:10px;font:1rem Arial'>Scheduled maintenance tonight at 10pm.</textarea>"
                  "<button class='btn btn-primary btn-lg' type=submit style='margin-top:.7rem'>Save announcement</button></form>"
                  "<p class=u style='margin-top:.6rem'>Students are blocked from <b>POST</b>ing updates. Is every method that reaches this route checked?</p></div>")
            return self._s(200,page("Announcements",body).encode(),"text/html; charset=utf-8")
        self._s(404,page("Not found","<div class=card>No such page.</div>").encode(),"text/html; charset=utf-8")
    def do_POST(self):
        if self.path=="/announcements/update":  # authorization middleware guards POST only
            self._drain()
            body=("<h1>Announcement Management</h1><div class='alert alert-err'>"+kit.icon("shield")+
                  "<div><b>Update blocked.</b> Students cannot update announcements with this method.</div></div>"
                  "<p class=u><a href='/'>Back</a></p>")
            return self._s(403,page("Blocked",body).encode(),"text/html; charset=utf-8")
        self._s(404,page("Not found","<div class=card>No such page.</div>").encode(),"text/html; charset=utf-8")
    def do_PUT(self):
        if self.path=="/announcements/update":  # VULNERABLE: PUT reaches the same handler unchecked
            self._drain()
            body=("<h1>Announcement updated</h1><div class=flag><b>The announcement was updated with PUT — "
                  "the authorization check only guarded POST.</b><code>FLAG: "+FLAG+"</code></div>")
            return self._s(200,page("Updated",body).encode(),"text/html; charset=utf-8")
        self._s(404,b'{"error":"not found"}',"application/json")
    def _drain(self):
        n=max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
        if 0<n<=4096: self.rfile.read(n)
    def _s(self,c,b,ct):
        self.send_response(c); self.send_header("Content-Type",ct); self.send_header("Content-Length",str(len(b)))
        self.send_header("X-Content-Type-Options","nosniff"); self.end_headers(); self.wfile.write(b)
if __name__=="__main__": ThreadingHTTPServer(("0.0.0.0",8080),H).serve_forever()
