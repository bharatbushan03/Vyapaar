import logging
import smtplib
import ssl
from email.message import EmailMessage

from ..config import settings

logger = logging.getLogger(__name__)


def send_support_email(ticket_id: int, name: str, email: str, category: str, subject: str, message: str):
    missing = [
        key for key, value in (
            ("SMTP_HOST", settings.smtp_host),
            ("SMTP_FROM_EMAIL", settings.smtp_from_email),
            ("SUPPORT_EMAIL_TO", settings.support_email_to),
        ) if not value
    ]
    password = settings.smtp_password.get_secret_value()
    if missing or bool(settings.smtp_username) != bool(password):
        if settings.smtp_username and not password:
            missing.append("SMTP_PASSWORD")
        elif password and not settings.smtp_username:
            missing.append("SMTP_USERNAME")
        logger.warning(
            "Support ticket #%s was saved, but email notification is not configured (missing: %s).",
            ticket_id,
            ", ".join(missing),
        )
        return

    mail = EmailMessage()
    mail["Subject"] = f"Vyapaar support request #{ticket_id}"
    mail["From"] = settings.smtp_from_email
    mail["To"] = settings.support_email_to
    mail["Reply-To"] = email
    mail.set_content(
        f"Support request #{ticket_id}\n\n"
        f"Name: {name}\n"
        f"Email: {email}\n"
        f"Category: {category}\n"
        f"Subject: {subject}\n\n"
        f"Message:\n{message}\n"
    )

    try:
        context = ssl.create_default_context()
        if settings.smtp_use_ssl:
            with smtplib.SMTP_SSL(
                settings.smtp_host, settings.smtp_port, timeout=15, context=context
            ) as server:
                if settings.smtp_username:
                    server.login(settings.smtp_username, password)
                server.send_message(mail)
        else:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as server:
                server.ehlo()
                server.starttls(context=context)
                server.ehlo()
                if settings.smtp_username:
                    server.login(settings.smtp_username, password)
                server.send_message(mail)
    except (OSError, smtplib.SMTPException, ValueError):
        logger.exception("Could not email support ticket #%s.", ticket_id)
