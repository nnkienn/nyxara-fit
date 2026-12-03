import argparse
import asyncio
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_service_settings
from app.infrastructure.adapters.auth.store import SQLAuthStore
from app.infrastructure.database import create_database_engine


# nnkienn: chỉ người vận hành backend có thể cấp quyền quản trị cho email đã xác minh
async def promote(email: str) -> None:
    engine = create_database_engine(get_service_settings())
    try:
        async with AsyncSession(engine) as db:
            store = SQLAuthStore(db)
            async with store.transaction():
                account = await store.account_by_email(email.strip().casefold(), lock=True)
                if account is None or not account.email_verified or not account.password_hash:
                    raise SystemExit("Cần tài khoản mật khẩu đã xác minh email.")
                if account.role != "admin":
                    account.role = "admin"
                    await store.revoke_sessions(account.id, datetime.now(UTC))
    finally:
        await engine.dispose()
    print("Đã cấp quyền. Đăng nhập lại và hoàn tất xác thực hai bước để vào quản trị.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Cấp quyền quản trị Nyxara Fit.")
    parser.add_argument("email", help="Email của tài khoản đã xác minh")
    asyncio.run(promote(parser.parse_args().email))
