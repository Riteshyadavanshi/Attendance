"""Plain-text email over SMTP. Called from background tasks, so it is synchronous."""

import logging
import smtplib
from dataclasses import dataclass
from email.message import EmailMessage

from app.core.config import get_settings

logger = logging.getLogger("app.mailer")


@dataclass(frozen=True)
class Mail:
    to: str
    subject: str
    body: str


def email_available() -> bool:
    """Development without SMTP is allowed: mails are written to the log."""
    settings = get_settings()
    return bool(settings.smtp_host) or settings.app_env == "development"


def send_mails(mails: list[Mail]) -> None:
    """Send over one connection. One bad address never blocks the rest."""
    if not mails:
        return
    settings = get_settings()
    if not settings.smtp_host:
        if settings.app_env == "development":
            for mail in mails:
                logger.warning("[dev email] to=%s | %s\n%s", mail.to, mail.subject, mail.body)
        else:
            logger.error("SMTP_HOST is not set; dropped %d email(s)", len(mails))
        return

    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as smtp:
            if settings.smtp_starttls:
                smtp.starttls()
            if settings.smtp_username:
                smtp.login(settings.smtp_username, settings.smtp_password)
            for mail in mails:
                message = EmailMessage()
                message["From"] = settings.smtp_from
                message["To"] = mail.to
                message["Subject"] = mail.subject
                message.set_content(mail.body)
                try:
                    smtp.send_message(message)
                except smtplib.SMTPServerDisconnected:
                    raise
                except smtplib.SMTPException:
                    logger.exception("Could not send email to %s", mail.to)
    except (OSError, smtplib.SMTPException):
        logger.exception("SMTP connection failed")
