import os, re, json, tempfile, threading, collections
os.environ["MISSION_DB"] = os.path.join(tempfile.mkdtemp(), "t44.db")
os.environ["MISSION_API_SECRET"] = "test-secret"
import pytest
from fastapi.testclient import TestClient
import labutil, main, docker_lab, db

client = TestClient(main.app)
P = "/api/m44"
FLAG_RE = re.compile(r"^YOJO_SOC_BRUTEFORCE_\d{6}$")
FLAGS = {}


def login(e):
    return {"Authorization": "Bearer " + client.post(f"{P}/auth", json={"email": e}).json()["token"]}


@pytest.fixture
def fake_docker(monkeypatch):
    live = set()
    def start(sid, eh, m="x", code="", env=None, host=""):
        live.add(sid); FLAGS[sid] = code
        return (f"c-{sid}", f"n-{sid}", host)
    monkeypatch.setattr(docker_lab, "start", start)
    monkeypatch.setattr(docker_lab, "stop", lambda sid: live.discard(sid))
    monkeypatch.setattr(docker_lab, "is_running", lambda sid: sid in live)
    return live


def start(h):
    return client.post(f"{P}/session/start", headers=h).json()


def submit(h, sid, f):
    return client.post(f"{P}/submit", headers=h, json={"session_id": sid, "answer": f})


def test_reward_is_100_and_flag_format(fake_docker):
    assert db.MAX_XP["SOC-01"] == 100
    s = start(login("a44@x.io"))
    assert s["host"].startswith("soc-01-") and FLAG_RE.match(FLAGS[s["session_id"]])


def test_correct_flag_awards_100_once(fake_docker):
    h = login("ok44@x.io"); s = start(h); sid, flag = s["session_id"], FLAGS[s["session_id"]]
    r = submit(h, sid, f"  {flag}\n").json()
    assert r["accepted"] and r["awarded"] == 100 and r["progress"]["xp"] == 100
    assert submit(h, sid, flag).json()["awarded"] == 0
    assert client.get(f"{P}/progress", headers=login("ok44@x.io")).json()["completed"]


@pytest.mark.parametrize("mut", [lambda f: f.upper() if f.islower() else f.lower(), lambda f: f[:-1], lambda f: f + "0", lambda f: "YOJO_SOC_BRUTEFORCE_000000", lambda f: "nope"])
def test_wrong_flags_nothing(fake_docker, mut):
    h = login(f"w44{id(mut)}@x.io"); s = start(h)
    if mut(FLAGS[s["session_id"]]) == FLAGS[s["session_id"]]:
        pytest.skip("mutation noop")
    r = submit(h, s["session_id"], mut(FLAGS[s["session_id"]])).json()
    assert not r["accepted"] and r["awarded"] == 0 and r["progress"]["xp"] == 0


def test_concurrent_once(fake_docker):
    h = login("c44@x.io"); s = start(h); flag = FLAGS[s["session_id"]]
    out = []
    ts = [threading.Thread(target=lambda: out.append(submit(h, s["session_id"], flag).json()["awarded"])) for _ in range(8)]
    [t.start() for t in ts]; [t.join() for t in ts]
    assert sum(out) == 100


def test_isolation_and_no_leak(fake_docker):
    a, b = login("ia44@x.io"), login("ib44@x.io")
    sa, sb = start(a), start(b)
    assert submit(b, sb["session_id"], FLAGS[sa["session_id"]]).json()["accepted"] is False
    assert submit(b, sa["session_id"], FLAGS[sa["session_id"]]).status_code == 404
    assert client.post(f"{P}/submit", json={"session_id": sa["session_id"], "answer": "x"}).status_code == 401
    flag = FLAGS[sa["session_id"]]
    body = str(sa) + client.get(f"{P}/mission", headers=a).text + client.get(f"{P}/progress", headers=a).text
    assert flag not in body and flag.split("_")[-1] not in body


def test_docker_down(monkeypatch):
    monkeypatch.setattr(docker_lab, "start", lambda *a, **k: (_ for _ in ()).throw(docker_lab.DockerUnavailable()))
    assert client.post(f"{P}/session/start", headers=login("d44@x.io")).status_code == 503


@pytest.mark.docker
def test_real_lab_investigation_and_flag():
    sid = "abcdef044400"
    flag = main.make_flag("YOJO_SOC_BRUTEFORCE_")
    h = labutil.host(sid, "soc-01")
    try:
        name, net, _ = docker_lab.start(sid, "t", "SOC-01", flag, None, host=h)
    except docker_lab.DockerUnavailable:
        pytest.skip("docker not available")
    try:
        import docker
        hc = docker.from_env().containers.get(name).attrs["HostConfig"]
        assert not hc["Privileged"] and hc["ReadonlyRootfs"] and not hc["PortBindings"]

        # dashboard is reachable; flag is NOT present before the investigation is solved
        st, overview, _ = labutil.req(h, "/overview", "GET")
        assert st == 200 and flag not in overview
        assert labutil.req(h, "/investigation", "GET")[1].find("YOJO_SOC_BRUTEFORCE") == -1
        assert labutil.req(h, "/report.json", "GET")[0] == 403          # gated until solved

        # analyse the evidence exactly as a student would: the brute force is the single
        # external source with by far the most failed authentications
        _, raw, _ = labutil.req(h, "/evidence?file=security-events.json", "GET")
        events = json.loads(raw)
        auth = [e for e in events if e["category"] == "Authentication"]
        fails = collections.Counter(e["src_ip"] for e in auth if e["result"] == "Failure")
        attacker_ip, count = fails.most_common(1)[0]
        inc = [e for e in auth if e["src_ip"] == attacker_ip and e["result"] == "Failure"]
        target_user = inc[0]["user"]; target_host = inc[0]["host"]
        start_ts = min(e["ts"] for e in inc)
        succeeded = any(e["src_ip"] == attacker_ip and e["result"] == "Success" for e in auth)

        # submit findings to the server-side validator
        from urllib.parse import urlencode
        body = urlencode({"src_ip": attacker_ip, "user": target_user, "host": target_host,
                          "count": str(count), "start": start_ts,
                          "success": "yes" if succeeded else "no", "containment": "a"})
        stp, page, _ = labutil.req(h, "/investigation", "POST", body)
        assert stp == 200 and flag in page, "flag should be revealed after a fully correct investigation"
        assert labutil.req(h, "/report.json", "GET")[0] == 200  # report now downloadable
    finally:
        docker_lab.stop(sid)


@pytest.mark.docker
def test_real_lab_wrong_answers_hide_flag():
    sid = "abcdef044401"
    flag = main.make_flag("YOJO_SOC_BRUTEFORCE_")
    h = labutil.host(sid, "soc-01")
    try:
        docker_lab.start(sid, "t", "SOC-01", flag, None, host=h)
    except docker_lab.DockerUnavailable:
        pytest.skip("docker not available")
    try:
        from urllib.parse import urlencode
        body = urlencode({"src_ip": "10.20.0.99", "user": "wrong.user", "host": "YOJO-XX-99",
                          "count": "999", "start": "2026-01-01 00:00:00", "success": "no", "containment": "b"})
        _, page, _ = labutil.req(h, "/investigation", "POST", body)
        assert flag not in page and "YOJO_SOC_BRUTEFORCE" not in page
        assert labutil.req(h, "/report.json", "GET")[0] == 403
    finally:
        docker_lab.stop(sid)
