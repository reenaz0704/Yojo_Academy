#!/usr/bin/env python3
"""YOJO Portal — Broken Access Control: Multi-Step Bypass.
Authorization is checked only at /approve/start (managers only). /approve/confirm assumes
step 1 already passed and never re-checks, so posting straight to it approves the request
(with the flag). Stdlib only."""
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
        if self.path in ("/","/approve"):
            body=("<h1>Approval Workflow</h1><div class=card>"
                  "<p>This workflow has two steps: <code>POST /approve/start</code> then <code>POST /approve/confirm</code>.</p>"
                  "<p>Request <b>#42</b> &mdash; expense reimbursement, awaiting approval.</p>"
                  "<form method=POST action=/approve/start><input type=hidden name=requestId value=42>"
                  "<button class='btn btn-primary btn-lg' type=submit>Start approval</button></form>"
                  "<p class=u style='margin-top:.6rem'>Only managers may <b>start</b> an approval. But does the final "
                  "<code>/approve/confirm</code> step re-check who you are?</p></div>")
            return self._s(200,page("Approval",body).encode(),"text/html; charset=utf-8")
        self._s(404,page("Not found","<div class=card>No such page.</div>").encode(),"text/html; charset=utf-8")
    def do_POST(self):
        self._drain()
        if self.path=="/approve/start":   # authorization checked HERE only
            body=("<h1>Approval Workflow</h1><div class='alert alert-err'>"+kit.icon("shield")+
                  "<div><b>Not permitted.</b> Only managers can start an approval.</div></div>"
                  "<p class=u><a href='/'>Back</a></p>")
            return self._s(403,page("Blocked",body).encode(),"text/html; charset=utf-8")
        if self.path=="/approve/confirm": # VULNERABLE: assumes step 1 succeeded; no re-check
            body=("<h1>Request approved</h1><div class=flag><b>Request #42 was approved by posting straight to the "
                  "final step &mdash; it never re-checked your role.</b><code>FLAG: "+FLAG+"</code></div>")
            return self._s(200,page("Approved",body).encode(),"text/html; charset=utf-8")
        self._s(404,b'{"error":"not found"}',"application/json")
    def _drain(self):
        n=max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
        if 0<n<=4096: self.rfile.read(n)
    def _s(self,c,b,ct):
        self.send_response(c); self.send_header("Content-Type",ct); self.send_header("Content-Length",str(len(b)))
        self.send_header("X-Content-Type-Options","nosniff"); self.end_headers(); self.wfile.write(b)
if __name__=="__main__": ThreadingHTTPServer(("0.0.0.0",8080),H).serve_forever()
