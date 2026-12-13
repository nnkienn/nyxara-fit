import argparse
import asyncio
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_service_settings
from app.domain.billing import extend_pro
from app.infrastructure.adapters.auth.store import SQLAuthStore
from app.infrastructure.database import create_database_engine


# nnkienn: cấp thêm ngày Pro cho tài khoản beta đã xác minh
async def grant_pro(email: str, days: int) -> None:
    if days <= 0:
        raise SystemExit("Số ngày phải lớn hơn 0.")
    engine = create_database_engine(get_service_settings())
    try:
        async with AsyncSession(engine) as db:
            store = SQLAuthStore(db)
            async with store.transaction():
                account = await store.account_by_email(email.strip().casefold(), lock=True)
                if account is None or not account.email_verified:
                    raise SystemExit("Cần tài khoản đã xác minh email.")
                extend_pro(account, datetime.now(UTC), days)
    finally:
        await engine.dispose()
    print("Đã cấp thêm ngày Pro.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Cấp Pro cho tài khoản beta.")
    parser.add_argument("email")
    parser.add_argument("days", type=int)
    args = parser.parse_args()
    asyncio.run(grant_pro(args.email, args.days))
