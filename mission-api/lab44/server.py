#!/usr/bin/env python3
"""YOJO SOC — SOC-01 Brute Force Attack Investigation (defensive / blue-team lab).

A single isolated container per student presents an enterprise SIEM-style dashboard over a unique
synthetic dataset containing one brute-force incident among realistic noise. The student
investigates (Overview, Alerts, Event Explorer, Authentication Logs, Assets, Users) and answers 7
questions in the Investigation workspace. Answers are validated SERVER-SIDE here; the expected
values and the flag are never sent to the client until every answer is correct. On full success the
per-session flag (LAB_CODE) is revealed for submission on the Academy. Stdlib only, no outbound."""
import os
import secrets
import json
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs
from html import escape as esc

import socdash as sd
import scenario_bruteforce as sc

FLAG = os.environ.get("LAB_CODE", "")
# fresh, instance-specific incident (independent of the flag value)
SCENARIO = sc.build(secrets.randbelow(2 ** 63))
EV_BY_SEQ = {e["seq"]: e for e in SCENARIO["events"]}

# single-student container: one global investigation state
STATE = {"submitted": {}, "correct": {}, "complete": False}
PAGE_SIZE = 25


# ------------------------------------------------------------ answer matching (server-side only) ---
def _norm_time(s):
    m = re.search(r"(\d{1,2}):(\d{2}):(\d{2})", s)
    if not m:
        m2 = re.search(r"(\d{1,2}):(\d{2})", s)
        return f"{int(m2.group(1)):02d}:{m2.group(2)}" if m2 else ""
    return f"{int(m.group(1)):02d}:{m.group(2)}:{m.group(3)}"


def check_answer(key, value):
    exp = SCENARIO["answers"][key]
    v = (value or "").strip()
    if key == "src_ip":
        return v == exp
    if key == "user":
        return v.lower().split("@")[0] == str(exp).lower()
    if key == "host":
        return v.lower().split(".")[0] == str(exp).lower()
    if key == "count":
        return bool(re.fullmatch(r"\d{1,5}", v)) and int(v) == int(exp)
    if key == "start":
        # accept full "YYYY-MM-DD HH:MM:SS" or just the HH:MM(:SS) time of the first attempt
        if v == exp:
            return True
        return bool(_norm_time(v)) and _norm_time(v) == _norm_time(exp)
    if key == "success":
        yes = v.lower() in ("yes", "y", "true", "1", "confirmed")
        no = v.lower() in ("no", "n", "false", "0")
        if not (yes or no):
            return False
        return ("yes" if yes else "no") == exp
    if key == "choice" or key == "containment":
        return v.lower() == str(exp).lower()
    return False


def all_correct():
    return all(STATE["correct"].get(q["key"]) for q in SCENARIO["questions"])


# ------------------------------------------------------------ pages ---
def page_overview():
    ev, al, assets = SCENARIO["events"], SCENARIO["alerts"], SCENARIO["assets"]
    s = sd.compute_stats(ev, al, assets)
    stat = lambda cls, l, v: f'<div class="stat {cls}"><div class=l>{l}</div><div class=v>{v}</div></div>'
    cards = ('<div class=stats>' +
             stat("blue", "Total Events", f"{s['events']:,}") + stat("red", "Critical Alerts", s["critical"]) +
             stat("amb", "High Alerts", s["high"]) + stat("", "Open Incidents", s["open"]) +
             '</div><div class=stats>' +
             stat("red", "Failed Logins", f"{s['fail']:,}") + stat("grn", "Successful Logins", f"{s['ok']:,}") +
             stat("", "Total Alerts", s["alerts"]) + stat("blue", "Monitored Endpoints", s["endpoints"]) +
             '</div>')

    # auth activity over time (per-hour buckets)
    buckets = {}
    for e in ev:
        if e["category"] == "Authentication":
            hr = e["ts"][5:13]  # MM-DD HH
            buckets[hr] = buckets.get(hr, 0) + 1
    series = sorted(buckets.items())[-24:]
    auth_chart = sd.bars(series, fmt=lambda k: k[-2:] + "h")

    sev_counts = [(sv, sum(1 for a in al if a["severity"] == sv), sd.SEV_COLOR[sv])
                  for sv in ("Critical", "High", "Medium", "Low", "Info")]
    sev_donut = sd.donut([(l, v, c) for l, v, c in sev_counts if v])

    fo = sum(1 for e in ev if e["result"] == "Failure" and e["category"] == "Authentication")
    su = sum(1 for e in ev if e["result"] == "Success" and e["category"] == "Authentication")
    fvs = sd.donut([("Failed", fo, sd.SEV_COLOR["Critical"]), ("Success", su, sd.SEV_COLOR["Low"])])

    from collections import Counter
    top_ips = Counter(e["src_ip"] for e in ev if e["category"] == "Authentication" and e["src_ip"] != "-").most_common(6)
    ip_chart = sd.hbars(top_ips)
    by_host = Counter(e["host"] for e in ev if e["category"] == "Authentication").most_common(8)
    host_chart = sd.hbars(by_host)

    recent = sorted(al, key=lambda a: a["ts"], reverse=True)[:6]
    rows = "".join(
        f'<tr class=alertrow onclick="location.href=\'/alert?id={a["id"]}\'">'
        f'<td class=mono>{a["id"]}</td><td class=wrap-cell>{esc(a["title"])}</td>'
        f'<td><span class="pill sev-{a["severity"]}">{a["severity"]}</span></td>'
        f'<td class=mono>{a["ts"]}</td><td>{esc(a["asset"])}</td>'
        f'<td><span class="pill sev-{"High" if a["status"] in ("Open","In Progress") else "Low"}">{a["status"]}</span></td></tr>'
        for a in recent)
    recent_panel = ('<div class=panel><div class=h>Recent Security Alerts <a class="btn btn-sm" href=/alerts>View all</a></div>'
                    '<div class=tscroll><table><thead><tr><th>ID</th><th>Title</th><th>Severity</th><th>Time</th><th>Asset</th><th>Status</th></tr></thead>'
                    f'<tbody>{rows}</tbody></table></div></div>')

    body = (cards +
            '<div class=grid2>'
            f'<div class=panel><div class=h>Authentication Activity Over Time <small>events / hour</small></div>{auth_chart}</div>'
            f'<div class=panel><div class=h>Alerts by Severity</div>{sev_donut}</div></div>'
            '<div class=grid3>'
            f'<div class=panel><div class=h>Failed vs Successful Logins</div>{fvs}</div>'
            f'<div class=panel><div class=h>Top Authentication Source IPs</div>{ip_chart}</div>'
            f'<div class=panel><div class=h>Auth Events by Hostname</div>{host_chart}</div></div>'
            + recent_panel)
    return sd.shell("Overview", "Overview", SCENARIO, body, crumbs="Dashboard / Overview")


def page_alerts():
    al = sorted(SCENARIO["alerts"], key=lambda a: (sd.SEV_ORDER[a["severity"]], a["ts"]))
    rows = "".join(
        f'<tr class=alertrow onclick="location.href=\'/alert?id={a["id"]}\'">'
        f'<td class=mono>{a["id"]}</td><td class=wrap-cell><b>{esc(a["title"])}</b><br>'
        f'<span style="color:var(--mut);font-size:.8rem">{esc(a["source"])}</span></td>'
        f'<td><span class="pill sev-{a["severity"]}">{a["severity"]}</span></td>'
        f'<td class=mono>{a["ts"]}</td><td>{esc(a["asset"])}</td>'
        f'<td>{esc(a["analyst"])}</td>'
        f'<td><span class="pill sev-{"High" if a["status"] in ("Open","In Progress") else "Low"}">{a["status"]}</span></td></tr>'
        for a in al)
    body = ('<div class=panel><div class=h>Security Alert Queue <small>click an alert to investigate</small></div>'
            '<div class=tscroll><table><thead><tr><th>Alert ID</th><th>Title / Source</th><th>Severity</th>'
            '<th>Timestamp</th><th>Affected Asset</th><th>Assigned</th><th>Status</th></tr></thead>'
            f'<tbody>{rows}</tbody></table></div></div>')
    return sd.shell("Security Alerts", "Security Alerts", SCENARIO, body, crumbs="Dashboard / Security Alerts")


def page_alert(aid):
    a = next((x for x in SCENARIO["alerts"] if x["id"] == aid), None)
    if not a:
        return 404, sd.shell("Alert not found", "Security Alerts", SCENARIO,
                             '<div class=panel><div class=empty>No alert with that ID.</div></div>')
    det = (f'<div class=detail><span class=k>Alert ID</span><span class=v>{a["id"]}</span>'
           f'<span class=k>Severity</span><span class=v><span class="pill sev-{a["severity"]}">{a["severity"]}</span></span>'
           f'<span class=k>Detected</span><span class=v class=mono>{a["ts"]}</span>'
           f'<span class=k>Detection Source</span><span class=v>{esc(a["source"])}</span>'
           f'<span class=k>Affected Asset</span><span class=v>{esc(a["asset"])}</span>'
           f'<span class=k>Status</span><span class=v>{a["status"]}</span>'
           f'<span class=k>Assigned Analyst</span><span class=v>{esc(a["analyst"])}</span></div>')
    link = (f'<a class="btn btn-sm" href="/events?host={esc(a["asset"])}&cat=Authentication">Open related authentication events</a>'
            if "auth" in a["title"].lower() or "login" in a["title"].lower() or "SSH" in a["title"]
            else f'<a class="btn btn-sm" href="/events?host={esc(a["asset"])}">Open related events</a>')
    body = (f'<div class=panel><div class=h>{esc(a["title"])}</div><div class=b>{det}'
            f'<p style="margin:1rem 0 .3rem;color:var(--mut);text-transform:uppercase;font-size:.72rem;letter-spacing:.05em">Description</p>'
            f'<p>{esc(a["detail"])}</p>'
            f'<div style="display:flex;gap:.5rem;margin-top:1rem">{link}'
            f'<a class="btn btn-sm" href=/alerts>Back to queue</a></div></div></div>')
    return 200, sd.shell(f"Alert {a['id']}", "Security Alerts", SCENARIO, body, crumbs=f"Alerts / {a['id']}")


def _ev_filters_toolbar(q):
    g = lambda k: esc((q.get(k, [""])[0] or ""))
    cats = ["Authentication", "Firewall", "Endpoint", "System"]
    sevs = ["Critical", "High", "Medium", "Low", "Info"]
    opt = lambda cur, vals: "".join(f'<option {"selected" if cur==v else ""}>{v}</option>' for v in vals)
    return ('<form class=toolbar method=get action=/events>'
            f'<div class="f wide"><label>Search (raw / user / IP / host)</label><input name=q value="{g("q")}" placeholder="free text"></div>'
            f'<div class=f><label>Source IP</label><input name=src value="{g("src")}"></div>'
            f'<div class=f><label>Destination IP</label><input name=dst value="{g("dst")}"></div>'
            f'<div class=f><label>Username</label><input name=user value="{g("user")}"></div>'
            f'<div class=f><label>Hostname</label><input name=host value="{g("host")}"></div>'
            f'<div class=f><label>Category</label><select name=cat><option value="">Any</option>{opt(g("cat"),cats)}</select></div>'
            f'<div class=f><label>Result</label><select name=res><option value="">Any</option>{opt(g("res"),["Success","Failure"])}</select></div>'
            f'<div class=f><label>Severity</label><select name=sev><option value="">Any</option>{opt(g("sev"),sevs)}</select></div>'
            f'<div class=f><label>Event ID</label><input name=eid value="{g("eid")}" placeholder="e.g. 4625 / sshd"></div>'
            f'<div class=f><label>Sort</label><select name=sort><option value=time_desc {"selected" if g("sort")!="time_asc" else ""}>Newest first</option>'
            f'<option value=time_asc {"selected" if g("sort")=="time_asc" else ""}>Oldest first</option></select></div>'
            '<div class=actions><button class="btn btn-pri btn-sm" type=submit>Apply filters</button>'
            '<a class="btn btn-sm" href=/events>Clear filters</a></div></form>')


def page_events(q):
    matches = sd.filter_events(SCENARIO["events"], q)
    try:
        page = max(1, int((q.get("page", ["1"])[0])))
    except ValueError:
        page = 1
    total = len(matches)
    pages = max(1, (total + PAGE_SIZE - 1) // PAGE_SIZE)
    page = min(page, pages)
    sl = matches[(page - 1) * PAGE_SIZE: page * PAGE_SIZE]
    rows = "".join(
        f'<tr class=alertrow onclick="location.href=\'/event?seq={e["seq"]}\'">'
        f'<td class=mono>{e["ts"]}</td><td class=mono>{esc(str(e["event_id"]))}</td>'
        f'<td class=mono>{esc(e["src_ip"])}</td><td>{esc(e["user"])}</td><td>{esc(e["host"])}</td>'
        f'<td>{esc(e["category"])}</td>'
        f'<td class="{"res-fail" if e["result"]=="Failure" else "res-ok"}">{e["result"]}</td>'
        f'<td><span class="pill sev-{e["severity"]}">{e["severity"]}</span></td></tr>'
        for e in sl) or '<tr><td colspan=8><div class=empty>No events match the current filters.</div></td></tr>'
    qs = "&".join(f"{k}={esc(v[0])}" for k, v in q.items() if k != "page" and v and v[0])
    base = "/events?" + (qs + "&" if qs else "")
    prev = f'<a class="btn btn-sm" href="{base}page={page-1}">Prev</a>' if page > 1 else '<span class="btn btn-sm" style="opacity:.4">Prev</span>'
    nxt = f'<a class="btn btn-sm" href="{base}page={page+1}">Next</a>' if page < pages else '<span class="btn btn-sm" style="opacity:.4">Next</span>'
    body = ('<div class=panel><div class=h>Event Explorer <small>combine filters to search the dataset</small></div>'
            + _ev_filters_toolbar(q) +
            f'<div class=pager><span class=count><b>{total:,}</b> matching events</span>Page {page} of {pages}{prev}{nxt}</div>'
            '<div class=tscroll><table><thead><tr><th>Timestamp</th><th>Event ID</th><th>Source IP</th>'
            '<th>User</th><th>Host</th><th>Category</th><th>Result</th><th>Severity</th></tr></thead>'
            f'<tbody>{rows}</tbody></table></div>'
            f'<div class=pager><span class=count>Showing {len(sl)} of {total:,}</span>Page {page} of {pages}{prev}{nxt}</div></div>')
    return sd.shell("Event Explorer", "Event Explorer", SCENARIO, body, crumbs="Dashboard / Event Explorer")


def page_event(seq):
    e = EV_BY_SEQ.get(seq)
    if not e:
        return 404, sd.shell("Event not found", "Event Explorer", SCENARIO,
                             '<div class=panel><div class=empty>No such event.</div></div>')
    rec = {k: e[k] for k in ("ts", "event_id", "src_ip", "dst_ip", "user", "host", "category",
                             "auth_method", "result", "severity")}
    det = "".join(f'<span class=k>{k.replace("_"," ").title()}</span><span class=v class=mono>{esc(str(v))}</span>' for k, v in rec.items())
    payload = esc(json.dumps({**rec, "raw": e["raw"]}, indent=2))
    body = (f'<div class=panel><div class=h>Event #{seq} <button class="btn btn-sm" '
            f'onclick=\'copyText(this,{json.dumps(json.dumps({**rec,"raw":e["raw"]}))})\'>{sd.IC["copy"]} Copy record</button></div>'
            f'<div class=b><div class=detail>{det}</div>'
            '<p style="margin:1rem 0 .3rem;color:var(--mut);text-transform:uppercase;font-size:.72rem;letter-spacing:.05em">Raw Log Message</p>'
            f'<div class=raw>{esc(e["raw"])}</div>'
            f'<p style="margin:1rem 0 .3rem;color:var(--mut);text-transform:uppercase;font-size:.72rem;letter-spacing:.05em">Parsed Fields (JSON)</p>'
            f'<div class=raw>{payload}</div>'
            f'<div style="margin-top:1rem"><a class="btn btn-sm" href="/events?src={esc(e["src_ip"])}">All events from this source IP</a> '
            f'<a class="btn btn-sm" href="/events?host={esc(e["host"])}&cat=Authentication">Auth events on this host</a></div></div></div>'
            + COPY_JS)
    return 200, sd.shell(f"Event #{seq}", "Event Explorer", SCENARIO, body, crumbs=f"Events / #{seq}")


def page_auth(q):
    qq = dict(q)
    qq["cat"] = ["Authentication"]
    matches = sd.filter_events(SCENARIO["events"], qq)
    matches = matches[:400]
    rows = "".join(
        f'<tr class=alertrow onclick="location.href=\'/event?seq={e["seq"]}\'">'
        f'<td class=mono>{e["ts"]}</td><td>{esc(e["user"])}</td><td class=mono>{esc(e["src_ip"])}</td>'
        f'<td>{esc(e["host"])}</td><td>{esc(e["auth_method"])}</td>'
        f'<td class="{"res-fail" if e["result"]=="Failure" else "res-ok"}">{e["result"]}</td>'
        f'<td class=mono>{esc(str(e["event_id"]))}</td></tr>' for e in matches)
    legend = ('<div class=legend style="padding:0 1.1rem 1rem">'
              '<span class=mono>4624 — Successful logon (Windows)</span>'
              '<span class=mono>4625 — Failed logon (Windows)</span>'
              '<span class=mono>4740 — Account locked out (Windows)</span>'
              '<span class=mono>sshd — Linux SSH authentication</span></div>')
    body = ('<div class=panel><div class=h>Authentication Logs <small>successful and failed authentication across the estate</small></div>'
            + _ev_filters_toolbar(qq) + legend +
            f'<div class=pager><span class=count>Showing {len(matches)} authentication events (most recent first)</span></div>'
            '<div class=tscroll><table><thead><tr><th>Timestamp</th><th>Username</th><th>Source IP</th>'
            '<th>Destination Host</th><th>Auth Protocol</th><th>Result</th><th>Event ID</th></tr></thead>'
            f'<tbody>{rows}</tbody></table></div></div>')
    return sd.shell("Authentication Logs", "Authentication Logs", SCENARIO, body, crumbs="Dashboard / Authentication Logs")


def page_assets():
    rows = "".join(
        f'<tr><td><b>{esc(a["name"])}</b></td><td class=mono>{esc(a["ip"])}</td><td>{esc(a["os"])}</td>'
        f'<td>{esc(a["dept"])}</td><td>{esc(a["purpose"])}</td>'
        f'<td><span class="pill sev-Low">{a["status"]}</span></td>'
        f'<td><a class="btn btn-sm" href="/events?host={esc(a["name"])}">Events</a></td></tr>'
        for a in SCENARIO["assets"])
    body = ('<div class=panel><div class=h>Asset Inventory <small>monitored systems</small></div>'
            '<div class=tscroll><table><thead><tr><th>Hostname</th><th>IP Address</th><th>Operating System</th>'
            '<th>Department</th><th>Business Purpose</th><th>Status</th><th></th></tr></thead>'
            f'<tbody>{rows}</tbody></table></div></div>')
    return sd.shell("Assets", "Assets", SCENARIO, body, crumbs="Dashboard / Assets")


def page_users():
    rows = "".join(
        f'<tr><td><b>{esc(u["username"])}</b></td><td>{esc(u["name"])}</td><td>{esc(u["dept"])}</td>'
        f'<td>{esc(u["type"])}</td><td><span class="pill sev-Low">{u["status"]}</span></td>'
        f'<td class=mono>{esc(u["last_auth"])}</td>'
        f'<td><a class="btn btn-sm" href="/events?user={esc(u["username"])}">Auth history</a></td></tr>'
        for u in SCENARIO["users"])
    body = ('<div class=panel><div class=h>User Accounts <small>employee and service directory</small></div>'
            '<div class=tscroll><table><thead><tr><th>Username</th><th>Full Name</th><th>Department</th>'
            '<th>Account Type</th><th>Status</th><th>Last Successful Auth</th><th></th></tr></thead>'
            f'<tbody>{rows}</tbody></table></div></div>')
    return sd.shell("User Accounts", "User Accounts", SCENARIO, body, crumbs="Dashboard / User Accounts")


def page_investigation(toast=""):
    done = STATE["complete"]
    qblocks = ""
    for qd in SCENARIO["questions"]:
        key = qd["key"]
        val = STATE["submitted"].get(key, "")
        mark = ""
        if key in STATE["correct"]:
            ok = STATE["correct"][key]
            mark = (f'<span class="mark" style="color:var(--grn)">{sd.IC["check"]} Verified</span>'
                    if ok else f'<span class="mark" style="color:var(--red)">{sd.IC["x"]} Not correct — review the evidence and retry</span>')
        if qd["type"] == "yesno":
            field = (f'<select name="{key}"><option value="">—</option>'
                     f'<option value=yes {"selected" if val=="yes" else ""}>Yes</option>'
                     f'<option value=no {"selected" if val=="no" else ""}>No</option></select>')
        elif qd["type"] == "choice":
            opts = "".join(f'<label style="display:block;margin:.3rem 0"><input type=radio name="{key}" value="{o}" '
                           f'{"checked" if val==o else ""}> {esc(t)}</label>' for o, t in qd["options"])
            field = f'<div>{opts}</div>'
        else:
            typ = "number" if qd["type"] == "number" else "text"
            field = f'<input type="{typ}" name="{key}" value="{esc(val)}" placeholder="{esc(qd.get("placeholder",""))}">'
        qblocks += (f'<div class=q><div class=lab>{esc(qd["label"])} {mark}</div>{field}</div>')

    if done:
        flag = (f'<div class=flagbox>{sd.IC["flag"]} <b>Investigation Completed.</b> '
                'All findings verified against the incident evidence. Submit this flag on the Academy mission page to complete the lab.'
                f'<code id=flag>{esc(FLAG)}</code>'
                f'<button class="btn btn-sm" style="margin-top:.6rem" onclick=\'copyText(this,{json.dumps(FLAG)})\'>{sd.IC["copy"]} Copy flag</button></div>' + COPY_JS)
        banner = f'<div class="banner ok">{sd.IC["check"]}<div><b>Investigation complete</b><br>Your findings match the incident. Flag revealed below.</div></div>'
    else:
        flag = ''
        n_ok = sum(1 for q in SCENARIO["questions"] if STATE["correct"].get(q["key"]))
        banner = (f'<div class=banner>{sd.IC["scope"]}<div><b>Investigation workspace</b><br>'
                  'Work through the evidence and record your findings. Answers are checked when you submit; '
                  f'correct ones are locked in. Progress: {n_ok}/{len(SCENARIO["questions"])} verified.</div></div>')

    evidence = ('<div class=panel style="margin-bottom:.9rem"><div class=h>Evidence Downloads '
                '<small>raw data for offline analysis — matches the dashboard</small></div>'
                '<div class=b style="display:flex;gap:.5rem;flex-wrap:wrap">'
                + "".join(f'<a class="btn btn-sm" href="/evidence?file={esc(f)}">{sd.IC["download"]} {esc(f)}</a>'
                          for f in SCENARIO["evidence"]) + '</div></div>')
    body = (banner + evidence +
            '<div class=panel><div class=h>Incident Investigation Questions</div>'
            '<form method=post action=/investigation>' + qblocks +
            '<div style="padding:1rem 1.1rem;display:flex;gap:.6rem">'
            '<button class="btn btn-pri" type=submit>Submit findings</button>'
            '<a class="btn" href=/investigation>Reload</a></div></form>'
            + flag + '</div>')
    return sd.shell("Investigation", "Investigation", SCENARIO, body, crumbs="Dashboard / Investigation", toast=toast)


def page_report():
    inc = SCENARIO["incident"]
    done = STATE["complete"]
    if not done:
        body = (f'<div class=banner warn>{sd.IC["report"]}<div><b>Incident report not yet available</b><br>'
                'Complete the investigation questions. Verified findings are populated here automatically.</div></div>'
                '<div class=panel><div class=h>Incident Report (draft)</div><div class=b>'
                '<div class=kv><span class=k>Incident Title</span><span class=v>Suspected Brute Force Authentication Attack</span></div>'
                '<div class=kv><span class=k>Category</span><span class=v>Credential Access — Brute Force (MITRE ATT&CK T1110)</span></div>'
                '<div class=kv><span class=k>Status</span><span class=v>Investigation in progress</span></div>'
                '<div class=kv><span class=k>Findings</span><span class=v>Pending verified investigation</span></div>'
                '</div></div>')
        return sd.shell("Incident Report", "Incident Report", SCENARIO, body, crumbs="Dashboard / Incident Report")
    kv = lambda k, v: f'<div class=kv><span class=k>{k}</span><span class=v>{esc(str(v))}</span></div>'
    findings = (
        kv("Incident Title", "Brute Force Authentication Attack") +
        kv("Incident Category", "Credential Access — Brute Force (MITRE ATT&CK T1110)") +
        kv("Severity", inc["severity"]) +
        kv("Affected Asset", f'{inc["target_host"]} ({inc["target_host_ip"]})') +
        kv("Targeted Account", inc["target_user"]) +
        kv("Source IP Address", inc["attacker_ip"]) +
        kv("Attack Start", inc["start"]) + kv("Last Failed Attempt", inc["last_fail"]) +
        kv("Failed Attempts", inc["fail_count"]) +
        kv("Attacker Authenticated", "Yes" if inc["success"] else "No"))
    timeline = (f'<li><b>{inc["start"]}</b> — First failed SSH authentication for <code>{esc(inc["target_user"])}</code> '
                f'from <code>{esc(inc["attacker_ip"])}</code> against <code>{esc(inc["target_host"])}</code>.</li>'
                f'<li><b>{inc["last_fail"]}</b> — Burst of {inc["fail_count"]} failed attempts observed.</li>' +
                (f'<li style="color:#ff8f93"><b>After last failure</b> — Successful authentication from the same source IP. Likely compromise.</li>'
                 if inc["success"] else '<li style="color:#53d98a">No successful authentication from the source IP was observed.</li>'))
    impact = ("The attacker obtained valid credentials and authenticated successfully; treat the account and host as compromised."
              if inc["success"] else
              "No successful authentication from the attacker was observed; impact limited to attempted access.")
    body = (f'<div class=banner ok>{sd.IC["check"]}<div><b>Report generated from verified findings</b></div></div>'
            '<div class=panel><div class=h>Incident Report '
            f'<span><a class="btn btn-sm" href="/report.json">{sd.IC["download"]} JSON</a> '
            f'<a class="btn btn-sm" href="/report.txt">{sd.IC["download"]} Text</a> '
            f'<button class="btn btn-sm" onclick="window.print()">Print</button></span></div>'
            f'<div class=b>{findings}'
            '<p style="margin:1.1rem 0 .3rem;color:var(--mut);text-transform:uppercase;font-size:.72rem">Incident Timeline</p>'
            f'<ul>{timeline}</ul>'
            '<p style="margin:1.1rem 0 .3rem;color:var(--mut);text-transform:uppercase;font-size:.72rem">Impact Assessment</p>'
            f'<p>{impact}</p>'
            '<p style="margin:1.1rem 0 .3rem;color:var(--mut);text-transform:uppercase;font-size:.72rem">Recommended Containment</p>'
            f'<p>Block the source IP <code>{esc(inc["attacker_ip"])}</code> at the perimeter firewall, disable or reset the '
            f'<code>{esc(inc["target_user"])}</code> account, and review authentication logs on <code>{esc(inc["target_host"])}</code> for signs of successful access.</p>'
            '<p style="margin:1.1rem 0 .3rem;color:var(--mut);text-transform:uppercase;font-size:.72rem">Recommended Remediation</p>'
            '<p>Enforce key-based SSH authentication and disable password login on internet-reachable hosts, deploy rate-limiting / fail2ban, '
            'require MFA for remote access, and rotate credentials for the affected account.</p>'
            '<p style="margin:1.1rem 0 .3rem;color:var(--mut);text-transform:uppercase;font-size:.72rem">Analyst Notes</p>'
            '<p>Incident identified via correlation of repeated failed SSH authentications from a single external source against one account.</p>'
            '</div></div>')
    return sd.shell("Incident Report", "Incident Report", SCENARIO, body, crumbs="Dashboard / Incident Report")


def report_payload():
    inc = SCENARIO["incident"]
    return {
        "incident_title": "Brute Force Authentication Attack",
        "category": "Credential Access - Brute Force (MITRE ATT&CK T1110)",
        "severity": inc["severity"], "affected_asset": inc["target_host"],
        "affected_asset_ip": inc["target_host_ip"], "targeted_account": inc["target_user"],
        "source_ip": inc["attacker_ip"], "attack_start": inc["start"],
        "last_failed_attempt": inc["last_fail"], "failed_attempts": inc["fail_count"],
        "attacker_authenticated": bool(inc["success"]),
        "recommended_containment": "Block source IP at perimeter firewall; disable/reset targeted account; review logs for successful access.",
    }


def page_settings():
    rows = (('General', [("Workspace", "YOJO SOC — Security Operations"), ("Time Zone", "UTC"),
                         ("Data Retention", "90 days"), ("Instance", "Isolated training container")]),
            ('Notifications', [("Email alerts", "Enabled"), ("Critical alert paging", "Enabled"),
                               ("Daily digest", "08:00 UTC")]),
            ('Detection', [("Brute-force correlation", "Enabled"), ("Failed-login threshold", "20 / 5 min"),
                           ("UEBA baselining", "Enabled")]))
    panels = ""
    for title, kvs in rows:
        inner = "".join(f'<div class=kv><span class=k>{k}</span><span class=v>{esc(v)}</span></div>' for k, v in kvs)
        panels += f'<div class=panel style="margin-bottom:.9rem"><div class=h>{title}</div><div class=b>{inner}</div></div>'
    return sd.shell("Settings", "Settings", SCENARIO, panels, crumbs="Dashboard / Settings")


COPY_JS = ('<script>function copyText(btn,txt){try{navigator.clipboard.writeText(txt);'
           'var o=btn.innerHTML;btn.innerHTML="Copied";setTimeout(function(){btn.innerHTML=o},1200);}catch(e){}}</script>')


def _toast(msg):
    return f'<div class=toast id=tst>{sd.IC["check"]} {esc(msg)}</div><script>setTimeout(function(){{var t=document.getElementById("tst");if(t)t.remove()}},2600)</script>'


# ------------------------------------------------------------ HTTP ---
class H(BaseHTTPRequestHandler):
    timeout = 15  # slow or idle connections are dropped instead of holding a thread
    server_version = "YOJO-Lab"
    sys_version = ""
    def log_message(self, *a):
        pass

    def _send(self, code, body, ctype="text/html; charset=utf-8", extra=None):
        b = body if isinstance(body, bytes) else str(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(b)))
        self.send_header("X-Content-Type-Options", "nosniff")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        u = urlsplit(self.path)
        p, q = u.path, parse_qs(u.query)
        if p == "/healthz":
            return self._send(200, b"ok", "text/plain")
        if p in ("/", "/overview"):
            return self._send(200, page_overview())
        if p == "/alerts":
            return self._send(200, page_alerts())
        if p == "/alert":
            code, html = page_alert((q.get("id", [""])[0]))
            return self._send(code, html)
        if p == "/events":
            return self._send(200, page_events(q))
        if p == "/event":
            try:
                seq = int(q.get("seq", ["0"])[0])
            except ValueError:
                seq = 0
            code, html = page_event(seq)
            return self._send(code, html)
        if p == "/auth":
            return self._send(200, page_auth(q))
        if p == "/assets":
            return self._send(200, page_assets())
        if p == "/users":
            return self._send(200, page_users())
        if p == "/investigation":
            return self._send(200, page_investigation())
        if p == "/report":
            return self._send(200, page_report())
        if p == "/settings":
            return self._send(200, page_settings())
        if p == "/evidence":
            return self._evidence(q.get("file", [""])[0])
        if p == "/report.json":
            if not STATE["complete"]:
                return self._send(403, b'{"error":"investigation not complete"}', "application/json")
            return self._send(200, json.dumps(report_payload(), indent=2), "application/json",
                              {"Content-Disposition": "attachment; filename=incident-report.json"})
        if p == "/report.txt":
            if not STATE["complete"]:
                return self._send(403, b"investigation not complete", "text/plain")
            r = report_payload()
            txt = "YOJO SOC — INCIDENT REPORT\n" + "=" * 40 + "\n" + "\n".join(f"{k}: {v}" for k, v in r.items()) + "\n"
            return self._send(200, txt, "text/plain", {"Content-Disposition": "attachment; filename=incident-report.txt"})
        return self._send(404, sd.shell("Not found", "", SCENARIO, '<div class=panel><div class=empty>Page not found.</div></div>'))

    def do_POST(self):
        u = urlsplit(self.path)
        if u.path != "/investigation":
            return self._send(404, b"not found", "text/plain")
        n = max(0, min(int(self.headers.get("Content-Length") or 0), 65536))
        form = parse_qs(self.rfile.read(n).decode("utf-8", "replace")) if n else {}
        g = lambda k: (form.get(k, [""])[0] or "").strip()
        for qd in SCENARIO["questions"]:
            key = qd["key"]
            val = g(key)
            if val == "" and key in STATE["submitted"] and STATE["correct"].get(key):
                continue  # keep an already-verified answer if the field was left blank
            if val == "":
                continue
            STATE["submitted"][key] = val
            STATE["correct"][key] = check_answer(key, val)
        if all_correct():
            STATE["complete"] = True
        msg = "Investigation complete — flag revealed." if STATE["complete"] else "Findings submitted."
        # redirect-after-post via meta so the page reloads clean state
        return self._send(200, page_investigation(toast=_toast(msg)))

    def _evidence(self, name):
        files = SCENARIO["evidence"]
        if name not in files:
            return self._send(404, b"not found", "text/plain")
        ctype = ("application/json" if name.endswith(".json") else
                 "text/csv" if name.endswith(".csv") else "text/plain")
        return self._send(200, files[name], ctype + "; charset=utf-8",
                          {"Content-Disposition": f"attachment; filename={name}"})


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
