"""Helpers for the real-container tests: talk to a lab the way a browser does, through the shared proxy using the lab hostname."""
import urllib.request
import urllib.error
import docker_lab


def host(sid, slug="test-01"):
    return f"{slug}-{sid[-4:]}.{docker_lab.base_domain()}"


def get(h, path="/", timeout=8):
    req = urllib.request.Request(f"http://127.0.0.1:{docker_lab.proxy_port()}{path}", headers={"Host": h})
    return urllib.request.urlopen(req, timeout=timeout)


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):  # do not follow 3xx: a 302 may carry the Set-Cookie we need
        return None


_opener = urllib.request.build_opener(_NoRedirect)


def req(h, path="/", method="GET", body=None, cookie=None, timeout=8):
    """Send any method through the proxy to lab host `h`, without following redirects.
    Returns (status, text, set_cookie)."""
    headers = {"Host": h}
    data = None
    if body is not None:
        data = body.encode() if isinstance(body, str) else body
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    if cookie:
        headers["Cookie"] = cookie
    r = urllib.request.Request(f"http://127.0.0.1:{docker_lab.proxy_port()}{path}", headers=headers, data=data, method=method)
    try:
        resp = _opener.open(r, timeout=timeout)
    except urllib.error.HTTPError as e:  # 3xx (no-redirect) and 4xx still carry useful headers/body
        sc = e.headers.get("Set-Cookie", "")
        return e.code, e.read().decode("utf-8", "replace"), (sc.split(";")[0] if sc else None)
    sc = resp.headers.get("Set-Cookie", "")
    return resp.status, resp.read().decode("utf-8", "replace"), (sc.split(";")[0] if sc else None)
