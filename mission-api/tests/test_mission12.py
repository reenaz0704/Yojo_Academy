import importlib.util, json, os, re, tempfile, threading, urllib.request, urllib.error, urllib.parse
os.environ["MISSION_DB"] = os.path.join(tempfile.mkdtemp(), "t12.db")
os.environ["MISSION_API_SECRET"] = "test-secret"
import pytest
from fastapi.testclient import TestClient
import labutil, main, docker_lab

client = TestClient(main.app)
P = "/api/m12"
FLAG_RE = re.compile(r"^YOJO_stored_xss_\d{6}$")
FLAGS, ENVS = {}, {}
HINTS = {"script": "<script>alert('XSS')</script>", "img": "<img src=x onerror=alert('XSS')>",
         "svg": "<svg/onload=alert('XSS')>", "div": '<div onpointerover="alert(45)">MOVE HERE</div>'}


def load_lab(**env):
    for k, v in env.items():
        os.environ[k] = v
    try:
        spec = importlib.util.spec_from_file_location("lab12_server", os.path.join(os.path.dirname(__file__), "..", "lab12", "server.py"))
        mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
        return mod
    finally:
        for k in env:
            os.environ.pop(k, None)


# ---------------- filter rules ----------------
@pytest.mark.parametrize("vector", sorted(HINTS))
def test_only_the_session_vector_is_saved_and_runs(vector):
    lab = load_lab()
    for name, payload in HINTS.items():
        assert lab.classify(payload, vector) == ("exec" if name == vector else "blocked"), (vector, name)


@pytest.mark.parametrize("vector", sorted(HINTS))
def test_bypass_tricks_blocked(vector):
    lab = load_lab()
    for p in ("<body onload=alert(1)>", "<iframe src=javascript:alert(1)>", "<details open ontoggle=alert(1)>",
              "<a href=javascript:alert(1)>x</a>", "<svg><script>alert(1)</script></svg>", "<IMG SRC=x ONCLICK=alert(1)>",
              "<img src=x oneonerrorrror=alert(1)>", "<div onclick=alert(1)>x</div>", "<object data=javascript:alert(1)>"):
        assert lab.classify(p, vector) == "blocked", (vector, p)


def test_random_vector():
    seen = {load_lab().VECTOR for _ in range(40)}
    assert seen <= set(HINTS) and len(seen) > 1


def test_academy_page_uses_shared_hints():
    js = open(os.path.join(os.path.dirname(__file__), "..", "..", "academy-mission1.js"), encoding="utf-8").read()
    assert "window.M12" in js and "XSS_HINTS.map" in js.split("window.M12")[1]


# ---------------- lab over real HTTP (in-process, no Docker) ----------------
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


@pytest.fixture
def lab_http():
    lab = load_lab(XSS_VECTOR="img", LAB_CODE="YOJO_stored_xss_123456", ACADEMY_URL="http://localhost:8000/academy.html#/academy/mission/storedxss")
    srv = lab.ThreadingHTTPServer(("127.0.0.1", 0), lab.H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield lab, f"http://127.0.0.1:{srv.server_address[1]}"
    srv.shutdown()


def get(url):
    return urllib.request.urlopen(url, timeout=5).read().decode()


def post(url, data):
    """POST a form without following the redirect. Returns (status, body)."""
    req = urllib.request.Request(url, data=urllib.parse.urlencode(data).encode(), headers={"Content-Type": "application/x-www-form-urlencoded"})
    try:
        r = urllib.request.build_opener(NoRedirect).open(req, timeout=5)
        return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def solve(base, nonce):
    req = urllib.request.Request(base + "/solve", data=json.dumps({"nonce": nonce}).encode(), headers={"Content-Type": "application/json"})
    try:
        return json.loads(urllib.request.urlopen(req, timeout=5).read())
    except urllib.error.HTTPError as e:
        return {"status": e.code}


def nonce_of(page):
    return re.search(r'var n="([0-9a-f]{32})"', page).group(1)


def test_saved_payload_is_printed_raw_on_every_load_and_unlocks_flag(lab_http):
    lab, base = lab_http
    assert solve(base, nonce_of(get(base + "/product"))) == {"status": 403}  # nothing stored yet
    status, _ = post(base + "/review", {"name": "Abhi", "stars": "5", "text": HINTS["img"]})
    assert status == 303
    for _ in range(2):  # stored: it is there on every visit, not only right after posting
        page = get(base + "/product")
        assert HINTS["img"] in page
        assert page.index("window[k]=function") < page.index(HINTS["img"])  # hook before the stored review
        assert solve(base, nonce_of(page)) == {"flag": "YOJO_stored_xss_123456"}


def test_blocked_review_is_not_saved(lab_http):
    lab, base = lab_http
    status, page = post(base + "/review", {"name": "x", "stars": "5", "text": HINTS["svg"]})
    assert status == 200 and "Blocked by YOJO Shield" in page and HINTS["svg"] not in page
    later = get(base + "/product")
    assert HINTS["svg"] not in later and solve(base, nonce_of(later)) == {"status": 403}


def test_harmless_review_saved_but_no_flag(lab_http):
    lab, base = lab_http
    post(base + "/review", {"name": "Abhi", "stars": "4", "text": "Nice headphones"})
    post(base + "/review", {"name": "Abhi", "stars": "4", "text": "<img src=x>"})  # allowed tag, but nothing runs
    page = get(base + "/product")
    assert "Nice headphones" in page and "<img src=x>" in page and solve(base, nonce_of(page)) == {"status": 403}


def test_reset_removes_my_reviews_only(lab_http):
    lab, base = lab_http
    post(base + "/review", {"name": "Abhi", "stars": "5", "text": HINTS["img"]})
    assert post(base + "/reset", {})[0] == 303
    page = get(base + "/product")
    assert HINTS["img"] not in page and "Priya" in page and solve(base, nonce_of(page)) == {"status": 403}


def test_name_is_encoded_and_flag_never_in_pages(lab_http):
    lab, base = lab_http
    post(base + "/review", {"name": "<img src=x onerror=alert(1)>", "stars": "5", "text": HINTS["img"]})
    page = get(base + "/product")
    assert "&lt;img src=x onerror=alert(1)&gt;" in page  # only the review text is the sink
    for path in ("/", "/product"):
        assert "YOJO_stored_xss_123456" not in get(base + path)


def test_bad_nonces_rejected(lab_http):
    lab, base = lab_http
    post(base + "/review", {"name": "Abhi", "stars": "5", "text": HINTS["img"]})
    assert solve(base, "0" * 32) == {"status": 403} and solve(base, "") == {"status": 403}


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
    s = start(login("a12@x.io"))
    assert s["host"].startswith("sxss-01-") and FLAG_RE.match(FLAGS[s["session_id"]])
    assert ENVS[s["session_id"]]["ACADEMY_URL"].endswith("#/academy/mission/storedxss")


def test_correct_flag_awards_50_once(fake_docker):
    h = login("ok12@x.io")
    s = start(h); sid, flag = s["session_id"], FLAGS[s["session_id"]]
    r = submit(h, sid, f" {flag}\n").json()
    assert r["accepted"] and r["awarded"] == 50 and r["progress"]["xp"] == 50
    assert submit(h, sid, flag).json()["awarded"] == 0


@pytest.mark.parametrize("mut", [lambda f: f.upper(), lambda f: f[:-1], lambda f: "YOJO_stored_xss_000000", lambda f: f.replace("stored_xss", "dom_xss")])
def test_wrong_flag_nothing(fake_docker, mut):
    h = login(f"w12{id(mut)}@x.io")
    s = start(h)
    r = submit(h, s["session_id"], mut(FLAGS[s["session_id"]])).json()
    assert not r["accepted"] and r["awarded"] == 0


def test_isolation_and_no_leak(fake_docker):
    a, b = login("ia12@x.io"), login("ib12@x.io")
    sa, sb = start(a), start(b)
    assert submit(b, sb["session_id"], FLAGS[sa["session_id"]]).json()["accepted"] is False
    assert submit(b, sa["session_id"], FLAGS[sa["session_id"]]).status_code == 404
    assert FLAGS[sa["session_id"]] not in str(sa) + client.get(f"{P}/mission", headers=a).text


@pytest.mark.docker
def test_real_lab_container():
    sid = "abcdef129999"
    flag = main.make_flag("YOJO_stored_xss_")
    h = labutil.host(sid, "sxss-01")
    try:
        name, net, _ = docker_lab.start(sid, "t", "SXSS-01", flag, {"XSS_VECTOR": "svg", "ACADEMY_URL": "http://localhost:8000/academy.html#/academy/mission/storedxss"}, host=h)
    except docker_lab.DockerUnavailable:
        pytest.skip("docker not available")
    base = f"http://127.0.0.1:{docker_lab.proxy_port()}"
    def req(path, data=None, ctype="application/x-www-form-urlencoded"):
        r = urllib.request.Request(base + path, data=data, headers={"Host": h, "Content-Type": ctype})
        try:
            resp = urllib.request.build_opener(NoRedirect).open(r, timeout=8)
            return resp.status, resp.read().decode()
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode()
    try:
        import docker
        hc = docker.from_env().containers.get(name).attrs["HostConfig"]
        assert not hc["Privileged"] and hc["ReadonlyRootfs"] and not hc["PortBindings"]
        assert "Blocked by YOJO Shield" in req("/review", urllib.parse.urlencode({"name": "t", "text": HINTS["img"]}).encode())[1]
        assert req("/review", urllib.parse.urlencode({"name": "t", "text": HINTS["svg"]}).encode())[0] == 303
        page = req("/product")[1]
        assert HINTS["svg"] in page and flag not in page
        assert json.loads(req("/solve", json.dumps({"nonce": nonce_of(page)}).encode(), "application/json")[1]) == {"flag": flag}
    finally:
        docker_lab.stop(sid)
