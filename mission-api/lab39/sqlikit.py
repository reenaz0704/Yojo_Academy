#!/usr/bin/env python3
"""Shared helpers for the YojoShop SQL-injection labs (copied into each lab container).
Provides a real SQLite-backed, deliberately injectable product catalogue and the labkit-styled
rendering. The query is built by string concatenation ON PURPOSE — that is the vulnerability.
Flags are the per-session LAB_CODE, placed in the database so the intended injection extracts it."""
import os, html, sqlite3, threading
import labkit as kit

DBPATH = "/tmp/shop.db"
_LOCK = threading.Lock()

# Seed catalogue: (name, category, price_cents, description, released, photo_category)
PRODUCTS = [
    ("Brand Keyring", "Gifts", 500, "Durable brushed-metal keyring.", 1, "keyring"),
    ("YOJO Gift Card", "Gifts", 2500, "Digital gift card, any amount.", 1, "giftcard"),
    ("Studio Headphones", "Electronics", 22900, "Wireless ANC over-ear headphones.", 1, "headphones"),
    ("Mirrorless Camera", "Electronics", 89900, "24MP mirrorless camera, 4K video.", 1, "camera"),
    ("Automatic Watch", "Electronics", 48900, "Self-winding steel chronograph.", 1, "watch"),
    ("Leather Jacket", "Fashion", 133700, "Full-grain leather biker jacket.", 1, "jacket"),
    ("Leather Handbag", "Fashion", 27900, "Hand-finished Italian leather bag.", 1, "bag"),
    ("Trail Sneakers", "Fashion", 15900, "Lightweight everyday trainers.", 1, "shoes"),
]
CATEGORIES = ["Gifts", "Electronics", "Fashion"]
_PHOTO = {p[0]: p[5] for p in PRODUCTS}


def connect():
    return sqlite3.connect(DBPATH)


def base_db():
    """(Re)build the products table. Returns a connection for the caller to extend."""
    try:
        os.remove(DBPATH)
    except OSError:
        pass
    c = connect()
    c.execute("CREATE TABLE products(id INTEGER PRIMARY KEY, name TEXT, category TEXT, price INTEGER, description TEXT, released INTEGER)")
    for i, (name, cat, price, desc, rel, _) in enumerate(PRODUCTS, 1):
        c.execute("INSERT INTO products VALUES(?,?,?,?,?,?)", (i, name, cat, price, desc, rel))
    c.commit()
    return c


def _esc(x):
    return html.escape("" if x is None else str(x))


def _card(title, subtitle, body, photo_cat=None):
    photo = _PHOTO.get(title, photo_cat or "giftcard")
    f = kit.PHOTO.get(photo, "giftcard.jpg")
    sub = f'<div class="pprice"><span class="price-now">{_esc(subtitle)}</span></div>' if subtitle else ""
    return ('<article class="pcard">'
            f'<div class="pcard-img"><img class="pimg" src="/assets/{f}" alt="{_esc(title)}" loading="lazy"></div>'
            '<div class="pcard-body">'
            f'<span class="pname">{_esc(title)}</span>{sub}'
            f'<div class="pstock ok" style="color:var(--muted)">{_esc(body)}</div>'
            '</div></article>')


def cards(rows, cols=("name", "price", "description")):
    """Render DB rows as product cards. cols names how to map tuple positions to title/price/desc."""
    out = ""
    for r in rows:
        d = dict(zip(cols, r))
        title = d.get("name") or d.get("username") or d.get("col0") or "—"
        price = d.get("price")
        price = kit.money(price) if isinstance(price, int) else (_esc(price) if price else "")
        body = d.get("description") or d.get("password") or d.get("col1") or ""
        out += _card(title, price, body)
    return out


def nav():
    links = "".join(f'<a class="chip" href="/filter?category={c}">{kit.icon("tag")}{c}</a>' for c in CATEGORIES)
    return '<div class="chips">' + links + '</div>'


def page(store, title, inner, cart_count=0):
    return kit.page(title, store, inner, cart_count=cart_count, search_action="/filter")


def home(store, note=""):
    hero = ('<section class="hero"><div><h1>YojoShop</h1>'
            '<p>Browse by category. Premium picks, free delivery and easy returns.</p></div>'
            f'<div class="hero-art"><img src="/assets/{kit.PHOTO["jacket"]}" alt="featured"></div></section>')
    c = connect()
    rows = c.execute("SELECT name, price, description FROM products WHERE released=1").fetchall()
    c.close()
    return page(store, "Shop", hero + nav() + note +
                '<div class="sec-head"><h2>Featured products</h2></div><div class="grid">' + cards(rows) + "</div>")


def error_card(msg):
    return ('<div class="alert alert-err">' + kit.icon("shield") +
            f'<div><b>Database error.</b> {_esc(msg)}</div></div>')


def flag_card(FLAG, headline):
    return ('<div class="flag"><b>' + _esc(headline) + '</b>'
            f'<code>FLAG: {FLAG}</code></div>')
