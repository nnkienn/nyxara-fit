# Kiến trúc hệ thống Nyxara Fit

Web hỗ trợ đăng ký, thiết lập hồ sơ, sàng lọc và xem lộ trình. App Expo dùng cùng API để đăng nhập, xem lộ trình và mở hướng dẫn bài tập. Backend quyết định bước thiết lập tiếp theo, tính chỉ tiêu và kiểm quyền theo hồ sơ. Phạm vi từng tính năng và tiêu chí chấp nhận nằm trong [đặc tả P0](../product/01-p0-mvp.md).

## Thành phần đang chạy

```mermaid
flowchart LR
    Browser[Trình duyệt] -->|Cookie phiên và CSRF| Web[Next.js]
    Web -->|Rewrite cùng origin /api| API[FastAPI]
    Mobile[Expo iOS và Android] -->|HTTPS và Bearer token| API
    API -->|Giao dịch| DB[(Postgres và pgvector)]
    API -->|Giới hạn yêu cầu xác thực| Redis[(Redis)]
    API --> Mail[Gửi thư xác thực]
    API -->|Ảnh hướng dẫn công khai| Fixtures[Fixture bài tập]
    Seed[Lệnh seed] -->|Đọc danh mục| Fixtures
    Seed -->|Nạp bài tập| DB
    Alembic -->|Migration| DB
    Beat[Celery beat] -->|Broker| Redis
    Redis --> Worker[Celery worker]
    API -.->|Xuất schema OpenAPI| Shared[Gói TypeScript dùng chung]
    Shared -.-> Web
    Shared -.-> Mobile
```

Celery đã có tiến trình worker và beat trong Compose. Lịch nhắc, công việc định kỳ và Ollama thuộc các task tiếp theo trong P0.

## Vị trí mã nguồn

```text
apps/
  backend/
    app/
      config.py                         # Cấu hình dịch vụ đọc từ env
      domain/                           # Kiểu dữ liệu, quy tắc thuần và ports/
      application/                      # Use case xác thực, phân quyền và sức khỏe
      infrastructure/
        database.py                     # Kết nối Postgres và metadata dùng chung
        adapters/
          auth/                         # Tài khoản, phiên, mật khẩu, Redis và thư xác thực
          health/                       # Lưu hồ sơ sức khỏe, sàng lọc và lộ trình
          exercises/                    # Đọc, nạp và truy vấn danh mục bài tập
      presentation/
        api/                            # Khởi tạo FastAPI, dependency, lỗi HTTP và routes/
        cli/                            # Nạp danh mục, xuất OpenAPI
        worker.py                       # Entry point dùng chung của worker và beat
    alembic/                            # Lịch sử schema Postgres
    tests/
      integration/                      # Luồng HTTP và Postgres
      unit/                             # Hàm thuần và adapter với dịch vụ giả
      hand_coded/                       # Kiểm tra bốn hàm lõi
  web/
    app/                                # Route, layout và manifest Next.js
    src/                                # screens/, features/, api/, ui/ và pwa/
    public/                             # Biểu tượng và service worker
  mobile/
    app/                                # Route và cấu hình điều hướng Expo Router
    src/                                # screens/, api/ cho phiên native và ui/ dùng chung
packages/shared/src/                    # Client và kiểu OpenAPI, chữ tiếng Việt, theme
data/fixtures/                          # Danh mục và ảnh công khai có nguồn
docs/
  product/                              # Tổng quan và phạm vi P0
  architecture/                         # Cấu trúc và cách vận hành hệ thống
  licenses.md                           # Nguồn và giấy phép dữ liệu
pnpm-workspace.yaml                     # Danh sách ứng dụng và gói TypeScript
compose.yml                             # Topology dịch vụ local
Makefile                                # Điểm vào build, migrate, seed, test và OpenAPI
.github/workflows/                      # Các bước kiểm tra CI
```

`presentation` kết nối use case với adapter. `application` phụ thuộc kiểu dữ liệu và `Protocol` trong `domain`. Mỗi nhóm adapter sở hữu các bảng và thao tác dữ liệu của nghiệp vụ mình. `database.py` cung cấp một `Base` cho cả ba nhóm và Alembic đăng ký model của từng nhóm. Quy tắc nghiệp vụ nằm ở `application` và `domain`, cùng một nguồn cho web và mobile.

`make openapi` xuất schema từ app factory và sinh `packages/shared/src/api/generated.ts`. Web và mobile lấy kiểu qua `@nyxara-fit/shared`, với transport riêng cho cookie web và Bearer token trên thiết bị.

Chạy Make và Compose từ gốc repo. Image backend đặt ứng dụng ở `/workspace/apps/backend` và Compose gắn fixture vào `/workspace/data/fixtures` để đường dẫn tương đối của backend giống khi chạy từ checkout.

## Luồng tạo lộ trình

1. API đọc phiên, lấy danh tính rồi chuyển yêu cầu vào `HealthService`. Use case kiểm quyền trên `profile_id` trong yêu cầu.
2. Trong giao dịch Postgres, service khóa hồ sơ, kiểm đồng ý xử lý dữ liệu và kết quả sàng lọc gần nhất. Sàng lọc `stop` chặn tạo lộ trình.
3. Backend lấy danh mục bài tập và dùng các hàm domain để tính mục tiêu, khung buổi và chọn bài. Hai hàm `calc_targets` và `select_exercises` là phần thực hành trace theo [P0 §4](../product/01-p0-mvp.md#4-bốn-hàm-lõi-học-bằng-trace). API trả `503` nếu thiếu phần tính toán này.
4. Lộ trình gắn với tuần địa phương, phiên bản hồ sơ và lần sàng lọc. Yêu cầu lặp lại với cùng dữ liệu lấy lộ trình đã lưu. Hai client hiển thị kết quả và mở chi tiết bài qua ID do API trả.

## Vận hành và bảo vệ dữ liệu

| Tình huống hoặc yêu cầu | Hành vi hiện tại |
| --- | --- |
| Migration và seed | `make migrate` nâng schema trước khi khởi động API. `make seed-exercises` nạp lại fixture qua một giao dịch. |
| Postgres hoặc Redis gián đoạn | Kiểm tra container và kết nối đến dịch vụ trước khi chạy các luồng phụ thuộc. `/health` hiện đo khả năng phản hồi của API. |
| Gửi thư thất bại | Gửi thư chạy sau HTTP response. API ghi loại sự kiện lỗi mà bỏ thông tin người nhận và mã xác minh. |
| Phiên và dữ liệu cá nhân | Web dùng cookie `HttpOnly`, `Secure` và kiểm CSRF. App lưu token trong SecureStore. PWA cache tài nguyên tĩnh và trang offline công khai. |
| Độ trễ, tải và phục hồi | Tài liệu P0 có ngưỡng đo theo từng luồng. SLO, tải đồng thời và mục tiêu khôi phục cho production cần xác nhận ở bước triển khai. |

Đặc tả về an toàn sức khỏe, chế độ Đơn giản và quyền riêng tư áp dụng theo [tổng quan sản phẩm](../product/00-tong-quan.md) và [P0](../product/01-p0-mvp.md).

## Hướng triển khai P0

T6 đưa Ollama vào qua port `LLMClient`. Use case kiểm tín hiệu khẩn cấp trước khi gọi model. Khi cấu hình API dự phòng, use case kiểm đồng ý của hồ sơ trước khi gửi nội dung cần xử lý. Backend tiếp tục tính chỉ tiêu, kiểm danh sách ứng viên và có lời giải thích mẫu khi thiếu model.

T9 dùng Celery cho lịch web push. App Expo đặt nhắc tập trên thiết bị. T14 triển khai Compose trên Ubuntu, đưa web và API ra qua HTTPS, kết nối từ backend đến Ollama qua tunnel riêng có service token.

## ADR 001 · Một backend hexagonal trong monorepo

**Trạng thái.** Đã áp dụng vào cấu trúc thư mục P0.

**Bối cảnh.** Cả hai client dùng cùng dữ liệu hồ sơ, sàng lọc và lộ trình. Các use case này cần ranh giới giao dịch chung và một hợp đồng API được sinh từ backend.

**Quyết định.** Gom ba ứng dụng có điểm khởi động riêng trong `apps/`. Backend dùng một ứng dụng FastAPI, một schema Postgres và các entry point riêng cho HTTP, CLI và Celery. Backend theo lớp hexagonal, với adapter chia theo nghiệp vụ. Web và mobile khai báo route trong `app/` theo quy ước framework, còn màn hình nằm trong `src/`. Gói TypeScript dùng chung nắm hợp đồng dữ liệu, nội dung và theme.

**Đánh đổi.** Các use case cùng triển khai và dùng chung năng lực Postgres. Cấu trúc này giữ giao dịch nội bộ và giảm chi phí vận hành P0. Tách service theo nghiệp vụ có thể mở rộng độc lập nhưng cần thêm hợp đồng mạng và cơ chế nhất quán dữ liệu. Chỉ xem xét khi tải đo được hoặc nhu cầu phát hành độc lập tạo ranh giới cụ thể.
