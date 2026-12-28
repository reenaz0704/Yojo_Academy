"""One-by-one labs (owner, 28 Dec): the next lab opens only after a correct answer, a wrong answer can be tried again."""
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
        flags[sid] = FLAGS[sid] = code
        return (f"c-{sid}", f"n-{sid}", host)
    monkeypatch.setattr(main, "INTERNAL_ONLY", False)
    monkeypatch.setattr(docker_lab, "start", start)
    monkeypatch.setattr(docker_lab, "stop", lambda sid: live.discard(sid))
    monkeypatch.setattr(docker_lab, "is_running", lambda sid: sid in live)
    with db.tx() as c:
        c.execute("DELETE FROM m_sessions")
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

    def quiz(self, mid, right=None):
        """Send a quiz with the first `right` answers correct (all of them by default)."""
        key = [q["answer"] for q in quiz.QUIZZES[mid]]
        right = len(key) if right is None else right
        return self.post(mid, "quiz/submit", {"answers": [a if i < right else (a + 1) % 4 for i, a in enumerate(key)]})

    def answer(self, mid, text):
        s = self.post(mid, "session/start").json()
        return self.post(mid, "submit", {"session_id": s["session_id"], "answer": text})

    def reach(self, mid):
        """Solve every lab before `mid` with its real answer."""
        for x in main.LAB_ORDER[:main.LAB_ORDER.index(mid)]:
            assert self.solve(x), x

    def solve(self, mid):
        if mid in quiz.QUIZZES:
            return self.quiz(mid).json()["progress"]["solved"]
        s = self.post(mid, "session/start").json()
        return self.post(mid, "submit", {"session_id": s["session_id"], "answer": right_answer(mid, s["session_id"])}).json()["accepted"]


FLAGS = {}


def right_answer(mid, sid):
    check = main.MISSIONS[SLUG[mid]].get("check")
    if check == "flag":
        return FLAGS[sid]
    if check == "count":
        return str(main.subdomains.expected_count() if mid == "SUB-01" else main.MISSION7_EXPECTED)
    if check == "date":
        return main.domaindate.expected().isoformat()
    return ", ".join(sorted(main.fingerprint.expected()))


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


def test_right_answers_open_every_lab_in_turn():
    s = Student()
    s.reach(main.LAB_ORDER[-1])
    assert s.get(main.LAB_ORDER[-1], "progress").json()["locked_by"] is None


def test_wrong_answers_never_open_the_next_lab_in_any_lab():
    s = Student()
    for i, mid in enumerate(main.LAB_ORDER[:-1]):
        nxt = main.LAB_ORDER[i + 1]
        for _ in range(3):
            r = s.quiz(mid, 0) if mid in quiz.QUIZZES else s.answer(mid, WRONG.get(main.MISSIONS[SLUG[mid]].get("check"), "wrong, answer"))
            assert r.status_code == 200 and r.json()["awarded"] == 0, (mid, r.text)
        assert s.get(nxt, "progress").json()["locked_by"] == mid
        assert s.post(nxt, "session/start").status_code == 403
        assert s.solve(mid), mid
        assert s.get(nxt, "progress").json()["locked_by"] is None


def test_the_lab_can_be_started_again_after_wrong_answers_and_still_pays_full_xp(lab):
    s = Student()
    s.reach("INFO-01")
    for _ in range(5):
        r = s.answer("INFO-01", "YOJO_wrong_1").json()
        assert not r["accepted"] and r["progress"]["xp"] == 0
        sid = s.get("INFO-01", "session/current").json()["session_id"]
        assert s.post("INFO-01", "session/stop", {"session_id": sid}).status_code == 200
        assert s.post("INFO-01", "session/start").status_code == 200
    sid = s.get("INFO-01", "session/current").json()["session_id"]
    r = s.answer("INFO-01", lab[sid]).json()
    assert r["accepted"] and r["awarded"] == 50


def test_badly_written_answer_does_not_solve():
    s = Student()
    s.reach("DOM-01")
    assert s.answer("DOM-01", "not a date").status_code == 422
    assert not s.get("DOM-01", "progress").json()["solved"]


def test_quiz_opens_the_next_lab_from_60_percent_and_pays_the_first_try_only():
    s, n = Student(), len(quiz.QUIZZES["INT-01"])
    need = -(-n * main.QUIZ_PASS // 100)
    low = s.quiz("INT-01", need - 1).json()
    assert low["scored_attempt"] and not low["progress"]["solved"]
    assert s.post("INT-01", "lesson/complete").json()["progress"]["completed"] is False
    assert s.get("REC-01", "progress").json()["locked_by"] == "INT-01"
    r = s.quiz("INT-01", need).json()
    assert r["awarded"] == 0 and r["progress"]["solved"] and r["progress"]["completed"]
    assert s.get("REC-01", "progress").json()["locked_by"] is None
    assert s.quiz("INT-01", 0).json()["progress"]["solved"]  # a worse try later locks nothing


def test_solved_lab_can_be_replayed_for_no_xp(lab):
    s = Student()
    s.reach("INFO-01")
    assert s.solve("INFO-01")
    assert s.answer("INFO-01", "YOJO_wrong_1").status_code == 200
    sid = s.get("INFO-01", "session/current").json()["session_id"]
    r = s.answer("INFO-01", lab[sid]).json()
    assert r["accepted"] and r["awarded"] == 0


def test_labs_opened_by_a_wrong_answer_before_this_rule_close_again():
    s = Student()
    s.reach("INFO-01")
    s.answer("INFO-01", "YOJO_wrong_1")
    with db.tx() as c:  # as the old rule left it: an answer in DOM-01 while INFO-01 was only answered wrongly
        c.execute("INSERT INTO m_submissions(email,session_id,mission,answer,accepted) SELECT email,'x','DOM-01','2001-01-31',0 FROM m_submissions ORDER BY rowid DESC LIMIT 1")
    assert s.get("DOM-01", "progress").json()["locked_by"] == "INFO-01"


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
