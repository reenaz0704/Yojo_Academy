"""One-by-one labs (owner, 28 Dec): the next lab opens after any judged answer, a wrong answer leaves one more try."""
import os, tempfile, uuid
os.environ.setdefault("MISSION_DB", os.path.join(tempfile.mkdtemp(), "tone.db"))
os.environ.setdefault("MISSION_API_SECRET", "test-secret")
from concurrent.futures import ThreadPoolExecutor
import pytest
from fastapi.testclient import TestClient
import db, docker_lab, main, quiz

client = TestClient(main.app)
SLUG = {m["id"]: s for s, m in main.MISSIONS.items()}


@pytest.fixture(autouse=True)
def lab(monkeypatch):
    live, flags = set(), {}

    def start(sid, eh, m="INT-01", code="", env=None, host=""):
        live.add(sid)
        flags[sid] = code
        return (f"c-{sid}", f"n-{sid}", host)
    monkeypatch.setattr(main, "INTERNAL_ONLY", False)
    monkeypatch.setattr(docker_lab, "start", start)
    monkeypatch.setattr(docker_lab, "stop", lambda sid: live.discard(sid))
    monkeypatch.setattr(docker_lab, "is_running", lambda sid: sid in live)
    with db.tx() as c:
        c.execute("DELETE FROM m_sessions")
        c.execute("INSERT OR IGNORE INTO m_config(key,value) VALUES('tries_since', datetime('now'))")
    flags["live"] = live
    return flags


class Student:
    def __init__(self):
        r = client.post("/api/m1/auth", json={"email": f"{uuid.uuid4().hex}@example.com"})
        self.h = {"Authorization": "Bearer " + r.json()["token"]}

    def get(self, mid, path):
        return client.get(f"/api/{SLUG[mid]}/{path}", headers=self.h)

    def post(self, mid, path, body=None):
        return client.post(f"/api/{SLUG[mid]}/{path}", headers=self.h, json=body or {})

    def quiz(self, mid):
        return self.post(mid, "quiz/submit", {"answers": [0] * len(quiz.QUIZZES[mid])})

    def answer(self, mid, text):
        s = self.post(mid, "session/start").json()
        return self.post(mid, "submit", {"session_id": s["session_id"], "answer": text})

    def reach(self, mid):
        """Answer every lab before `mid` once, wrongly."""
        for x in main.LAB_ORDER[:main.LAB_ORDER.index(mid)]:
            r = self.quiz(x) if x in quiz.QUIZZES else self.answer(x, WRONG.get(main.MISSIONS[SLUG[x]].get("check"), "wrong, answer"))
            assert r.status_code == 200, (x, r.text)


WRONG = {"flag": "YOJO_wrong_1", "count": "999", "date": "2001-01-31"}


def test_the_order_names_every_lab_once():
    assert sorted(main.LAB_ORDER) == sorted(SLUG) and len(set(main.LAB_ORDER)) == len(main.LAB_ORDER)


def test_only_the_first_lab_is_open_at_the_start():
    s = Student()
    assert s.get("INT-01", "mission").json()["progress"]["locked_by"] is None
    for i, mid in enumerate(main.LAB_ORDER[1:]):
        assert s.get(mid, "mission").json()["progress"]["locked_by"] == main.LAB_ORDER[i], mid
        assert s.post(mid, "session/start").status_code == 403, mid
    assert s.quiz("REC-01").status_code == 403 and s.post("REC-01", "lesson/complete").status_code == 403


def test_wrong_answers_alone_open_every_lab_in_turn():
    s = Student()
    s.reach(main.LAB_ORDER[-1])
    assert s.get(main.LAB_ORDER[-1], "progress").json()["locked_by"] is None


def test_wrong_gives_no_xp_opens_the_next_and_leaves_one_more_try(lab):
    s = Student()
    s.reach("INFO-01")
    r = s.answer("INFO-01", "YOJO_wrong_1").json()
    assert not r["accepted"] and r["awarded"] == 0 and r["progress"]["tries_left"] == 1
    assert s.get("DOM-01", "progress").json()["locked_by"] is None
    assert s.get("SUB-01", "progress").json()["locked_by"] == "DOM-01"
    sid = s.get("INFO-01", "session/current").json()["session_id"]
    r = s.answer("INFO-01", lab[sid]).json()
    assert r["accepted"] and r["awarded"] == 50


def test_two_wrong_answers_close_the_lab():
    s = Student()
    s.reach("INFO-01")
    s.answer("INFO-01", "YOJO_wrong_1")
    sid = s.get("INFO-01", "session/current").json()["session_id"]
    r = s.post("INFO-01", "submit", {"session_id": sid, "answer": "YOJO_wrong_2"}).json()
    assert r["progress"]["tries_left"] == 0 and r["progress"]["xp"] == 0
    assert s.post("INFO-01", "submit", {"session_id": sid, "answer": "YOJO_wrong_3"}).status_code == 409
    s.post("INFO-01", "session/stop", {"session_id": sid})
    assert s.post("INFO-01", "session/start").status_code == 409


def test_badly_written_answers_use_no_try():
    s = Student()
    s.reach("DOM-01")
    assert s.answer("DOM-01", "not a date").status_code == 422
    p = s.get("DOM-01", "progress").json()
    assert p["tries_left"] == 2 and not p["submitted"]


def test_many_answers_at_once_use_two_tries_only():
    s = Student()
    s.reach("INFO-01")
    sid = s.post("INFO-01", "session/start").json()["session_id"]
    with ThreadPoolExecutor(12) as ex:
        codes = list(ex.map(lambda i: s.post("INFO-01", "submit", {"session_id": sid, "answer": f"YOJO_x_{i}"}).status_code, range(12)))
    assert codes.count(200) == 2 and codes.count(409) == 10


def test_quiz_pays_the_first_try_only_and_allows_one_more():
    s = Student()
    first = s.quiz("INT-01").json()
    second = s.quiz("INT-01").json()
    assert first["scored_attempt"] and second["awarded"] == 0
    assert s.quiz("INT-01").status_code == 409


def test_cleared_lab_can_be_replayed(lab):
    s = Student()
    s.reach("INFO-01")
    sid = s.post("INFO-01", "session/start").json()["session_id"]
    assert s.answer("INFO-01", lab[sid]).json()["accepted"]
    for _ in range(3):
        r = s.answer("INFO-01", "YOJO_wrong_1")
        assert r.status_code == 200
    r = s.answer("INFO-01", lab[sid]).json()
    assert r["accepted"] and r["awarded"] == 0


def test_answers_from_before_the_rule_still_leave_two_tries():
    s = Student()
    s.reach("INFO-01")
    s.answer("INFO-01", "YOJO_wrong_1")
    s.answer("INFO-01", "YOJO_wrong_2")
    with db.tx() as c:
        c.execute("UPDATE m_submissions SET created='2026-01-01 00:00:00'")
    p = s.get("INFO-01", "progress").json()
    assert p["tries_left"] == 2 and p["locked_by"] is None


def test_students_do_not_affect_each_other():
    a, b = Student(), Student()
    a.reach("DOM-01")
    assert a.get("DOM-01", "progress").json()["locked_by"] is None
    assert b.get("REC-01", "progress").json()["locked_by"] == "INT-01"


def test_a_new_lab_closes_the_students_other_lab(lab):
    s = Student()
    s.reach("INFO-01")
    old = s.get("WEB-01", "session/current").json()
    assert old["status"] == "active"
    s.post("INFO-01", "session/start")
    assert s.get("WEB-01", "session/current").json()["status"] == "stopped" and old["session_id"] not in lab["live"]


def test_places_are_limited_for_all_students_together(monkeypatch):
    monkeypatch.setattr(main, "MAX_ACTIVE", 50)
    students = [Student() for _ in range(51)]
    for s in students:
        s.quiz("INT-01"), s.quiz("REC-01")
    with ThreadPoolExecutor(17) as ex:
        codes = list(ex.map(lambda s: s.post("WEB-01", "session/start").status_code, students))
    assert codes.count(200) == 50 and codes.count(503) == 1
    full = students[codes.index(503)]
    winner = students[codes.index(200)]
    sid = winner.get("WEB-01", "session/current").json()["session_id"]
    winner.post("WEB-01", "session/stop", {"session_id": sid})
    assert full.post("WEB-01", "session/start").status_code == 200
