"""The lab tests use the labs in any order and send many answers; the one-by-one rule has its own tests (test_one_by_one.py)."""
import pytest


@pytest.fixture(autouse=True)
def any_order(request, monkeypatch):
    if request.module.__name__ == "test_one_by_one":
        return
    import main
    monkeypatch.setattr(main, "locked_by", lambda c, email, mid: None)
    monkeypatch.setattr(main, "MAX_TRIES", 1000)
    monkeypatch.setattr(main, "MAX_ACTIVE", 1000)
