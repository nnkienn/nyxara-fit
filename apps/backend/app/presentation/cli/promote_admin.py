import argparse
import asyncio
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_service_settings
from app.domain.auth.accounts import Role, is_staff
from app.infrastructure.adapters.auth.store import SQLAuthStore
from app.infrastructure.database import create_database_engine

VALID_ROLES: tuple[Role, ...] = ("admin", "content_admin", "privacy_admin", "user")


# nnkienn: chỉ người vận hành backend có thể cấp hoặc hạ vai trò quản trị cho tài khoản
async def set_role(email: str, role: Role = "admin") -> None:
    engine = create_database_engine(get_service_settings())
    try:
        async with AsyncSession(engine) as db:
            store = SQLAuthStore(db)
            async with store.transaction():
                account = await store.account_by_email(email.strip().casefold(), lock=True)
                if account is None:
                    raise SystemExit("Không tìm thấy tài khoản.")
                if is_staff(role) and (not account.email_verified or not account.password_hash):
                    raise SystemExit("Cần tài khoản mật khẩu đã xác minh email.")
                if account.role != role:
                    account.role = role
                    await store.revoke_sessions(account.id, datetime.now(UTC))
    finally:
        await engine.dispose()
    if role == "user":
        print("Đã hạ về vai trò user và thu hồi phiên đăng nhập hiện tại.")
    else:
        print(
            f"Đã cấp vai trò {role}. Đăng nhập lại và hoàn tất xác thực hai bước để vào quản trị."
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Cấp hoặc hạ quyền quản trị Nyxara Fit.")
    parser.add_argument("email", help="Email của tài khoản")
    group = parser.add_mutually_exclusive_group()
    group.add_argument(
        "--role",
        choices=VALID_ROLES,
        default="admin",
        help="Vai trò cần gán (mặc định: admin; chọn user để hạ quyền)",
    )
    group.add_argument(
        "--demote",
        action="store_true",
        help="Hạ tài khoản về vai trò user và thu hồi phiên",
    )
    args = parser.parse_args()
    target_role: Role = "user" if args.demote else args.role
    asyncio.run(set_role(args.email, target_role))
