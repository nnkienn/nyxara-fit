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
    API -->|Chọn bài, embedding và chấm nguồn| Ollama[Ollama local · Qwen và BGE-M3]
    API -->|Mạng Compose riêng| Reranker[BGE cross-encoder]
    Seed[Lệnh seed] -->|Đọc danh mục| Fixtures
    Seed -->|Nạp bài tập| DB
    Alembic -->|Migration| DB
    Beat[Celery beat] -->|Broker| Redis
    Redis --> Worker[Celery worker]
    API -.->|Xuất schema OpenAPI| Shared[Gói TypeScript dùng chung]
    Shared -.-> Web
    Shared -.-> Mobile
```

Celery đã có tiến trình worker và beat trong Compose. Lịch nhắc và công việc định kỳ thuộc các task tiếp theo trong P0.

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
    src/
      app/                              # Route, layout, CSS toàn cục và manifest Next.js
      modules/                          # auth, account, family, home, health, exercises
      client/                           # Transport HTTP, cookie, CSRF và làm mới phiên
      components/                       # Layout, UI dùng chung và đăng ký service worker
    public/                             # Biểu tượng và service worker
  mobile/
    app/                                # Route và cấu hình điều hướng Expo Router
    src/
      modules/                          # auth, account, family, home, exercises
      client/                           # Transport HTTP, Bearer token và SecureStore
      components/                       # UI dùng chung giữa các màn hình native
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

Frontend theo cách tổ chức module của Newway. Route nạp `modules/<nghiệp-vụ>/pages` trên web hoặc `modules/<nghiệp-vụ>/screens` trên mobile. Module đặt thành phần, hook hay service cạnh nghiệp vụ dùng chúng. Hai app dùng `@/` cho đường dẫn trong `src/`. `auth` giữ đăng nhập, khôi phục và tích hợp OAuth. `account` giữ bảo mật và xóa tài khoản. `family` giữ ghép và quản lý hồ sơ. Nhóm route `(auth)` của Next.js chỉ tổ chức file, nên các URL công khai vẫn truy cập trực tiếp.

Chạy Make và Compose từ gốc repo. Image backend đặt ứng dụng ở `/workspace/apps/backend` và Compose gắn fixture vào `/workspace/data/fixtures` để đường dẫn tương đối của backend giống khi chạy từ checkout.

## Luồng tạo lộ trình

1. API đọc phiên, lấy danh tính rồi chuyển yêu cầu vào `HealthService`. Use case kiểm quyền trên `profile_id` trong yêu cầu.
2. Trong giao dịch Postgres, service khóa hồ sơ, kiểm đồng ý xử lý dữ liệu và kết quả sàng lọc gần nhất. Sàng lọc `stop` chặn tạo lộ trình.
3. Code tính chỉ số và lọc tối đa ba ứng viên mỗi ô theo [P0 §4](../product/01-p0-mvp.md#4-bốn-hàm-lõi-học-bằng-trace). Qwen chạy ngoài giao dịch, chọn trong danh sách và trả mã lý do. Backend kiểm tra mã bài và lý do, hoặc dùng ứng viên đầu tiên nếu quá thời hạn hay kết quả sai.
4. Service khóa lại hồ sơ và kiểm phiên bản, lần sàng lọc và tuần địa phương trước khi lưu. Yêu cầu lặp lại với cùng dữ liệu lấy lộ trình đã lưu. Hai client hiển thị kết quả và mở chi tiết bài qua ID do API trả.

## Chat coach (agent gọi công cụ)

~~~mermaid
flowchart LR
    Q[Tin nhắn + 8 lượt trước] --> S{Dấu hiệu khẩn cấp}
    S -->|Có| Alert[Phản hồi an toàn từ backend]
    S -->|Không| Ctx[Bối cảnh do code tính: calo, buổi tập hôm nay]
    Ctx --> Agent[Qwen chọn công cụ · tối đa 4 vòng]
    Agent -->|log_meal / log_weight| Log[Kiểm tham số có trong lời người dùng → tự lưu]
    Agent -->|today_workout / nutrition_today / week_summary| Read[Số do code tính]
    Agent -->|exercise_guide| Filter[Lọc theo mã bài nếu có]
    Filter --> BM25[Từ khóa BM25]
    Filter --> Dense[BGE-M3 · cosine]
    BM25 --> Fusion[RRF]
    Dense --> Fusion
    Fusion --> Rank[BGE cross-encoder]
    Rank -->|compare| Graph[Đồ thị bài, nhóm và dụng cụ]
    Rank --> Write[Qwen viết lời từ đoạn nguồn]
    Graph --> Write
    Agent -->|Không cần công cụ| Write
    Write --> Check{Số có trong nguồn, không từ cấm}
    Check -->|Đạt| Out[Lời model + nguồn]
    Check -->|Không đạt| Coded[Câu do code viết]
~~~

Kho dùng khóa ổn định `exercise_id:mục`, mỗi bài có mục các bước và lỗi thường gặp. Backend đọc
Postgres, tính embedding theo lô rồi giữ vector của kho hiện tại trong bộ nhớ. Khi nội dung đổi,
index được thay nguyên tử. Cả BM25 và dense cùng nhận bộ lọc theo mã bài. RRF cộng `1/(60 + rank)`
từ hai thứ hạng. Cross-encoder chấm lại cặp câu hỏi và đoạn văn. [RRF](https://doi.org/10.1145/1571941.1572114)

Công cụ ghi (bữa, cân) đã có câu trả lời do code viết nên agent dừng ngay, không gọi model lần hai.
Chỉ khi có `exercise_guide` hoặc câu không cần công cụ, model mới viết lời. Không có model nội bộ
thì dùng model dự phòng (khi hồ sơ đồng ý), cuối cùng là bộ tách câu lệnh không LLM.

Đau khi tập (từ "đau"/"nhói" kèm gối, vai hoặc lưng) được code nhận trước model, giống tín hiệu khẩn
cấp. Lời model có số không có nguồn, từ cấm, tên công cụ hoặc nói "đã ghi" khi chưa có công cụ ghi
nào chạy thì bị gửi lại kèm lỗi cụ thể để làm lại một lần (được gọi công cụ); vẫn sai thì dùng câu
do code viết.

`make eval` đo retrieval và agent tách nhau. `eval_coach` chạy
[coach-golden-v1](../../data/fixtures/coach_golden_v1.json) (58 câu, 11 nhóm: ghi bữa, nước, cân, đau,
lịch, calo, tuần, hướng dẫn, trò chuyện, nhiều việc, câu gài) qua đúng prompt, công cụ, lớp kiểm và
lượt làm lại của API, chấm công cụ, tham số (sau lớp kiểm của code) và lời trả lời; dưới ngưỡng thì
lệnh lỗi. Kiểm tra tích hợp với model giả bao phủ tham số sai, số cân không có trong tin nhắn, lời
bịa số và câu có tín hiệu khẩn cấp.

| Ngày | Model | Công cụ | Tham số | Đạt | p50 |
|---|---|---|---|---|---|
| 08/12/2026 | qwen3-vl:4b-instruct, prompt đầu | 86% | 86% | 83% | 627 ms |
| 08/12/2026 | qwen2.5:7b, cùng prompt | 36% | 36% | 33% | 1186 ms |
| 08/12/2026 | qwen3-vl:4b-instruct, ví dụ chọn công cụ + code nhận đau + làm lại | 95% | 95% | 91% | 588 ms |

### Vận hành và thử model

- Cross-encoder là dịch vụ nội bộ và đọc trọng số local ở chế độ chỉ đọc. Các dịch vụ có giới hạn
  thời gian chờ và có đường chạy khi thiếu model. Điểm đo trong `/admin/ai-metrics` tổng hợp theo
  loại thao tác và kết quả, chỉ admin đã xác thực hai bước truy cập được.
- Thí nghiệm LoRA dùng một tập train tổng hợp và một tập riêng. File đánh giá ghi phiên bản base,
  hash prompt, tập nhãn và adapter. Đổi model phục vụ qua cấu hình sau khi duyệt số đo. Trở về tag
  model đã dùng trước đó và khởi động lại API để rollback.

## Vận hành và bảo vệ dữ liệu

| Tình huống hoặc yêu cầu | Hành vi hiện tại |
| --- | --- |
| Migration và seed | `make migrate` nâng schema trước khi khởi động API. `make seed-exercises` nạp lại fixture qua một giao dịch. |
| Postgres hoặc Redis gián đoạn | Kiểm tra container và kết nối đến dịch vụ trước khi chạy các luồng phụ thuộc. `/health` hiện đo khả năng phản hồi của API. |
| Gửi thư thất bại | Gửi thư chạy sau HTTP response. API ghi loại sự kiện lỗi mà bỏ thông tin người nhận và mã xác minh. |
| Phiên và dữ liệu cá nhân | Web dùng cookie `HttpOnly`, `Secure` và kiểm CSRF. App lưu token trong SecureStore. PWA cache tài nguyên tĩnh và trang offline công khai. |
| Độ trễ, tải và phục hồi | Tài liệu P0 có ngưỡng đo theo từng luồng. SLO, tải đồng thời và mục tiêu khôi phục cho production cần xác nhận ở bước triển khai. |

Đặc tả về an toàn sức khỏe, chế độ Đơn giản và quyền riêng tư áp dụng theo [tổng quan sản phẩm](../product/00-tong-quan.md) và [P0](../product/01-p0-mvp.md).

### Xóa tài khoản

- Người dùng mở **Xóa tài khoản** từ màn chính khi đã đăng nhập app, hoặc mở `/delete-account` trên web. Trang web công khai giải thích dữ liệu bị xóa và cho phép đăng nhập để tự hoàn tất.
- API xác thực lại bằng mật khẩu hoặc Google/Apple/Facebook, yêu cầu mã thứ hai nếu tài khoản đã bật 2FA và thu hồi token Apple đã liên kết trước khi xóa (bỏ qua nếu token đã được Apple thu hồi trước đó qua webhook `POST /auth/oauth/apple/notifications`). Tài khoản, hồ sơ, sàng lọc, lộ trình, mã dùng một lần và mọi phiên liên quan bị xóa qua khóa ngoại trong một giao dịch Postgres. Hồ sơ phụ thuộc có người quản lý khác tiếp tục thuộc người đó.
- Với Facebook Login, webhook `POST /auth/oauth/facebook/data-deletion` xác minh `signed_request` HMAC-SHA256, xóa tài khoản Facebook-only (hoặc gỡ liên kết Facebook và thu hồi phiên nếu tài khoản còn phương thức khác) và cấp mã tra cứu công khai tại `/deletion-status?code=...` không lưu PII. Webhook `POST /auth/oauth/facebook/deauthorize` thu hồi toàn bộ phiên đang hoạt động.
- Dấu băm dùng cho giới hạn chống lạm dụng trong Redis tự hết hạn trong tối đa 24 giờ. Web và app nêu thời hạn này trước khi người dùng xác nhận.
- Khi khai báo Data safety, điền URL HTTPS trực tiếp của `/delete-account` trên tên miền phát hành. [Chính sách Google Play](https://support.google.com/googleplay/android-developer/answer/13327111) · [Hướng dẫn Apple](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/)

## Hướng triển khai P0

Luồng model hiện dùng Ollama local qua port `LLMClient`. API dự phòng và công cụ ghi nhật ký của agent thuộc phần triển khai tiếp theo. Khi tích hợp API dự phòng, use case cần kiểm đồng ý của hồ sơ trước khi gửi dữ liệu.

T9 dùng Celery cho lịch web push. App Expo đặt nhắc tập trên thiết bị. T14 triển khai Compose trên Ubuntu, đưa web và API ra qua HTTPS, kết nối từ backend đến Ollama qua tunnel riêng có service token.

## ADR 001 · Một backend hexagonal trong monorepo

**Trạng thái.** Đã áp dụng vào cấu trúc thư mục P0.

**Bối cảnh.** Cả hai client dùng cùng dữ liệu hồ sơ, sàng lọc và lộ trình. Các use case này cần ranh giới giao dịch chung và một hợp đồng API được sinh từ backend.

**Quyết định.** Gom ba ứng dụng có điểm khởi động riêng trong `apps/`. Backend dùng một ứng dụng FastAPI, một schema Postgres và các entry point riêng cho HTTP, CLI và Celery. Backend theo lớp hexagonal, với adapter chia theo nghiệp vụ. Web và mobile khai báo route theo quy ước framework và đặt màn hình trong `src/modules`. Gói TypeScript dùng chung nắm hợp đồng dữ liệu, nội dung và theme.

**Đánh đổi.** Các use case cùng triển khai và dùng chung năng lực Postgres. Cấu trúc này giữ giao dịch nội bộ và giảm chi phí vận hành P0. Tách service theo nghiệp vụ có thể mở rộng độc lập nhưng cần thêm hợp đồng mạng và cơ chế nhất quán dữ liệu. Chỉ xem xét khi tải đo được hoặc nhu cầu phát hành độc lập tạo ranh giới cụ thể.
