import importlib.util, json, os, re, tempfile, threading, urllib.request, urllib.error, urllib.parse
os.environ["MISSION_DB"] = os.path.join(tempfile.mkdtemp(), "t10.db")
os.environ["MISSION_API_SECRET"] = "test-secret"
import pytest
from fastapi.testclient import TestClient
import labutil, main, docker_lab

client = TestClient(main.app)
P = "/api/m10"
FLAG_RE = re.compile(r"^YOJO_reflected_xss_\d{6}$")
FLAGS, ENVS = {}, {}
HINTS = {"script": "<script>alert('XSS')</script>", "img": "<img src=x onerror=alert('XSS')>",
         "svg": "<svg/onload=alert('XSS')>", "div": '<div onpointerover="alert(45)">MOVE HERE</div>'}
# must stay identical to the hints shown in academy-mission1.js
JS = open(os.path.join(os.path.dirname(__file__), "..", "..", "academy-mission1.js"), encoding="utf-8").read()


def load_lab(**env):
    """Import lab10/server.py fresh with the given environment (vector, flag)."""
    for k, v in env.items():
        os.environ[k] = v
    try:
        spec = importlib.util.spec_from_file_location("lab10_server", os.path.join(os.path.dirname(__file__), "..", "lab10", "server.py"))
        mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
        return mod
    finally:
        for k in env:
            os.environ.pop(k, None)


# ---------------- lab filter: exactly one hint passes per vector ----------------
@pytest.mark.parametrize("vector", sorted(HINTS))
def test_only_the_session_vector_executes(vector):
    lab = load_lab(XSS_VECTOR=vector)
    for name, payload in HINTS.items():
        assert lab.classify(payload, vector) == ("exec" if name == vector else "blocked"), (vector, name)


@pytest.mark.parametrize("vector", sorted(HINTS))
def test_other_vectors_and_tricks_blocked(vector):
    lab = load_lab(XSS_VECTOR=vector)
    for p in ("<body onload=alert(1)>", "<iframe src=javascript:alert(1)>", "<details open ontoggle=alert(1)>",
              "<a href=javascript:alert(1)>x</a>", "<svg><script>alert(1)</script></svg>", "<IMG SRC=x ONCLICK=alert(1)>",
              "<img src=x oneonerrorrror=alert(1)>", "<div onclick=alert(1)>x</div>", "<object data=javascript:alert(1)>"):
        assert lab.classify(p, vector) == "blocked", (vector, p)


def test_harmless_search_is_reflected_not_exec():
    lab = load_lab(XSS_VECTOR="img")
    assert lab.classify("mug", "img") == "reflected"
    assert lab.classify("<img src=x>", "img") == "reflected"  # tag allowed but nothing runs
    assert lab.classify("<IMG SRC=x OnError=alert(1)>", "img") == "exec"  # case-insensitive like the browser


def test_random_vector_when_unset():
    seen = {load_lab().VECTOR for _ in range(40)}
    assert seen <= set(HINTS) and len(seen) > 1


def test_hints_match_academy_page():
    for p in HINTS.values():
        assert json.dumps(p)[1:-1].replace('\\"', '"') in JS or p in JS, p


# ---------------- lab over real HTTP (in-process, no Docker) ----------------
@pytest.fixture
def lab_http():
    lab = load_lab(XSS_VECTOR="svg", LAB_CODE="YOJO_reflected_xss_123456", ACADEMY_URL="http://localhost:8000/academy.html#/academy/mission/xss")
    srv = lab.ThreadingHTTPServer(("127.0.0.1", 0), lab.H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield lab, f"http://127.0.0.1:{srv.server_address[1]}"
    srv.shutdown()


def get(url):
    return urllib.request.urlopen(url, timeout=5).read().decode()


def solve(base, nonce):
    req = urllib.request.Request(base + "/solve", data=json.dumps({"nonce": nonce}).encode(), headers={"Content-Type": "application/json"})
    try:
        return json.loads(urllib.request.urlopen(req, timeout=5).read())
    except urllib.error.HTTPError as e:
        return {"status": e.code}


def nonce_of(page):
    return re.search(r'name="lab-nonce" content="([0-9a-f]{32})"', page).group(1)


def test_working_payload_reflected_raw_and_unlocks_flag(lab_http):
    lab, base = lab_http
    page = get(base + "/search?q=" + urllib.parse.quote(HINTS["svg"]))
    assert "Showing results for: " + HINTS["svg"] in page  # raw, the deliberate bug
    assert page.index("window[k]=function") < page.index(HINTS["svg"])  # hook is in place before the payload
    assert solve(base, nonce_of(page)) == {"flag": "YOJO_reflected_xss_123456"}


def test_blocked_and_harmless_pages_never_unlock(lab_http):
    lab, base = lab_http
    blocked = get(base + "/search?q=" + urllib.parse.quote(HINTS["img"]))
    assert "Blocked by YOJO Shield" in blocked and HINTS["img"] not in blocked  # shown encoded only
    harmless = get(base + "/search?q=mug")
    for page in (blocked, harmless):
        assert solve(base, nonce_of(page)) == {"status": 403}
    assert solve(base, "0" * 32) == {"status": 403} and solve(base, "") == {"status": 403}


def test_flag_never_in_pages(lab_http):
    lab, base = lab_http
    for path in ("/", "/search?q=mug", "/search?q=" + urllib.parse.quote(HINTS["svg"])):
        assert "YOJO_reflected_xss_123456" not in get(base + path)


def test_search_box_value_is_encoded(lab_http):
    lab, base = lab_http
    page = get(base + "/search?q=" + urllib.parse.quote('"><b>x'))
    assert 'value="&quot;&gt;&lt;b&gt;x"' in page or 'value=""><b>x' not in page  # the redesigned search box is not pre-filled


# ---------------- mission API ----------------
def login(e):
    return {"Authorization": "Bearer " + client.post(f"{P}/auth", json={"email": e}).json()["token"]}


@pytest.fixture
def fake_docker(monkeypatch):
    live = set()
    def start(sid, eh, m="x", code="", env=None, host=""):
        live.add(sid); FLAGS[sid] = code; ENVS[sid] = env
        return (f"c-{sid}", f"n-{sid}", host)
    monkeypatch.setattr(docker_lab, "start", start)
    monkeypatch.setattr(docker_lab, "stop", lambda sid: live.discard(sid))
    monkeypatch.setattr(docker_lab, "is_running", lambda sid: sid in live)
    return live


def start(h):
    return client.post(f"{P}/session/start", headers=h).json()


def submit(h, sid, f):
    return client.post(f"{P}/submit", headers=h, json={"session_id": sid, "answer": f})


def test_flag_format_host_and_env(fake_docker):
    s = start(login("a10@x.io"))
    assert s["host"].startswith("xss-01-") and FLAG_RE.match(FLAGS[s["session_id"]])
    assert ENVS[s["session_id"]]["ACADEMY_URL"].endswith("#/academy/mission/xss")


def test_correct_flag_awards_50_once(fake_docker):
    h = login("ok10@x.io")
    s = start(h); sid, flag = s["session_id"], FLAGS[s["session_id"]]
    r = submit(h, sid, f" {flag}\n").json()
    assert r["accepted"] and r["awarded"] == 50 and r["progress"]["xp"] == 50
    assert submit(h, sid, flag).json()["awarded"] == 0
    assert client.get(f"{P}/progress", headers=h).json()["completed"]


@pytest.mark.parametrize("mut", [lambda f: f.upper(), lambda f: f[:-1], lambda f: f + "1", lambda f: "YOJO_reflected_xss_000000", lambda f: "<script>alert(1)</script>"])
def test_wrong_flag_nothing(fake_docker, mut):
    h = login(f"w10{id(mut)}@x.io")
    s = start(h)
    r = submit(h, s["session_id"], mut(FLAGS[s["session_id"]])).json()
    assert not r["accepted"] and r["awarded"] == 0


def test_isolation_and_no_leak(fake_docker):
    a, b = login("ia10@x.io"), login("ib10@x.io")
    sa, sb = start(a), start(b)
    assert submit(b, sb["session_id"], FLAGS[sa["session_id"]]).json()["accepted"] is False
    assert submit(b, sa["session_id"], FLAGS[sa["session_id"]]).status_code == 404
    body = str(sa) + client.get(f"{P}/mission", headers=a).text
    assert FLAGS[sa["session_id"]] not in body


def test_docker_down(monkeypatch):
    monkeypatch.setattr(docker_lab, "start", lambda *a, **k: (_ for _ in ()).throw(docker_lab.DockerUnavailable()))
    assert client.post(f"{P}/session/start", headers=login("d10@x.io")).status_code == 503


@pytest.mark.docker
def test_real_lab_container():
    sid = "abcdef109999"
    flag = main.make_flag("YOJO_reflected_xss_")
    h = labutil.host(sid, "xss-01")
    try:
        name, net, _ = docker_lab.start(sid, "t", "XSS-01", flag, {"XSS_VECTOR": "img", "ACADEMY_URL": "http://localhost:8000/academy.html#/academy/mission/xss"}, host=h)
    except docker_lab.DockerUnavailable:
        pytest.skip("docker not available")
    try:
        import docker
        hc = docker.from_env().containers.get(name).attrs["HostConfig"]
        assert not hc["Privileged"] and hc["ReadonlyRootfs"] and not hc["PortBindings"]
        ok = labutil.get(h, "/search?q=" + urllib.parse.quote(HINTS["img"])).read().decode()
        assert "Showing results for: " + HINTS["img"] in ok and flag not in ok
        assert "Blocked by YOJO Shield" in labutil.get(h, "/search?q=" + urllib.parse.quote(HINTS["script"])).read().decode()
        req = urllib.request.Request(f"http://127.0.0.1:{docker_lab.proxy_port()}/solve", data=json.dumps({"nonce": nonce_of(ok)}).encode(),
                                     headers={"Host": h, "Content-Type": "application/json"})
        assert json.loads(urllib.request.urlopen(req, timeout=8).read()) == {"flag": flag}
    finally:
        docker_lab.stop(sid)
