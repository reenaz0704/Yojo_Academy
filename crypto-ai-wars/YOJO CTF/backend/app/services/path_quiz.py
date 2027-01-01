"""Path quiz (owner, 28 Dec): 10 scenarios per account out of the 500 in path_questions.txt, scored like the Academy's
career quiz. The account id picks the questions and the order of the answers, so every account gets its own quiz and
sees the same one again after a refresh.

The first 9 answers count, one track each. The last one only settles a tie; if it cannot, the order is
Defensive, Offensive, GRC. Which answer belongs to which track never leaves the server.
"""
from __future__ import annotations

import random
from pathlib import Path

TRACKS = ("Offensive", "Defensive", "GRC")
QUIZ_LENGTH = 10
_TIE_ORDER = ("Defensive", "Offensive", "GRC")

# One question per line: scenario|Offensive answer|Defensive answer|GRC answer
QUESTIONS = [
    tuple(line.split("|"))
    for line in Path(__file__).with_name("path_questions.txt").read_text(encoding="utf-8").splitlines()
]


def quiz_for(user_id: int) -> list[tuple[str, list[tuple[str, str]]]]:
    """This account's questions, each with its (answer, track) pairs in the order the player sees."""
    rng = random.Random(f"path-quiz:{user_id}")
    quiz = []
    for scenario, *answers in rng.sample(QUESTIONS, QUIZ_LENGTH):
        options = list(zip(answers, TRACKS, strict=True))
        rng.shuffle(options)  # in a fixed order, always picking the first answer would always give the same path
        quiz.append((scenario, options))
    return quiz


def score(user_id: int, answers: list[int]) -> dict:
    """`answers` holds one option number (0 to 2) per question, already checked."""
    picked = [options[a][1] for (_, options), a in zip(quiz_for(user_id), answers, strict=True)]
    core, breaker = picked[:-1], picked[-1]
    count = {t: core.count(t) for t in TRACKS}
    tied = [t for t in _TIE_ORDER if count[t] == max(count.values())]
    return {"path": breaker if breaker in tied else tied[0], "percentages": {t: round(100 * count[t] / len(core)) for t in TRACKS}}
