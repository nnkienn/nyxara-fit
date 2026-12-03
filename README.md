# Nyxara Fit

Trợ lý sức khoẻ có AI cho mọi lứa tuổi: tính nhu cầu ăn uống, lên bài tập và chỉ cách tập, nhắc lịch, rồi tự chỉnh lộ trình
theo dữ liệu thật của từng người. LLM chạy local; mọi con số do code tính và có test.

- [Đặc tả sản phẩm](docs/product/00-tong-quan.md)
- [Phạm vi và danh sách task P0](docs/product/01-p0-mvp.md)
- [Kiến trúc hệ thống](docs/architecture/system-design.md)
- Luật cho coding agent: [AGENTS.md](AGENTS.md)

## Cấu trúc repo

- `apps/backend`, `apps/web` và `apps/mobile` chứa ba ứng dụng có điểm khởi động riêng.
- `packages/shared` chứa hợp đồng OpenAPI, client API, chữ giao diện và theme dùng chung.
- `data/fixtures` chứa danh mục và ảnh bài tập công khai. `docs` chứa đặc tả, kiến trúc và giấy phép dữ liệu.
- `Makefile`, `compose.yml` và `.github/workflows` điều phối chạy local và CI.

## Chạy local

Cần Docker Compose hoặc Podman Compose và Node.js 22 với pnpm. Cài workspace bằng `pnpm install --frozen-lockfile`.

```sh
cp .env.example .env
chmod 600 .env
python3 -c 'import secrets; print("AUTH_SIGNING_KEY=" + secrets.token_urlsafe(32))' >> .env
make up       # Postgres + pgvector, Redis, migration, API, worker và beat
make seed-exercises
make test
make lint
make down
```

API ở `http://localhost:8000`, OpenAPI ở `/docs`. Có thể đặt cổng khác bằng `API_PORT` trong `.env`.
Với Podman, thêm `COMPOSE='podman compose'` vào lệnh Make.
Chạy riêng test danh mục bằng `make test FILE=apps/backend/tests/integration/test_exercise_catalog.py`.
Chạy riêng test một hàm lõi bằng `make test-hand FILE=tests/hand_coded/test_calc_targets.py`.

### Web và app

- Sau `make up` và `make seed-exercises`, mở web bằng `make web-dev`. Web gọi API qua
  cùng origin. Khi API dùng cổng khác, đặt `FIT_API_URL` cho tiến trình Next.js.
- Đăng ký trên web, nhập mã xác minh, đồng ý xử lý dữ liệu, nhập hồ sơ rồi trả lời sàng lọc.
  Sau khi U1 được hoàn tất, bấm **Tạo lộ trình** để tạo tuần hiện tại và mở từng hướng dẫn.
- App dùng Expo Go SDK 58. Tạo `apps/mobile/.env` từ `apps/mobile/.env.example` và đặt URL HTTPS
  của API, bao gồm tiền tố nếu có, rồi chạy `make mobile-dev`. Đăng nhập bằng tài khoản đã
  thiết lập hồ sơ trên web.
- `make openapi` sinh lại kiểu API trong `packages/shared/src/api/generated.ts`. Chạy
  `make typecheck` để kiểm tra các gói TypeScript.

### Xác thực

- Web lấy mã qua `GET /auth/csrf` và gửi trong header `X-CSRF-Token` cho các lệnh ghi.
  API cấp cookie phiên `Secure`, `HttpOnly`, `SameSite=Lax`. Dùng cùng origin HTTPS cho web và API.
- Mobile gửi `X-Client: mobile` cho request ghi. Lưu token bằng SecureStore và gửi access token
  trong `Authorization: Bearer …`.
- Nhận thư dev bằng `docker compose logs -f api` hoặc `podman compose logs -f api`. Với frontend
  ngoài localhost, cấu hình `AUTH_EMAIL_BACKEND=smtp`, các biến `SMTP_*`, và `AUTH_PUBLIC_WEB_URL`
  là URL HTTPS của web. Link đặt lại đưa token trong fragment `#token=…` để frontend gửi bằng
  `POST /auth/reset-password`.

> Trạng thái: đang dựng (P0, hạn 22/12/2026).
>
> Thông tin trong app chỉ để tham khảo, không thay thế tư vấn y tế.
