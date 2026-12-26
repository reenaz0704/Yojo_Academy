#!/usr/bin/env python3
"""YOJO Store — Business Logic: Client-Side Price Manipulation.
A professional storefront whose add-to-cart request carries the price. The server trusts that
client-supplied price instead of looking it up from its own catalog, so tampering with it lets a
shopper buy a premium item within their small wallet. Flag returned on a successful checkout.
Stdlib only; per-session cart keyed by a cookie; UI from the shared labkit (no external assets)."""
import os, secrets
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse
import labkit as kit

FLAG = os.environ.get("LAB_CODE", "")
CREDIT = 10000  # $100.00 wallet, in cents
# Catalog. The server KNOWS the real price (used only for display) but on add-to-cart it trusts
# whatever price the client sends — that is the vulnerability. Everything is priced above the
# wallet, so no honest checkout succeeds.
PRODUCTS = {
    "1": {"name": "Classic Leather Jacket", "cat": "jacket", "price": 133700, "old": 159900, "rating": 4.8, "rev": 214, "stock": "In stock"},
    "2": {"name": "Heritage Automatic Watch", "cat": "watch", "price": 48900, "old": 59900, "rating": 4.7, "rev": 189, "stock": "In stock"},
    "3": {"name": "Milano Leather Handbag", "cat": "bag", "price": 27900, "old": 32900, "rating": 4.6, "rev": 143, "stock": "Low stock"},
    "4": {"name": "Trailrunner Sneakers", "cat": "shoes", "price": 15900, "old": 18900, "rating": 4.5, "rev": 301, "stock": "In stock"},
    "5": {"name": "Studio Wireless Headphones", "cat": "headphones", "price": 22900, "old": 27900, "rating": 4.8, "rev": 512, "stock": "In stock"},
    "6": {"name": "Aperture Mirrorless Camera", "cat": "camera", "price": 89900, "old": 99900, "rating": 4.9, "rev": 97, "stock": "In stock"},
}
CARTS = {}  # session -> list of {"pid","name","cat","qty","price"}
STORE = "Store"

def _count(sid): return sum(it["qty"] for it in CARTS.get(sid, []))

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
            title = "My Account" if p == "/account" else "Wishlist"
            icon = "user" if p == "/account" else "heart"
            body = (f'<h1>{title}</h1><div class="panel"><div class="empty">{kit.icon(icon)}'
                    f'<p>Your {title.lower()} is ready. Synthetic demo account for training.</p>'
                    '<a class="btn btn-ghost" href="/">Continue shopping</a></div></div>')
            return self._send(200, self._page(sid, title, body), setcookie=ck)
        return self._send(404, self._page(sid, "Not found",
                          '<div class="empty">'+kit.icon("box")+'<p>Page not found.</p><a class="btn btn-ghost" href="/">Back to shop</a></div>'), setcookie=ck)

    def do_POST(self):
        u = urlparse(self.path); p = u.path
        sid, fresh = self._sid(); CARTS.setdefault(sid, []); ck = sid if fresh else None
        n = max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
        form = parse_qs(self.rfile.read(n).decode("utf-8", "replace")) if n else {}
        def g(k, d=""): return (form.get(k) or [d])[0]
        if p == "/cart":
            pid = g("productId", "1")
            prod = PRODUCTS.get(pid, {"name": "Item", "cat": "box"})
            try: qty = max(1, int(g("quantity", "1")))
            except ValueError: qty = 1
            try: price = int(g("price", "0"))   # VULNERABLE: price taken from the client request
            except ValueError: price = 0
            CARTS[sid].append({"pid": pid, "name": prod["name"], "cat": prod["cat"], "qty": qty, "price": price})
            return self._send(302, b"", loc="/cart", setcookie=ck)
        if p == "/cart/qty":
            try: idx = int(g("index", "-1")); delta = int(g("delta", "0"))
            except ValueError: idx, delta = -1, 0
            if 0 <= idx < len(CARTS[sid]):
                CARTS[sid][idx]["qty"] = max(1, CARTS[sid][idx]["qty"] + delta)
            return self._send(302, b"", loc="/cart", setcookie=ck)
        if p == "/cart/remove":
            try: idx = int(g("index", "-1"))
            except ValueError: idx = -1
            if 0 <= idx < len(CARTS[sid]): CARTS[sid].pop(idx)
            return self._send(302, b"", loc="/cart", setcookie=ck)
        if p == "/cart/coupon":
            # No active promotions in this store; realistic "invalid code" response.
            return self._send(200, self._page(sid, "Your Cart",
                '<div class="alert alert-err">'+kit.icon("tag")+"That coupon code is not valid.</div>" + self._cart(sid)), setcookie=ck)
        if p == "/cart/checkout":
            total = sum(it["qty"] * it["price"] for it in CARTS[sid])
            if not CARTS[sid]:
                body = '<h1>Checkout</h1><div class="alert alert-err">'+kit.icon("box")+"Your cart is empty.</div>"
            elif total <= CREDIT:
                body = ('<h1>Order Confirmed</h1>'
                        '<div class="success">'+kit.icon("check")+
                        f'<h2>Thank you! Your order is confirmed.</h2>'
                        f'<p>Charged {kit.money(total)} to your wallet — within your {kit.money(CREDIT)} balance.</p>'
                        f'<code>FLAG: {FLAG}</code></div>'
                        '<a class="btn btn-ghost" href="/">Continue shopping</a>')
            else:
                body = ('<h1>Checkout</h1><div class="alert alert-err">'+kit.icon("shield")+
                        f'<div><b>Payment declined — not enough store credit.</b><br>'
                        f'Order total {kit.money(total)} exceeds your {kit.money(CREDIT)} wallet balance.</div></div>'
                        + self._cart(sid))
            return self._send(200, self._page(sid, "Checkout", body), setcookie=ck)
        return self._send(404, self._page(sid, "Not found", '<div class="empty">Not found.</div>'), setcookie=ck)

    # ---- views ----
    def _home(self):
        feat = "".join(kit.product_card(pid, p["name"], p["cat"], p["price"], p["old"],
                                        p["rating"], p["rev"], p["stock"]) for pid, p in PRODUCTS.items())
        chips = "".join(f'<a class="chip" href="/">{kit.icon("tag")}{c}</a>'
                        for c in ["Jackets", "Watches", "Bags", "Footwear", "Audio", "Cameras"])
        hero = ('<section class="hero"><div><h1>Season\'s Premium Picks</h1>'
                '<p>Hand-selected essentials with free delivery and easy 30-day returns. '
                'Members get an extra reward at checkout.</p>'
                '<a class="btn btn-lg" href="#featured">Shop featured</a></div>'
                '<div class="hero-art">' + kit.product_photo("jacket") + '</div></section>')
        return (hero + '<div class="chips">' + chips + '</div>'
                '<div class="sec-head" id="featured"><h2>Featured products</h2><a href="/">View all</a></div>'
                '<div class="grid">' + feat + '</div>')

    def _product(self, pid):
        p = PRODUCTS.get(pid)
        if not p:
            return '<div class="empty">'+kit.icon("box")+'<p>Product not found.</p><a class="btn btn-ghost" href="/">Back to shop</a></div>'
        old = f'<span class="price-old">{kit.money(p["old"])}</span>' if p.get("old") else ""
        pct = f'<span class="badge-disc" style="position:static;margin-left:.5rem">-{round(100*(p["old"]-p["price"])/p["old"])}%</span>' if p.get("old") else ""
        return (
            '<a href="/" style="font-size:.9rem">&larr; Back to shop</a>'
            '<div class="cart-wrap" style="margin-top:1rem">'
            '<div class="panel" style="display:flex;gap:1.5rem;flex-wrap:wrap">'
            f'<div style="flex:1;min-width:240px;border-radius:12px;overflow:hidden;border:1px solid var(--line)">{kit.product_photo(p["cat"], cls="detail-img")}</div>'
            '<div style="flex:1;min-width:240px">'
            f'<h1 style="margin:.2rem 0">{p["name"]}</h1>'
            f'<div class="prate">{kit.stars(p["rating"], p["rev"])}</div>'
            f'<div class="pprice" style="margin:.8rem 0"><span class="price-now" style="font-size:1.6rem">{kit.money(p["price"])}</span>{old}{pct}</div>'
            f'<div class="pstock {"ok" if p["stock"].lower().startswith("in") else "low"}">{kit.icon("check")}{p["stock"]}</div>'
            '<p style="color:var(--muted)">Premium materials, crafted for everyday wear. Includes YOJO warranty and free returns.</p>'
            f'<form method="POST" action="/cart" style="display:flex;gap:.6rem;margin-top:1rem">'
            f'<input type="hidden" name="productId" value="{pid}">'
            f'<input type="hidden" name="price" value="{p["price"]}">'
            '<input type="hidden" name="quantity" value="1">'
            f'<button class="btn btn-primary btn-lg" type="submit">{kit.icon("cart")} Add to Cart</button>'
            f'<a class="btn btn-ghost btn-lg" href="/cart">Buy Now</a></form>'
            '</div></div>'
            '<div class="panel"><h2>Specifications</h2><table>'
            '<tr><td style="color:var(--muted);padding:.3rem 0">Brand</td><td style="text-align:right">YOJO</td></tr>'
            '<tr><td style="color:var(--muted);padding:.3rem 0">Warranty</td><td style="text-align:right">2 years</td></tr>'
            '<tr><td style="color:var(--muted);padding:.3rem 0">Delivery</td><td style="text-align:right">Free, 2–4 days</td></tr>'
            f'<tr><td style="color:var(--muted);padding:.3rem 0">Rating</td><td style="text-align:right">{p["rating"]} / 5</td></tr>'
            '</table></div></div>')

    def _cart(self, sid):
        items = CARTS.get(sid, [])
        if not items:
            return ('<h1>Your Cart</h1><div class="panel"><div class="empty">'+kit.icon("cart")+
                    '<p>Your cart is empty.</p><a class="btn btn-primary" href="/" style="max-width:220px;margin:0 auto">Continue shopping</a></div></div>')
        rows = ""
        for i, it in enumerate(items):
            line = it["qty"] * it["price"]
            rows += (
                '<div class="citem">'
                f'<div class="cthumb" style="grid-area:t">{kit.product_photo(it["cat"])}</div>'
                f'<div class="cinfo" style="grid-area:i"><b>{it["name"]}</b>'
                f'<span class="muted">Unit {kit.money(it["price"])}</span>'
                '<span class="qty">'
                f'<form method="POST" action="/cart/qty" style="display:inline"><input type="hidden" name="index" value="{i}"><input type="hidden" name="delta" value="-1"><button type="submit" aria-label="Decrease">{kit.icon("minus")}</button></form>'
                f'<span>{it["qty"]}</span>'
                f'<form method="POST" action="/cart/qty" style="display:inline"><input type="hidden" name="index" value="{i}"><input type="hidden" name="delta" value="1"><button type="submit" aria-label="Increase">{kit.icon("plus")}</button></form>'
                '</span></div>'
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
                '<div class="sumrow"><span>Discount</span><span>&mdash;</span></div>'
                '<form class="coupon" method="POST" action="/cart/coupon">'
                '<input name="coupon" placeholder="Coupon code" autocomplete="off">'
                '<button class="btn btn-ghost" type="submit">Apply</button></form>'
                f'<div class="sumrow total"><span>Total</span><span>{kit.money(subtotal)}</span></div>'
                '<form method="POST" action="/cart/checkout">'
                f'<button class="btn btn-primary btn-lg btn-block" type="submit">{kit.icon("check")} Proceed to Checkout</button></form></div>')
        return '<div class="cart-wrap">' + left + side + '</div>'

if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
