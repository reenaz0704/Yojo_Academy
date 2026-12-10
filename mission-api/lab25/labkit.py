#!/usr/bin/env python3
"""YOJO Academy shared lab design system (offline, no external assets).

Every lab container copies this file alongside its server.py. It provides a professional,
responsive e-commerce look: brand CSS, an SVG logo + icon set, vector product "photography",
and header/footer/card/page helpers. Pure strings — no runtime dependencies, nothing fetched
from the network, so it works inside the zero-outbound lab sandbox.
"""
import os as _os
from html import escape as _esc

# ------------------------------------------------- local photographic assets ---
# Real photos live in an `assets/` dir next to this file inside the container
# (COPY assets /app/assets). Served by the lab server at /assets/<file>; nothing
# is fetched at runtime. product_photo() emits an <img> referencing those files.
ASSET_DIR = _os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "assets")
# category -> photo filename bundled under assets/
PHOTO = {
    "jacket": "jacket.jpg", "watch": "watch.jpg", "bag": "bag.jpg", "shoes": "shoes.jpg",
    "headphones": "headphones.jpg", "camera": "camera.jpg", "keyring": "keyring.jpg",
    "giftcard": "giftcard.jpg", "box": "giftcard.jpg",
}
_CT = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}

def asset_bytes(name):
    """Return (bytes, content_type) for assets/<name>, or None. Path-traversal safe."""
    name = _os.path.basename(name or "")
    path = _os.path.join(ASSET_DIR, name)
    if not _os.path.isfile(path):
        return None
    ext = _os.path.splitext(name)[1].lower()
    try:
        with open(path, "rb") as f:
            return f.read(), _CT.get(ext, "application/octet-stream")
    except OSError:
        return None

def _photo_file(cat):
    name = PHOTO.get(cat, PHOTO["box"])
    # fall back gracefully to whatever exists (handles .png vs .jpg)
    if _os.path.isdir(ASSET_DIR) and not _os.path.isfile(_os.path.join(ASSET_DIR, name)):
        stem = _os.path.splitext(name)[0]
        for alt in (stem + ".png", stem + ".webp", stem + ".jpeg"):
            if _os.path.isfile(_os.path.join(ASSET_DIR, alt)):
                return alt
    return name

def product_photo(cat, cls="pimg", alt=""):
    f = _photo_file(cat)
    return (f'<img class="{cls}" src="/assets/{f}" alt="{_esc(alt or cat)}" '
            'loading="lazy" decoding="async">')

# ---------------------------------------------------------------- money ----
def money(cents):
    neg = cents < 0
    s = f"${abs(cents) / 100:,.2f}"
    return f"-{s}" if neg else s

# ------------------------------------------------------------ brand mark ---
def logo(sub=""):
    """YOJO hexagon mark + wordmark, optional sub-brand (e.g. 'Store')."""
    sub_html = f'<span class="brand-sub">{_esc(sub)}</span>' if sub else ""
    return (
        '<a class="brand" href="/" aria-label="YOJO home">'
        '<svg class="brand-mark" width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">'
        '<path d="M16 2 28 9v14L16 30 4 23V9z" fill="#0e2047"/>'
        '<path d="M16 2 28 9v14L16 30 4 23V9z" stroke="#2f6bff" stroke-width="1.5"/>'
        '<path d="M11 11.5 16 16l5-4.5M16 16v5.5" stroke="#5b8bff" stroke-width="2.2" '
        'stroke-linecap="round" stroke-linejoin="round"/></svg>'
        '<span class="brand-word">YOJO</span>' + sub_html + '</a>'
    )

FAVICON = (
    "data:image/svg+xml,"
    "%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E"
    "%3Cpath d='M16 2 28 9v14L16 30 4 23V9z' fill='%230e2047'/%3E"
    "%3Cpath d='M11 11.5 16 16l5-4.5M16 16v5.5' stroke='%235b8bff' stroke-width='2.2' "
    "fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E"
)

# ------------------------------------------------------------------ icons ---
_IC = {
    "search": '<path d="M11 4a7 7 0 1 0 4.2 12.6l4.1 4.1 1.4-1.4-4.1-4.1A7 7 0 0 0 11 4zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10z"/>',
    "cart": '<path d="M7 4h-2v2h2l2.6 9.6a2 2 0 0 0 1.9 1.4h7.5v-2h-7.5l-.5-2h8.1l1.6-7H7.4L7 4zm2 15a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm9 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/>',
    "heart": '<path d="M12 21s-7.5-5-10-9.2C.6 9.2 1.6 5.5 5 4.6c2-.5 3.8.4 4.9 1.9 1.1-1.5 2.9-2.4 5-1.9 3.4.9 4.4 4.6 3 7.2C19.5 16 12 21 12 21z"/>',
    "user": '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-4 0-8 2-8 5v1h16v-1c0-3-4-5-8-5z"/>',
    "star": '<path d="M12 2l2.9 6.3 6.9.7-5.1 4.7 1.4 6.8L12 17.8 5.9 20.5l1.4-6.8L2.2 9l6.9-.7z"/>',
    "menu": '<path d="M3 6h18v2H3zM3 11h18v2H3zM3 16h18v2H3z"/>',
    "check": '<path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/>',
    "truck": '<path d="M3 5h11v8H3zM14 8h4l3 3v2h-7zM6.5 16a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zm11 0a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z"/>',
    "shield": '<path d="M12 2 4 5v6c0 5 3.4 8.5 8 11 4.6-2.5 8-6 8-11V5z"/>',
    "tag": '<path d="M12 2 2 12l8 8 10-10V2zm5 5.5A1.5 1.5 0 1 1 17 4.5a1.5 1.5 0 0 1 0 3z"/>',
    "trash": '<path d="M9 3h6l1 2h4v2H4V5h4zM6 9h12l-1 12H7z"/>',
    "plus": '<path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/>',
    "minus": '<path d="M5 11h14v2H5z"/>',
}

def icon(name, cls="ic"):
    return f'<svg class="{cls}" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">{_IC.get(name, "")}</svg>'

# ----------------------------------------------------- vector "photos" -----
# Clean, flat product illustrations (not emoji). Each returns an inline SVG the
# browser renders from local markup — nothing is fetched.
_SHAPES = {
    "jacket": '<path d="M70 55 100 40l30 15 28 10-10 30-18-6v76H70v-76l-18 6-10-30z" fill="#394a6b"/><path d="M100 40v120" stroke="#2a3754" stroke-width="3"/><path d="M100 40l-14 16 14 14 14-14z" fill="#4a5f88"/>',
    "watch": '<rect x="84" y="36" width="32" height="26" rx="5" fill="#2a3754"/><rect x="84" y="138" width="32" height="26" rx="5" fill="#2a3754"/><circle cx="100" cy="100" r="42" fill="#394a6b"/><circle cx="100" cy="100" r="34" fill="#dfe6f3"/><path d="M100 78v22h16" stroke="#0e2047" stroke-width="4" stroke-linecap="round" fill="none"/>',
    "bag": '<path d="M62 74h76l8 86H54z" fill="#394a6b"/><path d="M78 74c0-16 10-26 22-26s22 10 22 26" stroke="#2a3754" stroke-width="7" fill="none"/>',
    "shoes": '<path d="M44 128c22-6 34-18 44-34 6 10 20 14 40 16 22 2 30 10 30 20v8H44z" fill="#394a6b"/><path d="M44 138h114v6a6 6 0 0 1-6 6H50a6 6 0 0 1-6-6z" fill="#2a3754"/>',
    "headphones": '<path d="M58 108v-8a42 42 0 0 1 84 0v8" stroke="#2a3754" stroke-width="8" fill="none"/><rect x="48" y="104" width="22" height="44" rx="9" fill="#394a6b"/><rect x="130" y="104" width="22" height="44" rx="9" fill="#394a6b"/>',
    "keyring": '<circle cx="86" cy="86" r="30" fill="none" stroke="#394a6b" stroke-width="10"/><rect x="104" y="104" width="46" height="14" rx="7" transform="rotate(45 104 104)" fill="#4a5f88"/>',
    "laptop": '<rect x="54" y="52" width="92" height="60" rx="5" fill="#2a3754"/><rect x="60" y="58" width="80" height="48" rx="2" fill="#5b8bff"/><path d="M44 118h112l8 12H36z" fill="#394a6b"/>',
    "camera": '<rect x="52" y="68" width="96" height="66" rx="8" fill="#394a6b"/><rect x="78" y="58" width="28" height="14" rx="3" fill="#2a3754"/><circle cx="100" cy="101" r="24" fill="#2a3754"/><circle cx="100" cy="101" r="15" fill="#5b8bff"/>',
    "box": '<path d="M100 44 150 70v60l-50 26-50-26V70z" fill="#394a6b"/><path d="M50 70 100 96l50-26M100 96v60" stroke="#2a3754" stroke-width="3" fill="none"/>',
}

def product_image(category, w=200, h=200, cls="pimg"):
    shape = _SHAPES.get(category, _SHAPES["box"])
    return (
        f'<svg class="{cls}" viewBox="0 0 200 200" width="{w}" height="{h}" role="img" '
        f'aria-label="{_esc(category)} product photo" preserveAspectRatio="xMidYMid slice">'
        '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">'
        '<stop offset="0" stop-color="#f3f6fc"/><stop offset="1" stop-color="#e4ebf7"/></linearGradient></defs>'
        '<rect width="200" height="200" fill="url(#g)"/>'
        f'{shape}</svg>'
    )

# ------------------------------------------------------------------ stars ---
def stars(rating, count=None):
    full = int(round(rating))
    out = '<span class="stars" aria-label="%.1f out of 5">' % rating
    for i in range(5):
        out += icon("star", "star-on" if i < full else "star-off")
    out += "</span>"
    if count is not None:
        out += f'<span class="rcount">{rating:.1f} ({count})</span>'
    return out

# --------------------------------------------------------------- chrome ----
def header(store, cart_count=0, search=True, nav=None, search_action="/"):
    cats = nav if nav is not None else ["New Arrivals", "Men", "Women", "Accessories", "Sale"]
    cat_html = "".join(f'<a href="/" class="nav-link">{_esc(c)}</a>' for c in cats)
    search_html = (
        f'<form class="search" method="GET" action="{search_action}" role="search">'
        f'<button type="submit" aria-label="Search">{icon("search")}</button>'
        '<input name="q" type="search" placeholder="Search products…" autocomplete="off"></form>'
    ) if search else ""
    badge = f'<span class="cart-badge" id="cartCount">{cart_count}</span>' if cart_count else '<span class="cart-badge hide" id="cartCount">0</span>'
    return (
        '<header class="site-head"><div class="head-top">'
        f'{logo(store)}{search_html}'
        '<nav class="head-actions">'
        f'<a href="/account" class="iconbtn" aria-label="My account">{icon("user")}<span>Account</span></a>'
        f'<a href="/wishlist" class="iconbtn" aria-label="Wishlist">{icon("heart")}<span>Wishlist</span></a>'
        f'<a href="/cart" class="iconbtn cart-link" aria-label="Cart">{icon("cart")}<span>Cart</span>{badge}</a>'
        '</nav></div>'
        f'<nav class="head-nav">{cat_html}</nav></header>'
    )

def footer(store):
    cols = {
        "Shop": ["New Arrivals", "Best Sellers", "Offers", "Gift Cards"],
        "Help": ["Track Order", "Shipping", "Returns", "Contact Us"],
        "Company": ["About YOJO", "Careers", "Privacy", "Terms"],
    }
    col_html = ""
    for head, links in cols.items():
        items = "".join(f'<li><a href="/">{_esc(l)}</a></li>' for l in links)
        col_html += f'<div><h4>{_esc(head)}</h4><ul>{items}</ul></div>'
    return (
        '<footer class="site-foot"><div class="foot-grid">'
        f'<div class="foot-brand">{logo(store)}<p>Trusted shopping, delivered. Secure checkout and easy returns.</p>'
        f'<p class="pay">{icon("shield")} Secure payments &nbsp; {icon("truck")} Fast delivery</p></div>'
        f'{col_html}</div>'
        f'<div class="foot-base">&copy; 2026 YOJO {_esc(store)}. All rights reserved.</div></footer>'
    )

def head_simple(store):
    """A minimal branded header (logo + sub-brand only) for non-shop labs (auth, rewards, portals)."""
    return f'<header class="site-head"><div class="head-top">{logo(store)}</div></header>'

def page_simple(title, store, body, extra_head="", extra_script="", tagline="Secure training environment"):
    return (
        "<!DOCTYPE html><html lang=en><head><meta charset=utf-8>"
        "<meta name=viewport content='width=device-width,initial-scale=1'>"
        f"<title>{_esc(title)} | YOJO {_esc(store)}</title>"
        f"<link rel=icon href=\"{FAVICON}\">"
        f"<style>{CSS}</style>{extra_head}</head><body>"
        f"{head_simple(store)}"
        f"<main class=wrap style='max-width:760px'>{body}</main>"
        f'<footer class="site-foot"><div class="foot-base">&copy; 2026 YOJO {_esc(store)}. {_esc(tagline)}.</div></footer>'
        f"{extra_script}</body></html>"
    )

def page(title, store, body, cart_count=0, search=True, nav=None, extra_head="", extra_script="", search_action="/"):
    return (
        "<!DOCTYPE html><html lang=en><head><meta charset=utf-8>"
        "<meta name=viewport content='width=device-width,initial-scale=1'>"
        f"<title>{_esc(title)} | YOJO {_esc(store)}</title>"
        f"<link rel=icon href=\"{FAVICON}\">"
        f"<style>{CSS}</style>{extra_head}</head><body>"
        f"{header(store, cart_count, search, nav, search_action)}"
        f"<main class=wrap>{body}</main>{footer(store)}{extra_script}</body></html>"
    )

# -------------------------------------------------------------- product card
def product_card(pid, name, category, price_c, old_c=None, rating=4.5, reviews=120,
                 stock="In stock", add_action="/cart", extra_fields=""):
    disc = ""
    if old_c and old_c > price_c:
        pct = round(100 * (old_c - price_c) / old_c)
        disc = f'<span class="badge-disc">-{pct}%</span>'
    old_html = f'<span class="price-old">{money(old_c)}</span>' if old_c and old_c > price_c else ""
    in_stock = "ok" if stock.lower().startswith("in") else "low"
    return (
        '<article class="pcard">'
        f'<a class="pcard-img" href="/product?id={pid}">{product_photo(category, alt=name)}{disc}'
        f'<button class="wish" type="button" aria-label="Add to wishlist">{icon("heart")}</button></a>'
        '<div class="pcard-body">'
        f'<a class="pname" href="/product?id={pid}">{_esc(name)}</a>'
        f'<div class="prate">{stars(rating, reviews)}</div>'
        f'<div class="pprice"><span class="price-now">{money(price_c)}</span>{old_html}</div>'
        f'<div class="pstock {in_stock}">{icon("check")}{_esc(stock)}</div>'
        f'<form class="padd" method="POST" action="{add_action}">'
        f'<input type="hidden" name="productId" value="{pid}">'
        f'<input type="hidden" name="price" value="{price_c}">'
        f'<input type="hidden" name="quantity" value="1">{extra_fields}'
        f'<button class="btn btn-primary" type="submit">{icon("cart")} Add to Cart</button>'
        f'<a class="btn btn-ghost" href="/product?id={pid}">View</a>'
        '</form></div></article>'
    )

# ----------------------------------------------- reusable product catalog ---
# Shared 6-product catalog (real photos in assets/). Used by the shop-style labs
# (path traversal, XSS) so they all look like the same professional YOJO Store.
CATALOG = [
    {"file": "jacket.jpg", "cat": "jacket", "name": "Classic Leather Jacket", "price": "1,337", "old": "1,599", "rating": 4.8, "reviews": 214, "desc": "Full-grain leather, timeless cut"},
    {"file": "watch.jpg", "cat": "watch", "name": "Heritage Automatic Watch", "price": "489", "old": "599", "rating": 4.7, "reviews": 189, "desc": "Self-winding steel chronograph"},
    {"file": "bag.jpg", "cat": "bag", "name": "Milano Leather Handbag", "price": "279", "old": "329", "rating": 4.6, "reviews": 143, "desc": "Hand-finished Italian leather"},
    {"file": "shoes.jpg", "cat": "shoes", "name": "Trailrunner Sneakers", "price": "159", "old": "189", "rating": 4.5, "reviews": 301, "desc": "Lightweight everyday trainers"},
    {"file": "headphones.jpg", "cat": "headphones", "name": "Studio Wireless Headphones", "price": "229", "old": "279", "rating": 4.8, "reviews": 512, "desc": "Active noise cancelling, 30h"},
    {"file": "camera.jpg", "cat": "camera", "name": "Aperture Mirrorless Camera", "price": "899", "old": "999", "rating": 4.9, "reviews": 97, "desc": "24MP, 4K, interchangeable lens"},
]

def catalog_cards(products=None, img_base="/assets/", currency="$"):
    products = products or CATALOG
    out = ""
    for p in products:
        disc = ""
        if p.get("old"):
            try:
                pct = round(100 * (float(p["old"].replace(",", "")) - float(p["price"].replace(",", ""))) / float(p["old"].replace(",", "")))
                disc = f'<span class="badge-disc">-{pct}%</span>'
            except Exception:
                disc = ""
        old = f'<span class="price-old">{currency}{p["old"]}</span>' if p.get("old") else ""
        out += (
            '<article class="pcard">'
            f'<div class="pcard-img"><img class="pimg" src="{img_base}{p["file"]}" alt="{_esc(p["name"])}" loading="lazy" decoding="async">{disc}'
            f'<button class="wish" type="button" aria-label="Add to wishlist">{icon("heart")}</button></div>'
            '<div class="pcard-body">'
            f'<span class="pname">{_esc(p["name"])}</span>'
            f'<div class="prate">{stars(p["rating"], p["reviews"])}</div>'
            f'<div class="pprice"><span class="price-now">{currency}{p["price"]}</span>{old}</div>'
            f'<div class="pstock ok">{icon("check")}In stock</div>'
            f'<button class="btn btn-primary" type="button">{icon("cart")} Add to Cart</button>'
            '</div></article>')
    return out

def catalog_page(store, img_base="/assets/", cart_count=0, products=None, currency="$",
                 hero_title="Season's Premium Picks",
                 hero_sub="Hand-selected essentials with free delivery and easy 30-day returns.",
                 body_extra=""):
    hero = (f'<section class="hero"><div><h1>{_esc(hero_title)}</h1><p>{_esc(hero_sub)}</p>'
            '<a class="btn btn-lg" href="#products">Shop featured</a></div>'
            f'<div class="hero-art"><img src="{img_base}{(products or CATALOG)[0]["file"]}" alt="featured"></div></section>')
    chips = "".join(f'<a class="chip" href="/">{icon("tag")}{c}</a>'
                    for c in ["Jackets", "Watches", "Bags", "Footwear", "Audio", "Cameras"])
    body = (hero + '<div class="chips">' + chips + '</div>'
            '<div class="sec-head" id="products"><h2>Featured products</h2><a href="/">View all</a></div>'
            '<div class="grid">' + catalog_cards(products, img_base, currency) + '</div>' + body_extra)
    return page("Shop", store, body, cart_count=cart_count)

# ---------------------------------------------------------------- styles ----
CSS = """
:root{--navy:#0e2047;--blue:#2f6bff;--blue-d:#1f52d6;--ink:#1b2435;--muted:#667089;
--line:#e4e9f2;--bg:#f5f7fb;--card:#fff;--ok:#1a8f4e;--low:#c7851c;--danger:#d8413a;
--shadow:0 1px 2px rgba(16,24,51,.05),0 8px 24px rgba(16,24,51,.06)}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;font:16px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
color:var(--ink);background:var(--bg)}
a{color:var(--blue);text-decoration:none}
.wrap{max-width:1140px;margin:0 auto;padding:1.5rem 1.25rem 3rem}
.ic{fill:currentColor;vertical-align:middle}
/* header */
.site-head{background:#fff;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:20}
.head-top{max-width:1140px;margin:0 auto;display:flex;align-items:center;gap:1.25rem;padding:.7rem 1.25rem}
.brand{display:flex;align-items:center;gap:.5rem;color:var(--navy);font-weight:800}
.brand-word{font-size:1.3rem;letter-spacing:.5px}
.brand-sub{font-size:1.3rem;font-weight:600;color:var(--blue);margin-left:.1rem}
.brand-mark{flex:none}
.search{flex:1;max-width:520px;display:flex;align-items:center;background:var(--bg);
border:1px solid var(--line);border-radius:10px;overflow:hidden}
.search button{background:none;border:0;padding:.55rem .6rem;color:var(--muted);cursor:pointer;display:flex}
.search input{flex:1;border:0;background:none;padding:.55rem .4rem;font-size:.95rem;outline:none}
.head-actions{display:flex;align-items:center;gap:.4rem;margin-left:auto}
.iconbtn{display:flex;flex-direction:column;align-items:center;gap:1px;color:var(--ink);
padding:.35rem .55rem;border-radius:9px;font-size:.7rem;position:relative;transition:background .15s}
.iconbtn:hover{background:var(--bg)}
.cart-badge{position:absolute;top:-2px;right:2px;background:var(--blue);color:#fff;font-size:.65rem;
font-weight:700;min-width:17px;height:17px;border-radius:9px;display:flex;align-items:center;justify-content:center;padding:0 4px}
.cart-badge.hide{display:none}
.head-nav{max-width:1140px;margin:0 auto;display:flex;gap:1.4rem;padding:.1rem 1.25rem .6rem;overflow-x:auto}
.nav-link{color:var(--muted);font-size:.9rem;font-weight:500;white-space:nowrap;padding:.2rem 0;border-bottom:2px solid transparent}
.nav-link:hover{color:var(--navy);border-color:var(--blue)}
/* hero */
.hero{background:linear-gradient(110deg,#0e2047,#1c3a7a);color:#fff;border-radius:16px;
padding:2.4rem 2rem;display:flex;align-items:center;gap:1.5rem;margin-bottom:1.5rem;overflow:hidden}
.hero h1{font-size:2rem;margin:0 0 .4rem}
.hero p{margin:0 0 1.2rem;color:#c9d6f3;max-width:30rem}
.hero .btn{background:#fff;color:var(--navy)}
.hero-art{margin-left:auto;flex:none;opacity:.98}
.hero-art img{width:180px;height:180px;object-fit:cover;border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.28)}
.detail-img{width:100%;aspect-ratio:1/1;object-fit:cover;display:block}
.chips{display:flex;gap:.6rem;flex-wrap:wrap;margin:.3rem 0 1.5rem}
.chip{background:#fff;border:1px solid var(--line);border-radius:999px;padding:.35rem .9rem;
font-size:.85rem;color:var(--ink);display:flex;align-items:center;gap:.35rem}
.chip:hover{border-color:var(--blue);color:var(--blue)}
/* section */
.sec-head{display:flex;align-items:baseline;justify-content:space-between;margin:1.8rem 0 .9rem}
.sec-head h2{font-size:1.25rem;margin:0}
.sec-head a{font-size:.9rem}
/* product grid */
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:1.1rem}
.pcard{background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden;
display:flex;flex-direction:column;transition:box-shadow .18s,transform .18s}
.pcard:hover{box-shadow:var(--shadow);transform:translateY(-2px)}
.pcard-img{position:relative;display:block;aspect-ratio:1/1;background:#eef2fa;overflow:hidden}
.pimg{width:100%;height:100%;display:block;object-fit:cover}
.badge-disc{position:absolute;top:.6rem;left:.6rem;background:var(--danger);color:#fff;
font-size:.72rem;font-weight:700;padding:.15rem .45rem;border-radius:6px}
.wish{position:absolute;top:.5rem;right:.5rem;width:34px;height:34px;border-radius:50%;border:0;
background:rgba(255,255,255,.9);color:var(--muted);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:color .15s}
.wish:hover{color:var(--danger)}
.pcard-body{padding:.8rem .9rem 1rem;display:flex;flex-direction:column;gap:.4rem}
.pname{color:var(--ink);font-weight:600;font-size:.98rem;line-height:1.3}
.pname:hover{color:var(--blue)}
.prate{display:flex;align-items:center;gap:.4rem;font-size:.8rem;color:var(--muted)}
.stars{display:inline-flex}.star-on{fill:#f5a623}.star-off{fill:#d7deea}
.stars svg{width:15px;height:15px}
.pprice{display:flex;align-items:baseline;gap:.5rem}
.price-now{font-size:1.15rem;font-weight:800;color:var(--navy)}
.price-old{font-size:.9rem;color:var(--muted);text-decoration:line-through}
.pstock{display:flex;align-items:center;gap:.25rem;font-size:.8rem}
.pstock.ok{color:var(--ok)}.pstock.low{color:var(--low)}
.pstock svg{width:16px;height:16px}
.padd{display:flex;gap:.5rem;margin-top:.3rem}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:.4rem;border:0;border-radius:10px;
padding:.6rem 1rem;font-size:.92rem;font-weight:600;cursor:pointer;transition:background .15s,border-color .15s;white-space:nowrap}
.btn svg{width:18px;height:18px}
.btn-primary{background:var(--blue);color:#fff;flex:1}
.btn-primary:hover{background:var(--blue-d)}
.btn-ghost{background:#fff;color:var(--ink);border:1px solid var(--line)}
.btn-ghost:hover{border-color:var(--blue);color:var(--blue)}
.btn-lg{padding:.8rem 1.3rem;font-size:1rem}
.btn-block{width:100%}
/* cart */
.cart-wrap{display:grid;grid-template-columns:1fr 340px;gap:1.5rem;align-items:start}
.panel{background:#fff;border:1px solid var(--line);border-radius:14px;padding:1.2rem 1.3rem}
.panel h2{margin:.1rem 0 1rem;font-size:1.15rem}
.citem{display:grid;grid-template-columns:72px 1fr auto;grid-template-areas:'t i c';gap:1rem;align-items:center;padding:1rem 0;border-bottom:1px solid var(--line)}
.citem:last-child{border-bottom:0}
.cthumb{width:72px;height:72px;border-radius:10px;overflow:hidden;background:#eef2fa;border:1px solid var(--line)}
.cthumb svg,.cthumb img{width:100%;height:100%;object-fit:cover;display:block}
.cinfo b{display:block;font-size:.98rem}
.cinfo .muted{color:var(--muted);font-size:.85rem}
.qty{display:inline-flex;align-items:center;border:1px solid var(--line);border-radius:9px;overflow:hidden;margin-top:.4rem}
.qty button{background:#fff;border:0;width:30px;height:30px;cursor:pointer;color:var(--ink);display:flex;align-items:center;justify-content:center}
.qty button:hover{background:var(--bg)}
.qty span{min-width:34px;text-align:center;font-weight:600;font-size:.9rem}
.cline{text-align:right}
.cline .lp{font-weight:700;color:var(--navy)}
.cremove{background:none;border:0;color:var(--muted);cursor:pointer;display:inline-flex;align-items:center;gap:.2rem;font-size:.82rem;margin-top:.4rem;padding:0}
.cremove:hover{color:var(--danger)}
.cremove svg{width:15px;height:15px}
.sumrow{display:flex;justify-content:space-between;margin:.5rem 0;color:var(--muted);font-size:.95rem}
.sumrow.total{color:var(--ink);font-weight:800;font-size:1.2rem;border-top:1px solid var(--line);padding-top:.8rem;margin-top:.8rem}
.coupon{display:flex;gap:.5rem;margin:.8rem 0}
.coupon input{flex:1;border:1px solid var(--line);border-radius:9px;padding:.55rem .7rem;font-size:.92rem;outline:none}
.coupon input:focus{border-color:var(--blue)}
.wallet{display:flex;align-items:center;gap:.4rem;background:#eef4ff;color:#1f52d6;border-radius:9px;
padding:.45rem .7rem;font-size:.85rem;font-weight:600;margin-bottom:1rem}
/* states */
.note{background:#eef4ff;border:1px solid #cdd9f7;color:#274690;border-radius:10px;padding:.7rem 1rem;font-size:.9rem;margin:.8rem 0}
.alert{display:flex;gap:.5rem;align-items:flex-start;border-radius:10px;padding:.8rem 1rem;margin:1rem 0;font-size:.95rem}
.alert svg{width:20px;height:20px;flex:none;margin-top:1px}
.alert-ok{background:#e9f8ef;border:1px solid #b6e6c8;color:#1a7a44}
.alert-err{background:#fdeeee;border:1px solid #f4c9c6;color:#b4322c}
.empty{text-align:center;color:var(--muted);padding:3rem 1rem}
.empty svg{width:54px;height:54px;fill:#c4cde0;margin-bottom:.6rem}
.success{background:linear-gradient(160deg,#0d3321,#0b2a1b);border:2px solid #2fae6b;color:#d6ffe4;
border-radius:14px;padding:1.3rem 1.4rem;margin:1rem 0}
.success h2{margin:.1rem 0 .5rem;color:#fff;font-size:1.2rem}
.success code{display:block;background:rgba(255,255,255,.08);border:1px dashed #2fae6b;color:#fff;
font:700 1.05rem ui-monospace,SFMono-Regular,Menlo,monospace;padding:.7rem .9rem;border-radius:9px;margin-top:.6rem;overflow-wrap:anywhere}
table{width:100%;border-collapse:collapse}
/* portal/dashboard aliases (access-control labs) */
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:1.2rem 1.4rem;margin:1rem 0;box-shadow:var(--shadow)}
.flag{background:linear-gradient(160deg,#0d3321,#0b2a1b);border:2px solid #2fae6b;color:#d6ffe4;border-radius:14px;padding:1.2rem 1.4rem;margin:1rem 0}
.flag b{color:#fff}
.flag code{display:block;background:rgba(255,255,255,.08);border:1px dashed #2fae6b;color:#fff;font:700 1.05rem ui-monospace,SFMono-Regular,Menlo,monospace;padding:.7rem .9rem;border-radius:9px;margin-top:.5rem;overflow-wrap:anywhere}
pre{background:#0c1628;color:#e6edf7;padding:.85rem 1rem;border-radius:10px;overflow:auto;font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}
header span.u{font-size:.85rem;color:#f6a609}
/* forms + api result */
.field{margin:.7rem 0}
.field label{display:block;font-size:.85rem;color:var(--muted);margin-bottom:.25rem}
.field input,.field select{width:100%;padding:.6rem .7rem;border:1px solid var(--line);border-radius:10px;font-size:.98rem;outline:none;background:#fff}
.field input:focus{border-color:var(--blue)}
.checkrow{display:flex;align-items:center;gap:.5rem;margin:.6rem 0;font-size:.92rem;color:var(--ink)}
.checkrow input{width:16px;height:16px}
.authwrap{max-width:420px;margin:1.5rem auto}
.res{background:#0c1628;color:#e6edf7;border-radius:10px;padding:.85rem 1rem;font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;
overflow:auto;white-space:pre-wrap;word-break:break-word;margin:.9rem 0}
.kv{display:flex;justify-content:space-between;padding:.45rem 0;border-bottom:1px solid var(--line);font-size:.95rem}
.kv:last-child{border-bottom:0}.kv .muted{color:var(--muted)}
.pill{display:inline-block;background:#eef4ff;color:#1f52d6;border-radius:999px;padding:.15rem .6rem;font-size:.78rem;font-weight:600}
.pill.warn{background:#fff3e0;color:#b4700c}.pill.bad{background:#fdeeee;color:#b4322c}.pill.ok{background:#e9f8ef;color:#1a7a44}
/* responsive */
@media(max-width:860px){.cart-wrap{grid-template-columns:1fr}.search{order:3;max-width:100%;flex-basis:100%}
.head-top{flex-wrap:wrap}.hero-art{display:none}}
@media(max-width:560px){.hero{padding:1.6rem 1.3rem}.hero h1{font-size:1.5rem}
.iconbtn span{display:none}.grid{grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:.8rem}
.padd{flex-direction:column}.citem{grid-template-columns:56px 1fr;grid-template-areas:'t i' 't c'}
.cthumb{width:56px;height:56px}.cline{text-align:left}}
"""
