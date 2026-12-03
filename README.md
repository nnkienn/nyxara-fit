# Nyxara Fit

Trợ lý sức khoẻ có AI cho mọi lứa tuổi: tính nhu cầu ăn uống, lên bài tập và chỉ cách tập, nhắc lịch, rồi tự chỉnh lộ trình
theo dữ liệu thật của từng người. LLM chạy local; mọi con số do code tính và có test.

- Đặc tả sản phẩm: [docs/product/00-tong-quan.md](docs/product/00-tong-quan.md)
- MVP 3 tuần: [docs/product/01-p0-mvp.md](docs/product/01-p0-mvp.md)
- Luật cho coding agent: [AGENTS.md](AGENTS.md)

## Chạy local

Cần Docker Compose hoặc Podman Compose và Node.js 22 với pnpm. Cài workspace bằng `pnpm install --frozen-lockfile`.

```sh
cp .env.example .env
chmod 600 .env
python3 -c 'import secrets; print("AUTH_SIGNING_KEY=" + secrets.token_urlsafe(32))' >> .env
make up       # Postgres + pgvector, Redis, migration, API, worker và beat
make test
make lint
make down
```

API ở `http://localhost:8000`, OpenAPI ở `/docs`. Có thể đặt cổng khác bằng `API_PORT` trong `.env`.
Với Podman, thêm `COMPOSE='podman compose'` vào lệnh Make.
Chạy riêng test một hàm lõi bằng `make test-hand FILE=tests/hand_coded/test_calc_targets.py`.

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
