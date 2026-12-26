import os, re, tempfile, threading, urllib.request, urllib.error, urllib.parse
os.environ["MISSION_DB"] = os.path.join(tempfile.mkdtemp(), "t13.db")
os.environ["MISSION_API_SECRET"] = "test-secret"
import pytest
from fastapi.testclient import TestClient
import labutil, main, docker_lab, db

client = TestClient(main.app)
P = "/api/m15"
FLAG_RE = re.compile(r"^YOJO_PATH_TRAVERSAL_NON_RECURSIVE_\d{6}$")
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
    assert db.MAX_XP["PATH-03"] == 100
    s = start(login("a13@x.io"))
    assert s["host"].startswith("path-03-") and FLAG_RE.match(FLAGS[s["session_id"]])


def test_correct_flag_awards_100_once(fake_docker):
    h = login("ok13@x.io"); s = start(h); sid, flag = s["session_id"], FLAGS[s["session_id"]]
    r = submit(h, sid, f"  {flag}\n").json()
    assert r["accepted"] and r["awarded"] == 100 and r["progress"]["xp"] == 100
    assert submit(h, sid, flag).json()["awarded"] == 0
    assert client.get(f"{P}/progress", headers=login("ok13@x.io")).json()["completed"]


@pytest.mark.parametrize("mut", [lambda f: f.upper() if f.islower() else f.lower(), lambda f: f[:-1], lambda f: f + "0", lambda f: "YOJO_PATH_TRAVERSAL_NON_RECURSIVE_000000", lambda f: "nope"])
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
    assert sum(out) == 100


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
    sid = "abcdef011515"
    flag = main.make_flag("YOJO_PATH_TRAVERSAL_NON_RECURSIVE_")
    h = labutil.host(sid, "path-03")
    try:
        name, net, _ = docker_lab.start(sid, "t", "PATH-03", flag, None, host=h)
    except docker_lab.DockerUnavailable:
        pytest.skip("docker not available")
    try:
        import docker
        hc = docker.from_env().containers.get(name).attrs["HostConfig"]
        assert not hc["Privileged"] and hc["ReadonlyRootfs"] and not hc["PortBindings"]
        home = labutil.get(h, "/").read().decode()
        assert "YOJO Store" in home and home.count("filename=") >= 6 and "FLAG" not in home and "traversal" not in home.lower()
        # normal image
        assert labutil.get(h, "/image?filename=jacket.jpg").headers.get("Content-Type", "").startswith("image/")
        import urllib.error
        # plain ../ traversal is stripped -> file not found (404)
        with pytest.raises(urllib.error.HTTPError) as e1:
            labutil.get(h, "/image?filename=../../../etc/passwd")
        assert e1.value.code == 404
        # absolute paths are blocked (403)
        with pytest.raises(urllib.error.HTTPError) as e2:
            labutil.get(h, "/image?filename=/etc/passwd")
        assert e2.value.code == 403
        # NESTED payload survives the single cleaning pass -> flag
        body = labutil.get(h, "/image?filename=" + urllib.parse.quote("....//....//....//etc/passwd", safe="")).read().decode()
        assert "root:x:0:0:" in body and f"FLAG: {flag}" in body
    finally:
        docker_lab.stop(sid)
