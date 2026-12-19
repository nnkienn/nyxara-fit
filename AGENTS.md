# AGENTS.md: luật cho mọi coding agent

> Đọc hết file này trước khi viết dòng code đầu tiên. Sản phẩm: [docs/product/00-tong-quan.md](docs/product/00-tong-quan.md).
> Phạm vi + danh sách task: [docs/product/01-p0-mvp.md](docs/product/01-p0-mvp.md). Mỗi lần giao việc ghi số task (ví dụ "Làm T3"),
> chỉ làm đúng task đó.

## 1. Dữ liệu

- **Trong git chỉ có dữ liệu GIẢ.** Nhân vật dùng chung: anh Nam, bác Hoa, chị Lan (docs/product/00 §2). Không commit tên, ảnh, số đo,
  nhật ký ăn hay số điện thoại của người thật.
- Dữ liệu sức khoẻ là dữ liệu cá nhân nhạy cảm (Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 và NĐ 356/2025/NĐ-CP, hiệu lực 01/01/2026). Không log nội dung chat, món ăn hay cân nặng ở mức INFO;
  log chỉ ghi id và loại sự kiện.
- `.gitignore` chặn `data/private/`, `.env*`, ảnh upload. **Không sửa các dòng đó.** Không đọc gì trong `data/private/`.
- Ảnh, video và dữ liệu bên ngoài: chỉ nhập khi giấy phép cho phép, ghi nguồn vào `docs/licenses.md`. Video chỉ lưu link.

## 2. Sức khoẻ (bắt buộc)

- **Con số do code tính.** Calo, macro, tải tập và mức chỉnh calo chỉ đến từ hàm trong `app/domain`. Prompt không bao giờ yêu cầu LLM
  tự tính các số này. Câu trả lời của LLM chỉ được nhắc lại số mà tool trả về.
- **LLM chỉ chọn trong danh sách ứng viên.** Đầu ra chọn bài phải là `exercise_id` có trong ứng viên; code kiểm lại, sai thì lấy
  ứng viên đầu.
- **Tín hiệu khẩn cấp do code nhận, chạy trước LLM** (`app/domain/health/safety.py`): đau ngực, khó thở, ngất, yếu/tê nửa người, nói
  ngọng đột ngột… Khi khớp: dừng gợi ý tập, khuyên gọi 115, không gửi câu đó cho LLM.
- Không chẩn đoán, không kê thuốc, không đưa thực đơn điều trị bệnh. Sàng lọc `stop` thì không tạo lộ trình.
- App phải chạy được khi không có LLM: lộ trình lấy ứng viên đầu tiên và dùng câu giải thích mẫu.

## 3. Backend (`apps/backend/`)

- **Python 3.11+ · FastAPI · SQLAlchemy 2 (async, `postgresql+psycopg`) + Alembic · Postgres 16 + pgvector · Pydantic v2 ·
  Celery + Redis · pytest · ruff.**
- Tên hàm, biến, file **tiếng Anh**. Comment và tài liệu `docs/` viết tiếng Việt.
- Kiến trúc **hexagonal**: `app/domain` (kiểu dữ liệu, hàm thuần, `ports` là Protocol) ← `app/application` ←
  `app/infrastructure/adapters` ← `app/presentation`. `domain` và `application` không import SQLAlchemy hay HTTP client.
  Trong mỗi tầng, code chia theo tính năng; đặt file mới theo [docs/architecture/structure.md](docs/architecture/structure.md).
- Router mỏng, logic ở `application`. Lỗi nghiệp vụ là exception riêng trong `app/domain/errors.py`, đổi sang HTTP **ở một exception
  handler duy nhất**. Không rải `try/except` trong router.
- Cấu hình đọc từ env ở **một chỗ**: `app/config.py`. Thiếu biến bắt buộc thì báo lỗi rõ khi khởi động.
- Thời gian: cột thời điểm dùng `timestamptz`; múi giờ mặc định `Asia/Ho_Chi_Minh` (`zoneinfo`); giờ nhắc lưu theo giờ địa phương
  của hồ sơ.
- Danh tính người dùng trong tool của agent **lấy từ phiên đăng nhập**, không bao giờ lấy từ tham số do LLM sinh.
- **Xác thực theo đúng docs/product/01 §11**, không đơn giản hoá:
  - mật khẩu băm Argon2id;
  - refresh token xoay vòng, phát hiện dùng lại;
  - mọi mã dùng 1 lần chỉ lưu hash;
  - không để lộ email nào đã đăng ký;
  - mọi use case kiểm quyền qua `authorize(...)`.
  Không dùng thư viện xác thực trọn gói. Không log mật khẩu, token, mã.
- Async test dùng `@pytest.mark.anyio`. Test chạm DB chạy trên Postgres thật, mỗi test cô lập bằng transaction rollback.
- Không thêm dependency khi stdlib hoặc thư viện đã có làm được. Thêm dependency thì nêu lý do trong báo cáo.
- Làm tròn số dinh dưỡng và tải tập bằng `round_half_up` trong `app/domain/numbers.py`, không dùng `round()`.

## 4. LLM

- Gọi LLM qua port `LLMClient`, có 2 adapter: `openai_compatible` (Ollama và API dự phòng, chỉ khác `base_url`) và `fake` (test).
  Model mặc định đọc từ env: `LLM_CHAT_MODEL`, `LLM_VISION_MODEL`, `EMBEDDING_MODEL`.
- Gọi Ollama lỗi hoặc quá thời gian thì chuyển sang dự phòng nếu đã cấu hình; nếu không thì rơi về luồng không LLM. Không treo request.
- Prompt nằm trong `app/application/prompts/`, có tên và phiên bản. Đầu ra kiểm bằng Pydantic; sai thì hỏi lại 1 lần rồi dùng mặc định.
- Gửi sang API dự phòng: **chỉ khi hồ sơ có đồng ý dùng AI bên thứ ba** (docs/product/01 §12.2); không kèm tên, email, số điện thoại;
  chỉ nội dung cần xử lý.
- Câu chữ trong app không dùng các từ bị cấm ở docs/product/01 §12.3 (chẩn đoán, điều trị, bác sĩ AI…).
- Key đọc từ `.env`, **không bao giờ commit key**. Ollama không mở ra internet nếu không có xác thực.

## 5. Frontend (`apps/web/`, `apps/mobile/`, `packages/shared/`)

- Monorepo **pnpm workspace**. **TypeScript strict** ở mọi nơi.
- `apps/web/`: **Next.js (App Router) · Tailwind · PWA** (manifest + service worker + web push).
- `apps/mobile/`: **Expo (SDK ổn định mới nhất) · Expo Router**, một codebase cho **iPhone và Android**. Mọi tính năng P0 phải chạy được
  trong **Expo Go** (chưa có tài khoản Apple Developer). Nhắc tập dùng thông báo cục bộ của `expo-notifications`; không dùng module
  native cần dev build trong P0. Android có thể lệch giờ nhắc vài phút do chế độ tiết kiệm pin: chấp nhận, không xin quyền
  báo thức chính xác.
- **Nhẹ và an toàn là ràng buộc cứng** (docs/product/01 §10): dung lượng app, quyền tối thiểu, không có key trong app, phiên đăng nhập
  lưu trong SecureStore, xoá EXIF ảnh. Task nào làm vượt ngưỡng phải nêu trong báo cáo.
- `packages/shared/`: client API sinh từ OpenAPI của backend (`make openapi`), chữ giao diện, design token. Web và app **không viết
  tay** kiểu dữ liệu trùng với backend, không chép chữ giao diện sang nhau.
- Phân vai web và app theo docs/product/01 §2.1; logic nghiệp vụ nằm ở backend, không lặp lại ở 2 frontend.
- Toàn bộ chữ trên giao diện là tiếng Việt, gom ở `packages/shared/src/copy/` theo 2 chế độ `simple` và `standard`.
- **Chế độ Đơn giản là ràng buộc cứng**, không phải giao diện thu nhỏ: chữ thân ≥ 20pt, nút ≥ 56px, tương phản ≥ 7:1, mỗi màn
  1 việc và tối đa 2 nút, không menu ẩn, không thao tác vuốt, icon luôn có chữ đi kèm, không dùng thuật ngữ (calo, macro, set, rep,
  RPE), hỏi xác nhận trước khi xoá hoặc thay đổi.
- Thử web trên Safari iOS và Chrome Android, thử app bằng Expo Go trên iPhone và Android. Quyền thông báo, camera chỉ xin sau khi người dùng bấm nút, kèm
  một câu giải thích vì sao cần.

## 6. Hàm lõi dành cho buổi học

- 4 hàm ở docs/product/01 §4 (`calc_targets`, `select_exercises`, `next_load`, `adjust_calories`): agent tạo kiểu dữ liệu, stub
  `raise NotImplementedError` kèm ghi chú và test trong `apps/backend/tests/hand_coded/`.
- Thân 4 hàm đã xong. Từ 13/12/2026 chủ sản phẩm cho phép Claude và Codex sửa các hàm này khi task yêu cầu. Đổi luật thì sửa
  đặc tả docs/product/01 §4 và test `apps/backend/tests/hand_coded/` trong cùng thay đổi, chạy `make test-hand`.

## 7. Cách làm việc

- Luôn chạy qua `make`: `make up / down / migrate / test / test-hand FILE=… / lint / eval / openapi / web-dev / mobile-dev`.
- Xong task thì `make test` + `make lint` phải xanh (trừ `tests/hand_coded/` đang chờ buổi học, chạy riêng bằng `make test-hand`).
- **Không commit, không push, không rebase** trừ khi yêu cầu nói rõ. Khi được yêu cầu commit: message **tiếng Anh**,
  Conventional Commits (`feat(auth): …`, `fix(plan): …`), mô tả thay đổi kỹ thuật và lý do, không ghi số task nội bộ.
- Kết thúc task, báo cáo đúng 4 mục:
  1. **Đã làm:** file chính đã đổi.
  2. **Cách thử:** lệnh hoặc các bước bấm.
  3. **Lệch đặc tả:** chỗ làm khác docs/product/01 và lý do.
  4. **Câu hỏi treo.**
- Đặc tả mơ hồ hoặc mâu thuẫn thì dừng và hỏi, không tự đoán ở các chỗ liên quan sức khoẻ (§2).

## 8. Định hướng mới và nghiên cứu đã làm (cập nhật 13/12/2026)

Đọc mục này trước mọi task về sản phẩm, onboarding, ghi bữa, vận động hoặc tích hợp thiết bị.

- **Định hướng:** Nyxara Fit là app **calo + tập luyện + AI đồng hành cho người trẻ** (dân văn phòng 22–32 tuổi mới tập, sinh viên
  18–24 tuổi). Không định vị là app sức khoẻ. Ba mẹ chỉ xem calo và vận động, làm sau đợt ra mắt. Giá thử Pro 39.000đ/tháng ·
  299.000đ/năm. Beta kín cuối tháng 12, PWA chạy chiến dịch tháng 1.
- **Nguồn:** kết luận chung Claude + Codex ở [docs/product/02-thi-truong.md](docs/product/02-thi-truong.md) (§10 các quyết định đã
  chốt, §11 đo vận động và kho món). Báo cáo gốc của từng vòng rà soát ở [docs/research/](docs/research/). Khi báo cáo gốc và
  02 lệch nhau thì 02 thắng.
- **Kỹ thuật AI:** đọc [docs/product/04-ky-thuat-ai.md](docs/product/04-ky-thuat-ai.md) trước khi triển khai hoặc duyệt các đợt K–P.
- **Chat AI và beta (chốt 19/12):** beta kín dời sang 29/12/2026. Trước beta làm đúng 5 việc ở
  [docs/product/05-chat-ai.md §5](docs/product/05-chat-ai.md#5-năm-việc-trước-beta-2912) theo thứ tự, mỗi việc có tiêu chí xong;
  §11 là danh sách không làm.
- **Luật vẫn giữ:** §1–§2 vẫn áp dụng nguyên văn. Sàng lọc đã chuyển sang lúc xin lộ trình theo docs/product/01 US2 và §3.1.
  Căn cứ pháp lý ở §1 đã cập nhật sang Luật 91/2025/QH15 và NĐ 356/2025.
- **Thứ tự việc đã thống nhất (đợt A):**
  1. Ảnh nhận ra món ngoài kho (`other`): không khoá cả bữa, cho người dùng bấm ước tính qua `POST /meals/estimate`, nhập nhãn hoặc
     bỏ riêng món đó.
  2. Ghi vận động tự do: loại + phút + mức Nhẹ/Vừa/Nặng, hiện phút là số chính. Tính «kcal ước tính» theo Corrected MET bằng BMR cho
     mọi hồ sơ ≥18 tuổi và đủ 7 loại × 3 mức cường độ (gồm pickleball và Khác khi có chọn mức; để trống mức thì chỉ ghi phút). Không
     cộng calo vận động vào ngân sách ăn.
  3. Buổi kết thúc với 0 hiệp không được tính là đã tập.
  4. «Ăn lại» ngay trên màn ghi bữa, rồi món hay ăn, nhập nhãn, mã vạch mobile.
  5. Tăng kho món: AI soạn nháp, người duyệt, `recipe_label()` tính số. 50 món trước 22/12, 100 cuối tháng 12, 200 giữa tháng 1.
- **Vườn nhỏ và tập luyện (chốt 13/12):** đặc tả ở [docs/product/03-vuon-va-tap-luyen.md](docs/product/03-vuon-va-tap-luyen.md):
  ngày nghỉ và dừng an toàn tính là xong vận động, bỏ cây khóc, vườn nhiều cây sau mốc 21, truyện viết sẵn (không LLM), mức tập
  ban đầu do người tập khai báo qua `initial_load`, lần trước + `load_reason` tại bài, kết thúc sớm, tổng kết sau buổi.
- **Không làm trong P0:** đếm bước bằng gia tốc kế, GPS nền, HealthKit/Health Connect (cần dev build). Dữ liệu ngoài USDA và
  Open Food Facts chỉ nhập khi đã có giấy phép (§1).
