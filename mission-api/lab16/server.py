#!/usr/bin/env python3
"""YOJO Store — File Path Traversal lab, superfluous URL-decode (CWE-22).
/image?filename=umbrella.jpg serves a product image. The filename is NOT validated, so '../' is honoured
and the filter decodes once, strips literal '../', then decodes AGAIN. A double-encoded payload
('..%252f..%252f..%252fetc/passwd') slips a '../' past the filter on the second decode. Sandbox-confined.
The traversal is confined to a tmpfs sandbox (/tmp/www): escapes are re-rooted into it, so real host/container
secrets are never reachable — only synthetic training files. Non-root, stdlib + Pillow only."""
import os, html, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import shutil
import labkit as kit

FLAG = os.environ.get("LAB_CODE", "")
ROOT = "/tmp/www"          # sandbox root for the (deliberately) vulnerable file read
IMAGES = ROOT + "/images"
IMG_BASE = "/image?filename="
NAVY = (14, 32, 71)
def setup():
    os.makedirs(IMAGES, exist_ok=True)
    os.makedirs(ROOT + "/etc", exist_ok=True)
    for p in kit.CATALOG:
        src = os.path.join(kit.ASSET_DIR, p["file"])
        if os.path.isfile(src):
            shutil.copyfile(src, os.path.join(IMAGES, p["file"]))
    passwd = (
        "root:x:0:0:root:/root:/bin/bash\n"
        "daemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin\n"
        "www-data:x:33:33:www-data:/var/www:/usr/sbin/nologin\n"
        "lab:x:10001:10001:lab:/home/lab:/bin/sh\n\n"
        f"FLAG: {FLAG}\n")
    with open(ROOT + "/etc/passwd", "w") as f:
        f.write(passwd)
    with open(ROOT + "/etc/passwd", "w") as f:
        f.write(passwd)


def resolve(raw_filename):
    """raw_filename is still URL-encoded. Decode once, strip literal '../', then (superfluously) decode again
    and use the result without re-checking (the bug). Absolute inputs are rejected. Escapes stay in the sandbox."""
    d1 = urllib.parse.unquote(raw_filename)      # first decode
    if d1.startswith("/"):
        return False                              # reject direct absolute paths
    stripped = d1.replace("../", "")              # remove literal traversal
    d2 = urllib.parse.unquote(stripped)           # superfluous second decode (no re-validation after this)
    p = os.path.normpath(os.path.join(IMAGES, d2))
    if not (p == ROOT or p.startswith(ROOT + os.sep)):
        p = os.path.normpath(ROOT + "/" + p.lstrip("/"))  # re-root escape: stays synthetic
    return p




class H(BaseHTTPRequestHandler):
    timeout = 15  # slow or idle connections are dropped instead of holding a thread
    server_version = "YOJO-Lab"
    sys_version = ""
    def log_message(self, *a):
        pass

    def do_GET(self):
        u = urllib.parse.urlsplit(self.path)
        if u.path == "/healthz":
            return self._send(200, b"ok", "text/plain")
        if u.path in ("/", "/shop"):
            return self._send(200, kit.catalog_page("Store", img_base=IMG_BASE).encode(), "text/html; charset=utf-8")
        if u.path == "/image":
            raw = ""
            for part in u.query.split("&"):
                if part.startswith("filename="):
                    raw = part[len("filename="):]   # keep it percent-encoded
                    break
            if not raw:
                return self._send(400, b"filename required", "text/plain")
            path = resolve(raw)
            if path is False:
                return self._send(403, b"Blocked: absolute paths are not allowed.", "text/plain")
            if not path or not os.path.isfile(path):
                return self._send(404, b"file not found", "text/plain")
            with open(path, "rb") as f:
                data = f.read()
            ctype = "image/jpeg" if path.endswith(".jpg") else "text/plain; charset=utf-8"
            return self._send(200, data, ctype)
        self._send(404, b"not found", "text/plain")

    def _send(self, code, body, ctype):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    setup()
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
