from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, DDL, ForeignKey, String, event
from sqlalchemy.orm import Mapped, mapped_column

from ..database import Base


class ShopPaymentAccount(Base):
    __tablename__ = "shop_payment_accounts"
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), primary_key=True)
    vendor_id: Mapped[str] = mapped_column(String(100), unique=True)


class PickupPayment(Base):
    __tablename__ = "pickup_payments"
    __table_args__ = (CheckConstraint("status IN ('pending', 'paid', 'cancelled', 'expired')"),)

    order_id: Mapped[str] = mapped_column(ForeignKey("pickup_orders.id"), primary_key=True)
    vendor_id: Mapped[str] = mapped_column(String(100))
    phone: Mapped[str | None] = mapped_column(String(10))
    status: Mapped[str] = mapped_column(String(16), default="pending", index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    checkout_started: Mapped[bool] = mapped_column(Boolean, default=False)
    provider_link_id: Mapped[str | None] = mapped_column(String(100), unique=True)
    checkout_url: Mapped[str | None] = mapped_column(String(512))

class NativePayment(Base):
    __tablename__ = "native_payments"
    order_id: Mapped[str] = mapped_column(ForeignKey("pickup_payments.order_id", ondelete="CASCADE"), primary_key=True)
    provider_order_id: Mapped[str] = mapped_column(String(100), unique=True)
    provider_id: Mapped[str | None] = mapped_column(String(100))

for model in (ShopPaymentAccount, PickupPayment, NativePayment):
    event.listen(
        model.__table__, "after_create",
        DDL("ALTER TABLE %(fullname)s ENABLE ROW LEVEL SECURITY").execute_if(dialect="postgresql"),
    )
