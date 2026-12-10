#!/usr/bin/env python3
"""SOC-01 scenario: Brute Force Attack Investigation (MITRE ATT&CK T1110).

build(seed) returns a self-consistent synthetic SOC dataset: ~800-1500 events of realistic
background activity surrounding ONE internally-consistent SSH brute-force incident. All dashboard
statistics, alerts, authentication logs, raw events, evidence files and the expected investigation
answers are derived from the SAME generated event list, so every question has one unambiguous
answer. Incident details (attacker IP, target account/host, attempt count, start time, outcome)
are randomised per instance while difficulty stays constant.

Reserved/synthetic addressing only: attacker on TEST-NET-3 (203.0.113.0/24, RFC 5737 documentation),
internal estate on 10.20.0.0/24. All identities are fictional. No flag or answer key lives in any
evidence file. The expected answers never leave the server (see answers / check_answer)."""
import random
import datetime as dt
import json
import io
import csv

APP = "YOJO SOC"

FIRST = ["arjun", "priya", "rahul", "sneha", "vikram", "anita", "karan", "meera", "rohit", "divya",
         "sanjay", "pooja", "aditya", "neha", "manish", "kavya"]
LAST = ["sharma", "nair", "iyer", "reddy", "patel", "menon", "bose", "rao", "gupta", "pillai",
        "khanna", "verma", "das", "joshi"]
DEPTS = ["Engineering", "Finance", "IT Operations", "Human Resources", "Sales", "Security"]

AUTH_METHODS_WIN = ["Kerberos", "NTLM", "Negotiate"]


def _ip_internal(rng):
    return f"10.20.0.{rng.randint(20, 240)}"


def _mk_users(rng):
    chosen = set()
    users = []
    while len(users) < 12:
        f, l = rng.choice(FIRST), rng.choice(LAST)
        uname = f + "." + l
        if uname in chosen:
            continue
        chosen.add(uname)
        users.append({
            "username": uname, "name": f"{f.title()} {l.title()}",
            "dept": rng.choice(DEPTS),
            "type": "Service Account" if False else "Standard User",
            "status": "Active", "last_auth": "",
        })
    # a couple of service / admin accounts
    users.append({"username": "svc_backup", "name": "Backup Service", "dept": "IT Operations",
                  "type": "Service Account", "status": "Active", "last_auth": ""})
    users.append({"username": "admin.ops", "name": "Operations Admin", "dept": "IT Operations",
                  "type": "Administrator", "status": "Active", "last_auth": ""})
    return users


def _mk_assets(rng):
    base = [
        ("YOJO-DC-01", "Windows Server 2022", "IT Operations", "Active Directory Domain Controller"),
        ("YOJO-FS-01", "Windows Server 2019", "IT Operations", "Internal File Server"),
        ("YOJO-APP-01", "Ubuntu 22.04 LTS", "Engineering", "Internal Application Server"),
        ("YOJO-DB-01", "Ubuntu 22.04 LTS", "Engineering", "Production Database Server"),
        ("YOJO-WEB-01", "Ubuntu 22.04 LTS", "Engineering", "Internal Web Portal"),
        ("YOJO-VPN-01", "Linux (pfSense)", "Security", "Remote Access Gateway"),
        ("YOJO-HR-01", "Windows Server 2019", "Human Resources", "HR Records Server"),
        ("YOJO-BKP-01", "Ubuntu 22.04 LTS", "IT Operations", "Backup Server"),
    ]
    assets = []
    for i, (name, os_, dept, purpose) in enumerate(base):
        assets.append({"name": name, "ip": f"10.20.0.{10+i}", "os": os_, "dept": dept,
                       "status": "Online", "purpose": purpose,
                       "linux": os_.lower().startswith(("ubuntu", "linux"))})
    return assets


def _fmt(t):
    return t.strftime("%Y-%m-%d %H:%M:%S")


def _win_raw(eid, user, host, src, res):
    name = {4624: "An account was successfully logged on", 4625: "An account failed to log on",
            4740: "A user account was locked out"}[eid]
    return (f"EventID={eid} {name}. Account Name: {user}  Workstation: {host}  "
            f"Source Network Address: {src}  Logon Type: 3  Status: {'0x0' if res=='Success' else '0xC000006A'}")


def _ssh_raw(host, user, src, res, port):
    if res == "Success":
        return f"sshd[{port%9000+1000}]: Accepted password for {user} from {src} port {port} ssh2"
    return f"sshd[{port%9000+1000}]: Failed password for {user} from {src} port {port} ssh2"


def build(seed):
    rng = random.Random(seed)
    users = _mk_users(rng)
    assets = _mk_assets(rng)
    linux_assets = [a for a in assets if a["linux"]]
    win_assets = [a for a in assets if not a["linux"]]
    user_by_name = {u["username"]: u for u in users}

    # investigation timeline anchored to a fixed synthetic "today"
    day0 = dt.datetime(2026, 2, 16, 0, 0, 0) + dt.timedelta(days=rng.randint(0, 3))
    window_start = day0  # 3 days of history up to day0+3
    events = []
    eid_seq = 1

    def add(t, eid, src, dst, user, host, cat, method, res, sev, raw):
        nonlocal eid_seq
        events.append({"seq": eid_seq, "ts": _fmt(t), "_t": t, "event_id": eid, "src_ip": src,
                       "dst_ip": dst, "user": user, "host": host, "category": cat,
                       "auth_method": method, "result": res, "severity": sev, "raw": raw})
        eid_seq += 1

    # ---- background: normal authentication activity over 3 days ----
    for day in range(3):
        base = window_start + dt.timedelta(days=day, hours=8)
        logins = rng.randint(220, 320)
        for _ in range(logins):
            u = rng.choice(users)
            t = base + dt.timedelta(minutes=rng.randint(0, 600), seconds=rng.randint(0, 59))
            src = _ip_internal(rng)
            if rng.random() < 0.5 and win_assets:
                a = rng.choice(win_assets)
                # occasional benign failed logon (mistyped password)
                fail = rng.random() < 0.06
                eid = 4625 if fail else 4624
                res = "Failure" if fail else "Success"
                add(t, eid, src, a["ip"], u["username"], a["name"], "Authentication",
                    rng.choice(AUTH_METHODS_WIN), res, "Low" if not fail else "Medium",
                    _win_raw(eid, u["username"], a["name"], src, res))
            else:
                a = rng.choice(linux_assets)
                fail = rng.random() < 0.06
                res = "Failure" if fail else "Success"
                add(t, "sshd", src, a["ip"], u["username"], a["name"], "Authentication",
                    "SSH/password", res, "Low" if not fail else "Medium",
                    _ssh_raw(a["name"], u["username"], src, res, rng.randint(20000, 60000)))
        # service account routine
        for _ in range(rng.randint(12, 22)):
            t = base + dt.timedelta(minutes=rng.randint(0, 600))
            a = rng.choice(assets)
            add(t, 4624 if not a["linux"] else "sshd", "10.20.0.9", a["ip"], "svc_backup",
                a["name"], "Authentication", "Kerberos" if not a["linux"] else "SSH/key",
                "Success", "Info", _win_raw(4624, "svc_backup", a["name"], "10.20.0.9", "Success")
                if not a["linux"] else _ssh_raw(a["name"], "svc_backup", "10.20.0.9", "Success", 22))
        # firewall noise
        for _ in range(rng.randint(60, 110)):
            t = base + dt.timedelta(minutes=rng.randint(0, 600))
            allow = rng.random() < 0.8
            src = _ip_internal(rng)
            dst = rng.choice(assets)["ip"]
            add(t, "fw-allow" if allow else "fw-deny", src, dst, "-", "YOJO-FW-01", "Firewall",
                "-", "Allowed" if allow else "Denied", "Info" if allow else "Low",
                f"FIREWALL {'ALLOW' if allow else 'DENY'} proto=TCP src={src} dst={dst} "
                f"dport={rng.choice([22,80,443,445,3389,1433])} action={'accept' if allow else 'drop'}")
        # endpoint health noise
        for _ in range(rng.randint(6, 12)):
            t = base + dt.timedelta(minutes=rng.randint(0, 600))
            a = rng.choice(assets)
            add(t, "edr", a["ip"], a["ip"], "-", a["name"], "Endpoint", "-", "Healthy", "Info",
                f"EDR heartbeat host={a['name']} cpu={rng.randint(5,60)}% mem={rng.randint(20,70)}% status=healthy")

    # a few small benign decoy clusters (mistyped passwords): well below the incident, different IPs
    for _ in range(rng.randint(2, 3)):
        u = rng.choice(users)
        a = rng.choice(assets)
        src = _ip_internal(rng)
        t0 = window_start + dt.timedelta(days=rng.randint(0, 2), hours=rng.randint(9, 18), minutes=rng.randint(0, 59))
        for k in range(rng.randint(2, 4)):
            t = t0 + dt.timedelta(seconds=30 * k)
            eid = "sshd" if a["linux"] else 4625
            add(t, eid, src, a["ip"], u["username"], a["name"], "Authentication",
                "SSH/password" if a["linux"] else "NTLM", "Failure", "Medium",
                _ssh_raw(a["name"], u["username"], src, "Failure", rng.randint(20000, 60000))
                if a["linux"] else _win_raw(4625, u["username"], a["name"], src, "Failure"))
        # ends with a success (they remembered the password)
        add(t0 + dt.timedelta(minutes=1), "sshd" if a["linux"] else 4624, src, a["ip"],
            u["username"], a["name"], "Authentication", "SSH/password" if a["linux"] else "NTLM",
            "Success", "Low", _ssh_raw(a["name"], u["username"], src, "Success", 40000)
            if a["linux"] else _win_raw(4624, u["username"], a["name"], src, "Success"))

    # ---- THE incident: SSH brute force from one external IP against one account ----
    attacker_ip = f"203.0.113.{rng.randint(20, 240)}"
    target_host = rng.choice(linux_assets)
    target_user = rng.choice([u["username"] for u in users if u["type"] != "Service Account"])
    fail_count = rng.randint(42, 88)
    success = rng.random() < 0.5
    inc_day = rng.randint(1, 2)
    inc_start = window_start + dt.timedelta(days=inc_day, hours=rng.randint(1, 4),
                                            minutes=rng.randint(0, 59), seconds=rng.randint(0, 59))
    gap = rng.randint(3, 7)  # seconds between attempts
    # perimeter firewall first sees the connections
    for k in range(fail_count):
        t = inc_start + dt.timedelta(seconds=gap * k)
        add(t, "sshd", attacker_ip, target_host["ip"], target_user, target_host["name"],
            "Authentication", "SSH/password", "Failure", "High",
            _ssh_raw(target_host["name"], target_user, attacker_ip, "Failure", rng.randint(40000, 60000)))
    last_fail_t = inc_start + dt.timedelta(seconds=gap * (fail_count - 1))
    if success:
        add(last_fail_t + dt.timedelta(seconds=gap), "sshd", attacker_ip, target_host["ip"],
            target_user, target_host["name"], "Authentication", "SSH/password", "Success", "Critical",
            _ssh_raw(target_host["name"], target_user, attacker_ip, "Success", rng.randint(40000, 60000)))
    # a handful of firewall allows for the attacker's SSH port (so the IP shows in firewall log too)
    for k in range(0, fail_count, max(1, fail_count // 8)):
        t = inc_start + dt.timedelta(seconds=gap * k)
        add(t, "fw-allow", attacker_ip, target_host["ip"], "-", "YOJO-FW-01", "Firewall", "-",
            "Allowed", "Low", f"FIREWALL ALLOW proto=TCP src={attacker_ip} dst={target_host['ip']} dport=22 action=accept")

    events.sort(key=lambda e: e["_t"])

    # ---- alerts (primary incident buried among routine noise) ----
    def mk_alert(aid, title, sev, t, source, asset, status, analyst, detail):
        return {"id": aid, "title": title, "severity": sev, "ts": _fmt(t), "source": source,
                "asset": asset, "status": status, "analyst": analyst, "detail": detail}

    alerts = [
        mk_alert("ALRT-4471", "Multiple failed authentication attempts on Linux host", "High", inc_start,
                 "SIEM Correlation", target_host["name"], "Open", "Unassigned",
                 "A high volume of failed SSH authentication events was observed against a single host within a short interval. Review authentication activity for the affected asset to determine the source and outcome."),
        mk_alert("ALRT-4468", "Firewall: repeated inbound connections to SSH", "Medium",
                 inc_start - dt.timedelta(minutes=2), "Perimeter Firewall", target_host["name"], "Open", "Unassigned",
                 "Repeated inbound TCP/22 connections were accepted from a single external source address."),
        mk_alert("ALRT-4455", "Account lockout threshold warning", "Medium",
                 window_start + dt.timedelta(days=0, hours=11), "Windows Security", "YOJO-FS-01", "Closed", ANALYST_NAME,
                 "A user account approached the configured lockout threshold after mistyped passwords. Confirmed benign by the user."),
        mk_alert("ALRT-4450", "Endpoint health warning: high memory", "Low",
                 window_start + dt.timedelta(days=0, hours=14), "EDR", "YOJO-APP-01", "Closed", ANALYST_NAME,
                 "Sustained high memory utilisation reported by the endpoint agent. Resolved after service restart."),
        mk_alert("ALRT-4442", "Unusual login time for standard user", "Low",
                 window_start + dt.timedelta(days=1, hours=2), "UEBA", "YOJO-WEB-01", "Closed", ANALYST_NAME,
                 "A standard user authenticated outside typical working hours. Confirmed expected on-call activity."),
        mk_alert("ALRT-4431", "Firewall connection denied (policy)", "Info",
                 window_start + dt.timedelta(days=1, hours=9), "Perimeter Firewall", "YOJO-FW-01", "Closed", ANALYST_NAME,
                 "Routine policy drop of disallowed outbound traffic. No action required."),
        mk_alert("ALRT-4420", "System resource warning: disk usage", "Low",
                 window_start + dt.timedelta(days=2, hours=6), "Monitoring", "YOJO-BKP-01", "In Progress", ANALYST_NAME,
                 "Backup server disk utilisation above warning threshold."),
    ]

    # last_auth per user (from events) for the directory
    for u in users:
        times = [e["ts"] for e in events if e["user"] == u["username"] and e["result"] == "Success"]
        u["last_auth"] = times[-1] if times else "—"

    # ---- investigation questions + server-side expected answers ----
    questions = [
        {"key": "src_ip", "label": "What is the source IP address responsible for the brute force attack?",
         "type": "text", "placeholder": "e.g. 198.51.100.23"},
        {"key": "user", "label": "Which user account was targeted?", "type": "text", "placeholder": "e.g. first.last"},
        {"key": "host", "label": "Which server was affected?", "type": "text", "placeholder": "e.g. YOJO-APP-01"},
        {"key": "count", "label": "How many failed authentication attempts were associated with the attack?",
         "type": "number", "placeholder": "a whole number"},
        {"key": "start", "label": "When did the attack begin? (first failed attempt)",
         "type": "text", "placeholder": "YYYY-MM-DD HH:MM:SS"},
        {"key": "success", "label": "Did the attacker successfully authenticate?", "type": "yesno"},
        {"key": "containment", "label": "Which containment action is most appropriate?", "type": "choice",
         "options": [
             ("a", "Block the attacker's source IP at the perimeter firewall, disable or reset the targeted account, and review logs for any successful access."),
             ("b", "Ignore the alert; a high number of failed logins is normal background noise."),
             ("c", "Immediately shut down every server in the organisation until further notice."),
             ("d", "Reply to the source address warning the operator to stop."),
         ]}]

    answers = {
        "src_ip": attacker_ip,
        "user": target_user,
        "host": target_host["name"],
        "count": fail_count,
        "start": _fmt(inc_start),
        "success": "yes" if success else "no",
        "containment": "a",
    }

    incident = {
        "attacker_ip": attacker_ip, "target_user": target_user, "target_host": target_host["name"],
        "target_host_ip": target_host["ip"], "fail_count": fail_count, "start": _fmt(inc_start),
        "last_fail": _fmt(last_fail_t), "success": success,
        "severity": "Critical" if success else "High",
    }

    for e in events:  # drop the internal datetime before exposing
        e.pop("_t", None)

    return {
        "app_name": APP, "events": events, "alerts": alerts, "assets": assets, "users": users,
        "questions": questions, "answers": answers, "incident": incident,
        "evidence": _evidence(events),
    }


ANALYST_NAME = "Priya Nair"


# ---------------------------------------------------------------- evidence files (match the dashboard) ---
def _evidence(events):
    auth = [e for e in events if e["category"] == "Authentication"]
    fw = [e for e in events if e["category"] == "Firewall"]
    win = [e for e in auth if isinstance(e["event_id"], int)]

    # authentication.log — syslog-style lines for SSH + a note line for Windows auth
    alog = []
    for e in auth:
        host = e["host"]
        mon = e["ts"]
        if e["event_id"] == "sshd":
            alog.append(f"{mon} {host} {e['raw']}")
        else:
            alog.append(f"{mon} {host} security[win]: {e['raw']}")
    authentication_log = "\n".join(alog) + "\n"

    firewall_log = "\n".join(f"{e['ts']} YOJO-FW-01 {e['raw']}" for e in fw) + "\n"

    sio = io.StringIO()
    w = csv.writer(sio)
    w.writerow(["TimeCreated", "EventID", "Account", "Workstation", "SourceAddress", "LogonResult"])
    for e in win:
        w.writerow([e["ts"], e["event_id"], e["user"], e["host"], e["src_ip"], e["result"]])
    windows_events_csv = sio.getvalue()

    sec = [{k: e[k] for k in ("ts", "event_id", "src_ip", "dst_ip", "user", "host",
                              "category", "auth_method", "result", "severity", "raw")} for e in events]
    security_events_json = json.dumps(sec, indent=2)

    return {
        "authentication.log": authentication_log,
        "firewall.log": firewall_log,
        "windows-events.csv": windows_events_csv,
        "security-events.json": security_events_json,
    }
