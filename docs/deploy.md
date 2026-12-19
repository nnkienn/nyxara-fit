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
| `FIT_CONTROLLER_NAME` | tên cá nhân/tổ chức là bên kiểm soát dữ liệu trên màn đồng ý và trang `/privacy`, `/terms` (bắt buộc ở production) |
| `FIT_CONTACT_EMAIL` | email liên hệ công khai của bên kiểm soát dữ liệu trên màn đồng ý và trang `/privacy`, `/terms` (bắt buộc ở production) |
| `PUSH_VAPID_PRIVATE_KEY`, `PUSH_VAPID_SUBJECT` | khi bật nhắc tập trên web |
| `AUTH_GOOGLE_CLIENT_ID`, `AUTH_GOOGLE_CLIENT_SECRET` | khi bật đăng nhập Google |
| `AUTH_APPLE_SERVICE_ID`, `AUTH_APPLE_APP_ID`, `AUTH_APPLE_TEAM_ID`, `AUTH_APPLE_KEY_ID`, `AUTH_APPLE_PRIVATE_KEY`, `AUTH_APPLE_TOKEN_KEY` | khi bật Sign in with Apple trên web, Android và iOS |
| `AUTH_FACEBOOK_APP_ID`, `AUTH_FACEBOOK_APP_SECRET` | khi bật Facebook Login và webhook xóa dữ liệu Meta |

Giữ nguyên `AUTH_TOTP_KEY` và `POSTGRES_PASSWORD` giữa các lần triển khai. `.env.production` không được commit.

## 3. Chạy

```sh
make prod-up      # build image, migration, chạy api, worker, beat, web và cloudflared
make prod-seed    # nạp danh mục bài tập công khai, chạy một lần và sau khi cập nhật fixture
make prod-logs
```

Với Podman thêm `COMPOSE='podman compose'` (hoặc `COMPOSE=podman-compose`). Cập nhật bản mới: `git pull` rồi `make prod-up`.
Cấp hoặc hạ vai trò quản trị cho tài khoản đã xác minh email (mọi lần đổi vai trò đều tự thu hồi phiên hiện tại; mọi vai trò quản trị đều bắt buộc bật 2FA):

```sh
# Quản trị toàn quyền (mặc định --role admin)
docker compose --env-file .env.production -f compose.yml -f compose.prod.yml run --rm --no-deps api \
  python -m app.presentation.cli.promote_admin <email> --role admin

# Quản trị nội dung (duyệt video, món ăn, xem chỉ số & chi phí AI gộp)
docker compose --env-file .env.production -f compose.yml -f compose.prod.yml run --rm --no-deps api \
  python -m app.presentation.cli.promote_admin <email> --role content_admin

# Quản trị quyền riêng tư (hàng chờ /admin/privacy, tra bằng chứng đồng ý, xem nhật ký admin)
docker compose --env-file .env.production -f compose.yml -f compose.prod.yml run --rm --no-deps api \
  python -m app.presentation.cli.promote_admin <email> --role privacy_admin

# Hạ về người dùng thường và thu hồi mọi phiên
docker compose --env-file .env.production -f compose.yml -f compose.prod.yml run --rm --no-deps api \
  python -m app.presentation.cli.promote_admin <email> --demote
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

## 6. Cấu hình đăng nhập Google, Apple và Facebook đúng quy định nền tảng

1. **Google Auth Platform (Google Cloud Console)**:
   - Xác minh tên miền gốc `<tên miền>` trên Google Search Console.
   - Khai báo Authorized Redirect URI: `https://<tên miền>/api/auth/oauth/google/callback`.
   - Cấu hình Homepage `https://<tên miền>`, Privacy Policy `https://<tên miền>/privacy`, Terms `https://<tên miền>/terms` và nộp **Brand Verification** (phạm vi tối thiểu `openid email`).
2. **Sign in with Apple (Apple Developer Portal)**:
   - Bật **Sign in with Apple** cho App ID `com.nyxara.fit` (`AUTH_APPLE_APP_ID`).
   - Tạo Services ID (`AUTH_APPLE_SERVICE_ID`), xác minh tên miền `<tên miền>`, khai báo Return URL `https://<tên miền>/api/auth/oauth/apple/callback` và **Server-to-Server Notification Endpoint** `https://<tên miền>/api/auth/oauth/apple/notifications`.
   - Vào **Certificates, Identifiers & Profiles → More → Sign in with Apple for Email Communication**, đăng ký tên miền gửi `SMTP_FROM` cùng SPF/DKIM để gửi được email tới địa chỉ `@privaterelay.appleid.com`.
   - Giữ cố định `AUTH_APPLE_TOKEN_KEY` (Fernet) giữa các lần triển khai để luôn giải mã và thu hồi được mã Apple khi người dùng xóa tài khoản.
3. **Facebook Login (Meta for Developers — chỉ cần khi bật Facebook)**:
   - Hoàn tất Business Verification để chuyển ứng dụng sang Live mode.
   - Khai báo Valid OAuth Redirect URI: `https://<tên miền>/api/auth/oauth/facebook/callback`.
   - Khai báo Privacy Policy `https://<tên miền>/privacy`, Terms `https://<tên miền>/terms`, **Data Deletion Callback URL** `https://<tên miền>/api/auth/oauth/facebook/data-deletion` và **Deauthorize Callback URL** `https://<tên miền>/api/auth/oauth/facebook/deauthorize`.
   - Bật **App Secret Proof** trong Settings → Advanced. App mobile dùng trình duyệt hệ thống (`ASWebAuthenticationSession` / Chrome Custom Tabs) nên không nhúng Facebook Native SDK và không phát sinh tracking ATT trên iOS.
4. **Khai báo Store & pháp lý Việt Nam**:
   - Đặt đủ `FIT_CONTROLLER_NAME` và `FIT_CONTACT_EMAIL` trong `.env.production` (API từ chối khởi động ngoài localhost nếu thiếu).
   - Google Play Data safety: điền URL xóa tài khoản `https://<tên miền>/delete-account`.
   - Luật BVDLCN 91/2025/QH15 & NĐ 356/2025/NĐ-CP: lập hồ sơ đánh giá tác động xử lý dữ liệu cá nhân (DPIA, Điều 21 Luật 91) trong vòng **60 ngày kể từ ngày đầu tiên xử lý dữ liệu cá nhân** và hồ sơ đánh giá tác động chuyển dữ liệu xuyên biên giới (TIA, Điều 20 Luật 91) trong vòng **60 ngày kể từ ngày đầu tiên chuyển dữ liệu xuyên biên giới** gửi Cục A05 (Bộ Công an). Ngày mở beta có dữ liệu thật của người dùng là **ngày 0**. Xem chi tiết ở `docs/product/06-tuan-thu-du-lieu.md` và `docs/ops/luong-du-lieu.md`.
