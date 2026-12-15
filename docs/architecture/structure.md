# Cấu trúc thư mục

Chỗ đặt code mới. Kiến trúc và luồng dữ liệu xem [system-design.md](system-design.md).

## Backend (`apps/backend/app`)

Bốn tầng hexagonal giữ nguyên chiều phụ thuộc: `domain` ← `application` ← `infrastructure/adapters` ← `presentation`.
Trong mỗi tầng, code chia theo tính năng.

| Tính năng | `domain/` | `application/` | `infrastructure/adapters/` |
|---|---|---|---|
| Tài khoản, đăng nhập | `auth/` | `auth/` (gồm `authorization.py`) | `auth/` |
| Hồ sơ sức khoẻ, sàng lọc, đồng ý AI | `health/` | `health/` | `health/` |
| Dinh dưỡng: mục tiêu, bữa ăn, kho món, tiêu hao, gợi ý | `nutrition/` | `nutrition/` | `meals/` |
| Tập luyện: kho bài, lộ trình, buổi tập, tăng tải | `training/` | `training/` | `exercises/` |
| Nước, cân, báo cáo, tổng kết tuần | `tracking.py` | `tracking/` | `tracking/` |
| Thông báo | `push.py` | `push.py` | `push/` |
| Coach (agent) | — | `coach.py` | `llm/` |

Quy ước:

- Tính năng mới có một file thì đặt thẳng ở gốc tầng (`domain/push.py`). Có file thứ hai thì tạo thư mục con cùng tên tính năng.
- Dùng chung mọi tính năng, để ở gốc `domain/`: `errors.py`, `numbers.py` (`round_half_up`), `text.py`. Port là Protocol trong
  `domain/ports/`, mỗi tính năng một file.
- Prompt gom ở `application/prompts/`, mỗi prompt có tên và phiên bản (AGENTS.md §4).
- Router ở `presentation/api/routes/`, mỗi nhóm API một file, chỉ gọi `application`. Lệnh chạy tay (seed, eval, xuất OpenAPI) ở
  `presentation/cli/`.
- Bốn hàm lõi: `domain/nutrition/targets.py` (`calc_targets`), `domain/training/exercises.py` (`select_exercises`),
  `domain/training/progression.py` (`next_load`), `domain/nutrition/calories.py` (`adjust_calories`). Test tay ở `tests/hand_coded/`.
- Test: `tests/unit/` cho hàm thuần, `tests/integration/` cho API và database. Đặt tên theo tính năng (`test_meals.py`).
- Dữ liệu mẫu trong git ở `data/fixtures/` (chỉ dữ liệu giả hoặc có giấy phép, ghi nguồn ở `docs/licenses.md`).

## Web (`apps/web/src`) và app (`apps/mobile/src`)

Mỗi module trong `modules/` là một khu vực của sản phẩm. Tên dùng chung cho cả hai nền tảng trừ các mục ghi rõ bên dưới:

| Module | Nội dung |
|---|---|
| `auth` | Đăng nhập, đăng ký, khôi phục mật khẩu |
| `account` | Tài khoản, bảo mật, thiết bị |
| `admin` (web) | Quản trị người dùng và chỉ số hệ thống |
| `family` | Quản lý hồ sơ gia đình, đăng nhập QR |
| `health` | Hồ sơ sức khoẻ, sàng lọc, cài đặt coach |
| `landing` (web) | Trang giới thiệu sản phẩm |
| `today` (web), `home` (app) | Hôm nay, tổng quan tuần và thiết lập lộ trình |
| `settings` (web), `home/components/home-settings.tsx` (app) | Tổng quan cài đặt và tuỳ chọn |
| `notifications` | Cài đặt nhắc tập, đăng ký Web Push, đồng bộ lịch cục bộ và xử lý thao tác mở thông báo. Biểu mẫu dùng chung ở `packages/shared/src/reminders.ts`. |
| `onboarding` (web) | Trang hướng dẫn bắt đầu |
| `journal` | Nhật ký, kho món, gợi ý, tổng kết tuần và đồng bộ offline trên app |
| `workout` | Lộ trình tuần, buổi tập |
| `exercises` | Hướng dẫn bài tập |

Trong mỗi module: `pages/` (web) hoặc `screens/` (app) cho màn hình, `components/` cho phần giao diện, `hooks/` cho logic gọi API và
trạng thái. Màn hình chỉ ghép component và hook. Màn vượt khoảng 300 dòng thì tách. Route của Next.js ở `app/[locale]/`, route Expo ở
`apps/mobile/app/`, cả hai chỉ trỏ tới màn trong `modules/`. Thành phần dùng chung nhiều module ở `components/`. Client API ở `client/`.

## Dùng chung (`packages/shared/src`)

`api/` là client sinh từ OpenAPI (`make openapi`), không sửa tay. `copy/` là chữ giao diện cho hai chế độ. `theme.ts` là design token.
