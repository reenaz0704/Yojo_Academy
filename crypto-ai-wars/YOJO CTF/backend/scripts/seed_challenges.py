"""Seed challenges from the private challenges/ tree into the database.

For each challenges/<CODE>/challenge.yaml:
  * upsert the Challenge, categories, hints
  * store the accepted flag ONLY as an HMAC-SHA256 digest (plaintext stays in
    the private tree and is never persisted)
  * copy each participant/evidence/* file into EVIDENCE_DIR, recording size +
    sha256 checksum

Idempotent: re-running updates in place. It runs at every server start, so it keeps what the event
has produced: hints players bought (same hint row) and the status an admin gave a mission. Plaintext flags and private-authoring
material are never written to the database.
"""
from __future__ import annotations

import hashlib
import shutil
from pathlib import Path

import yaml
from sqlalchemy import select

from app.core.config import settings
from app.core.database import SessionLocal
from app.models import (
    Category,
    Challenge,
    ChallengeAttachment,
    ChallengeFlag,
    ChallengeStatus,
    Difficulty,
    Hint,
)
from app.security.crypto import flag_digest

CATEGORIES = {
    "threat-hunting": ("Threat Hunting", "radar"),
    "cryptography": ("Cryptography", "lock"),
}


def _sha256(path: Path) -> tuple[str, int]:
    h = hashlib.sha256()
    size = 0
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
            size += len(chunk)
    return h.hexdigest(), size


def _ensure_categories(db) -> dict[str, Category]:
    out = {}
    for slug, (name, icon) in CATEGORIES.items():
        cat = db.scalar(select(Category).where(Category.slug == slug))
        if cat is None:
            cat = Category(slug=slug, name=name, icon=icon)
            db.add(cat)
            db.flush()
        out[slug] = cat
    return out


def seed() -> None:
    root = Path(settings.challenges_dir)
    evidence_root = Path(settings.evidence_dir)
    evidence_root.mkdir(parents=True, exist_ok=True)

    with SessionLocal() as db:
        cats = _ensure_categories(db)
        manifests = sorted(root.rglob("challenge.yaml"))
        if not manifests:
            print(f"No challenge.yaml found under {root}")
            return

        for mpath in manifests:
            m = yaml.safe_load(mpath.read_text())
            code = m["code"].upper()
            ch = db.scalar(select(Challenge).where(Challenge.code == code))
            if ch is None:
                ch = Challenge(code=code, status=ChallengeStatus(m.get("status", "published")))
                db.add(ch)

            ch.name = m["name"]
            ch.description = m.get("description", "")
            ch.objective = m.get("objective", "")
            ch.category_id = cats[m["category"]].id
            ch.secondary_category_id = cats[m["secondary_category"]].id if m.get("secondary_category") else None
            ch.difficulty = Difficulty(m["difficulty"])
            ch.points = int(m["points"])
            ch.order = int(m.get("order", 100))
            ch.workspace = m.get("workspace", "generic")
            ch.flag_format = m.get("flag_format", "CAW{...}")
            ma = m.get("max_attempts")
            ch.max_attempts = int(ma) if ma is not None else None
            db.flush()

            # Flags: store HMAC digest only.
            db.query(ChallengeFlag).filter(ChallengeFlag.challenge_id == ch.id).delete()
            flags = m.get("flags") or ([m["flag"]] if m.get("flag") else [])
            cs = bool(m.get("case_sensitive", True))
            for raw in flags:
                db.add(ChallengeFlag(
                    challenge_id=ch.id,
                    digest=flag_digest(code, str(raw), case_sensitive=cs),
                    case_sensitive=cs,
                ))

            # Hints.
            old_hints = {h.order: h for h in db.scalars(select(Hint).where(Hint.challenge_id == ch.id))}
            for i, h in enumerate(m.get("hints", []), start=1):
                hint = old_hints.pop(i, None)
                if hint is None:
                    hint = Hint(challenge_id=ch.id, order=i)
                    db.add(hint)
                hint.body, hint.cost = h["body"], int(h.get("cost", 0))
            for gone in old_hints.values():
                db.delete(gone)

            # Evidence: copy participant/evidence/* into EVIDENCE_DIR/<CODE>/.
            old_files = {a.filename: a for a in db.scalars(select(ChallengeAttachment).where(ChallengeAttachment.challenge_id == ch.id))}
            ev_src = mpath.parent / "participant" / "evidence"
            if ev_src.is_dir():
                dest_dir = evidence_root / code
                dest_dir.mkdir(parents=True, exist_ok=True)
                for f in sorted(ev_src.iterdir()):
                    if not f.is_file():
                        continue
                    dest = dest_dir / f.name
                    shutil.copy2(f, dest)
                    digest, size = _sha256(dest)
                    att = old_files.pop(f.name, None)
                    if att is None:
                        att = ChallengeAttachment(challenge_id=ch.id, filename=f.name)
                        db.add(att)
                    att.storage_path, att.size_bytes, att.sha256 = f"{code}/{f.name}", size, digest
            for gone in old_files.values():
                db.delete(gone)
            print(f"seeded {code}: {ch.name} ({ch.difficulty.value}, {ch.points}pts, {len(flags)} flag(s))")

        db.commit()
    print("Challenge seeding complete.")


if __name__ == "__main__":
    seed()
