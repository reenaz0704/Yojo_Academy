"""Create (or promote) an administrator account.

Usage:
    python -m scripts.init_admin --email admin@example.com --name "Admin" [--password ...]

If --password is omitted, a strong random password is generated and printed
ONCE. Never commits a password to source.
"""
from __future__ import annotations

import argparse
import secrets

from sqlalchemy import func, select

from app.core.database import SessionLocal
from app.models import Role, User
from app.security.crypto import hash_password


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--email", required=True)
    ap.add_argument("--name", default="Administrator")
    ap.add_argument("--password", default=None)
    args = ap.parse_args()

    password = args.password or secrets.token_urlsafe(16)
    email = args.email.lower().strip()

    with SessionLocal() as db:
        user = db.scalar(select(User).where(func.lower(User.email) == email))
        if user:
            user.role = Role.admin
            user.is_active = True
            user.is_suspended = False
            if args.password:
                user.pw_hash = hash_password(password)
            db.commit()
            print(f"Promoted existing user {email} to admin.")
            if args.password:
                print("Password updated.")
            return
        user = User(
            email=email, full_name=args.name, pw_hash=hash_password(password),
            role=Role.admin, email_verified=True,
        )
        db.add(user)
        db.commit()
        print(f"Created admin {email}")
        if not args.password:
            print(f"Generated password (store it now, it will not be shown again):\n    {password}")


if __name__ == "__main__":
    main()
