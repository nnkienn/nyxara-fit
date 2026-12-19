# Nyxara Fit

Trợ lý sức khoẻ có AI cho mọi lứa tuổi: tính nhu cầu ăn uống, lên bài tập và chỉ cách tập, nhắc lịch, rồi tự chỉnh lộ trình
theo dữ liệu thật của từng người. LLM chạy local; mọi con số do code tính và có test.

- [Đặc tả sản phẩm](docs/product/00-tong-quan.md)
- [Phạm vi và danh sách task P0](docs/product/01-p0-mvp.md)
- [Kiến trúc hệ thống](docs/architecture/system-design.md)
- Luật cho coding agent: [AGENTS.md](AGENTS.md)

## Cấu trúc repo

- `apps/backend`, `apps/web` và `apps/mobile` chứa ba ứng dụng có điểm khởi động riêng.
- Web dùng `apps/web/src/app` cho route Next.js. Mobile dùng `apps/mobile/app` cho route Expo. Mỗi app đặt màn hình và thành phần nghiệp vụ trong `src/modules`, thành phần dùng chung trong `src/components` và transport trong `src/client`.
- `packages/shared` chứa hợp đồng OpenAPI, client API, chữ giao diện và theme dùng chung.
- `data/fixtures` chứa danh mục và ảnh bài tập công khai. `docs` chứa đặc tả, kiến trúc và giấy phép dữ liệu.
- [Bản đồ backend và API nhật ký bữa ăn](docs/backend.md) chỉ đường từ router đến nghiệp vụ và kho dữ liệu.
- [Chạy thật](docs/deploy.md): Compose, Cloudflare Tunnel, email, AI qua API và sao lưu.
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
- Trên Linux, chạy web trong container bằng `make web-compose-dev`. Với bản API chạy cổng 18096,
  dùng `make web-compose-dev COMPOSE='podman compose' API_PORT=18096`, rồi mở `http://localhost:3105`.
  Container dùng API đang chạy và nhận thay đổi trong `apps/web/src`, `apps/web/public` và `packages/shared`
  qua Fast Refresh. Chạy lại lệnh khi đổi dependency hoặc cấu hình Next.js. Có thể đổi `FIT_WEB_PORT`
  nếu cổng đang bận. Dừng riêng web bằng `podman compose -f compose.web-dev.yml stop web`.
- Đăng ký trên web, nhập mã xác minh, đồng ý xử lý dữ liệu, nhập hồ sơ rồi trả lời sàng lọc.
  Bấm **Tạo lộ trình** để tạo tuần hiện tại và mở từng hướng dẫn.
- App dùng Expo Go SDK 58. Tạo `apps/mobile/.env` từ `apps/mobile/.env.example` và đặt URL HTTPS
  của API, bao gồm tiền tố nếu có, rồi chạy `make mobile-dev`. App hỗ trợ đăng nhập, tạo tài khoản và xác minh email.
  Hồ sơ sức khỏe và sàng lọc được thiết lập trên web.
- `make openapi` sinh lại kiểu API trong `packages/shared/src/api/generated.ts`. Chạy
  `make typecheck` để kiểm tra các gói TypeScript.

### Chọn bài bằng Ollama local

- Kiểm tra model đã cài bằng `ollama list`. Với Podman, đặt `LLM_LOCAL_BASE_URL=http://host.containers.internal:11434/v1`
  và `LLM_CHAT_MODEL=qwen2.5:7b` trong `.env`, rồi khởi động lại API bằng `make up`.
  Docker Desktop dùng `host.docker.internal`. API chạy trực tiếp trên máy dùng `127.0.0.1`.
- Model chọn bài và lý do từ thông tin đã được backend xác nhận. Khi Ollama tắt hoặc model trả
  kết quả không hợp lệ, lộ trình dùng ứng viên đầu tiên. Cấu hình này gọi Ollama trên cùng máy.

### Hỏi đáp kỹ thuật bài tập

- Trên web và app ở chế độ Tiêu chuẩn, mở **Hỏi về bài tập** để tìm trong toàn kho hoặc
  **Hỏi về bài này** từ trang hướng dẫn. Kết quả kèm tên bài và trích đoạn có trong kho.
- Backend ghép BM25 với embedding Ollama `bge-m3` bằng RRF. Qwen kiểm độ liên quan của từng nguồn.
  Khi thiếu bằng chứng, backend thử truy xuất thêm. Câu có tín hiệu khẩn cấp đi qua luật an toàn trước.
- Tầng cross-encoder dùng `BAAI/bge-reranker-v2-m3` trên mạng nội bộ Compose. Đặt
  `LLM_RERANK_MODEL_DIR` thành đường dẫn tuyệt đối của thư mục model đã tải, nơi
  `config.json`, tokenizer và `model.safetensors` đều truy cập được. Từ gốc repo chạy:

  ~~~sh
  make up COMPOSE='podman compose -f compose.yml -f compose.rerank.yml'
  make eval COMPOSE='podman compose -f compose.yml -f compose.rerank.yml'
  ~~~

  `make eval` so Hit@5, MRR@5, NDCG@5 và độ trễ trên cùng bộ câu hỏi. Dùng Compose mặc định
  để đo BM25 và Hybrid RRF khi chỉ chạy Ollama. Nếu cross-encoder gián đoạn, hệ thống vẫn xếp
  nguồn theo RRF. Sau đó `eval_coach` chấm agent trên 58 câu (chọn công cụ, tham số, lời trả lời)
  và báo lỗi nếu dưới ngưỡng; kết quả các lần đo ở
  [system-design](docs/architecture/system-design.md#chat-coach-agent-gọi-công-cụ).

  Lần đo local trên 10 câu, 120 đoạn:

  | Pipeline | Hit@5 | MRR@5 | NDCG@5 | p50 retrieval |
  |---|---:|---:|---:|---:|
  | BM25 | 0,800 | 0,558 | 0,619 | 2 ms |
  | Hybrid RRF | 0,900 | 0,542 | 0,632 | 24 ms |
  | RRF + cross-encoder | 1,000 | 0,717 | 0,789 | 3.474 ms |

  p50 đo tầng truy xuất với index đã nạp, chưa tính bước Qwen chấm nguồn.

### Agent và vận hành model

- Chat coach là agent gọi công cụ theo phiên đăng nhập: ghi bữa, ghi cân, báo đau, xem buổi tập,
  calo hôm nay, tóm tắt tuần và tra kho hướng dẫn (so sánh mở rộng theo đồ thị bài).
- Quản trị viên đã qua 2FA có thể đọc `/api/admin/ai-metrics` theo định dạng Prometheus. Số đo gồm
  số lượt và độ trễ tổng hợp của API tạo lộ trình và hỏi đáp.
- Thử huấn luyện bộ định tuyến công cụ bằng LoRA và chấm trên câu chưa dùng để huấn luyện theo
  [hướng dẫn thí nghiệm](experiments/lora/README.md). Cổng duyệt kiểm checksum và ngưỡng đánh giá
  trước khi cho phép xem xét đổi model. Model đã duyệt thay `LLM_CHAT_MODEL`.

### Homepage và quản trị

- `/` giới thiệu sản phẩm, `/login` và `/register` mở biểu mẫu tài khoản, `/app` đưa phiên đến màn phù hợp.
- Khi build web phát hành, đặt `AUTH_PUBLIC_WEB_URL` thành cùng URL HTTPS công khai đã cấu hình cho API. Homepage dùng URL này cho canonical, ảnh chia sẻ và `/sitemap.xml`. Sitemap chứa homepage và trang Hướng dẫn bắt đầu. Bản chạy không có URL HTTPS công khai đặt `noindex`.
- Cấp quyền quản trị từ backend cho tài khoản mật khẩu đã xác minh email bằng `docker compose run --rm api python -m app.presentation.cli.promote_admin <email>` (có thể dùng `podman compose`). Người được cấp quyền đăng nhập lại và bật 2FA để mở `/admin`, nơi có thể kiểm tra và duyệt liên kết video hướng dẫn.
- Chế độ hiển thị được lưu theo hồ sơ. Có thể đổi trong **Cài đặt** trên web và app. Hồ sơ được người thân tạo mở ở chế độ Đơn giản.

### Xác thực

- Web lấy mã qua `GET /auth/csrf` và gửi trong header `X-CSRF-Token` cho các lệnh ghi.
  API cấp cookie phiên `Secure`, `HttpOnly`, `SameSite=Lax`. Dùng cùng origin HTTPS cho web và API.
- Mobile gửi `X-Client: mobile` cho request ghi. Lưu token bằng SecureStore và gửi access token
  trong `Authorization: Bearer …`.
- Nhận thư dev bằng `docker compose logs -f api` hoặc `podman compose logs -f api`. Với frontend
  ngoài localhost, cấu hình `AUTH_EMAIL_BACKEND=smtp`, các biến `SMTP_*`, và `AUTH_PUBLIC_WEB_URL`
  là URL HTTPS của web. Link `/reset-password` đưa token trong fragment `#token=…` để frontend gửi bằng
  `POST /auth/reset-password`.
- Trang **Bảo mật tài khoản** (`/account/security`) có đổi mật khẩu, đổi email, nhật ký bảo mật, liên kết cách đăng nhập và quản lý phiên. Trang **Gia đình** (`/account/family`) cấp mã hoặc QR cho hồ sơ được quản lý. Người dùng có thể xóa tài khoản trong app hoặc tại `/delete-account` trên web sau khi xác thực lại.
- Để bật xác thực hai bước, tạo một khóa Fernet và lưu vào `AUTH_TOTP_KEY` trong `.env` hoặc secret manager.
  Giữ cùng khóa qua các lần triển khai để đọc được khóa TOTP đã đăng ký. Web cho phép thiết lập và lưu mã dự phòng.
  Web và app đều hỗ trợ nhập mã khi đăng nhập hoặc xác nhận xóa tài khoản.

  ```sh
  python3 -c 'import base64, secrets; print("AUTH_TOTP_KEY=" + base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())' >> .env
  ```

- Muốn bật Google, đặt `AUTH_GOOGLE_CLIENT_ID` và `AUTH_GOOGLE_CLIENT_SECRET`. Đăng ký callback HTTPS `/api/auth/oauth/google/callback` trên cùng tên miền với `AUTH_PUBLIC_WEB_URL`.
- Muốn bật Apple, đặt Team ID, Key ID, private key và khóa Fernet `AUTH_APPLE_TOKEN_KEY` trong backend. Cho web, đặt `AUTH_APPLE_SERVICE_ID` và đăng ký callback `/api/auth/oauth/apple/callback`. Cho iOS, đặt `AUTH_APPLE_APP_ID` theo Bundle ID của bản cài và nhóm App ID với Service ID để Apple trả cùng định danh. Giữ khóa Fernet khi triển khai lại để thu hồi được token Apple lúc xóa tài khoản. Không đưa các bí mật này vào frontend.
- Google và Apple trên mobile cần bản cài có cấu hình phát hành. Expo Go hỗ trợ đăng nhập mật khẩu và ghép hồ sơ. Face ID trên iOS cần bản cài với quyền sinh trắc đã cấu hình.

### API passkey trên web

- Đặt `AUTH_PUBLIC_WEB_URL` đúng origin của web. Backend lấy RP ID từ hostname và kiểm origin chính xác. Dùng HTTPS khi phát hành, hoặc `http://localhost:3000` khi chạy local. Đổi hostname sẽ đổi phạm vi của passkey đã đăng ký.
- Để đăng ký, dùng `POST /auth/webauthn/register/options`, gọi `navigator.credentials.create()` với tùy chọn nhận được, sau đó gửi `{ credential, name? }` tới `POST /auth/webauthn/register/verify`. Tài khoản phải có email đã xác minh và phiên xác thực trong 5 phút gần nhất. Xem danh sách qua `GET /auth/webauthn/credentials` và thu hồi bằng `DELETE /auth/webauthn/credentials/{key_id}` với phiên vừa xác thực.
- Để đăng nhập, dùng `POST /auth/login/passkey/options`, gọi `navigator.credentials.get()`, rồi gửi JSON credential trực tiếp tới `POST /auth/login/passkey/verify`. Nếu API trả `mfa_challenge`, gửi mã TOTP hoặc mã dự phòng qua `POST /auth/login/mfa` để nhận phiên. Các lệnh ghi dùng cơ chế CSRF web hiện có.

> Trạng thái: đang dựng (P0, beta kín 29/12/2026).
>
> Thông tin trong app chỉ để tham khảo, không thay thế tư vấn y tế.
