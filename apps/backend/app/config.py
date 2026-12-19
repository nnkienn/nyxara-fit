from decimal import Decimal
from functools import lru_cache
from hashlib import sha256
from pathlib import Path
from typing import Annotated, Literal, Self

from cryptography.hazmat.primitives.asymmetric import ec
from pydantic import AnyHttpUrl, Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.domain.push import decode_push_key

TokenPrice = Annotated[Decimal, Field(ge=0, le=1000000, decimal_places=4)]
FOOD_CATALOG_URL = "https://world.openfoodfacts.org"
FIXTURE_DIRECTORY = Path(__file__).resolve().parents[3] / "data" / "fixtures"


# nnkienn: cấu hình Postgres và Redis cho backend
class ServiceSettings(BaseSettings):
    model_config = SettingsConfigDict(hide_input_in_errors=True)

    database_url: str
    redis_url: str
    push_vapid_private_key: SecretStr = SecretStr("")
    push_vapid_subject: str = ""

    # nnkienn: kiểm khóa Web Push ở cả API và worker trước khi nhận đăng ký
    @model_validator(mode="after")
    def validate_web_push(self) -> Self:
        key = self.push_vapid_private_key.get_secret_value()
        subject = self.push_vapid_subject
        if bool(key) != bool(subject):
            raise ValueError("Cần cấu hình cả PUSH_VAPID_PRIVATE_KEY và PUSH_VAPID_SUBJECT.")
        if key:
            self.vapid_private_key()
            if not subject.startswith(("mailto:", "https://")) or any(c.isspace() for c in subject):
                raise ValueError("PUSH_VAPID_SUBJECT phải là địa chỉ mailto hoặc HTTPS.")
        return self

    # nnkienn: chuyển khóa P-256 lưu ở secret thành khóa ký của worker
    def vapid_private_key(self) -> ec.EllipticCurvePrivateKey | None:
        value = self.push_vapid_private_key.get_secret_value()
        if not value:
            return None
        return ec.derive_private_key(int.from_bytes(decode_push_key(value, 32), "big"),
                                     ec.SECP256R1())


# nnkienn: khoá ký và kênh gửi thư của API
class Settings(ServiceSettings):
    auth_signing_key: SecretStr
    auth_totp_key: SecretStr = SecretStr("")
    auth_google_client_id: str = ""
    auth_google_client_secret: SecretStr = SecretStr("")
    auth_facebook_app_id: str = ""
    auth_facebook_app_secret: SecretStr = SecretStr("")
    auth_apple_service_id: str = ""
    auth_apple_app_id: str = ""
    auth_apple_team_id: str = ""
    auth_apple_key_id: str = ""
    auth_apple_private_key: SecretStr = SecretStr("")
    auth_apple_token_key: SecretStr = SecretStr("")
    auth_public_web_url: AnyHttpUrl = AnyHttpUrl("http://localhost:3000")
    auth_email_backend: Literal["console", "smtp"] = "console"
    smtp_host: str = ""
    smtp_port: int = Field(default=587, ge=1, le=65535)
    smtp_username: str = ""
    smtp_password: SecretStr = SecretStr("")
    smtp_from: str = ""
    ai_prices_per_million: dict[str, tuple[TokenPrice, TokenPrice]] = {}
    ai_daily_budget_usd: Decimal = Field(default=Decimal("5"), gt=0)
    ai_error_threshold_pct: float = Field(default=10, ge=0, le=100)
    llm_local_base_url: AnyHttpUrl | Literal[""] = ""
    llm_chat_model: str = ""
    llm_vision_model: str = ""
    llm_embedding_model: str = "bge-m3"
    llm_rerank_url: AnyHttpUrl | Literal[""] = ""
    llm_backup_base_url: AnyHttpUrl | Literal[""] = ""
    llm_backup_model: str = ""
    llm_backup_embedding_model: str = ""
    llm_backup_embedding_dimensions: int | None = Field(default=None, gt=0)
    llm_backup_provider: str = Field(default="", max_length=100)
    llm_backup_api_key: SecretStr = SecretStr("")
    llm_backup_daily_limit: int | None = Field(default=None, gt=0)
    demo_account_email: SecretStr = SecretStr("")
    demo_account_password: SecretStr = SecretStr("")
    fit_controller_name: str = ""
    fit_contact_email: str = ""

    # nnkienn: compose truyền biến rỗng cho trường số chưa đặt
    @field_validator("llm_backup_daily_limit", "llm_backup_embedding_dimensions", mode="before")
    @classmethod
    def empty_number(cls, value: object) -> object:
        return None if value == "" else value

    # nnkienn: dùng cùng model cho chỉ mục món, seed và truy vấn USDA
    @property
    def food_embedding_model(self) -> str:
        if not self.llm_local_base_url and self.llm_backup_embedding_model:
            return self.llm_backup_embedding_model
        return self.llm_embedding_model

    # nnkienn: thay nội dung thông báo, nhà cung cấp hoặc máy đích thì yêu cầu người dùng chọn lại
    @property
    def ai_backup_notice(self) -> str | None:
        if not self.llm_backup_base_url:
            return None
        data = f"fit-ai-backup-v2\n{self.llm_backup_provider}\n{self.llm_backup_base_url}"
        return sha256(data.encode()).hexdigest()

    # nnkienn: cấu hình dự phòng đầy đủ và giới hạn kết nối bên thứ ba qua HTTPS
    @model_validator(mode="after")
    def validate_ai_backup(self) -> Self:
        url = self.llm_backup_base_url
        fields = (url, self.llm_backup_model.strip(), self.llm_backup_provider.strip(),
                  self.llm_backup_api_key.get_secret_value().strip())
        if (any(fields) or self.llm_backup_embedding_model) and not all(fields):
            raise ValueError("Cần đủ LLM_BACKUP_BASE_URL, MODEL, PROVIDER và API_KEY.")
        if self.llm_backup_embedding_model != self.llm_backup_embedding_model.strip():
            raise ValueError("LLM_BACKUP_EMBEDDING_MODEL không được thừa khoảng trắng.")
        if self.llm_backup_embedding_dimensions is not None and not self.llm_backup_embedding_model:
            raise ValueError("LLM_BACKUP_EMBEDDING_DIMENSIONS cần LLM_BACKUP_EMBEDDING_MODEL.")
        if url and self.llm_backup_daily_limit is None:
            raise ValueError("Cần LLM_BACKUP_DAILY_LIMIT khi bật API dự phòng.")
        if url and (url.scheme != "https" or url.username or url.password or url.query
                    or url.fragment):
            raise ValueError("LLM_BACKUP_BASE_URL phải là URL HTTPS không có thông tin đăng nhập.")
        return self

    # nnkienn: kiểm tra khoá, HTTPS và cấu hình email ngay khi khởi động
    @model_validator(mode="after")
    def validate_auth(self) -> Self:
        if len(self.auth_signing_key.get_secret_value().encode()) < 32:
            raise ValueError("AUTH_SIGNING_KEY cần ít nhất 32 byte.")
        url = self.auth_public_web_url
        loopback = url.host in ("localhost", "127.0.0.1", "[::1]")
        if url.query or url.fragment or url.username or url.password:
            raise ValueError("AUTH_PUBLIC_WEB_URL cần là URL gốc của frontend.")
        if not loopback and url.scheme != "https":
            raise ValueError("AUTH_PUBLIC_WEB_URL phải dùng HTTPS ngoài localhost.")
        if self.auth_email_backend == "console" and not loopback:
            raise ValueError("AUTH_EMAIL_BACKEND=console chỉ dùng với frontend local.")
        if self.auth_email_backend == "smtp" and not all(
            (
                self.smtp_host,
                self.smtp_username,
                self.smtp_password.get_secret_value(),
                self.smtp_from,
            )
        ):
            raise ValueError("Cần SMTP_HOST, SMTP_USERNAME, SMTP_PASSWORD và SMTP_FROM.")
        return self

    # nnkienn: bắt buộc khai báo bên kiểm soát dữ liệu và email liên hệ khi chạy production
    @model_validator(mode="after")
    def validate_data_controller(self) -> Self:
        self.fit_controller_name = self.fit_controller_name.strip()
        self.fit_contact_email = self.fit_contact_email.strip()
        loopback = self.auth_public_web_url.host in ("localhost", "127.0.0.1", "[::1]")
        if not loopback and (not self.fit_controller_name or not self.fit_contact_email):
            raise ValueError(
                "Cần cấu hình FIT_CONTROLLER_NAME và FIT_CONTACT_EMAIL khi chạy production."
            )
        if self.fit_contact_email and (
            "@" not in self.fit_contact_email or any(c.isspace() for c in self.fit_contact_email)
        ):
            raise ValueError("FIT_CONTACT_EMAIL không hợp lệ.")
        return self

    # nnkienn: chỉ cấu hình model trên máy backend hoặc máy chủ của container
    @model_validator(mode="after")
    def validate_local_llm(self) -> Self:
        url = self.llm_local_base_url
        if bool(url) != bool(self.llm_chat_model):
            raise ValueError("Cần cấu hình cả LLM_LOCAL_BASE_URL và LLM_CHAT_MODEL.")
        if self.llm_vision_model and not url:
            raise ValueError("LLM_VISION_MODEL cần LLM_LOCAL_BASE_URL.")
        local_hosts = {
            "localhost", "127.0.0.1", "[::1]", "host.containers.internal", "host.docker.internal",
        }
        if url and (
            url.host not in local_hosts
            or url.path not in {"/v1", "/v1/"}
            or url.username or url.password or url.query or url.fragment
        ):
            raise ValueError("LLM_LOCAL_BASE_URL phải là endpoint /v1 của Ollama trên máy local.")
        rerank = self.llm_rerank_url
        if rerank and (
            rerank.host not in local_hosts | {"reranker"}
            or rerank.path not in {"", "/", None}
            or rerank.username or rerank.password or rerank.query or rerank.fragment
        ):
            raise ValueError("LLM_RERANK_URL phải trỏ đến reranker nội bộ.")
        for model in (
            self.llm_chat_model, self.llm_embedding_model,
            self.llm_vision_model,
        ):
            if model.strip().casefold().endswith((":cloud", "-cloud")):
                raise ValueError("Model Ollama phải được cài trên máy local.")
        return self


# nnkienn: cấu hình API đọc một lần từ môi trường
@lru_cache
def get_settings() -> Settings:
    return Settings()


# nnkienn: worker và migration dùng cấu hình chung không có khoá JWT
@lru_cache
def get_service_settings() -> ServiceSettings:
    return ServiceSettings()
