from datetime import date
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from typing import Annotated

class ProductDraft(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=240)] = ""
    brand: str = Field(default="", max_length=160)
    category: str = Field(default="Uncategorised", max_length=120)
    quantity: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    unit: str = Field(default="pieces", max_length=30)
    quality_note: str = ""
    expiry_date: date | None = None
    batch_number: str = Field(default="", max_length=100)
    barcode: str = Field(default="", max_length=100)
    price: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    field_confidence: dict[str, float] = Field(default_factory=dict)
    review_notes: list[str] = Field(default_factory=list)

class VerifyProductRequest(ProductDraft):
    shop_id: int = 1
    analysis_id: int | None = None
    expected_quantity: float | None = None
    expected_price: float | None = None
    expected_unit: str | None = None

class StockChange(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    product_id: int
    expected_quantity: float | None
    expected_price: float | None
    expected_unit: str
    quantity: float | None = Field(default=None, ge=0)
    price: float | None = Field(default=None, gt=0)


class StockBatch(BaseModel):
    shop_id: int
    changes: list[StockChange] = Field(min_length=1, max_length=10)


class ProductOut(BaseModel):
    image_url: str | None = None
    photos: list[dict] = Field(default_factory=list)
    id: int
    shop_id: int
    name: str
    brand: str
    category: str
    quantity: float | None
    unit: str
    quality_note: str
    expiry_date: date | None
    batch_number: str
    barcode: str
    price: float | None
    status: str
    verified: bool
    model_config = ConfigDict(from_attributes=True)
