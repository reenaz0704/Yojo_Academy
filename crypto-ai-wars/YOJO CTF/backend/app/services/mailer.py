"""Email delivery with a safe local fallback.

If SMTP is configured (SMTP_HOST set), mail is sent over SMTP (STARTTLS by
default). Otherwise — local dev / no credentials — each message is written to
EMAIL_OUTBOX_DIR and logged, so verification/reset flows are fully testable
without a provider. We never claim real delivery when using the fallback.
"""
from __future__ import annotations

import datetime as dt
import logging
import smtplib
from email.message import EmailMessage
from pathlib import Path

from app.core.config import settings

log = logging.getLogger("caw.mailer")


def send_email(to: str, subject: str, body: str) -> dict:
    """Send (or locally capture) an email. Returns {transport, path?}."""
    if settings.smtp_host:
        msg = EmailMessage()
        msg["From"] = settings.smtp_from
        msg["To"] = to
        msg["Subject"] = subject
        msg.set_content(body)
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as s:
            if settings.smtp_starttls:
                s.starttls()
            if settings.smtp_user:
                s.login(settings.smtp_user, settings.smtp_password)
            s.send_message(msg)
        log.info("email sent via SMTP to %s (subject=%s)", to, subject)
        return {"transport": "smtp"}

    # Fallback: write to the outbox so the flow is testable locally.
    outbox = Path(settings.email_outbox_dir)
    outbox.mkdir(parents=True, exist_ok=True)
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%S%f")
    path = outbox / f"{stamp}_{to.replace('@', '_at_')}.txt"
    path.write_text(f"To: {to}\nSubject: {subject}\n\n{body}\n")
    log.warning("SMTP not configured — email for %s written to %s (NOT delivered)", to, path)
    return {"transport": "file", "path": str(path)}
