from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Table,
    Text,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.types import UserDefinedType

from app.infrastructure.adapters.auth.models import profiles
from app.infrastructure.database import Base

# nnkienn: lưu giá trị từng món tại lúc lập nháp để dữ liệu nguồn đổi không làm đổi nhật ký
meal_logs = Table(
    "meal_logs",
    Base.metadata,
    Column("id", Uuid, primary_key=True),
    Column("profile_id", Uuid, ForeignKey(profiles.c.id, ondelete="CASCADE"), nullable=False),
    Column("day", Date, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("confirmed_at", DateTime(timezone=True)),
    Column("items", JSONB, nullable=False),
    Column("calories", Integer, nullable=False),
    Column("macros", JSONB, nullable=False, server_default=text("'{}'::jsonb")),
    Column("meal_type", Text),
    Column("client_id", Uuid),
    Column("photo_first_changed", Boolean),
    Column("confirmed_unusual", Boolean, nullable=False, server_default=text("false")),
    UniqueConstraint("profile_id", "client_id", name="uq_meal_logs_profile_client_id"),
    CheckConstraint("calories >= 0", name="ck_meal_logs_calories"),
    CheckConstraint(
        "meal_type IN ('breakfast', 'lunch', 'dinner', 'snack')", name="ck_meal_logs_meal_type",
    ),
    Index("ix_meal_logs_profile_day", "profile_id", "day"),
)

# nnkienn: lấy chủ sở hữu trực tiếp từ bữa đã đánh dấu
meal_favorites = Table(
    "meal_favorites", Base.metadata,
    Column("meal_id", Uuid, ForeignKey(meal_logs.c.id, ondelete="CASCADE"), primary_key=True),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=text("now()")),
)

# nnkienn: số gram một đơn vị (chén, quả…) theo lần xác nhận gần nhất của hồ sơ
meal_portions = Table(
    "meal_portions",
    Base.metadata,
    Column("profile_id", Uuid, ForeignKey(profiles.c.id, ondelete="CASCADE"), primary_key=True),
    Column("food_id", Text, primary_key=True),
    Column("unit", Text, primary_key=True),
    Column("grams", Numeric(8, 3), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    CheckConstraint("grams > 0 AND grams <= 3000", name="ck_meal_portions_grams"),
)


# nnkienn: trạng thái thẻ món gợi ý thống nhất qua các thiết bị của hồ sơ
meal_rescue_preferences = Table(
    "meal_rescue_preferences",
    Base.metadata,
    Column("profile_id", Uuid, ForeignKey(profiles.c.id, ondelete="CASCADE"), primary_key=True),
    Column("enabled", Boolean, nullable=False),
    Column("hidden_on", Date),
    Column("history", JSONB, nullable=False),
)



# nnkienn: bản ghi công thức chuẩn của dự án, không lưu calo tính sẵn
dishes = Table(
    "dishes",
    Base.metadata,
    Column("id", Text, primary_key=True),
    Column("name_vi", Text, nullable=False),
    Column("aliases", ARRAY(Text), nullable=False),
    Column("ingredients", JSONB, nullable=False),
    Column("portions", JSONB, nullable=False),
    Column("options", JSONB, nullable=False),
    Column("suggestible", Boolean, nullable=False),
    Column("steps", ARRAY(Text), nullable=False),
    Column("source", Text, nullable=False),
)



# nnkienn: kiểu vector của extension PostgreSQL có sẵn
class Vector(UserDefinedType):
    cache_ok = True

    # nnkienn: dùng vector không cố định chiều theo model đã seed
    def get_col_spec(self, **kwargs):
        return "vector"


# nnkienn: lưu các bản ghi USDA và vector theo phiên bản model embedding
usda_foods = Table(
    "usda_foods", Base.metadata,
    Column("fdc_id", Integer, primary_key=True),
    Column("name", Text, nullable=False),
    Column("release", Text, nullable=False),
    Column("kcal", Float),
    Column("protein_g", Float),
    Column("fat_g", Float),
    Column("carb_g", Float),
    Column("embedding_model", Text, nullable=False),
    Column("embedding", Vector(), nullable=False),
)


# nnkienn: kết quả phân tích đã qua kiểm tra, chỉ khóa theo tên món chuẩn hoá
dish_estimates = Table(
    "dish_estimates", Base.metadata,
    Column("id", Uuid, primary_key=True),
    Column("name_key", Text, nullable=False, unique=True),
    Column("data", JSONB, nullable=False),
)


# nnkienn: hàng chờ công thức, quyết định chỉ do quản trị viên thực hiện
dish_candidates = Table(
    "dish_candidates", Base.metadata,
    Column("estimate_id", ForeignKey(dish_estimates.c.id), primary_key=True),
    Column("status", Text, nullable=False, server_default="pending"),
    CheckConstraint("status IN ('pending', 'approved', 'rejected')",
                    name="ck_dish_candidates_status"),
)


# nnkienn: tách xác nhận riêng của hồ sơ khỏi kho món công khai
dish_candidate_votes = Table(
    "dish_candidate_votes", Base.metadata,
    Column("estimate_id", ForeignKey(dish_candidates.c.estimate_id, ondelete="CASCADE"),
           primary_key=True),
    Column("profile_id", ForeignKey(profiles.c.id, ondelete="CASCADE"), primary_key=True),
    Column("grams", Float, nullable=False),
)


# nnkienn: lưu món nhà mình theo hồ sơ
personal_recipes = Table(
    "personal_recipes", Base.metadata,
    Column("id", Uuid, primary_key=True),
    Column("profile_id", Uuid, ForeignKey("profiles.id", ondelete="CASCADE"),
           nullable=False, index=True),
    Column("name", String(80), nullable=False),
    Column("servings", Integer, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    CheckConstraint("length(trim(name)) > 0 AND servings BETWEEN 1 AND 20"),
)


# nnkienn: lưu món nhà mình theo hồ sơ
personal_recipe_items = Table(
    "personal_recipe_items", Base.metadata,
    Column("recipe_id", Uuid, ForeignKey("personal_recipes.id", ondelete="CASCADE"),
           primary_key=True),
    Column("position", Integer, primary_key=True),
    Column("item_id", Uuid, nullable=False, unique=True),
    Column("food_id", Text),
    Column("label", JSONB, nullable=False),
    Column("grams", Float),
    Column("other_amount", Float),
    CheckConstraint("position BETWEEN 0 AND 29"),
    CheckConstraint("num_nonnulls(grams, other_amount) = 1 AND "
                    "coalesce(grams, other_amount) > 0 AND "
                    "coalesce(grams, other_amount) <= 3000"),
)
