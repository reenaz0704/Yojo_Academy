#!/usr/bin/env python3
"""YOJO SOC — reusable SIEM-style dashboard engine (shared across SOC labs).

A scenario module supplies a dataset (events, alerts, assets, users), investigation
questions + server-side answers, evidence files and incident metadata. This engine renders
the enterprise dashboard, Event Explorer, Authentication Logs, Assets, Users, Investigation
workspace, Incident Report and evidence downloads from that data. It never marks which answer
is correct in the HTML/JS, and never emits the expected answers or the flag to the client.

Future SOC labs (SOC-02 phishing, SOC-03 malware, …) reuse this file unchanged and ship only a
new scenario module. Stdlib only; no outbound requests; renders light/dark from a navy theme."""
from html import escape as esc
from collections import Counter
import json

SEV_ORDER = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3, "Info": 4}
SEV_COLOR = {"Critical": "#e5484d", "High": "#f5a524", "Medium": "#3b82f6", "Low": "#22c55e", "Info": "#8b93a7"}

# ---------------------------------------------------------------- icons (professional line SVG) ---
def _ic(d):
    return (f'<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" '
            f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{d}</svg>')
IC = {
 "grid": _ic('<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>'),
 "alert": _ic('<path d="M12 3l9 16H3z"/><path d="M12 10v4"/><path d="M12 17h.01"/>'),
 "search": _ic('<circle cx="11" cy="11" r="7"/><path d="m21 21-4-4"/>'),
 "key": _ic('<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9 1 3 3 1-9 9"/>'),
 "server": _ic('<rect x="3" y="4" width="18" height="7" rx="1.6"/><rect x="3" y="13" width="18" height="7" rx="1.6"/><path d="M7 7.5h.01M7 16.5h.01"/>'),
 "users": _ic('<circle cx="9" cy="8" r="3.2"/><path d="M3.5 20c0-3.3 2.7-5 5.5-5s5.5 1.7 5.5 5"/><path d="M16 5.2a3.2 3.2 0 0 1 0 6M20.5 20c0-2.6-1.4-4.2-3.5-4.8"/>'),
 "scope": _ic('<circle cx="12" cy="12" r="8"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="2.4"/>'),
 "report": _ic('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 13h6M9 17h6M9 9h2"/>'),
 "cog": _ic('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4 12H1M23 12h-3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>'),
 "shield": _ic('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>'),
 "menu": _ic('<path d="M4 6h16M4 12h16M4 18h16"/>'),
 "bell": _ic('<path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
 "download": _ic('<path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 21h16"/>'),
 "copy": _ic('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
 "check": _ic('<path d="M20 6 9 17l-5-5"/>'),
 "x": _ic('<path d="M18 6 6 18M6 6l12 12"/>'),
 "clock": _ic('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
 "flag": _ic('<path d="M5 21V4h10l-1.5 3L15 10H5"/>'),
 "chip": _ic('<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M1 9h3M1 15h3M20 9h3M20 15h3"/>'),
 "arrow": _ic('<path d="M15 6l-6 6 6 6"/>'),
}
FAVICON = ("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E"
           "%3Cpath d='M16 3 27 8v9c0 6-4 9.5-11 11C9 26.5 5 23 5 17V8z' fill='%230b1a3a' "
           "stroke='%233b82f6' stroke-width='1.6'/%3E%3Cpath d='M11 15l5 4 5-9' stroke='%2322c55e' "
           "stroke-width='2.2' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")

NAV = [("Overview", "/overview", "grid"), ("Security Alerts", "/alerts", "alert"),
       ("Event Explorer", "/events", "search"), ("Authentication Logs", "/auth", "key"),
       ("Assets", "/assets", "server"), ("User Accounts", "/users", "users"),
       ("Investigation", "/investigation", "scope"), ("Incident Report", "/report", "report"),
       ("Settings", "/settings", "cog")]

CSS = """
:root{--navy:#0a1630;--panel:#0f1f41;--panel2:#13254c;--line:#20325f;--ink:#e8edf7;--mut:#93a0bd;
--blue:#3b82f6;--blue2:#60a5fa;--grn:#22c55e;--amb:#f5a524;--red:#e5484d;--vio:#8b5cf6;
--side:#071028;--sidetx:#9fb0d4;--shadow:0 1px 2px rgba(0,0,0,.25),0 12px 34px rgba(0,0,0,.35)}
*{box-sizing:border-box}html,body{margin:0}
body{font:14px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:var(--ink);background:var(--navy)}
a{color:var(--blue2);text-decoration:none}.ic{width:18px;height:18px;vertical-align:middle}
code,.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.app{display:grid;grid-template-columns:240px 1fr;min-height:100vh}
.side{background:var(--side);border-right:1px solid var(--line);padding:1rem .75rem;display:flex;flex-direction:column;gap:.15rem;position:sticky;top:0;height:100vh}
.side .lg{display:flex;align-items:center;gap:.6rem;color:#fff;font-weight:800;font-size:1.1rem;padding:.4rem .6rem 1rem}
.side .lg small{display:block;color:var(--mut);font-weight:500;font-size:.68rem;letter-spacing:.14em;text-transform:uppercase}
.side a{display:flex;align-items:center;gap:.7rem;color:var(--sidetx);padding:.58rem .7rem;border-radius:9px;font-weight:500}
.side a:hover{background:#0e1a38;color:#fff}.side a.on{background:var(--blue);color:#fff;box-shadow:0 6px 16px rgba(59,130,246,.35)}
.side .grow{flex:1}.side .foot{color:var(--mut);font-size:.72rem;padding:.6rem;border-top:1px solid var(--line)}
.wrap{min-width:0;display:flex;flex-direction:column}
.top{display:flex;align-items:center;gap:1rem;padding:.8rem 1.4rem;background:var(--panel);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:6}
.top h1{font-size:1.08rem;margin:0;margin-right:auto;font-weight:700}
.top .tsearch{display:flex;align-items:center;gap:.4rem;background:var(--navy);border:1px solid var(--line);border-radius:9px;padding:.35rem .7rem;color:var(--mut);min-width:220px}
.top .tsearch input{background:none;border:0;outline:none;color:var(--ink);font:inherit;width:100%}
.top .who{display:flex;align-items:center;gap:.55rem}
.avatar{width:34px;height:34px;border-radius:50%;background:linear-gradient(135deg,var(--blue),var(--vio));display:flex;align-items:center;justify-content:center;font-weight:700;font-size:.78rem;color:#fff}
.main{padding:1.3rem 1.4rem;max-width:1200px;width:100%}
.crumbs{color:var(--mut);font-size:.8rem;margin-bottom:.8rem}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:.8rem;margin-bottom:1rem}
.stat{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:.85rem 1rem;box-shadow:var(--shadow)}
.stat .l{color:var(--mut);font-size:.72rem;text-transform:uppercase;letter-spacing:.05em;font-weight:600}
.stat .v{font-size:1.5rem;font-weight:800;margin-top:.2rem}
.stat.red .v{color:var(--red)}.stat.amb .v{color:var(--amb)}.stat.grn .v{color:var(--grn)}.stat.blue .v{color:var(--blue2)}
.grid2{display:grid;grid-template-columns:1.5fr 1fr;gap:.9rem;margin-bottom:.9rem}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:.9rem;margin-bottom:.9rem}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:14px;box-shadow:var(--shadow);overflow:hidden}
.panel .h{padding:.8rem 1.1rem;border-bottom:1px solid var(--line);font-weight:700;display:flex;justify-content:space-between;align-items:center;gap:.6rem}
.panel .h small{color:var(--mut);font-weight:500}
.panel .b{padding:1rem 1.1rem}
table{width:100%;border-collapse:collapse}
th,td{text-align:left;padding:.6rem .9rem;border-bottom:1px solid var(--line);font-size:.86rem;white-space:nowrap}
th{font-size:.7rem;text-transform:uppercase;letter-spacing:.04em;color:var(--mut);background:var(--panel2);position:sticky;top:0}
tbody tr:hover{background:var(--panel2)}td.wrap-cell{white-space:normal;max-width:420px}
.tscroll{overflow:auto;max-height:620px}
.pill{display:inline-flex;align-items:center;gap:.3rem;padding:.12rem .55rem;border-radius:999px;font-size:.72rem;font-weight:700;border:1px solid transparent}
.sev-Critical{background:rgba(229,72,77,.14);color:#ff6b6f;border-color:rgba(229,72,77,.4)}
.sev-High{background:rgba(245,165,36,.14);color:#ffbf5a;border-color:rgba(245,165,36,.4)}
.sev-Medium{background:rgba(59,130,246,.14);color:#7cb0ff;border-color:rgba(59,130,246,.4)}
.sev-Low{background:rgba(34,197,94,.14);color:#53d98a;border-color:rgba(34,197,94,.4)}
.sev-Info{background:rgba(139,147,167,.14);color:#aab4cc;border-color:rgba(139,147,167,.35)}
.res-fail{color:#ff6b6f;font-weight:700}.res-ok{color:#53d98a;font-weight:700}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:.4rem;border:1px solid var(--line);background:var(--panel2);color:var(--ink);border-radius:9px;padding:.5rem .9rem;font:inherit;font-weight:600;cursor:pointer;transition:.15s}
.btn:hover{border-color:var(--blue);color:#fff}
.btn-pri{background:var(--blue);border-color:var(--blue);color:#fff}.btn-pri:hover{background:#2f6bdc}
.btn-sm{padding:.3rem .6rem;font-size:.8rem}
.toolbar{display:grid;grid-template-columns:repeat(4,1fr);gap:.6rem;padding:.9rem 1.1rem;border-bottom:1px solid var(--line)}
.toolbar .f{display:flex;flex-direction:column;gap:.25rem}
.toolbar label{font-size:.68rem;text-transform:uppercase;letter-spacing:.04em;color:var(--mut);font-weight:600}
.toolbar input,.toolbar select{background:var(--navy);border:1px solid var(--line);border-radius:8px;padding:.42rem .55rem;color:var(--ink);font:inherit}
.toolbar .wide{grid-column:span 2}
.toolbar .actions{grid-column:1/-1;display:flex;gap:.5rem;align-items:center}
.count{color:var(--mut);font-size:.82rem;margin-right:auto}
.pager{display:flex;gap:.4rem;align-items:center;padding:.8rem 1.1rem;color:var(--mut);font-size:.84rem}
.kv{display:flex;justify-content:space-between;gap:1rem;padding:.5rem 0;border-bottom:1px dashed var(--line)}.kv:last-child{border:0}.kv .k{color:var(--mut)}.kv .v{font-weight:600;text-align:right}
.chart{padding:1rem 1.1rem}
.bars{display:flex;align-items:stretch;gap:3px;height:150px}
.bars .c{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px;min-width:0}
.bars .bar{width:70%;border-radius:4px 4px 0 0;background:linear-gradient(180deg,var(--blue2),var(--blue));min-height:2px}
.bars .lab{color:var(--mut);font-size:.6rem;transform:rotate(-40deg);white-space:nowrap;transform-origin:top left;height:28px}
.hbars{display:flex;flex-direction:column;gap:.5rem}
.hbar{display:grid;grid-template-columns:130px 1fr 48px;align-items:center;gap:.6rem;font-size:.82rem}
.hbar .track{height:14px;background:var(--navy);border-radius:7px;overflow:hidden}.hbar .fill{height:100%;background:linear-gradient(90deg,var(--blue),var(--vio));border-radius:7px}
.hbar .nm{color:var(--mut);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.legend{display:flex;gap:1rem;flex-wrap:wrap;margin-top:.7rem;color:var(--mut);font-size:.78rem}
.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:.35rem}
.alertrow{cursor:pointer}
.detail{display:grid;grid-template-columns:150px 1fr;gap:.2rem .9rem}.detail .k{color:var(--mut)}.detail .v{font-weight:600;overflow-wrap:anywhere}
.raw{background:var(--navy);border:1px solid var(--line);border-radius:9px;padding:.8rem;white-space:pre-wrap;overflow-wrap:anywhere;font-size:.82rem;color:#cbd6ef}
.q{padding:1rem 1.1rem;border-bottom:1px solid var(--line)}.q:last-child{border:0}
.q .lab{font-weight:600;margin-bottom:.5rem}.q .hintt{color:var(--mut);font-size:.8rem;margin-top:.3rem}
.q input,.q select{background:var(--navy);border:1px solid var(--line);border-radius:8px;padding:.5rem .6rem;color:var(--ink);font:inherit;min-width:260px}
.q .mark{margin-left:.5rem;font-weight:700}
.flagbox{margin:1rem 1.1rem;background:linear-gradient(160deg,#07281a,#06351f);border:2px solid #1f9d57;border-radius:12px;padding:1.1rem 1.2rem;color:#d4ffe6}
.flagbox code{display:block;background:rgba(255,255,255,.07);border:1px dashed #1f9d57;color:#fff;font-weight:700;font-size:1.02rem;padding:.6rem .8rem;border-radius:8px;margin-top:.5rem;overflow-wrap:anywhere}
.banner{display:flex;gap:.7rem;align-items:flex-start;padding:.9rem 1.1rem;border-radius:11px;border:1px solid var(--line);background:var(--panel2);margin-bottom:1rem}
.banner.ok{border-color:#1f9d57;background:rgba(31,157,87,.1)}
.banner.warn{border-color:var(--amb);background:rgba(245,165,36,.1)}
.toast{position:fixed;right:1.1rem;bottom:1.1rem;background:#0f2e1e;border:1px solid #1f9d57;color:#d4ffe6;padding:.6rem 1rem;border-radius:10px;font-weight:600;box-shadow:var(--shadow)}
.empty{padding:2.4rem;text-align:center;color:var(--mut)}
details.ev{cursor:pointer}
@media(max-width:980px){.app{grid-template-columns:1fr}.side{position:static;height:auto;flex-direction:row;overflow-x:auto}.side .lg,.side .grow,.side .foot{display:none}.stats,.grid2,.grid3{grid-template-columns:1fr 1fr}.toolbar{grid-template-columns:1fr 1fr}}
"""

ANALYST = {"name": "Priya Nair", "role": "SOC Analyst (Tier 1)", "init": "PN"}


def head(title, scenario):
    return ("<!DOCTYPE html><html lang=en data-theme=dark><head><meta charset=utf-8>"
            "<meta name=viewport content='width=device-width,initial-scale=1'>"
            f"<title>{esc(title)} | {esc(scenario['app_name'])}</title>"
            f"<link rel=icon href=\"{FAVICON}\"><style>{CSS}</style></head><body>")


def shell(title, active, scenario, body, crumbs="", toast=""):
    open_alerts = sum(1 for a in scenario["alerts"] if a["status"] in ("Open", "In Progress"))
    side = (f'<aside class=side><div class=lg>{IC["shield"]}<div>{esc(scenario["app_name"])}'
            f'<small>Security Operations</small></div></div>')
    for label, href, icon in NAV:
        badge = f' <span class="pill sev-High" style="margin-left:auto">{open_alerts}</span>' if label == "Security Alerts" and open_alerts else ""
        side += f'<a href="{href}" class="{"on" if active==label else ""}">{IC[icon]} <span>{label}</span>{badge}</a>'
        if label == "User Accounts":
            side += '<div class=grow></div>'
    side += f'<div class=foot>{esc(scenario["app_name"])} v1.4<br>Instance: training</div></aside>'
    top = ('<div class=top>'
           f'<button class=btn btn-sm onclick="history.length>1&&history.back()" title="Back">{IC["arrow"]}</button>'
           f'<h1>{esc(title)}</h1>'
           f'<div class=tsearch>{IC["search"]}<input placeholder="Search events…" onkeydown="if(event.key===\'Enter\'&&this.value){{location.href=\'/events?q=\'+encodeURIComponent(this.value)}}"></div>'
           f'<div class=who><div class=avatar>{ANALYST["init"]}</div><div style="line-height:1.2"><div style="font-weight:600;font-size:.84rem">{ANALYST["name"]}</div>'
           f'<div style="color:var(--mut);font-size:.72rem">{ANALYST["role"]}</div></div></div></div>')
    cr = f'<div class=crumbs>{crumbs}</div>' if crumbs else ""
    return (head(title, scenario) + '<div class=app>' + side + '<div class=wrap>' + top +
            '<main class=main>' + cr + body + '</main></div></div>' + toast + '</body></html>')


# ---------------------------------------------------------------- charts ---
def bars(series, fmt=lambda k: k):
    if not series:
        return '<div class=empty>No data in range.</div>'
    mx = max(v for _, v in series) or 1
    cols = "".join(f'<div class=c title="{esc(str(k))}: {v}"><div class=bar style="height:{int(100*v/mx)}%"></div>'
                   f'<div class=lab>{esc(fmt(k))}</div></div>' for k, v in series)
    return f'<div class=chart><div class=bars>{cols}</div></div>'


def hbars(pairs):
    if not pairs:
        return '<div class=empty>No data.</div>'
    mx = max(v for _, v in pairs) or 1
    rows = "".join(f'<div class=hbar><span class=nm title="{esc(str(k))}">{esc(str(k))}</span>'
                   f'<span class=track><span class=fill style="width:{int(100*v/mx)}%"></span></span>'
                   f'<span class=mono style="text-align:right">{v}</span></div>' for k, v in pairs)
    return f'<div class=chart><div class=hbars>{rows}</div></div>'


def donut(parts):
    # parts: list of (label, value, color)
    total = sum(v for _, v, _ in parts) or 1
    r, c = 52, 326.72
    off = 0.0
    segs = ""
    for _, v, col in parts:
        frac = v / total
        segs += (f'<circle cx=60 cy=60 r={r} fill=none stroke="{col}" stroke-width=16 '
                 f'stroke-dasharray="{c*frac:.2f} {c:.2f}" stroke-dashoffset="{-c*off:.2f}" '
                 f'transform="rotate(-90 60 60)"/>')
        off += frac
    leg = "".join(f'<span><i style="background:{col}"></i>{esc(l)} · {v}</span>' for l, v, col in parts)
    return (f'<div class=chart style="display:flex;gap:1.2rem;align-items:center;flex-wrap:wrap">'
            f'<svg width=120 height=120 viewBox="0 0 120 120">{segs}'
            f'<text x=60 y=56 text-anchor=middle fill=var(--ink) font-size=20 font-weight=800>{total}</text>'
            f'<text x=60 y=74 text-anchor=middle fill=var(--mut) font-size=9>TOTAL</text></svg>'
            f'<div class=legend style="flex-direction:column;gap:.35rem">{leg}</div></div>')


# ---------------------------------------------------------------- stats / filtering ---
def compute_stats(events, alerts, assets):
    fail = sum(1 for e in events if e["result"] == "Failure" and e["category"] == "Authentication")
    ok = sum(1 for e in events if e["result"] == "Success" and e["category"] == "Authentication")
    return {
        "events": len(events), "alerts": len(alerts),
        "critical": sum(1 for a in alerts if a["severity"] == "Critical"),
        "high": sum(1 for a in alerts if a["severity"] == "High"),
        "fail": fail, "ok": ok, "endpoints": len(assets),
        "open": sum(1 for a in alerts if a["status"] in ("Open", "In Progress")),
    }


def filter_events(events, q):
    g = lambda k: (q.get(k, [""])[0] or "").strip()
    term, sip, dip = g("q").lower(), g("src"), g("dst")
    user, host, cat = g("user").lower(), g("host").lower(), g("cat")
    res, sev, eid = g("res"), g("sev"), g("eid")
    out = []
    for e in events:
        if term and term not in e["raw"].lower() and term not in e["user"].lower() and term not in e["src_ip"] and term not in e["host"].lower():
            continue
        if sip and sip not in e["src_ip"]:
            continue
        if dip and dip not in e["dst_ip"]:
            continue
        if user and user not in e["user"].lower():
            continue
        if host and host not in e["host"].lower():
            continue
        if cat and e["category"] != cat:
            continue
        if res and e["result"] != res:
            continue
        if sev and e["severity"] != sev:
            continue
        if eid and eid != str(e["event_id"]):
            continue
        out.append(e)
    sort = g("sort") or "time_desc"
    out.sort(key=lambda e: e["ts"], reverse=(sort != "time_asc"))
    return out
