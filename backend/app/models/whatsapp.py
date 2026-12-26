from datetime import datetime
from uuid import uuid4

from sqlalchemy import Boolean, CheckConstraint, DateTime, DDL, ForeignKey, Index, JSON, String, event
from sqlalchemy.orm import Mapped, mapped_column

from ..database import Base


class WhatsAppChannel(Base):
    __tablename__ = "whatsapp_channels"
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id", ondelete="CASCADE"), primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    number: Mapped[str] = mapped_column(String(16), default="")


class WhatsAppOrderDraft(Base):
    __tablename__ = "whatsapp_order_drafts"
    __table_args__ = (
        CheckConstraint("status IN ('pending','accepted','revision_requested','rejected','confirmed','expired')"),
        Index("ix_wa_shop_created", "shop_id", "created_at"),
        Index("ix_wa_account_created", "account_id", "created_at"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"))
    account_id: Mapped[int] = mapped_column(ForeignKey("accounts.id"))
    request_hash: Mapped[str] = mapped_column(String(64), unique=True)
    review_hash: Mapped[str | None] = mapped_column(String(64), unique=True)
    requested: Mapped[list] = mapped_column(JSON)
    proposed: Mapped[list | None] = mapped_column(JSON, nullable=True)
    pickup_at: Mapped[datetime] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime)
    expires_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    status: Mapped[str] = mapped_column(String(24), default="pending")
    version: Mapped[int] = mapped_column(default=1)
    confirmed_order_id: Mapped[str | None] = mapped_column(ForeignKey("pickup_orders.id"), unique=True)


for table in (WhatsAppChannel, WhatsAppOrderDraft):
    event.listen(table.__table__, "after_create",
                 DDL("ALTER TABLE %(fullname)s ENABLE ROW LEVEL SECURITY").execute_if(dialect="postgresql"))
