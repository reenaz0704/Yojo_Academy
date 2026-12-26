#!/usr/bin/env python3
"""YOJO Store — Business Logic: Coupon Validation Bypass.
POST /cart/coupon rejects only a coupon equal to the LAST one applied; it keeps no history,
so alternating WELCOME10 / SAVE20 stacks discounts repeatedly until the compounding total
falls within the $700 wallet. Flag returned on a successful checkout. Stdlib only; per-session
state keyed by a cookie; professional storefront UI from the shared labkit (no external assets)."""
import os, secrets
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse
import labkit as kit

FLAG = os.environ.get("LAB_CODE", "")
CREDIT = 70000        # $700.00 wallet
BASE_TOTAL = 133700   # Classic Leather Jacket, $1,337.00
PRODUCT = {"name": "Classic Leather Jacket", "cat": "jacket", "rating": 4.8, "rev": 214}
COUPONS = {"WELCOME10": 10, "SAVE20": 20}  # code -> percent off
STATE = {}  # session -> {"total":int, "last":str|None}
STORE = "Store"

class H(BaseHTTPRequestHandler):
    timeout = 15  # slow or idle connections are dropped instead of holding a thread
    server_version = "YOJO-Lab"
    sys_version = ""
    def log_message(self, *a): pass

    def _sid(self):
        for part in (self.headers.get("Cookie") or "").split(";"):
            k, _, v = part.strip().partition("=")
            if k == "session" and v:
                return v, False
        return secrets.token_hex(8), True

    def _state(self, sid):
        return STATE.setdefault(sid, {"total": BASE_TOTAL, "last": None})

    def _send(self, code, body, ct="text/html; charset=utf-8", setcookie=None):
        b = body if isinstance(body, bytes) else body.encode()
        self.send_response(code); self.send_header("Content-Type", ct)
        self.send_header("Content-Length", str(len(b)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if setcookie: self.send_header("Set-Cookie", f"session={setcookie}; Path=/; HttpOnly")
        self.end_headers(); self.wfile.write(b)

    def _page(self, title, body):
        return kit.page(title, STORE, body, cart_count=1)

    def do_GET(self):
        p = urlparse(self.path).path
        if p == "/healthz": return self._send(200, b"ok", "text/plain")
        if p.startswith("/assets/"):
            a = kit.asset_bytes(p.split("/assets/", 1)[1])
            if a: return self._send(200, a[0], a[1])
            return self._send(404, b"", "text/plain")
        sid, fresh = self._sid(); st = self._state(sid); ck = sid if fresh else None
        if p in ("/", "/cart", "/shop"):
            return self._send(200, self._page("Your Cart", self._cart(st)), setcookie=ck)
        if p in ("/account", "/wishlist"):
            t = "My Account" if p == "/account" else "Wishlist"
            return self._send(200, self._page(t, f'<h1>{t}</h1><div class="panel"><div class="empty">'
                              + kit.icon("user") + '<p>Synthetic demo account for training.</p></div></div>'), setcookie=ck)
        return self._send(404, self._page("Not found", '<div class="empty">Not found.</div>'), setcookie=ck)

    def do_POST(self):
        p = urlparse(self.path).path
        sid, fresh = self._sid(); st = self._state(sid); ck = sid if fresh else None
        n = max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
        form = parse_qs(self.rfile.read(n).decode("utf-8", "replace")) if n else {}
        def g(k, d=""): return (form.get(k) or [d])[0]
        if p == "/cart/coupon":
            code = g("coupon", "").strip().upper()
            if code not in COUPONS:
                alert = '<div class="alert alert-err">' + kit.icon("tag") + "That coupon code is not valid.</div>"
            elif code == st["last"]:  # VULNERABLE: only the LAST coupon is remembered, no full history
                alert = '<div class="alert alert-err">' + kit.icon("tag") + "Coupon already applied.</div>"
            else:
                st["total"] = round(st["total"] * (100 - COUPONS[code]) / 100)
                st["last"] = code
                alert = ('<div class="alert alert-ok">' + kit.icon("check") +
                         f"Applied {code} — {COUPONS[code]}% off.</div>")
            return self._send(200, self._page("Your Cart", alert + self._cart(st)), setcookie=ck)
        if p == "/cart/checkout":
            if st["total"] <= CREDIT:
                body = ('<h1>Order Confirmed</h1><div class="success">' + kit.icon("check") +
                        '<h2>Thank you! Your order is confirmed.</h2>'
                        f'<p>Charged {kit.money(st["total"])}, within your {kit.money(CREDIT)} store credit.</p>'
                        f'<code>FLAG: {FLAG}</code></div><a class="btn btn-ghost" href="/">Continue shopping</a>')
            else:
                body = ('<h1>Checkout</h1><div class="alert alert-err">' + kit.icon("shield") +
                        f'<div><b>Payment declined — not enough store credit.</b><br>'
                        f'Total {kit.money(st["total"])} exceeds your {kit.money(CREDIT)} credit.</div></div>'
                        + self._cart(st))
            return self._send(200, self._page("Checkout", body), setcookie=ck)
        return self._send(404, self._page("Not found", '<div class="empty">Not found.</div>'), setcookie=ck)

    def _cart(self, st):
        item = (
            '<div class="citem">'
            f'<div class="cthumb" style="grid-area:t">{kit.product_photo(PRODUCT["cat"])}</div>'
            f'<div class="cinfo" style="grid-area:i"><b>{PRODUCT["name"]}</b>'
            f'<span class="muted">Qty 1 &middot; {kit.stars(PRODUCT["rating"], PRODUCT["rev"])}</span></div>'
            f'<div class="cline" style="grid-area:c"><span class="lp">{kit.money(st["total"])}</span></div>'
            '</div>')
        left = ('<h1>Your Cart</h1>'
                f'<div class="wallet">{kit.icon("shield")}Wallet balance: {kit.money(CREDIT)}</div>'
                f'<div class="panel">{item}'
                '<div style="margin-top:1rem"><a class="btn btn-ghost" href="/">&larr; Continue Shopping</a></div></div>')
        side = ('<div class="panel"><h2>Order Summary</h2>'
                f'<div class="sumrow"><span>Item total</span><span>{kit.money(st["total"])}</span></div>'
                '<div class="sumrow"><span>Delivery</span><span>Free</span></div>'
                f'<div class="sumrow"><span>Last coupon</span><span>{st["last"] or "&mdash;"}</span></div>'
                '<form class="coupon" method="POST" action="/cart/coupon">'
                '<input name="coupon" placeholder="Coupon code" autocomplete="off">'
                '<button class="btn btn-ghost" type="submit">Apply</button></form>'
                '<p class="note" style="margin:.2rem 0 .8rem">Promo codes available: <b>WELCOME10</b>, <b>SAVE20</b>.</p>'
                f'<div class="sumrow total"><span>Total</span><span>{kit.money(st["total"])}</span></div>'
                '<form method="POST" action="/cart/checkout">'
                f'<button class="btn btn-primary btn-lg btn-block" type="submit">{kit.icon("check")} Proceed to Checkout</button></form></div>')
        return '<div class="cart-wrap">' + left + side + '</div>'

if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
