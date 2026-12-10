import importlib.util, json, os, re, shutil, subprocess, tempfile, threading, urllib.request, urllib.error, urllib.parse
os.environ["MISSION_DB"] = os.path.join(tempfile.mkdtemp(), "t11.db")
os.environ["MISSION_API_SECRET"] = "test-secret"
import pytest
from fastapi.testclient import TestClient
import labutil, main, docker_lab

client = TestClient(main.app)
P = "/api/m11"
FLAG_RE = re.compile(r"^YOJO_dom_xss_\d{6}$")
FLAGS, ENVS = {}, {}
HINTS = {"script": "<script>alert('XSS')</script>", "img": "<img src=x onerror=alert('XSS')>",
         "svg": "<svg/onload=alert('XSS')>", "div": '<div onpointerover="alert(45)">MOVE HERE</div>'}
TRICKS = ["<body onload=alert(1)>", "<iframe src=javascript:alert(1)>", "<details open ontoggle=alert(1)>",
          "<a href=javascript:alert(1)>x</a>", "<IMG SRC=x ONCLICK=alert(1)>", "<img src=x oneonerrorrror=alert(1)>",
          "<div onclick=alert(1)>x</div>", "<object data=javascript:alert(1)>", "<script src=x onerror=alert(1)></script>"]


def load_lab(**env):
    for k, v in env.items():
        os.environ[k] = v
    try:
        spec = importlib.util.spec_from_file_location("lab11_server", os.path.join(os.path.dirname(__file__), "..", "lab11", "server.py"))
        mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
        return mod
    finally:
        for k in env:
            os.environ.pop(k, None)


# ---------------- filter rules ----------------
@pytest.mark.parametrize("vector", ["img", "svg", "div"])
def test_only_the_session_vector_executes(vector):
    lab = load_lab()
    want = {"script": "inert", vector: "exec"}  # script passes the filter but never runs via innerHTML
    for name, payload in HINTS.items():
        assert lab.classify(payload, vector) == want.get(name, "blocked"), (vector, name)


@pytest.mark.parametrize("vector", ["img", "svg", "div"])
def test_bypass_tricks_never_execute(vector):
    lab = load_lab()
    for p in TRICKS:
        assert lab.classify(p, vector) != "exec", (vector, p)


def test_random_vector_never_script():
    seen = {load_lab().VECTOR for _ in range(40)}
    assert seen <= {"img", "svg", "div"} and len(seen) > 1


@pytest.mark.skipif(not shutil.which("node"), reason="node not installed")
@pytest.mark.parametrize("vector", ["img", "svg", "div"])
def test_page_javascript_filter_matches_python(vector):
    """Run the page's real filter code in Node: it must block exactly what the server's classify() blocks."""
    lab = load_lab(XSS_VECTOR=vector)
    page = lab.track()
    tracker = page.split("<script>")[-1].split("</script>")[0]
    blocked_fn = re.search(r"function blocked\(q\)\{.*?return rx\(C\.js_pat\)\.test\(q\);\}", tracker, re.S).group(0)
    cfg = re.search(r"var C=(\{.*?\});", tracker).group(1)
    cases = list(HINTS.values()) + TRICKS + ["ORD-10482", "<b>hi</b>", "<img src=x>"]
    js = f"var C={cfg};function rx(s,f){{return new RegExp(s,f||'i')}}{blocked_fn}console.log(JSON.stringify({json.dumps(cases)}.map(blocked)))"
    out = json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, timeout=30).stdout)
    assert out == [lab.classify(c, vector) == "blocked" for c in cases]


def test_hints_shared_with_academy_page():
    js = open(os.path.join(os.path.dirname(__file__), "..", "..", "academy-mission1.js"), encoding="utf-8").read()
    assert "window.M11" in js and "XSS_HINTS.map" in js.split("window.M11")[1]


# ---------------- lab over real HTTP (in-process, no Docker) ----------------
@pytest.fixture
def lab_http():
    lab = load_lab(XSS_VECTOR="img", LAB_CODE="YOJO_dom_xss_123456", ACADEMY_URL="http://localhost:8000/academy.html#/academy/mission/domxss")
    srv = lab.ThreadingHTTPServer(("127.0.0.1", 0), lab.H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield lab, f"http://127.0.0.1:{srv.server_address[1]}"
    srv.shutdown()


def get(url):
    return urllib.request.urlopen(url, timeout=5).read().decode()


def solve(base, nonce, payload):
    req = urllib.request.Request(base + "/solve", data=json.dumps({"nonce": nonce, "payload": payload}).encode(), headers={"Content-Type": "application/json"})
    try:
        return json.loads(urllib.request.urlopen(req, timeout=5).read())
    except urllib.error.HTTPError as e:
        return {"status": e.code}


def nonce_of(page):
    return re.search(r'var n="([0-9a-f]{32})"', page).group(1)


def test_page_is_static_and_uses_hash_innerhtml_sink(lab_http):
    lab, base = lab_http
    page = get(base + "/track?q=" + urllib.parse.quote(HINTS["img"]))  # query string is ignored: the source is the #fragment
    assert HINTS["img"] not in page and "location.hash" in page and ".innerHTML='Tracking order: <b>'+q" in page
    assert page.index("window[k]=function") < page.index("location.hash")  # hook installed before the tracker runs


def test_working_payload_with_page_nonce_unlocks_flag(lab_http):
    lab, base = lab_http
    assert solve(base, nonce_of(get(base + "/track")), HINTS["img"]) == {"flag": "YOJO_dom_xss_123456"}


def test_bad_solves_rejected(lab_http):
    lab, base = lab_http
    n = nonce_of(get(base + "/track"))
    for payload in ("ORD-10482", "", HINTS["script"], HINTS["svg"], HINTS["div"], "x" * 501):
        assert solve(base, n, payload) == {"status": 403}, payload
    assert solve(base, "0" * 32, HINTS["img"]) == {"status": 403}  # nonce not issued by this lab


def test_flag_never_in_pages(lab_http):
    lab, base = lab_http
    for path in ("/", "/track"):
        assert "YOJO_dom_xss_123456" not in get(base + path)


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
    s = start(login("a11@x.io"))
    assert s["host"].startswith("dxss-01-") and FLAG_RE.match(FLAGS[s["session_id"]])
    assert ENVS[s["session_id"]]["ACADEMY_URL"].endswith("#/academy/mission/domxss")


def test_correct_flag_awards_50_once(fake_docker):
    h = login("ok11@x.io")
    s = start(h); sid, flag = s["session_id"], FLAGS[s["session_id"]]
    r = submit(h, sid, f" {flag}\n").json()
    assert r["accepted"] and r["awarded"] == 50 and r["progress"]["xp"] == 50
    assert submit(h, sid, flag).json()["awarded"] == 0


@pytest.mark.parametrize("mut", [lambda f: f.upper(), lambda f: f[:-1], lambda f: "YOJO_dom_xss_000000", lambda f: f.replace("dom_xss", "reflected_xss")])
def test_wrong_flag_nothing(fake_docker, mut):
    h = login(f"w11{id(mut)}@x.io")
    s = start(h)
    r = submit(h, s["session_id"], mut(FLAGS[s["session_id"]])).json()
    assert not r["accepted"] and r["awarded"] == 0


def test_isolation_and_no_leak(fake_docker):
    a, b = login("ia11@x.io"), login("ib11@x.io")
    sa, sb = start(a), start(b)
    assert submit(b, sb["session_id"], FLAGS[sa["session_id"]]).json()["accepted"] is False
    assert submit(b, sa["session_id"], FLAGS[sa["session_id"]]).status_code == 404
    assert FLAGS[sa["session_id"]] not in str(sa) + client.get(f"{P}/mission", headers=a).text


@pytest.mark.docker
def test_real_lab_container():
    sid = "abcdef119999"
    flag = main.make_flag("YOJO_dom_xss_")
    h = labutil.host(sid, "dxss-01")
    try:
        name, net, _ = docker_lab.start(sid, "t", "DXSS-01", flag, {"XSS_VECTOR": "div", "ACADEMY_URL": "http://localhost:8000/academy.html#/academy/mission/domxss"}, host=h)
    except docker_lab.DockerUnavailable:
        pytest.skip("docker not available")
    try:
        import docker
        hc = docker.from_env().containers.get(name).attrs["HostConfig"]
        assert not hc["Privileged"] and hc["ReadonlyRootfs"] and not hc["PortBindings"]
        page = labutil.get(h, "/track").read().decode()
        assert flag not in page
        def post(payload):
            req = urllib.request.Request(f"http://127.0.0.1:{docker_lab.proxy_port()}/solve", data=json.dumps({"nonce": nonce_of(page), "payload": payload}).encode(),
                                         headers={"Host": h, "Content-Type": "application/json"})
            try:
                return json.loads(urllib.request.urlopen(req, timeout=8).read())
            except urllib.error.HTTPError as e:
                return {"status": e.code}
        assert post(HINTS["img"]) == {"status": 403} and post(HINTS["div"]) == {"flag": flag}
    finally:
        docker_lab.stop(sid)
