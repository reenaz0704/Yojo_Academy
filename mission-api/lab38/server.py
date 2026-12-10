#!/usr/bin/env python3
"""YOJO Store — Business Logic: Replaying the Order-Confirmation Link on a Different Cart.
Checkout only sets a boolean `order-confirmation` flag on the session (payment succeeded) and
redirects to GET /cart/order-confirmation?order-confirmation=true. THAT page is what actually
marks the current cart as purchased and clears it — but it trusts the bare session flag, never
ties it to the order/cart it was raised for, and never clears or re-checks it. So after a cheap,
legitimate checkout, the student can add the unaffordable Leather Jacket (no checkout) and replay
the saved confirmation request: it marks the jacket purchased for free. Flag is returned when the
confirmation finalizes a cart different from the one that was actually paid for.
All actions are real HTML form POSTs / GET navigations, so every request appears in a proxy."""
import os, secrets
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse
import labkit as kit

FLAG = os.environ.get("LAB_CODE", "")
CREDIT = 10000  # $100.00 store credit
# id -> (name, category, price cents). Only the $5 keyring is affordable within the credit.
PRODUCTS = {
    "1": ("Classic Leather Jacket", "jacket", 133700),
    "2": ("Heritage Automatic Watch", "watch", 48900),
    "4": ("Studio Wireless Headphones", "headphones", 22900),
    "3": ("Brand Keyring", "keyring", 500),
}
STORE = "Store"
STATE = {}  # session -> {"cart":[...], "credit":int, "armed":bool, "paid_sig":tuple|None}


def _sig(cart):
    return tuple(sorted((it["pid"], it["qty"]) for it in cart))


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
        return STATE.setdefault(sid, {"cart": [], "credit": CREDIT, "armed": False, "paid_sig": None})

    def _count(self, st): return sum(it["qty"] for it in st["cart"])

    def _send(self, code, body, ct="text/html; charset=utf-8", setcookie=None, loc=None):
        b = body if isinstance(body, bytes) else body.encode()
        self.send_response(code); self.send_header("Content-Type", ct)
        self.send_header("Content-Length", str(len(b)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if setcookie: self.send_header("Set-Cookie", f"session={setcookie}; Path=/; HttpOnly")
        if loc: self.send_header("Location", loc)
        self.end_headers(); self.wfile.write(b)

    def _page(self, sid, st, title, body):
        return kit.page(title, STORE, body, cart_count=self._count(st))

    def do_GET(self):
        u = urlparse(self.path); p = u.path
        if p == "/healthz": return self._send(200, b"ok", "text/plain")
        if p.startswith("/assets/"):
            a = kit.asset_bytes(p.split("/assets/", 1)[1])
            return self._send(200, a[0], a[1]) if a else self._send(404, b"", "text/plain")
        sid, fresh = self._sid(); st = self._state(sid); ck = sid if fresh else None
        if p in ("/", "/shop"):
            return self._send(200, self._page(sid, st, "Shop", self._home(st)), setcookie=ck)
        if p == "/cart":
            return self._send(200, self._page(sid, st, "Your Cart", self._cart(st)), setcookie=ck)
        if p == "/cart/order-confirmation":
            if parse_qs(u.query).get("order-confirmation", [""])[0] != "true":
                return self._send(400, self._page(sid, st, "Confirmation", '<div class="alert alert-err">Missing confirmation flag.</div>'), setcookie=ck)
            return self._send(200, self._confirm(st), setcookie=ck)
        return self._send(404, self._page(sid, st, "Not found", '<div class="empty">Not found.</div>'), setcookie=ck)

    def do_POST(self):
        u = urlparse(self.path); p = u.path
        sid, fresh = self._sid(); st = self._state(sid); ck = sid if fresh else None
        n = max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
        form = parse_qs(self.rfile.read(n).decode("utf-8", "replace")) if n else {}
        def g(k, d=""): return (form.get(k) or [d])[0]
        if p == "/cart":
            pid = g("productId", "3")
            prod = PRODUCTS.get(pid)
            if prod:
                try: qty = max(1, int(g("quantity", "1")))
                except ValueError: qty = 1
                st["cart"].append({"pid": pid, "name": prod[0], "cat": prod[1], "qty": qty, "price": prod[2]})
            return self._send(302, b"", loc="/cart", setcookie=ck)
        if p == "/cart/remove":
            try: idx = int(g("index", "-1"))
            except ValueError: idx = -1
            if 0 <= idx < len(st["cart"]): st["cart"].pop(idx)
            return self._send(302, b"", loc="/cart", setcookie=ck)
        if p == "/cart/checkout":
            total = sum(it["qty"] * it["price"] for it in st["cart"])
            if not st["cart"]:
                return self._send(200, self._page(sid, st, "Checkout", '<div class="alert alert-err">Your cart is empty.</div>'), setcookie=ck)
            if total > st["credit"]:
                body = ('<h1>Checkout</h1><div class="alert alert-err">' + kit.icon("shield") +
                        f'<div><b>Payment declined — not enough store credit.</b><br>Order total {kit.money(total)} '
                        f'exceeds your {kit.money(st["credit"])} balance.</div></div>' + self._cart(st))
                return self._send(200, self._page(sid, st, "Checkout", body), setcookie=ck)
            # checkout only charges and raises a bare session flag — the confirmation page finalizes.
            st["credit"] -= total
            st["armed"] = True                 # VULNERABLE: bare boolean, not tied to this order/cart
            st["paid_sig"] = _sig(st["cart"])   # (what was actually paid — used only to detect the replay)
            return self._send(302, b"", loc="/cart/order-confirmation?order-confirmation=true", setcookie=ck)
        return self._send(404, self._page(sid, st, "Not found", '<div class="empty">Not found.</div>'), setcookie=ck)

    def _confirm(self, st):
        if not st["armed"]:
            return self._page("x", st, "Order Confirmation",
                              '<div class="alert alert-err">' + kit.icon("shield") + "No confirmed payment on this session.</div>")
        current = list(st["cart"])
        items = ", ".join(f'{it["name"]}' for it in current) or "(nothing)"
        # VULNERABLE: marks whatever is in the cart now as purchased; the flag is never cleared or
        # re-checked against the cart that was actually paid for.
        exploited = bool(current) and _sig(current) != st["paid_sig"]
        st["cart"] = []   # clear the cart (mark purchased) — but leave st["armed"] set (the bug)
        if exploited:
            body = ('<h1>Order Confirmed</h1><div class="success">' + kit.icon("check") +
                    '<h2>Order confirmed.</h2>'
                    f'<p>Items purchased: <b>{items}</b> &middot; store credit remaining {kit.money(st["credit"])}.</p>'
                    '<p>This confirmation finalized a cart that was never checked out or paid for.</p>'
                    f'<code>FLAG: {FLAG}</code></div><a class="btn btn-ghost" href="/">Continue shopping</a>')
        else:
            body = (f'<h1>Order Confirmed</h1><div class="panel">{kit.icon("check")} '
                    f'<b>Thank you!</b> Items purchased: {items}. Store credit remaining: {kit.money(st["credit"])}.'
                    '<div style="margin-top:1rem"><a class="btn btn-primary" href="/">Continue shopping</a></div></div>')
        return self._page("x", st, "Order Confirmation", body)

    def _home(self, st):
        cards = ""
        for pid, (name, cat, price) in PRODUCTS.items():
            cards += (
                '<article class="pcard">'
                f'<div class="pcard-img"><img class="pimg" src="/assets/{kit.PHOTO.get(cat, "giftcard.jpg")}" alt="{name}" loading="lazy"></div>'
                '<div class="pcard-body">'
                f'<span class="pname">{name}</span><div class="prate">{kit.stars(4.6, 120)}</div>'
                f'<div class="pprice"><span class="price-now">{kit.money(price)}</span></div>'
                f'<div class="pstock ok">{kit.icon("check")}In stock</div>'
                '<form method="POST" action="/cart" style="margin-top:.3rem">'
                f'<input type="hidden" name="productId" value="{pid}"><input type="hidden" name="quantity" value="1">'
                f'<button class="btn btn-primary" type="submit">{kit.icon("cart")} Add to Cart</button></form>'
                '</div></article>')
        hero = ('<section class="hero"><div><h1>YOJO Store</h1>'
                '<p>Shop with your $100 store credit. Free delivery and easy returns on every order.</p></div>'
                f'<div class="hero-art"><img src="/assets/{kit.PHOTO["jacket"]}" alt="featured"></div></section>')
        return hero + '<div class="sec-head"><h2>Featured products</h2></div><div class="grid">' + cards + "</div>"

    def _cart(self, st):
        items = st["cart"]
        if not items:
            return ('<h1>Your Cart</h1><div class="panel"><div class="empty">' + kit.icon("cart") +
                    '<p>Your cart is empty.</p><a class="btn btn-primary" href="/" style="max-width:220px;margin:0 auto">Continue shopping</a></div></div>')
        rows = ""
        for i, it in enumerate(items):
            rows += ('<div class="citem">'
                     f'<div class="cthumb" style="grid-area:t"><img src="/assets/{kit.PHOTO.get(it["cat"], "giftcard.jpg")}" alt="{it["name"]}"></div>'
                     f'<div class="cinfo" style="grid-area:i"><b>{it["name"]}</b><span class="muted">Qty {it["qty"]} &middot; {kit.money(it["price"])}</span></div>'
                     f'<div class="cline" style="grid-area:c"><span class="lp">{kit.money(it["qty"]*it["price"])}</span>'
                     f'<form method="POST" action="/cart/remove"><input type="hidden" name="index" value="{i}">'
                     f'<button class="cremove" type="submit">{kit.icon("trash")}Remove</button></form></div></div>')
        subtotal = sum(it["qty"] * it["price"] for it in items)
        left = ('<h1>Your Cart</h1>'
                f'<div class="wallet">{kit.icon("shield")}Store credit: {kit.money(st["credit"])}</div>'
                f'<div class="panel">{rows}<div style="margin-top:1rem"><a class="btn btn-ghost" href="/">&larr; Continue Shopping</a></div></div>')
        side = ('<div class="panel"><h2>Order Summary</h2>'
                f'<div class="sumrow"><span>Subtotal</span><span>{kit.money(subtotal)}</span></div>'
                '<div class="sumrow"><span>Delivery</span><span>Free</span></div>'
                f'<div class="sumrow total"><span>Total</span><span>{kit.money(subtotal)}</span></div>'
                '<form method="POST" action="/cart/checkout">'
                f'<button class="btn btn-primary btn-lg btn-block" type="submit">{kit.icon("check")} Proceed to Checkout</button></form></div>')
        return '<div class="cart-wrap">' + left + side + '</div>'


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
