#!/usr/bin/env python3
"""YojoShop — SQL Injection 03: Retrieving hidden data in a WHERE clause.
GET /filter?category=<cat> runs  SELECT name, description FROM products WHERE category='<cat>' AND released=1
with the category concatenated into the SQL. Injecting  ' OR 1=1--  comments out the released=1 check and
returns every product, including the unreleased collector edition whose description carries the flag.
Real SQLite backend."""
import os, sqlite3
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote_plus
import labkit as kit
import sqlikit as sq

FLAG = os.environ.get("LAB_CODE", "")
STORE = "Shop"


def setup():
    c = sq.base_db()
    # an unreleased product the WHERE clause hides; its description is the flag
    c.execute("INSERT INTO products(name,category,price,description,released) VALUES(?,?,?,?,?)",
              ("Unreleased Collector Jacket", "Fashion", 0, FLAG, 0))
    c.commit(); c.close()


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
        u = urlparse(self.path); p = u.path
        if p == "/healthz": return self._send(200, b"ok", "text/plain")
        if p.startswith("/assets/"):
            a = kit.asset_bytes(p.split("/assets/", 1)[1])
            return self._send(200, a[0], a[1]) if a else self._send(404, b"", "text/plain")
        if p in ("/", "/shop"):
            return self._send(200, sq.home(STORE))
        if p == "/filter":
            raw = parse_qs(u.query, keep_blank_values=True).get("category", [""])[0]
            category = unquote_plus(raw) if "%" in raw else raw
            query = "SELECT name, description, released FROM products WHERE category = '%s' AND released = 1" % category
            c = sq.connect()
            try:
                rows = c.execute(query).fetchall()
            except sqlite3.Error as e:
                c.close()
                body = f'<h1>{sq._esc(category)}</h1>' + sq.error_card(str(e)) + '<a class="btn btn-ghost" href="/">Back to shop</a>'
                return self._send(200, sq.page(STORE, "Filter", body))
            c.close()
            banner = ""
            if any(r[2] == 0 for r in rows):   # an unreleased product leaked
                banner = sq.flag_card(FLAG, "Hidden (unreleased) products are now visible — one carries the flag.")
            body = (f'<h1>Category: {sq._esc(category)}</h1>' + banner +
                    '<div class="grid">' + sq.cards([(r[0], r[1]) for r in rows], cols=("name", "description")) + '</div>'
                    '<a class="btn btn-ghost" href="/" style="margin-top:1rem">Back to shop</a>')
            return self._send(200, sq.page(STORE, "Filter", body))
        return self._send(404, sq.page(STORE, "Not found", '<div class="empty">Not found.</div>'))


if __name__ == "__main__":
    setup()
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
