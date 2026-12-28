from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends
from pydantic import BaseModel, StringConstraints, field_validator

from ..database import get_db
from ..models.identity import SupportTicket
from ..services.support_email import send_support_email
from sqlalchemy.orm import Session

router = APIRouter(prefix="/api/v1/support")


class SupportRequest(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
    email: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=254)]
    category: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=60)]
    subject: Annotated[str, StringConstraints(strip_whitespace=True, min_length=4, max_length=160)]
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=4000)]

    @field_validator("email")
    @classmethod
    def valid_email(cls, email: str):
        username, separator, domain = email.partition("@")
        if not username or not separator or "@" in domain or "." not in domain or any(c.isspace() for c in email):
            raise ValueError("Enter a valid email address.")
        return email


@router.post("/tickets", status_code=201)
def create_ticket(payload: SupportRequest, background_tasks: BackgroundTasks, db: Session = Depends(get_db)):
    ticket = SupportTicket(account_id=None, **payload.model_dump())
    db.add(ticket)
    db.commit()
    db.refresh(ticket)
    background_tasks.add_task(
        send_support_email,
        ticket.id,
        ticket.name,
        ticket.email,
        ticket.category,
        ticket.subject,
        ticket.message,
    )
    return {"id": ticket.id, "status": ticket.status, "created_at": ticket.created_at.isoformat()}

