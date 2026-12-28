from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StringConstraints

from ..database import get_db
from ..models.identity import SupportTicket
from sqlalchemy.orm import Session

router = APIRouter(prefix="/api/v1/support")


class SupportRequest(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
    email: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=254)]
    category: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=60)]
    subject: Annotated[str, StringConstraints(strip_whitespace=True, min_length=4, max_length=160)]
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=4000)]


@router.post("/tickets", status_code=201)
def create_ticket(payload: SupportRequest, db: Session = Depends(get_db),
                  ):
    ticket = SupportTicket(account_id=None, **payload.model_dump())
    db.add(ticket)
    db.commit()
    db.refresh(ticket)
    return {"id": ticket.id, "status": ticket.status, "created_at": ticket.created_at.isoformat()}

