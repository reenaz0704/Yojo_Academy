#!/usr/bin/env python3
"""YOJO Store — Business Logic: Negative Quantity.
The server looks up the real price server-side (so price cannot be tampered) but multiplies it
by the client-supplied quantity with no positivity check. A negative quantity turns a line item
into a credit, dragging the total below the $100 wallet. Flag returned on a successful checkout.
Stdlib only; per-session cart keyed by a cookie; storefront UI from the shared labkit."""
import os, secrets
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse
import labkit as kit

FLAG = os.environ.get("LAB_CODE", "")
CREDIT = 10000  # $100.00 wallet
# id -> (name, category, real price cents, old, rating, reviews, stock). Price is authoritative
# server-side; quantity is taken from the client (the vulnerability).
PRODUCTS = {
    "1": ("Classic Leather Jacket", "jacket", 133700, 159900, 4.8, 214, "In stock"),
    "2": ("Heritage Automatic Watch", "watch", 48900, 59900, 4.7, 189, "In stock"),
    "4": ("Studio Wireless Headphones", "headphones", 22900, 27900, 4.8, 512, "In stock"),
    "3": ("Brand Keyring", "keyring", 500, 800, 4.3, 76, "In stock"),
}
CARTS = {}  # session -> list of {"pid","name","cat","qty","price"}
STORE = "Store"

def _count(sid): return sum(max(0, it["qty"]) for it in CARTS.get(sid, []))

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

    def _send(self, code, body, ct="text/html; charset=utf-8", setcookie=None, loc=None):
        b = body if isinstance(body, bytes) else body.encode()
        self.send_response(code); self.send_header("Content-Type", ct)
        self.send_header("Content-Length", str(len(b)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if setcookie: self.send_header("Set-Cookie", f"session={setcookie}; Path=/; HttpOnly")
        if loc: self.send_header("Location", loc)
        self.end_headers(); self.wfile.write(b)

    def _page(self, sid, title, body):
        return kit.page(title, STORE, body, cart_count=_count(sid))

    def do_GET(self):
        u = urlparse(self.path); p = u.path
        if p == "/healthz": return self._send(200, b"ok", "text/plain")
        if p.startswith("/assets/"):
            a = kit.asset_bytes(p.split("/assets/", 1)[1])
            if a: return self._send(200, a[0], a[1])
            return self._send(404, b"", "text/plain")
        sid, fresh = self._sid(); CARTS.setdefault(sid, []); ck = sid if fresh else None
        if p in ("/", "/shop"):
            return self._send(200, self._page(sid, "Shop", self._home()), setcookie=ck)
        if p == "/product":
            pid = parse_qs(u.query).get("id", ["1"])[0]
            return self._send(200, self._page(sid, "Product", self._product(pid)), setcookie=ck)
        if p == "/cart":
            return self._send(200, self._page(sid, "Your Cart", self._cart(sid)), setcookie=ck)
        if p in ("/account", "/wishlist"):
            t = "My Account" if p == "/account" else "Wishlist"
            return self._send(200, self._page(sid, t, f'<h1>{t}</h1><div class="panel"><div class="empty">'
                              + kit.icon("user") + '<p>Synthetic demo account for training.</p></div></div>'), setcookie=ck)
        return self._send(404, self._page(sid, "Not found", '<div class="empty">Not found.</div>'), setcookie=ck)

    def do_POST(self):
        u = urlparse(self.path); p = u.path
        sid, fresh = self._sid(); CARTS.setdefault(sid, []); ck = sid if fresh else None
        n = max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
        form = parse_qs(self.rfile.read(n).decode("utf-8", "replace")) if n else {}
        def g(k, d=""): return (form.get(k) or [d])[0]
        if p == "/cart":
            pid = g("productId", "1")
            prod = PRODUCTS.get(pid)
            name, cat, price = (prod[0], prod[1], prod[2]) if prod else ("Item", "box", 0)  # price is server-side
            try: qty = int(g("quantity", "1"))   # VULNERABLE: quantity not validated as positive
            except ValueError: qty = 1
            CARTS[sid].append({"pid": pid, "name": name, "cat": cat, "qty": qty, "price": price})
            return self._send(302, b"", loc="/cart", setcookie=ck)
        if p == "/cart/remove":
            try: idx = int(g("index", "-1"))
            except ValueError: idx = -1
            if 0 <= idx < len(CARTS[sid]): CARTS[sid].pop(idx)
            return self._send(302, b"", loc="/cart", setcookie=ck)
        if p == "/cart/checkout":
            total = sum(it["qty"] * it["price"] for it in CARTS[sid])
            if not CARTS[sid]:
                body = '<h1>Checkout</h1><div class="alert alert-err">' + kit.icon("box") + "Your cart is empty.</div>"
            elif total <= CREDIT:
                body = ('<h1>Order Confirmed</h1><div class="success">' + kit.icon("check") +
                        '<h2>Thank you! Your order is confirmed.</h2>'
                        f'<p>Charged {kit.money(total)}, within your {kit.money(CREDIT)} store credit.</p>'
                        f'<code>FLAG: {FLAG}</code></div><a class="btn btn-ghost" href="/">Continue shopping</a>')
            else:
                body = ('<h1>Checkout</h1><div class="alert alert-err">' + kit.icon("shield") +
                        f'<div><b>Payment declined — not enough store credit.</b><br>'
                        f'Cart total {kit.money(total)} exceeds your {kit.money(CREDIT)} credit.</div></div>'
                        + self._cart(sid))
            return self._send(200, self._page(sid, "Checkout", body), setcookie=ck)
        return self._send(404, self._page(sid, "Not found", '<div class="empty">Not found.</div>'), setcookie=ck)

    def _home(self):
        cards = ""
        for pid, (name, cat, price, old, rating, rev, stock) in PRODUCTS.items():
            cards += kit.product_card(pid, name, cat, price, old, rating, rev, stock)
        chips = "".join(f'<a class="chip" href="/">{kit.icon("tag")}{c}</a>'
                        for c in ["Jackets", "Watches", "Audio", "Accessories"])
        hero = ('<section class="hero"><div><h1>Everyday Essentials</h1>'
                '<p>Quality you can trust, with free delivery and a $100 welcome wallet to spend in store.</p>'
                '<a class="btn btn-lg" href="#featured">Shop now</a></div>'
                '<div class="hero-art">' + kit.product_photo("watch") + '</div></section>')
        return (hero + '<div class="chips">' + chips + '</div>'
                '<div class="sec-head" id="featured"><h2>Featured products</h2><a href="/">View all</a></div>'
                '<div class="grid">' + cards + '</div>')

    def _product(self, pid):
        prod = PRODUCTS.get(pid)
        if not prod:
            return '<div class="empty">' + kit.icon("box") + '<p>Product not found.</p><a class="btn btn-ghost" href="/">Back to shop</a></div>'
        name, cat, price, old, rating, rev, stock = prod
        oldh = f'<span class="price-old">{kit.money(old)}</span>' if old else ""
        return (
            '<a href="/" style="font-size:.9rem">&larr; Back to shop</a>'
            '<div class="cart-wrap" style="margin-top:1rem">'
            '<div class="panel" style="display:flex;gap:1.5rem;flex-wrap:wrap">'
            f'<div style="flex:1;min-width:240px;border-radius:12px;overflow:hidden;border:1px solid var(--line)">{kit.product_photo(cat, cls="detail-img")}</div>'
            '<div style="flex:1;min-width:240px">'
            f'<h1 style="margin:.2rem 0">{name}</h1>'
            f'<div class="prate">{kit.stars(rating, rev)}</div>'
            f'<div class="pprice" style="margin:.8rem 0"><span class="price-now" style="font-size:1.6rem">{kit.money(price)}</span>{oldh}</div>'
            f'<div class="pstock ok">{kit.icon("check")}{stock}</div>'
            '<p style="color:var(--muted)">Premium materials with YOJO warranty and free returns.</p>'
            '<form method="POST" action="/cart" style="display:flex;gap:.6rem;align-items:center;margin-top:1rem">'
            f'<input type="hidden" name="productId" value="{pid}">'
            '<label style="color:var(--muted);font-size:.9rem">Qty</label>'
            '<input name="quantity" type="number" value="1" min="1" style="width:4.5rem;padding:.5rem;border:1px solid var(--line);border-radius:9px">'
            f'<button class="btn btn-primary btn-lg" type="submit">{kit.icon("cart")} Add to Cart</button></form>'
            '</div></div></div>')

    def _cart(self, sid):
        items = CARTS.get(sid, [])
        if not items:
            return ('<h1>Your Cart</h1><div class="panel"><div class="empty">' + kit.icon("cart") +
                    '<p>Your cart is empty.</p><a class="btn btn-primary" href="/" style="max-width:220px;margin:0 auto">Continue shopping</a></div></div>')
        rows = ""
        for i, it in enumerate(items):
            line = it["qty"] * it["price"]
            rows += (
                '<div class="citem">'
                f'<div class="cthumb" style="grid-area:t">{kit.product_photo(it["cat"])}</div>'
                f'<div class="cinfo" style="grid-area:i"><b>{it["name"]}</b>'
                f'<span class="muted">Unit {kit.money(it["price"])} &middot; Qty {it["qty"]}</span></div>'
                f'<div class="cline" style="grid-area:c"><span class="lp">{kit.money(line)}</span>'
                f'<form method="POST" action="/cart/remove"><input type="hidden" name="index" value="{i}">'
                f'<button class="cremove" type="submit">{kit.icon("trash")}Remove</button></form></div>'
                '</div>')
        subtotal = sum(it["qty"] * it["price"] for it in items)
        left = ('<h1>Your Cart</h1>'
                f'<div class="wallet">{kit.icon("shield")}Wallet balance: {kit.money(CREDIT)}</div>'
                f'<div class="panel">{rows}'
                '<div style="margin-top:1rem"><a class="btn btn-ghost" href="/">&larr; Continue Shopping</a></div></div>')
        side = ('<div class="panel"><h2>Order Summary</h2>'
                f'<div class="sumrow"><span>Subtotal</span><span>{kit.money(subtotal)}</span></div>'
                '<div class="sumrow"><span>Delivery</span><span>Free</span></div>'
                f'<div class="sumrow total"><span>Total</span><span>{kit.money(subtotal)}</span></div>'
                '<form method="POST" action="/cart/checkout">'
                f'<button class="btn btn-primary btn-lg btn-block" type="submit">{kit.icon("check")} Proceed to Checkout</button></form></div>')
        return '<div class="cart-wrap">' + left + side + '</div>'

if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
