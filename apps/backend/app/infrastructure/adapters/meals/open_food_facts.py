import asyncio
from typing import Annotated

import httpx
from pydantic import BaseModel, Field, StringConstraints, ValidationError

from app.domain.errors import FoodLookupUnavailable, InvalidMeal, NotFound
from app.domain.meals import FoodLabel, MealUnit

Kcal = Annotated[float, Field(ge=0, le=10000, strict=True)]


# nnkienn: đọc riêng chỉ số calo theo khẩu phần từ nhãn nguồn
class Nutriments(BaseModel):
    per_serving: Kcal | None = Field(None, alias="energy-kcal_serving")
    per_100: Kcal | None = Field(None, alias="energy-kcal_100g")


# nnkienn: chỉ tin các trường tên, mô tả phần ăn và kcal được nguồn cung cấp
class Product(BaseModel):
    product_name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)
    ]
    serving_size: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
    ] | None = None
    product_quantity_unit: str | None = None
    serving_quantity_unit: str | None = None
    nutriments: Nutriments


# nnkienn: tra mã công khai qua máy chủ và không chuyển thông tin hồ sơ ra ngoài
class OpenFoodFacts:
    def __init__(self, client: httpx.AsyncClient) -> None:
        self.client = client

    # nnkienn: dùng khẩu phần ghi trên nhãn hoặc đơn vị xác định được của dữ liệu theo 100
    async def by_barcode(self, barcode: str) -> FoodLabel:
        try:
            async with asyncio.timeout(5):
                response = await self.client.get(
                    f"/api/v2/product/{barcode}.json",
                    params={"fields": (
                        "product_name,serving_size,product_quantity_unit,"
                        "serving_quantity_unit,nutriments"
                    )},
                )
            if response.status_code == 404:
                raise NotFound("Chưa tìm thấy sản phẩm. Bạn có thể nhập thông tin trên nhãn.")
            response.raise_for_status()
            payload = response.json()
        except (httpx.HTTPError, TimeoutError, ValueError) as error:
            raise FoodLookupUnavailable("Tạm thời không tra được mã vạch.") from error

        if not isinstance(payload, dict):
            raise FoodLookupUnavailable("Nguồn mã vạch trả dữ liệu không hợp lệ.")
        if payload.get("status") == 0:
            raise NotFound("Chưa tìm thấy sản phẩm. Bạn có thể nhập thông tin trên nhãn.")
        if payload.get("status") != 1:
            raise FoodLookupUnavailable("Nguồn mã vạch trả dữ liệu không hợp lệ.")

        try:
            product = Product.model_validate(payload.get("product"))
        except ValidationError as error:
            raise InvalidMeal("Thiếu calo theo khẩu phần. Hãy nhập thông tin trên nhãn.") from error
        unit: MealUnit
        if product.serving_size and product.nutriments.per_serving is not None:
            unit, reference_amount, calories = "serving", 1, product.nutriments.per_serving
        else:
            units = {value.lower() for value in (
                product.product_quantity_unit, product.serving_quantity_unit
            ) if value}
            calories = product.nutriments.per_100
            if calories is None or units not in ({"g"}, {"ml"}):
                raise InvalidMeal("Thiếu đơn vị hoặc calo trên nhãn. Hãy nhập thủ công.")
            unit, reference_amount = ("g" if units == {"g"} else "ml"), 100
        return FoodLabel(
            product.product_name, calories, reference_amount, unit,
            product.serving_size, barcode, f"https://world.openfoodfacts.org/product/{barcode}",
        )
