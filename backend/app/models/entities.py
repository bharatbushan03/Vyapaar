from datetime import datetime, date, timezone
from decimal import Decimal
from uuid import uuid4
from sqlalchemy import String, Integer, BigInteger, Float, DateTime, Date, ForeignKey, Text, JSON, Boolean, Numeric, UniqueConstraint
from sqlalchemy import DDL, event
from sqlalchemy.orm import Mapped, mapped_column, relationship
from ..database import Base

class Shop(Base):
    __tablename__ = "shops"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(160))
    city: Mapped[str] = mapped_column(String(100), default="")
    slug: Mapped[str | None] = mapped_column(String(160), unique=True, index=True, nullable=True)
    category: Mapped[str] = mapped_column(String(100), default="", server_default="")
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    address: Mapped[str] = mapped_column(String(300), default="", server_default="")
    state: Mapped[str] = mapped_column(String(100), default="", server_default="")
    pin_code: Mapped[str] = mapped_column(String(12), default="", server_default="")
    phone: Mapped[str] = mapped_column(String(30), default="", server_default="")
    whatsapp_number: Mapped[str] = mapped_column(String(30), default="", server_default="")
    theme: Mapped[str] = mapped_column(String(30), default="forest", server_default="forest")
    logo_url: Mapped[str] = mapped_column(Text, default="", server_default="")
    banner_url: Mapped[str] = mapped_column(Text, default="", server_default="")
    onboarding_progress: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    onboarding_data: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    shop_id: Mapped[int | None] = mapped_column(ForeignKey("shops.id"), nullable=True)
    name: Mapped[str] = mapped_column(String(160))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    role: Mapped[str] = mapped_column(String(30), default="shopkeeper")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

class Product(Base):
    __tablename__ = "products"
    id: Mapped[int] = mapped_column(primary_key=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), index=True)
    name: Mapped[str] = mapped_column(String(240), index=True)
    brand: Mapped[str] = mapped_column(String(160), default="")
    category: Mapped[str] = mapped_column(String(120), default="Uncategorised")
    quantity: Mapped[float | None] = mapped_column(Float, nullable=True)
    unit: Mapped[str] = mapped_column(String(30), default="pieces")
    quality_note: Mapped[str] = mapped_column(Text, default="")
    expiry_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    batch_number: Mapped[str] = mapped_column(String(100), default="")
    barcode: Mapped[str] = mapped_column(String(100), default="")
    price: Mapped[float | None] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="active")
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    gallery: Mapped["ProductGallery | None"] = relationship(lazy="selectin", cascade="all, delete-orphan")
    legacy_photo: Mapped["ProductPhoto | None"] = relationship(lazy="selectin", viewonly=True)

    @property
    def photos(self):
        from ..services.product_images import describe
        return describe(self)

    @property
    def image_url(self):
        return self.photos[0]["url"] if self.photos else None

class AIAnalysis(Base):
    __tablename__ = "ai_analyses"
    id: Mapped[int] = mapped_column(primary_key=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), index=True)
    image_paths: Mapped[list] = mapped_column(JSON, default=list)
    result: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(30), default="pending_review")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

class ProductPhoto(Base):
    __tablename__ = "product_photos"
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), primary_key=True)
    object_key: Mapped[str] = mapped_column(String(300))


class ProductGallery(Base):
    """Ordered photo references. An empty list records an intentional removal."""
    __tablename__ = "product_galleries"
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), primary_key=True)
    images: Mapped[list] = mapped_column(JSON, default=list)
    revision: Mapped[int] = mapped_column(default=1, nullable=False)
    __mapper_args__ = {"version_id_col": revision}

class Customer(Base):
    __tablename__ = "customers"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), index=True)
    full_name: Mapped[str] = mapped_column(Text)
    email: Mapped[str] = mapped_column(Text)
    phone: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

class Transaction(Base):
    __tablename__ = "transactions"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), index=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id"), index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    transaction_ref: Mapped[str] = mapped_column(String(100), unique=True)
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    unit_price: Mapped[float] = mapped_column(Numeric(10, 2))
    total_amount: Mapped[float] = mapped_column(Numeric(10, 2))
    payment_method: Mapped[str] = mapped_column(String(30))
    status: Mapped[str] = mapped_column(String(30))
    purchased_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class PickupLanguage(Base):
    __tablename__ = "pickup_languages"
    order_id: Mapped[str] = mapped_column(ForeignKey("pickup_orders.id", ondelete="CASCADE"), primary_key=True)
    locale: Mapped[str] = mapped_column(String(8))


class PickupOrder(Base):
    __tablename__ = "pickup_orders"
    __table_args__ = (UniqueConstraint("shop_id", "request_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), index=True)
    request_id: Mapped[str] = mapped_column(String(36))
    source: Mapped[str] = mapped_column(String(16), default="app", server_default="app")
    pickup_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    customer_name: Mapped[str] = mapped_column(String(100))
    voice: Mapped[PickupLanguage | None] = relationship(lazy="selectin", cascade="all, delete-orphan")
    status: Mapped[str] = mapped_column(String(24), default="placed")
    total: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class PickupItem(Base):
    __tablename__ = "pickup_items"
    __table_args__ = (UniqueConstraint("order_id", "product_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[str] = mapped_column(ForeignKey("pickup_orders.id"), index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    product: Mapped[Product] = relationship(lazy="selectin", viewonly=True)
    name: Mapped[str] = mapped_column(String(240))
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    unit_price: Mapped[Decimal] = mapped_column(Numeric(10, 2))


# Supabase exposes the public schema through its API. Direct connections from
# the table owner keep access while public roles have no policies on these rows.
for model in (PickupOrder, PickupItem, ProductPhoto, ProductGallery, PickupLanguage):
    event.listen(
        model.__table__, "after_create",
        DDL("ALTER TABLE %(fullname)s ENABLE ROW LEVEL SECURITY").execute_if(dialect="postgresql"),
    )
