import os, re, tempfile, threading, urllib.request, urllib.error
os.environ["MISSION_DB"] = os.path.join(tempfile.mkdtemp(), "t13.db")
os.environ["MISSION_API_SECRET"] = "test-secret"
import pytest
from fastapi.testclient import TestClient
import labutil, main, docker_lab, db

client = TestClient(main.app)
P = "/api/m20"
FLAG_RE = re.compile(r"^YOJO_ACCESS_IDOR_\d{6}$")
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
    assert db.MAX_XP["AC-03"] == 50
    s = start(login("a13@x.io"))
    assert s["host"].startswith("ac-03-") and FLAG_RE.match(FLAGS[s["session_id"]])


def test_correct_flag_awards_100_once(fake_docker):
    h = login("ok13@x.io"); s = start(h); sid, flag = s["session_id"], FLAGS[s["session_id"]]
    r = submit(h, sid, f"  {flag}\n").json()
    assert r["accepted"] and r["awarded"] == 50 and r["progress"]["xp"] == 50
    assert submit(h, sid, flag).json()["awarded"] == 0
    assert client.get(f"{P}/progress", headers=login("ok13@x.io")).json()["completed"]


@pytest.mark.parametrize("mut", [lambda f: f.upper() if f.islower() else f.lower(), lambda f: f[:-1], lambda f: f + "0", lambda f: "YOJO_ACCESS_IDOR_000000", lambda f: "nope"])
def test_wrong_flags_nothing(fake_docker, mut):
    h = login(f"w13{id(mut)}@x.io"); s = start(h)
    if mut(FLAGS[s["session_id"]]) == FLAGS[s["session_id"]]:
        pytest.skip("mutation noop")
    r = submit(h, s["session_id"], mut(FLAGS[s["session_id"]])).json()
    assert not r["accepted"] and r["awarded"] == 0 and r["progress"]["xp"] == 0


def test_concurrent_once(fake_docker):
    h = login("c13@x.io"); s = start(h); flag = FLAGS[s["session_id"]]
    out = []
    ts = [threading.Thread(target=lambda: out.append(submit(h, s["session_id"], flag).json()["awarded"])) for _ in range(8)]
    [t.start() for t in ts]; [t.join() for t in ts]
    assert sum(out) == 50


def test_isolation_and_no_leak(fake_docker):
    a, b = login("ia13@x.io"), login("ib13@x.io")
    sa, sb = start(a), start(b)
    assert submit(b, sb["session_id"], FLAGS[sa["session_id"]]).json()["accepted"] is False
    assert submit(b, sa["session_id"], FLAGS[sa["session_id"]]).status_code == 404
    assert client.post(f"{P}/submit", json={"session_id": sa["session_id"], "answer": "x"}).status_code == 401
    flag = FLAGS[sa["session_id"]]
    body = str(sa) + client.get(f"{P}/mission", headers=a).text + client.get(f"{P}/progress", headers=a).text
    assert flag not in body and flag.split("_")[-1] not in body


def test_docker_down(monkeypatch):
    monkeypatch.setattr(docker_lab, "start", lambda *a, **k: (_ for _ in ()).throw(docker_lab.DockerUnavailable()))
    assert client.post(f"{P}/session/start", headers=login("d13@x.io")).status_code == 503


@pytest.mark.docker
def test_real_lab_traversal_and_sandbox():
    sid = "abcdef011820"
    flag = main.make_flag("YOJO_ACCESS_IDOR_")
    h = labutil.host(sid, "ac-03")
    try:
        name, net, _ = docker_lab.start(sid, "t", "AC-03", flag, None, host=h)
    except docker_lab.DockerUnavailable:
        pytest.skip("docker not available")
    try:
        import docker
        hc = docker.from_env().containers.get(name).attrs["HostConfig"]
        assert not hc["Privileged"] and hc["ReadonlyRootfs"] and not hc["PortBindings"]
        # not auto-logged-in: the portal redirects an unauthenticated visitor to the login page
        st0, _, _ = labutil.req(h, "/dashboard", "GET")
        assert st0 == 302
        # sign in as Alex Morgan (Customer 1)
        st, _, ck = labutil.req(h, "/login", "POST", "email=alex.morgan@example.test&password=Alex@123")
        assert ck and ck.startswith("session=")
        # My Invoices lists ONLY Alex's own invoices (ownership enforced on the listing)
        _, mylist, _ = labutil.req(h, "/invoices", "GET", None, ck)
        assert "INV-1001" in mylist and "INV-1002" not in mylist
        # your own invoice details: no flag
        _, mine, _ = labutil.req(h, "/invoice?id=1001", "GET", None, ck)
        assert "Alex Morgan" in mine and flag not in mine
        # IDOR: the invoice-details endpoint has no ownership check, so changing the id
        # to another customer's invoice reveals their confidential invoice AND the flag
        _, idor, _ = labutil.req(h, "/invoice?id=1002", "GET", None, ck)
        assert "James Wilson" in idor and f"FLAG: {flag}" in idor
        # non-existent ids 404 (no flag leak)
        st404, body404, _ = labutil.req(h, "/invoice?id=1099", "GET", None, ck)
        assert st404 == 404 and flag not in body404
        # without logging in, the invoice endpoint is not accessible (redirect to login, no flag)
        st_nl, nologin, _ = labutil.req(h, "/invoice?id=1002", "GET")
        assert st_nl == 302 and flag not in nologin
    finally:
        docker_lab.stop(sid)
