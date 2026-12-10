#!/usr/bin/env python3
"""YojoShop — SQL Injection 04: Listing database contents on Oracle (UNION-based).
GET /filter?category=<cat> runs  SELECT name, description FROM products WHERE category='<cat>' AND released=1
with the category concatenated into the SQL. The backend emulates Oracle: dual, all_tables and
all_tab_columns exist, so the Oracle enumeration payloads work for real. Walking all_tables ->
all_tab_columns -> YOJO_USERS_X7A9 retrieves the administrator credentials; the password is the flag.
Real SQLite backend with Oracle-shaped metadata objects."""
import os, sqlite3
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote_plus
import labkit as kit
import sqlikit as sq

FLAG = os.environ.get("LAB_CODE", "")
STORE = "Shop"
USERS_TABLE = "YOJO_USERS_X7A9"


def setup():
    c = sq.base_db()
    # Oracle-shaped objects so the real Oracle payloads execute
    c.execute("CREATE VIEW dual AS SELECT 'X' AS dummy")
    c.execute("CREATE TABLE all_tables(table_name TEXT)")
    c.executemany("INSERT INTO all_tables VALUES(?)",
                  [("PRODUCTS",), ("ORDERS_YOJO",), ("SESSIONS_YOJO",), (USERS_TABLE,)])
    c.execute("CREATE TABLE all_tab_columns(table_name TEXT, column_name TEXT)")
    c.executemany("INSERT INTO all_tab_columns VALUES(?,?)",
                  [(USERS_TABLE, "ID_YOJO"), (USERS_TABLE, "USERNAME_YOJO"), (USERS_TABLE, "PASSWORD_YOJO")])
    c.execute(f'CREATE TABLE {USERS_TABLE}(ID_YOJO INTEGER, USERNAME_YOJO TEXT, PASSWORD_YOJO TEXT)')
    c.executemany(f'INSERT INTO {USERS_TABLE} VALUES(?,?,?)',
                  [(1, "carlos", "demo_a1"), (2, "wiener", "demo_b2"), (3, "administrator", FLAG)])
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
            query = "SELECT name, description FROM products WHERE category = '%s' AND released = 1" % category
            c = sq.connect()
            try:
                rows = c.execute(query).fetchall()
            except sqlite3.Error as e:
                c.close()
                body = f'<h1>{sq._esc(category)}</h1>' + sq.error_card(str(e)) + '<a class="btn btn-ghost" href="/">Back to shop</a>'
                return self._send(200, sq.page(STORE, "Filter", body))
            c.close()
            banner = ""
            if any((r[0] or "") == "administrator" for r in rows):
                banner = sq.flag_card(FLAG, "Administrator credentials retrieved from the Oracle users table — the password is the flag.")
            body = (f'<h1>Category: {sq._esc(category)}</h1>' + banner +
                    '<div class="grid">' + sq.cards(rows, cols=("name", "description")) + '</div>'
                    '<a class="btn btn-ghost" href="/" style="margin-top:1rem">Back to shop</a>')
            return self._send(200, sq.page(STORE, "Filter", body))
        return self._send(404, sq.page(STORE, "Not found", '<div class="empty">Not found.</div>'))


if __name__ == "__main__":
    setup()
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
