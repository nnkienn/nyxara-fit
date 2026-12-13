# Chạy thật Nyxara Fit

Một máy Linux có Docker Compose hoặc Podman Compose. Không mở cổng nào ra Internet: Cloudflare Tunnel đi từ máy ra ngoài.

```text
người dùng ─HTTPS─> Cloudflare ─tunnel─> cloudflared ─> web:3000 (Next) ─/api─> api:8000 ─> postgres, redis
                                                                                   worker, beat
```

- Web, PWA và app Expo dùng chung một tên miền. Web chuyển `/api/*` sang API trong mạng nội bộ, nên app Expo đặt
  `EXPO_PUBLIC_API_URL=https://<tên miền>/api`.
- `compose.prod.yml` gán IP cố định trong mạng nội bộ (`10.89.40.0/24`): web chỉ tin `CF-Connecting-IP` từ cloudflared, API
  chỉ tin `X-Forwarded-For` từ web. Đổi subnet nếu máy đã dùng dải này, nhớ đổi cả hai IP trong file.

## 1. Chuẩn bị

1. **Tên miền** đã đưa vào Cloudflare. Vào Zero Trust → Networks → Tunnels, tạo tunnel loại cloudflared, chép token.
   Ở tab Public Hostname, thêm `<tên miền>` trỏ tới `http://web:3000`.
2. **Email** (mã xác minh, quên mật khẩu). Chọn một:
   - Resend: thêm tên miền, tạo bản ghi DNS SPF/DKIM theo hướng dẫn, tạo API key. Gói miễn phí giới hạn số thư mỗi ngày.
   - Brevo: xác minh tên miền gửi, lấy SMTP login và SMTP key ở mục SMTP & API.
3. **AI**: máy chạy thật không có GPU nên để trống `LLM_LOCAL_*` và đặt `LLM_BACKUP_*` bằng API tương thích OpenAI có
   hỗ trợ ảnh và `response_format` json_schema. `LLM_BACKUP_DAILY_LIMIT` là trần số lần gọi mỗi ngày trên toàn hệ thống,
   chặn chi phí vượt dự tính. Chỉ hồ sơ đã đồng ý dùng AI bên thứ ba mới được gửi sang.

## 2. Cấu hình

```sh
cp .env.example .env.production
chmod 600 .env.production
sed -i '/^\(AUTH_SIGNING_KEY\|AUTH_TOTP_KEY\|POSTGRES_PASSWORD\)=/d' .env.production
python3 -c 'import secrets; print("AUTH_SIGNING_KEY=" + secrets.token_urlsafe(48))' >> .env.production
python3 -c 'import base64, os; print("AUTH_TOTP_KEY=" + base64.urlsafe_b64encode(os.urandom(32)).decode())' >> .env.production
python3 -c 'import secrets; print("POSTGRES_PASSWORD=" + secrets.token_hex(24))' >> .env.production
```

Sửa trong `.env.production`:

| Biến | Giá trị |
|---|---|
| `AUTH_PUBLIC_WEB_URL` | `https://<tên miền>` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM` | theo Resend hoặc Brevo, xem `.env.example` |
| `LLM_BACKUP_BASE_URL`, `LLM_BACKUP_MODEL`, `LLM_BACKUP_PROVIDER`, `LLM_BACKUP_API_KEY`, `LLM_BACKUP_DAILY_LIMIT` | nhà cung cấp AI đã chọn |
| `TUNNEL_TOKEN` | token tunnel ở bước 1 |
| `PUSH_VAPID_PRIVATE_KEY`, `PUSH_VAPID_SUBJECT` | khi bật nhắc tập trên web |

Giữ nguyên `AUTH_TOTP_KEY` và `POSTGRES_PASSWORD` giữa các lần triển khai. `.env.production` không được commit.

## 3. Chạy

```sh
make prod-up      # build image, migration, chạy api, worker, beat, web và cloudflared
make prod-seed    # nạp danh mục bài tập công khai, chạy một lần và sau khi cập nhật fixture
make prod-logs
```

Với Podman thêm `COMPOSE='podman compose'` (hoặc `COMPOSE=podman-compose`). Cập nhật bản mới: `git pull` rồi `make prod-up`.
Cấp quyền quản trị cho tài khoản đã xác minh email:

```sh
docker compose --env-file .env.production -f compose.yml -f compose.prod.yml run --rm --no-deps api \
  python -m app.presentation.cli.promote_admin <email>
```

## 4. Sao lưu

`make prod-backup` ghi bản `pg_dump` vào `~/nyxara-fit-backups` (đổi bằng `BACKUP_DIR=`), quyền 700. Đây là dữ liệu sức khoẻ:
không để trong repo, mã hoá khi chép ra máy khác. Khôi phục:

```sh
docker compose --env-file .env.production -f compose.yml -f compose.prod.yml exec -T postgres \
  pg_restore -U fit -d fit --clean --if-exists < ~/nyxara-fit-backups/<tệp>.dump
```

## 5. Tìm món khi chỉ dùng API AI

- Đặt `LLM_BACKUP_EMBEDDING_MODEL` (và `LLM_BACKUP_EMBEDDING_DIMENSIONS` nếu model cho chọn số chiều) để có tìm món theo
  nghĩa và ước tính món ngoài kho. Kho món công khai được gửi đi để dựng chỉ mục; câu tìm của người dùng chỉ gửi khi hồ sơ
  đã đồng ý dùng AI bên thứ ba, hồ sơ khác vẫn tìm theo chữ.
- Nạp USDA một lần (và mỗi khi đổi model hoặc số chiều):
  `docker compose --env-file .env.production -f compose.yml -f compose.prod.yml run --rm --no-deps api python -m app.presentation.cli.seed_usda`
