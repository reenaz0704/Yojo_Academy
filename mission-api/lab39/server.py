#!/usr/bin/env python3
"""YojoShop — SQL Injection 01: Determining the number of columns (UNION-based).
GET /filter?category=<cat> runs  SELECT name, price, description FROM products WHERE category='<cat>'
with the category concatenated straight into the SQL (the bug). A UNION SELECT with the wrong
number of columns raises a real SQLite error; with the right number (3) it succeeds — and that
success reveals the flag. Real SQLite backend; stdlib + labkit/sqlikit."""
import os, sqlite3
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote_plus
import labkit as kit
import sqlikit as sq

FLAG = os.environ.get("LAB_CODE", "")
STORE = "Shop"


def setup():
    sq.base_db().close()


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
            # VULNERABLE: category concatenated directly into the SQL (3-column query)
            query = "SELECT name, price, description FROM products WHERE category = '%s'" % category
            c = sq.connect()
            try:
                rows = c.execute(query).fetchall()
            except sqlite3.Error as e:
                c.close()
                body = (f'<h1>{sq._esc(category)}</h1>' + sq.error_card(str(e)) +
                        '<p class="note">Tip: a UNION SELECT must return the same number of columns as the original query.</p>'
                        '<a class="btn btn-ghost" href="/">Back to shop</a>')
                return self._send(200, sq.page(STORE, "Filter", body))
            c.close()
            banner = ""
            if "union" in category.lower():   # a UNION that executed = correct column count
                banner = sq.flag_card(FLAG, "UNION succeeded — you matched the column count (3).")
            body = (f'<h1>Category: {sq._esc(category)}</h1>' + banner +
                    '<div class="grid">' + sq.cards(rows) + '</div>'
                    '<a class="btn btn-ghost" href="/" style="margin-top:1rem">Back to shop</a>')
            return self._send(200, sq.page(STORE, "Filter", body))
        return self._send(404, sq.page(STORE, "Not found", '<div class="empty">Not found.</div>'))


if __name__ == "__main__":
    setup()
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
