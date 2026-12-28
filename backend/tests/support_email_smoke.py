"""Verify support tickets are saved and notify the configured inbox without a real SMTP server."""
import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi.testclient import TestClient
from pydantic import SecretStr


class FakeSMTP:
    sent = []

    def __init__(self, host, port, timeout):
        assert host == "smtp.example.invalid"
        assert port == 587
        assert timeout == 15

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def ehlo(self):
        pass

    def starttls(self, context):
        assert context is not None

    def login(self, username, password):
        assert username == "sender@example.invalid"
        assert password == "test-only-password"

    def send_message(self, message):
        self.sent.append(message)


def run(directory):
    os.environ.update(
        DATABASE_URL=f"sqlite:///{Path(directory).as_posix()}/support.db",
        REQUIRE_POSTGRES="false",
        GEMINI_API_KEY="",
        GNANI_API_KEY="",
        ELASTICSEARCH_URL="",
        CASHFREE_CLIENT_ID="",
        CASHFREE_CLIENT_SECRET="",
    )
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from app.config import settings
    from app.database import engine
    from app.main import app

    settings.smtp_host = "smtp.example.invalid"
    settings.smtp_port = 587
    settings.smtp_username = "sender@example.invalid"
    settings.smtp_password = SecretStr("test-only-password")
    settings.smtp_from_email = "sender@example.invalid"
    settings.smtp_use_ssl = False
    settings.support_email_to = "support@example.invalid"
    FakeSMTP.sent.clear()

    try:
        with patch("app.services.support_email.smtplib.SMTP", FakeSMTP), TestClient(app) as client:
            response = client.post(
                "/api/v1/support/tickets",
                json={
                    "name": "Test Customer",
                    "email": "customer@example.invalid",
                    "category": "Technical issue",
                    "subject": "Cannot open my shop",
                    "message": "The shop page returns an error when I try to open it.",
                },
            )
            assert response.status_code == 201, response.text
            assert response.json()["status"] == "open"
            assert len(FakeSMTP.sent) == 1
            notification = FakeSMTP.sent[0]
            assert notification["To"] == "support@example.invalid"
            assert notification["Reply-To"] == "customer@example.invalid"
            assert "Test Customer" in notification.get_content()
            assert "Technical issue" in notification.get_content()
            assert "The shop page returns an error" in notification.get_content()
            invalid = client.post(
                "/api/v1/support/tickets",
                json={
                    "name": "Test Customer",
                    "email": "not-an-email",
                    "category": "Technical issue",
                    "subject": "Cannot open my shop",
                    "message": "The shop page returns an error when I try to open it.",
                },
            )
            assert invalid.status_code == 422
            assert len(FakeSMTP.sent) == 1
        print("Support ticket persistence, SMTP notification and email validation passed.")
    finally:
        engine.dispose()


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        run(tmp)
