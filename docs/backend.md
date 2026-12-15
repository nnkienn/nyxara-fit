# Backend Nyxara Fit

Các endpoint chia theo nghiệp vụ như các router con của Newway. Mỗi nghiệp vụ đi theo các lớp như Nyxara. Router nhận dữ liệu và gọi service. Service kiểm quyền, điều phối giao dịch và gọi domain. Domain dùng port để làm việc với kho dữ liệu hoặc dịch vụ ngoài. Adapter Postgres và HTTP được nối tại biên ứng dụng.

| Đọc phần nào | Điểm vào |
|---|---|
| Đồng ý xử lý dữ liệu, hồ sơ, sàng lọc và mục tiêu | `apps/backend/app/presentation/api/routes/health_profiles.py` |
| Tạo và đọc lịch tuần | `apps/backend/app/presentation/api/routes/plans.py` |
| Buổi tập đang diễn ra | `apps/backend/app/presentation/api/routes/workouts.py` |
| Chi tiết và hỏi đáp về bài tập | `apps/backend/app/presentation/api/routes/exercise_guides.py` |
| Nhật ký bữa ăn và tra mã vạch | `apps/backend/app/presentation/api/routes/meals.py` |
| Nhật ký nước, số cân và báo cáo | `apps/backend/app/presentation/api/routes/tracking.py` |

Router tập luyện dùng chung `presentation/api/health_dependencies.py`. Điều kiện hồ sơ đã hoàn tất và đồng ý xử lý dữ liệu nằm ở `application/health/profile.py`. Router nhật ký nối `application/nutrition/meals.py` với `domain/nutrition/meals.py`, `domain/ports/meals.py` và `infrastructure/adapters/meals/`. Migration nằm trong `alembic/versions/`.

## Phân quyền dữ liệu sức khỏe

`application/auth/authorization.py` kiểm quyền theo phiên và hồ sơ đích. Tài khoản có email chưa xác minh nhận `403` với `code: "email_verification_required"` khi ghi đồng ý, hồ sơ sức khỏe, sàng lọc, lộ trình, bữa ăn, nước uống, cân nặng, buổi tập hoặc truy cập tùy chọn AI và thông báo. Phiên của hồ sơ được quản lý không có email vẫn ghi được dữ liệu của chính hồ sơ đó.

Người quản lý đã xác minh có thể đọc hồ sơ và báo cáo được cấp quyền, cập nhật hồ sơ, quản lý tài khoản trong hộ, ghi đồng ý, ghi hồ sơ sức khỏe, sàng lọc, tạo và chỉnh lộ trình. API bữa ăn, nước uống, cân nặng và buổi tập lấy hồ sơ từ phiên của chính người tập. Nếu use case yêu cầu quyền ghi các dữ liệu này trên hồ sơ được quản lý, `authorize` trả lỗi `NotFound` (HTTP 404).

## Mục tiêu bắt đầu và thời gian ghi bữa đầu

Sau khi lưu hồ sơ sức khỏe, web và Expo đọc `choose_starting_goal` từ `GET /profiles/{profile_id}/health`. Migration `0032_starting_goal` giữ hồ sơ đã có ở luồng hiện tại. Người dùng có thể chọn hoặc đổi mục tiêu trong Cài đặt và đọc lại qua `starting_goal`.

`PUT /profiles/{profile_id}/starting-goal` nhận `{"goal":"meal"}` hoặc `{"goal":"training"}`. Phản hồi trả mục tiêu đã lưu và `destination` là `meal_entry` hoặc `training_setup`. Chọn tập vẫn đi qua sàng lọc trước khi tạo lộ trình. Đổi mục tiêu giữ nguyên phiên bản hồ sơ dùng cho lộ trình và tính dinh dưỡng.

Để đo tỷ lệ ghi được bữa trong phút đầu, tính từ lúc backend lưu lựa chọn ban đầu **Ghi calo** đến lúc xác nhận bữa đầu tiên. Chỉ tính mẫu đã có đủ 60 giây để hoàn thành. Bản nháp và bữa xác nhận trước mốc bắt đầu không được tính.

```sql
SELECT count(*) AS started, count(*) FILTER (WHERE EXISTS (
    SELECT 1 FROM meal_logs m
    WHERE m.profile_id = h.profile_id
      AND m.confirmed_at BETWEEN h.first_meal_started_at
                             AND h.first_meal_started_at + interval '60 seconds'
)) AS confirmed_within_60_seconds
FROM health_profiles h
WHERE h.first_meal_started_at <= now() - interval '60 seconds';
```

Truy vấn chỉ trả số tổng hợp. Mốc đo được xuất và xoá cùng hồ sơ sức khỏe.

## Gói tài khoản và hạn mức AI

Migration `0026_billing` tạo mã mời UUID ngẫu nhiên cho từng tài khoản, kể cả tài khoản đã có.
`users.pro_until` và `users.trial_used_at` là thời điểm UTC. Gói Pro có hiệu lực khi `pro_until > now`.
Hồ sơ đăng nhập bằng QR dùng gói của chủ hộ, với số lượt của riêng hồ sơ. Chỉ tài khoản chủ mới bắt đầu dùng thử được.

- `GET /billing/plan` trả `plan`, `pro_until`, `trial_available`, `quota`, `invite_code`, `invite_url`, `rewarded_invites` và `max_invites`.
  Mỗi mục `photos`, `coach`, `estimates` trong `quota` có `limit`, `used`, `remaining`.
- `POST /billing/trial` không cần body, trả cùng cấu trúc sau khi cấp 7 ngày Pro. Trả 409 khi đang Pro hoặc đã dùng thử.
- `POST /auth/register` và `POST /auth/oauth/complete` nhận thêm `invite_code` tùy chọn khi tạo tài khoản.
  Mã sai được bỏ qua. Bảng `referrals` có khóa chính là người mới và chặn tự mời. Khi xác minh email thành công
  (ngay lúc đăng ký OAuth), giao dịch đánh dấu thưởng và cộng 7 ngày cho người mới. Năm lần đầu, người mời cũng được cộng 7 ngày.
  Khóa hàng người mời bảo vệ bộ đếm khi xác minh đồng thời. Liên kết có dạng `<AUTH_PUBLIC_WEB_URL>/?invite=<code>`.
- Cấp thêm ngày cho beta trong container API bằng `python -m app.presentation.cli.grant_pro nam@example.org 7`.
  Cần email đã xác minh và số ngày nguyên dương. Ngày cấp và ngày thưởng tính từ mốc muộn hơn giữa hiện tại và hạn Pro,
  giữ nguyên trạng thái dùng thử. Chưa tích hợp thanh toán.

| Lượt theo ngày của hồ sơ | Free | Pro | Giới hạn phút |
|---|---:|---:|---|
| Ảnh món và ảnh cân cộng chung | 3 | 30 | 6 |
| Tin nhắn coach | 10 | 100 | 6 |
| Ước tính món ngoài kho | 2 | 20 | 30 chung với tìm món |

Redis giữ lượt nguyên tử theo ngày địa phương. Hết lượt ngày trả HTTP 429, `code: ai_quota_exceeded`
và `Retry-After` tới nửa đêm. Giới hạn phút trả 429 riêng. Đổi gói giữ số lượt đã dùng trong ngày.
Ảnh tính khi nhận yêu cầu tải lên hợp lệ về loại tệp. Coach kiểm tra khẩn cấp trước khi trừ lượt.
Ước tính tính một lượt khi bắt đầu phân tích mới, kể cả khi kết quả yêu cầu nhập tay. Tra kho, mã vạch
và đọc kết quả đã lưu không trừ lượt ước tính. Trần `LLM_BACKUP_DAILY_LIMIT` toàn hệ thống vẫn tính riêng theo UTC.

## API dời lịch và đổi bài tập

| Endpoint | Kết quả |
|---|---|
| `GET /plans/{profile_id}/sessions/{session_id}/schedule` | Ngày của buổi và `available_days` do backend tính. |
| `PUT /plans/{profile_id}/sessions/{session_id}/schedule` | Nhận `{"day":"2026-12-08","revision":0}` và trả lộ trình sau khi dời. |
| `GET /plans/{profile_id}/sessions/{session_id}/exercises/{position}/alternatives` | Tối đa ba phương án cùng nhóm động tác theo hồ sơ. |
| `PUT /plans/{profile_id}/sessions/{session_id}/exercises/{position}` | Nhận `{"exercise_id":"wall-push-up","revision":0}` và trả lộ trình đã đổi bài. |
| `GET /workouts/today/alternatives` | Danh sách thay thế cho bài đang tập hoặc đang nghỉ giữa hiệp. |
| `POST /workouts/today/actions` | Gửi `action: "swap_exercise"` cùng `plan_id`, `day`, `revision` và `exercise_id` để xác nhận đổi trong buổi đang tập. |

Lấy `session_id` và `position` từ lộ trình. Khi dời, `session_id` giữ nguyên. Chỉ dời buổi chưa tập sang ngày còn trống trong tuần hiện tại theo múi giờ hồ sơ. Người quản lý đã xác minh có thể chỉnh lộ trình của hồ sơ được quản lý. Đổi bài trong buổi đang tập dùng phiên của người tập.

Bài thay thế phải qua bộ lọc nhóm động tác, trình độ, dụng cụ, sàng lọc và lịch sử báo đau. Khi đổi giữa buổi, backend giữ số hiệp đã ghi và thời gian nghỉ hiện hành. Dùng `revision` của phản hồi xem trước khi gửi lệnh cập nhật. Backend trả `409` nếu lộ trình đã đổi, ngày không hợp lệ hoặc bài thay thế không còn phù hợp.

## API ghi mức tập và điều chỉnh tuần sau

Trong `POST /workouts/today/actions`, gửi `action: "record_set"`, `plan_id`, `day` và `revision` như trước. Để tập theo mốc cá nhân, gửi thêm `reps` thực tế và `weight_kg` nếu có tạ. Khi bài chưa có mốc, gửi `initial_load` cùng hiệp đầu. Ví dụ mốc không tạ `{"sets":2,"rep_min":6,"rep_max":8}`. Với bài dùng tạ, mốc cần cả `weight_kg` và `weight_step_kg` do người tập chọn. Bài đếm lần vẫn cho phép chỉ xác nhận đã tập mà không khai số lần. Lượt này không tạo kỷ lục.

Với bài có `timed: true` trong `exercises.json`, dùng `prescription.hold_seconds` cho mỗi lượt. Các trường số lần bằng 0 và không dùng để giao tải. Gửi `seconds` nguyên dương (tối đa 86.400), bỏ `reps`, `weight_kg` và `initial_load`. Thời gian của bài là tổng số giây thực tập đã xác nhận. Luật tăng giảm nằm trong [§4.3](product/01-p0-mvp.md#43-next_loadcurrent-history---loaddecision).

Mỗi lượt có một `client_id` UUID do thiết bị tạo trước khi gửi. Khi mất mạng, lưu yêu cầu theo hồ sơ, lộ trình và ngày, rồi gửi lại nguyên bản theo thứ tự. Backend khóa hồ sơ, đối chiếu UUID trong nhật ký JSONB của buổi (kể cả bài đã đổi) trước khi kiểm tra phiên bản. Gửi lại lượt đã lưu trả trạng thái hiện tại và giữ nguyên `revision`. Nếu buổi đã đổi hoặc sang ngày khác, máy chủ trả 409 cho lượt chưa ghi. Thiết bị giữ lượt xung đột tới khi người tập xác nhận bỏ.

Khi tạo tuần mới, backend xét buổi đã hoàn thành trước tuần đó, có mức mệt và có số lần hoặc số giây của tất cả các hiệp dùng để so sánh. Người dùng có kết quả sàng lọc `ok` nhận `prescription` và `load_reason` nếu cùng bài có lịch sử đủ dữ liệu. Đổi bài chủ động bỏ mốc của bài cũ để mốc không bị áp sang bài khác.

## Tiến bộ của từng bài

`GET /exercises/{exercise_id}/history` dùng hồ sơ của phiên đã đồng ý xử lý dữ liệu. `points` gồm các ngày tập trong 84 ngày tới hết hôm nay theo múi giờ hồ sơ, từ cũ đến mới, tính cả bài đã đổi trong buổi hoàn tất. `metric` cho biết đơn vị vẽ `value`.

- `estimated_1rm` dùng hiệp có mức kg cao nhất trong ngày, cùng kg thì lấy nhiều lần nhất. Epley bằng `kg × (1 + reps / 30)`, làm tròn nửa lên một chữ số thập phân, chỉ để vẽ. Không ghép ngày chỉ có số lần vào đường kg.
- `seconds` dùng thời gian tốt nhất. `reps` dùng số lần tốt nhất khi không có tạ.
- `personal_record` xét cả lịch sử, giữ ngày đầu tiên khi bằng điểm. Bài tạ giữ cách tính kỷ lục của báo cáo tuần theo `kg × reps`. `completion.new_records` trả kỷ lục mới khi hoàn tất buổi, kể cả bài tính giây. Hướng dẫn bài và báo cáo tuần dùng cùng đơn vị với tổng kết.

## API nhật ký bữa ăn

| Endpoint | Kết quả |
|---|---|
| `GET /foods?q=pho&limit=20&offset=0` | Tìm tên và mã của nguyên liệu hoặc món trong kho. Kcal và macro theo `reference_amount` của nhãn. |
| `GET /dishes?q=pho%20bo` | Tìm món Việt theo tên hoặc biệt danh có hoặc không dấu. |
| `GET /dishes/{dish_id}?option=them-trung` | Công thức, khẩu phần từng cỡ đã tính, tùy chọn, bước nấu và nguồn. Có thể lặp tham số `option`. |
| `GET /dishes/catalog` | Tải toàn bộ kho món cùng khẩu phần chuẩn đã tính và `version` để so sánh khi đồng bộ. |
| `GET /foods/barcodes/{barcode}` | Tên sản phẩm, đơn vị, kcal và macro theo khẩu phần hoặc theo 100 g/100 ml, kèm nguồn Open Food Facts. |
| `POST /meals/log` | Xem trước bữa từ câu (`text`, tùy chọn `day`, `meal_type`), với `status = review` và `suggestions`. |
| `POST /meals/log/photo?day=&meal_type=` | Xem trước món, cỡ đề xuất, độ tin cậy, khoảng kcal và mã câu hỏi. |
| `POST /meals/log/photo/portion` | Tính lại bản xem trước khi đổi món, cỡ, tuỳ chọn hoặc gram. |
| `POST /meals/log/selection` | Xác nhận lựa chọn đã xem, tính lại ở backend và trả bữa đã lưu. |
| `POST /meals/{meal_id}/repeat` | Lập bản nháp từ bữa đã xác nhận của chính hồ sơ. Body nhận `day`, `meal_type`, `client_id` tùy chọn. |
| `POST /meals/drafts` | Bản nháp có lượng đã ăn, calo và macro mỗi món và cả bữa, chưa cộng vào nhật ký. Món từ kho nhận thêm `quantity`, `unit` để nhớ khẩu phần riêng. |
| `PUT /meals/{meal_id}/confirmation` | Xác nhận lượng ăn trong bản nháp đã xem. Gọi lại giữ nguyên bản ghi |
| `GET /meals/today?limit=20&offset=0` | Mục tiêu, lượng nạp, tiêu hao, calo còn lại, macro và bữa đã xác nhận trong ngày địa phương. |
| `GET /meals/rescue` | `show`, khung giờ, tùy chọn của hồ sơ và tối đa ba món với khẩu phần đã tính. |
| `POST /meals/rescue/dismiss` | Ẩn thẻ đến hết ngày địa phương. |
| `PUT /meals/rescue/preferences` | Bật hoặc tắt gợi ý qua `{"enabled":false}`. |
| `GET /meals?day=2026-12-04&limit=20&offset=0` | Bữa ăn đã xác nhận và tổng kcal, macro của cả ngày đã chọn. |
| `GET /meals/{meal_id}` | Chi tiết bản nháp hoặc bữa của chính chủ. |
| `PUT /meals/{meal_id}/portions` | Sửa lượng của bữa đã xác nhận và tính lại kcal, macro theo nhãn lưu sẵn. |
| `DELETE /meals/{meal_id}` | Bỏ bản nháp hoặc xóa bữa đã ghi |

### Kho món

API nạp `data/fixtures/dishes.json` khi khởi động. Mọi công thức trong
`dish_drafts.json`, kể cả món đã đánh dấu `approved`, vẫn nằm ngoài kho cho tới khi chuyển tệp.
Từ `apps/backend`, dùng môi trường Python của backend để chạy
`python -m app.presentation.cli.review_dishes`. Lệnh mặc định chỉ đọc.

Dành **15–30 phút/món** để kiểm tra các điểm sau.

1. Đối chiếu từng `food_id` với `foods.json`, đúng phần ăn được và trạng thái sống hoặc chín.
   Mã `usda-<fdc_id>` cần bản ghi đủ bốn chỉ số trong Postgres đã nạp bằng `seed_usda`.
   Kiểm tra cả dầu, đường, nước dùng và lượng thêm bớt trong tùy chọn.
2. Cân lại khẩu phần quán, kiểm tra đơn vị, tổng gram, 3–5 bước và tên có dấu, không dấu.
   Xử lý cảnh báo trùng tên với thực phẩm, món đã phát hành hoặc bản nháp khác.
3. Đối chiếu bảng kcal, đạm, béo và carb của từng khẩu phần vừa do `recipe_label()` và
   `dish_serving()` tính. CLI cảnh báo khi kcal nằm ngoài `reference_kcal_range` dạng
   `[thấp, cao]` nếu có. Khoảng này chỉ để rà soát, không dùng làm số dinh dưỡng.
4. Ghi nhận xét ở `review.reviewer_note`. Khi đạt, cập nhật `source` để ghi rõ nguồn và các
   nguyên liệu thay thế, bỏ chữ “chờ người duyệt” rồi đổi `review.status` thành `approved`.

Chạy lại lệnh kiểm tra, sau đó chạy `python -m app.presentation.cli.review_dishes --promote`
trên bản làm việc có quyền ghi (Compose mặc định gắn thư mục công thức chỉ đọc).
Lệnh nối món đã duyệt theo thứ tự, bỏ thông tin duyệt và khoảng tham chiếu, giữ các nháp còn lại.
Mã trùng hoặc lỗi dữ liệu sẽ chặn chuyển tệp. Kiểm tra diff hai tệp. Từ gốc repo chạy
`make up` nếu API đang tắt, hoặc `docker compose restart api` nếu đang chạy, để nạp lại kho.
Kiểm tra món vừa chuyển qua `GET /dishes/{dish_id}`.

### Món nhà mình

| Endpoint | Kết quả |
|---|---|
| `GET /recipes` | Món của hồ sơ đang đăng nhập, mới sửa trước. Mỗi món có `items` và `serving` chứa dinh dưỡng của một phần. |
| `GET /recipes/ingredients?q=com` | Tìm theo tên trong kho và nhãn nhập tay theo gram của các bữa đã xác nhận. Mỗi dòng có `ref`, `label` và lượng gợi ý `amount`. |
| `POST /recipes` | Tạo từ danh sách nguyên liệu hoặc từ `meal_id` của bữa đã xác nhận có ít nhất hai món. |
| `PUT /recipes/{recipe_id}` | Thay tên, số phần và danh sách nguyên liệu. Dùng lại `ref.saved_id` của dòng cũ để đổi lượng. |
| `DELETE /recipes/{recipe_id}` | Xoá công thức và nguyên liệu. Bản nháp và bữa đã ghi giữ nguyên số liệu. |

Tên sau khi bỏ khoảng trắng hai đầu dài 1–80 ký tự. Cả nồi chia được 1–20 phần nguyên.
Mỗi món có 1–30 nguyên liệu, lượng lớn hơn 0 và tối đa 3.000 mỗi dòng. Khi tạo từ kho hoặc nhãn theo gram, gửi lại đúng
`ref` do API tìm nguyên liệu trả về và số gram cho cả nồi. Ví dụ với một nguyên liệu trong kho và một nhãn của hồ sơ:

```json
{
  "name": "Cơm trộn nhà mình",
  "servings": 2,
  "items": [
    {"ref": {"food_id": "com-trang"}, "amount": 300},
    {"ref": {"meal_id": "9246da61-da42-4e26-91f9-fb8e88925f97", "position": 0}, "amount": 50}
  ]
}
```

Để lưu cả bữa, chỉ gửi `name`, `servings` và `meal_id`. Backend chụp nhãn từng món, giữ nguyên đơn vị g, ml hoặc phần.
`recipe_label()` cộng số liệu của cả nồi. `meal_item()` tính lượng đã ăn và làm tròn một lần. Chất chưa biết vẫn là `null`.

`GET /foods` và `GET /dishes` trả thêm `PersonalRecipe` của chính hồ sơ trước kết quả kho chung. Khi khớp tên món nhà,
`POST /meals/log` trả `recipe_id` và `quantity` trong gợi ý, không gọi model. Gửi
`{"source":"recipe","recipe_id":"<UUID>","quantity":1.5}` trong `items` của `POST /meals/drafts` rồi xác nhận như bình thường,
hoặc dùng `POST /meals/log/selection` sau khi xem trước. Lượng ăn có thể là phần lẻ, lớn hơn 0 và tối đa 20 phần.
Công thức riêng không vào `/dishes/catalog`. Tệp xuất hồ sơ gồm `personal_recipes` và `personal_recipe_items`.
Khi rút đồng ý, khoá ngoại xoá cả hai theo hồ sơ.

### Xem trước và xác nhận bữa

1. Với `POST /meals/log`, backend tách `{name, quantity, unit}` theo từng cụm rồi khớp món nhà, tên và biệt danh trong kho. Khẩu phần riêng của hồ sơ được ưu tiên trước bảng USDA. Bữa có món nhà và câu có tín hiệu khẩn cấp không gửi tới model.
   - Khi chưa khớp, tìm theo cụm từ trọn vẹn và vector. Trong `food_search.py`, điểm cosine từ `MIN_CANDIDATE_SCORE` (0,58) đủ để gợi ý. Khớp chính xác hoặc chỉ khớp vector với điểm từ `STRONG_MATCH_SCORE` (0,80) thì bỏ qua bước viết lại.
   - Với các tên còn yếu, `food_rewrite_v1` chỉ nhận danh sách tên cần sửa, theo thứ tự. Model có thể thêm dấu, sửa lỗi gõ, teencode hoặc tên địa phương. Hãng dự phòng chỉ nhận cụm đã chuẩn hoá thuộc từ vựng kho công khai khi hồ sơ đã đồng ý. Backend kiểm số tên, bỏ đầu ra sai dạng sau một lượt sửa, tra lại mỗi tên đã đổi một lần và giữ lượng, đơn vị ban đầu.
   - `suggestions[].candidates` có tối đa ba mã khác nhau kèm nhãn. Khi thiếu căn cứ, danh sách có thể ngắn hơn hoặc rỗng để người dùng nhập tay. Tên gần nghĩa hoặc do model đoán không tự gắn calo. Bữa vẫn ở `review` cho tới khi người dùng chọn và xác nhận.
2. Model ảnh quan sát từng món, nguyên liệu và dấu hiệu lượng trước. Backend tìm tối đa năm ứng viên mỗi món bằng tên, biệt danh và embedding nội bộ. Model chọn trong tập đó hoặc chọn `other`. Backend kiểm lại mã món và các mã tuỳ chọn của công thức. Cỡ ảnh dùng hệ số `0.5 / 0.75 / 1 / 1.25 / 1.5 / 2` trên phần vừa, tách khỏi số phần. Cỡ của luồng chữ và kho tải về giữ `small / medium / large`.
3. Kết quả ảnh có `photo_scene` và, với mỗi món, `photo.item_id`, hai mức tin cậy và mã `photo.question` nếu cần hỏi. Web và Expo dùng mã để hiện một câu hỏi theo ngôn ngữ đang dùng. `photo.range` dùng các cỡ lân cận theo mức tin cậy. Nếu chưa có cơ sở chọn lượng, bản xem trước mời chỉnh lượng. Backend tính calo và khoảng.
4. Gửi `photo_review_id`, `photo_item_id` và `selection` đến `POST /meals/log/photo/portion` để chỉnh món trong tập ứng viên, tuỳ chọn hoặc lượng. `selection` dùng `size: "medium"` với `portion_factor`, hoặc `grams` và `quantity: 1` cho gram cả món. Thiết bị chuyển lại lựa chọn đã xem khi lập nháp.
5. Gửi lựa chọn về `POST /meals/log/selection` hoặc lập nháp rồi xác nhận. Món trong kho Việt nhận mã, cỡ, số lượng, đơn vị tùy chọn và danh sách mã tùy chọn chế biến. Kcal và macro được tính từ gram nguyên liệu. Lựa chọn nhập tay và mã vạch có thể lưu trong cùng bữa.
6. Sửa lượng qua `PUT /meals/{meal_id}/portions`. Xóa bữa qua `DELETE /meals/{meal_id}`. Backend nhớ gram mỗi đơn vị thông dụng của nguyên liệu khi người dùng xác nhận hoặc sửa.

Mọi endpoint xác thực qua phiên hiện có. Client web gửi CSRF khi ghi. App dùng bearer token. API lấy hồ sơ từ phiên và áp dụng [quy tắc xác minh email khi ghi](#phân-quyền-dữ-liệu-sức-khỏe).

Ví dụ `POST /meals/drafts` với hai nguồn trong cùng một bữa:

```json
{
  "items": [
    {
      "source": "manual", "name": "Món có nhãn mẫu", "reference_kcal": 120, "unit": "g", "amount": 75,
      "reference_macros": {"protein_g": 6, "fat_g": 4, "carb_g": 15}
    },
    {"source": "barcode", "barcode": "3017620422003", "unit": "g", "amount": 25}
  ]
}
```

`reference_kcal` là số trên nhãn cho 100 g, 100 ml hoặc một khẩu phần, tùy `unit`. `amount` là lượng thực tế theo đơn vị đó. Khi dùng mã vạch, backend tra lại dữ liệu nguồn khi lập nháp và chụp lại giá trị để lần xác nhận không phụ thuộc vào thay đổi của nguồn. Bản nháp mặc định lấy ngày tạo theo múi giờ hồ sơ. Phần calo còn lại có thể âm khi tổng đã ăn vượt mục tiêu.

Các giá trị trong `reference_macros` và `food.macros` tính trên cùng lượng tham chiếu với kcal của nhãn. `macros` ở món trong bữa, gợi ý có số gam, và cả bữa là lượng thực tế, làm tròn đến 0,01 g. Có thể bỏ qua từng macro khi nhập tay. Bữa cũ và nhãn thiếu số liệu trả `null` cho từng chất chưa biết. Tổng `consumed_macros` tính cả bữa ngoài trang hiện tại. Một chất trả `null` nếu có bữa đã xác nhận thiếu số liệu chất đó, và trả 0 nếu ngày chưa có bữa. `/meals/today` còn trả `macro_targets` và `remaining_macros`; mức còn lại có thể âm khi ăn vượt mục tiêu.

Mã GTIN sai hoặc sản phẩm thiếu kcal hoặc thiếu đơn vị rõ ràng trả 422. Mã hợp lệ chưa có trong nguồn trả 404. Khi nguồn gián đoạn trả 503. Với cả hai trường hợp có sản phẩm thiếu hoặc chưa tra được, người dùng có thể nhập số trên nhãn. Chỉ mã sản phẩm được gửi đến Open Food Facts. Thông tin tài khoản và lượng đã ăn do Nyxara Fit giữ.

Ví dụ gửi `{"text":"Mình ăn 150g cơm trắng và một tô phở bò"}`. API trả gram và kcal khi quy được khẩu phần. Món chưa khớp trả `food_id: null` để người dùng tìm hoặc nhập tay. Gửi `{"source":"catalog","food_id":"com-trang","amount":150}` cho nguyên liệu, hoặc `{"source":"dish","dish_id":"pho-bo","size":"medium","quantity":1}` cho món Việt trong `items`. Khi sửa lượng, gửi `{"amounts":[150,25]}` theo thứ tự món và đơn vị đã lưu.

### Đồng bộ khi mất mạng

`GET /dishes/catalog` xuất kho nạp vào bảng `dishes` từ fixture khi API khởi động, gồm số kcal và macro của từng khẩu phần ở từng cỡ. `version` là SHA-256 của nội dung trả về trong `dishes`. Đổi công thức, nguyên liệu hoặc số liệu làm đổi phiên bản.

Dùng một UUID `client_id` cho mỗi bữa trong hàng đợi. Gửi UUID đó khi xác nhận qua `/meals/log/selection`, hoặc khi gọi `/meals/drafts` hay `/meals/{meal_id}/repeat` rồi xác nhận bản nháp. Nếu gửi lại, Postgres giữ cùng bản ghi của hồ sơ và backend trả bữa đã có. Backend tính theo kho hiện hành khi ghi lần đầu.

### Ảnh và hạn mức

API ảnh nhận JPEG, PNG hoặc WebP tĩnh. Backend kiểm tối đa 5 MB và 16 megapixel, xoay theo EXIF, thu về cạnh dài tối đa 768 px rồi xoá metadata. Ảnh chỉ xử lý trong bộ nhớ của request. Redis giữ SHA-256 của ảnh sạch và kết quả nhận diện 10 phút theo hồ sơ, loại ảnh, phiên bản kho, prompt và model. Khẩu phần cá nhân chỉ áp khi dựng bản xem trước.

Ảnh món và ảnh cân dùng chung [hạn mức AI theo gói](#gói-tài-khoản-và-hạn-mức-ai). Ảnh món dùng cửa sổ chống spam chung trước khi đọc file và chỉ thu lượt ngày khi file hợp lệ, cần gọi model. Phân tích ảnh dùng model nội bộ tại `LLM_VISION_MODEL` vì làm sạch EXIF vẫn để lại chữ và thông tin có thể nhận dạng trong pixel. Ảnh mờ, thực đơn, bao bì và cảnh khác nhận từng mã cảnh riêng. Khi model ảnh không dùng được, API trả 503 và giao diện cho tìm món hoặc nhập tay.

### Tiêu hao và gợi ý gần bữa

`expended_calories` lấy BMR × 1,2 cộng phần tập từ MET và thời gian từng bài. Backend ghi mốc bắt đầu khi mở buổi, chốt khoảng thời gian của bài khi chuyển, thay hoặc dừng, và tính cho bài có hiệp đã ghi của buổi đã kết thúc. Khi tính MET, backend giới hạn 20 phút mỗi bài và 120 phút mỗi buổi. Nếu tổng thời lượng sau khi giới hạn từng bài vẫn vượt 120 phút, backend giảm thời lượng các bài theo cùng tỷ lệ. Buổi cũ thiếu thời gian chỉ đóng góp vào lịch sử tập. `protein_shortfall_g` có số khi có buổi đã ghi và tổng đạm trong ngày đầy đủ. `remaining_calories` vẫn là mục tiêu trừ lượng nạp.

`GET /meals/rescue` quyết định `show` theo múi giờ hồ sơ, khung 10:30–12:30 hoặc 16:30–19:00, loại bữa chưa ghi, cài đặt và calo còn lại. Chế độ Đơn giản ẩn thẻ. Mỗi lựa chọn có `dish_id` và khẩu phần đã tính. Dùng `GET /dishes/{dish_id}` xem bước nấu và nguồn.

## API theo dõi nước và cân nặng

| Endpoint | Kết quả |
|---|---|
| `GET /water-logs?day=2026-12-04&limit=20&offset=0` | `total_ml`, số lần ghi `total` và trang `entries`. Bỏ `day` để lấy hôm nay theo múi giờ hồ sơ. |
| `GET /water-logs/{entry_id}` | Chi tiết một lần ghi. |
| `PUT /water-logs/{entry_id}` | Tạo (`201`) hoặc sửa (`200`) một lần ghi. Client tạo UUID một lần cho mỗi lần uống và dùng lại khi gửi lại hoặc sửa. |
| `DELETE /water-logs/{entry_id}` | Xóa lần ghi (`204`). |
| `GET /weight-logs?through=2026-12-04&limit=20&offset=0` | Lịch sử cân từ ngày được chọn trở về trước, mới nhất trước. Bỏ `through` để dùng hôm nay. |
| `POST /weight-logs/recognition/photo` | Đọc số kg trên ảnh cân để người dùng kiểm tra, hoặc trả `weight_kg: null` khi không rõ. Dùng cùng hợp đồng tải ảnh của nhật ký bữa ăn. |
| `PUT /weight-logs/{day}` | Tạo (`201`) hoặc sửa (`200`) số cân của ngày. |
| `DELETE /weight-logs/{day}` | Xóa số cân của ngày (`204`). |

Ví dụ khi ghi nước, gửi `{"day":"2026-12-04","amount_ml":250}`. Mỗi lần ghi nhận từ 1 đến 3.000 ml. Khi ghi số cân, gửi `{"weight_kg":78.25}`. Một hồ sơ có một số cân mỗi ngày. Các API ghi lấy hồ sơ từ phiên và áp dụng yêu cầu xác minh email, đồng ý xử lý dữ liệu và hoàn tất hồ sơ sức khỏe như nhật ký bữa ăn.

Nếu cân nặng lệch hơn 3 kg so với số cân gần nhất tính đến ngày đang ghi, API trả `409` với `code: "weight_confirmation_required"` và đối tượng `previous` gồm `day`, `weight_kg`. Sau khi người dùng xác nhận số mới, gửi lại `weight_kg` và `confirmed_previous` đúng bằng `previous`. Nếu lần cân trước đã thay đổi, backend kiểm lại trước khi lưu.

## API báo cáo

`GET /profiles/{profile_id}/reports?period=month&day=2026-12-04` trả báo cáo chứa ngày được chọn. `period` nhận `day`, `week` hoặc `month`, mặc định `week`. Bỏ `day` để lấy kỳ hiện tại. Tuần tính từ thứ Hai, tháng tính theo lịch và mọi ngày theo múi giờ của hồ sơ.

- `current` và `previous` chứa `start_day`, `end_day`, `through_day` và `totals`. Kỳ đang diễn ra tính đến hôm nay và so với cùng số ngày đầu của kỳ trước, tối đa đến hết kỳ trước. Khi chọn kỳ đã kết thúc, cả hai kỳ được tính đầy đủ.
- `days` chứa các điểm từ đầu kỳ được chọn đến `through_day`, kể cả ngày chưa có hoạt động. Backend cộng số ml nước, số lần ghi nước, kcal và số bữa đã xác nhận, buổi tập hoàn tất, hiệp đã ghi, ngày có báo đau và số lần cân. Cân nặng là `null` vào ngày chưa cân. Chênh lệch cân nặng trong kỳ được tính khi có ít nhất hai lần cân.
- Chính chủ nhận `nutrition.consumed_macros` ở từng ngày và tổng kỳ hiện tại, kỳ trước. Các trường `protein_g`, `fat_g`, `carb_g` dùng cùng dữ liệu bữa đã xác nhận với `/meals`. Ngày trống đóng góp 0. Nếu có bữa thiếu số liệu, tổng ngày và tổng kỳ trả `null` cho chất tương ứng.
- Người quản lý đã xác minh nhận số liệu tập luyện, báo đau và cân nặng của hồ sơ được quản lý, với `nutrition: null`.
- `pain_reports` là số lượt báo đau đã được backend ghi. Kỳ chứa nhật ký báo đau trước thời điểm có bộ đếm trả `pain_reports: null` và vẫn trả `days_with_pain`.

Các API yêu cầu phiên đăng nhập (`401` nếu thiếu). Quyền ghi hoặc quyền gia đình có thể trả `403`. Tài nguyên ngoài quyền hoặc lần ghi không tồn tại trả `404` khi đọc. Hồ sơ thiếu đồng ý hoặc chưa hoàn tất trả `409`. Ngày tương lai, kỳ sai hoặc số đo ngoài phạm vi trả `422`.

`GET /profiles/{profile_id}/weekly-summary` trả `report` có cùng dữ liệu macro và phân quyền như báo cáo tuần, lời nhắn tiếng Việt, `workout_streak_weeks` và kết quả `calorie_review` cho chính chủ. Mỗi tuần có ít nhất một buổi tập hoàn tất được tính vào chuỗi. Tuần đang diễn ra chưa có buổi hoàn tất vẫn giữ chuỗi tính đến tuần trước. Có thể gửi `?day=2026-12-04` để xem tuần chứa ngày đó.

Chính chủ còn nhận `nutrition.days_in_target`, `days_logged` và `net_calories` (tổng nạp trừ tiêu hao trên ngày đã ghi). `nutrition.days` trả `within_target` trong khoảng ±10%, `outside_target` ngoài khoảng hoặc `unlogged` cho ngày chưa ghi. `trend_kg` dùng hai cửa sổ 7 ngày của xu hướng cân. Số buổi hoàn tất nằm trong `report.current.totals.completed_workouts`.

`GET /profiles/me/calorie-review` trả lần xét gần nhất của phiên. Worker xét hai cửa sổ cân kết thúc vào Chủ nhật theo múi giờ hồ sơ. Hai cửa sổ cần ít nhất ba lần cân mỗi tuần. Mục tiêu đã thay đổi tự áp dụng vào `/targets/{profile_id}` và `/meals/today`. Worker chạy lại cùng tuần giữ nguyên quyết định đã đủ dữ liệu. Mức calo vẫn áp dụng sàn của công thức mục tiêu.

## API coach và xác nhận AI dự phòng

`POST /coach/messages` nhận `message`, `operation_id` (UUID do client cấp) và `exercise_id` nếu đang xem bài tập. Gửi lại cùng
`operation_id` và cùng nội dung để đọc lại kết quả khi mất mạng. Tin mới dùng UUID mới. Coach giữ sáu cặp tin gần nhất, tóm tắt
trạng thái công cụ và tham chiếu bữa, nước, cân trong Redis tối đa 30 phút kể từ lượt mới nhất, theo hồ sơ và phiên đăng nhập.
Client cũ có thể gửi tối đa tám mục `history` khi phiên chưa có bối cảnh. Tín hiệu khẩn cấp được chặn trước hạn mức và lọc khỏi
lịch sử gửi model. Mỗi lượt hội thoại giữ trần sáu tin/phút theo hồ sơ và tối đa bốn vòng chọn công cụ.

API trả JSON mặc định. Web và Expo Go gửi `Accept: application/x-ndjson` để nhận các dòng JSON `progress`, `text` và `answer`.
Backend kiểm lời và lưu kết quả thao tác trước khi phát chữ. Khi kết nối đóng giữa câu, client đọc lại JSON bằng mã cũ. Cảnh báo
khẩn cấp trả nguyên câu ngay. `results` chứa trạng thái và lời từng công cụ. `sources` chứa các đoạn dùng khi tra bài tập.

| Trường | Cách dùng |
|---|---|
| `confirmation_id` | Gửi ID vào `decision_id` trong tin mới, kèm `accept: true` để xác nhận hoặc `false` để bỏ qua. Áp dụng cho bữa xem trước, sửa hoặc xoá bữa/nước, ghi đè cân, dời buổi và nghỉ. |
| `suggestions` | Món và khẩu phần ở bản xem trước. Nếu chưa có đủ lượng để xác nhận ngay, người dùng mở Nhật ký để chọn món và lượng. |
| `undo_id` | Gửi qua `decision_id` để hoàn tác cân. Backend kiểm phiên bản dòng và khôi phục mốc trước nếu có. |
| `saved_water` | Lần uống nước lọc đã lưu. Tổng được đọc từ Nhật ký. «Thêm một ly nữa» dựa trên lần uống trong cuộc trò chuyện. |
| `pain` | Mở buổi tập để xác nhận báo đau qua `POST /workouts/today/actions`. |

Tra năng lượng dùng nhãn trong kho và USDA. Vận động đi vào nhật ký riêng. Số calo, lượng và thời gian do backend tính từ dữ
liệu đã lưu hoặc do người dùng nói rõ. Chạy bộ định tuyến giả lập với `python -m app.presentation.cli.eval_coach --routing-only`.
Bỏ cờ khi muốn đo thêm công cụ, tham số và giọng với model local đã cấu hình.

Đặt `LLM_BACKUP_BASE_URL`, `LLM_BACKUP_MODEL`, `LLM_BACKUP_PROVIDER`, `LLM_BACKUP_API_KEY` và `LLM_BACKUP_DAILY_LIMIT` để bật hãng dự phòng. Hạn mức phải là số nguyên dương và được truyền vào môi trường container API. Redis đếm từng lần thử gọi API ngoài cho người dùng theo ngày UTC trên toàn hệ thống. Hết lượt thì backend ngừng gửi yêu cầu của người dùng, ghi mã cảnh báo và chuyển nhận diện món sang nhập tay. `GET /profiles/me/ai-preferences` trả tên hãng và `notice`. Sau khi người dùng đọc thông báo, gửi `PUT` cùng đường dẫn với `{"notice":"…","allowed":true}`. Đặt `allowed: false` để thu hồi. Backend kiểm đúng phiên chính chủ và đúng thông báo trước khi gọi hãng. Lộ trình dự phòng chỉ nhận các ứng viên và lựa chọn có kiểu cố định. Chat dự phòng chỉ nhận các nhãn trạng thái công cụ để viết một câu mở chung. Tin nhắn, lịch sử và kết quả cá nhân chỉ dùng nội bộ. Ghi bữa bằng chữ có thể dùng dự phòng theo đồng ý của hồ sơ. Tóm tắt nhận tín hiệu tổng hợp. Ghi chú hồ sơ không gửi đi.

### Tra hướng dẫn bài tập và đo CRAG

Coach chỉ tra hai mục trong kho đã duyệt. Mỗi đoạn có mã `<exercise_id>:steps` hoặc `<exercise_id>:mistake`.
Backend gộp BM25 và embedding nội bộ bằng RRF, sau đó chấm theo từng vế với reranker nếu đã cấu hình.
Hai ngưỡng trong `exercise_retrieval.py` dùng logit thô của `bge-reranker-v2-m3`.

| Điểm của đoạn đúng mục | Xử lý |
|---|---|
| Từ `ACCEPT_FROM` (0,4) | Giữ đoạn cho vế tương ứng. |
| Từ `REJECT_BELOW` (−2,0) đến dưới 0,4 | Viết lại theo tên bài và mục, tra lại vế đó một lần. Lần hai phải đạt ngưỡng nhận. |
| Dưới −2,0 hoặc thiếu bằng chứng cho một vế | Trả `insufficient`, mời bạn nói rõ tên bài. |

So sánh cần nguồn của cả hai bài. Khi đủ nguồn, `guide_write_v2` diễn giải từng ý. Backend kiểm mã, bằng chứng,
số và lời khuyên trước khi gắn tên bài và mục trong `message`. Mã và nội dung gốc nằm trong `sources`.
Model báo thiếu căn cứ thì trả `insufficient`. Khi thiếu reranker, chỉ dùng bài và mục khớp chắc chắn.
Khi không thể diễn giải, mẫu lấy một câu gần câu hỏi trong mỗi nguồn đã kiểm. Không dùng web.

Trong container backend, chạy `python -m app.presentation.cli.eval_exercise_retrieval`. Để trống cấu hình model
để đo BM25 và câu mẫu. Đặt `LLM_RERANK_URL` để đo thêm reranker nội bộ. Đặt `LLM_LOCAL_BASE_URL`,
`LLM_EMBEDDING_MODEL` và `LLM_CHAT_MODEL` để đo cả tìm kiếm lai và phần diễn giải. CLI dùng câu giả,
giữ bảng xếp hạng golden-v1 và cộng tử, mẫu trên toàn bộ golden-v2.

| Chỉ số | Tử số / mẫu số |
|---|---|
| `context_precision` | Số đoạn đúng nhãn / số đoạn được chọn |
| `context_recall` | Số đoạn đúng nhãn / số đoạn cần theo nhãn |
| `faithfulness` | Số nhận định có bằng chứng / tổng số nhận định đã trả |
| `faithfulness_model` | Cùng cách tính sau khi loại các câu trích nguyên văn |
| `refusal` | Số câu từ chối đúng / số câu không có đáp án trong kho |
| `answer_relevancy` | Tỷ lệ câu trả lời đúng trọng tâm trên các câu có nhãn dương, tính câu bị từ chối vào mẫu số và báo riêng lượt thiếu điểm chấm |

Câu trích nguyên văn được đối chiếu trực tiếp. Model chấm nhận dữ liệu từ câu giả, kèm mục và đoạn gốc khi chấm nhận định.
Bộ đo chung giữ cùng model chấm cho mọi cột. CLI báo riêng số ý chưa chấm được và in `N/A` khi mẫu số bằng 0.
Xem `faithfulness_model` để biết có bao nhiêu nhận định diễn giải được chấm, rồi đối chiếu mẫu với người biên tập trước khi duyệt beta.

## Sở thích đã xác nhận

- Cài đặt web và Expo mở `GET /profiles/me/user-memory` để đọc giá trị đã lưu và các lựa chọn hợp lệ. Gọi
  `PUT /profiles/me/user-memory/{kind}` với `{"value":"…"}` sau khi xác nhận. Gửi `{"value":null}` để xoá mục
  đã chọn. API lấy hồ sơ chính chủ từ phiên, kiểm đồng ý xử lý dữ liệu và trả `Cache-Control: no-store`.
- Coach nhận lời tự khai rõ ràng như «mình không ăn cay», «mình hay ăn tôm luộc» hoặc «mình thường tập buổi tối».
  Câu trả lời đề xuất có `confirmation_id`. Xác nhận qua luồng `decision_id` của coach thì backend mới lưu.
  Model nội bộ đọc các lựa chọn đã xác nhận để viết gợi ý. Trợ lý dự phòng tiếp tục chỉ nhận trạng thái công cụ.
  Quy tắc sàng lọc và báo đau vẫn xử lý qua luồng tập luyện hiện hành.
- Gợi ý gần bữa ưu tiên món hay ăn trong các phần vừa ngân sách và giữ quy tắc giảm lặp món hôm qua.
  Sở thích khung giờ chỉ dùng làm bối cảnh trò chuyện.
- Migration `0031_user_memory` lưu mỗi loại tối đa một dòng. Bản tải
  `GET /profiles/{profile_id}/data` có trường `user_memory`. Khoá ngoại tới lần đồng ý xử lý dữ liệu xoá sở thích
  khi chính chủ rút đồng ý hoặc xoá tài khoản. Quyền gửi AI bên thứ ba và chia sẻ dữ liệu cải thiện AI được quản lý riêng.

## Nhắc tập trên web và ứng dụng

Người dùng vào **Cài đặt → Thông báo** để bật trên một máy. Mặc định tắt. Quyền hệ điều hành chỉ được hỏi khi bấm bật.
Migration `0033_reminders` giữ ngày gửi gần nhất của các đăng ký cũ. Những đăng ký chưa gắn được với phiên phải được người dùng xác nhận lại.
Cập nhật API, worker và web cùng đợt vì thao tác đăng ký cần phiên bản cài đặt.

| API | Hành vi |
|---|---|
| `GET /me/notification-preferences` | Trả trạng thái, máy nhận, múi giờ, lịch còn lại trong tuần, `next_reminder`, lý do, khóa công khai và `revision`. Thêm `?opened=<uuid>` khi bấm thông báo. |
| `PATCH /me/notification-preferences` | Gửi `action` và `revision`. Các lệnh gồm `enable_local`, `save`, `tomorrow`, `week`, `resume`, `disable_device` và `disable_all`. Lệnh `sync` không cần phiên bản, chỉ giữ chỗ cho lịch gần nhất của đúng máy app đang nhận. |
| `GET /push-subscriptions` | Khóa VAPID công khai và mã đăng ký còn hiệu lực của hồ sơ. `public_key` trống khi chưa cấu hình. |
| `PUT /push-subscriptions` | Web gửi `endpoint`, `keys` gồm `p256dh` và `auth`, `revision` và `form` để chọn trình duyệt này. |
| `DELETE /push-subscriptions/{subscription_id}` | Hủy mã đăng ký thuộc hồ sơ. |

`enable_local` và `save` yêu cầu `form`. Thứ Hai là 0, Chủ nhật là 6. Giờ theo múi giờ hồ sơ. Đặt cả hai giờ yên tĩnh về `null` để bỏ khoảng này.
Nếu nhận HTTP 409, tải lại lựa chọn hiện tại trước khi sửa. Khi mất mạng, máy lưu yêu cầu tắt kèm hồ sơ và phiên bản để đồng bộ lại.
Bản xuất dữ liệu có `notification_preferences`, loại trừ khóa, địa chỉ nhận và mã phiên. Rút đồng ý hoặc xóa hồ sơ sẽ xóa cả lịch và đăng ký.

```json
{
  "action": "enable_local",
  "revision": 0,
  "form": {
    "preferred_time": "18:30", "weekdays": [0, 2, 4],
    "quiet_start": "22:00", "quiet_end": "07:00", "stories": true, "locale": "vi"
  }
}
```

### Giới hạn và cách thử

- Chỉ chọn buổi hợp lệ chưa bắt đầu trong lộ trình hiện hành. Giới hạn một lượt mỗi ngày địa phương. Không gửi bù. Tạm dừng tới ngày mai kết thúc lúc 00 giờ địa phương. Đổi giờ nhắc giữ nguyên lộ trình.
- Vườn nhỏ chỉ thay lời nhắc, tối đa một lượt kể trong 7 ngày. Tắt lời kể không thay lịch. Thứ Hai, `weekly_recap_day` trên báo cáo tuần cá nhân trỏ về Chủ nhật vừa qua nếu có dữ liệu. Màn Hôm nay ở chế độ Tiêu chuẩn dùng trường này mở tổng kết bên trong Fit.
- Web dùng bản production trên HTTPS, Redis, Celery worker và Beat. Đặt `PUSH_VAPID_PRIVATE_KEY` là khóa riêng P-256 dạng base64url 32 byte và `PUSH_VAPID_SUBJECT` là địa chỉ liên hệ `mailto:` hoặc HTTPS. Worker kiểm mỗi phút trong cửa sổ 5 phút. TTL tối đa 120 giây. Gỡ đăng ký trả 404 hoặc 410. Trên iPhone và iPad, thêm web vào Màn hình chính và mở từ biểu tượng.
- App đặt đúng một lịch cục bộ qua `expo-notifications`. Mở lại Fit để cập nhật lần kế tiếp. Máy đã đặt lịch nhưng chưa đồng bộ có thể hiện một lần sau khi đổi máy, tạm dừng hay tắt từ xa. Không đặt báo thức chính xác. Khi bấm, backend chỉ trả `workout` nếu buổi còn hợp lệ trong 30 phút và đúng phiên. Các trường hợp còn lại về Hôm nay.
- Trước phát hành, thử Safari iOS dạng PWA, Chrome Android, app trên iPhone và Android. Chọn giờ gần hiện tại, thử từ chối rồi bật lại, chuyển máy, tắt khi mất mạng, bấm lúc app đã đóng, bắt đầu buổi trước giờ nhắc và đăng xuất. Đối chiếu quyền và dữ liệu lưu với khai báo của cửa hàng trên bản phát hành.

## Ước tính món ngoài kho và duyệt công thức

Tìm món và ước tính dùng cùng nguồn embedding với lệnh nạp USDA.

- Khi có `LLM_LOCAL_BASE_URL`, backend ưu tiên Ollama với `LLM_EMBEDDING_MODEL` (mặc định `bge-m3`). Truy vấn cục bộ không cần đồng ý dùng AI bên thứ ba. Nếu Ollama lỗi, backend không chuyển embedding sang model khác.
- Khi không có Ollama, cấu hình đủ năm biến dự phòng ở trên và đặt `LLM_BACKUP_EMBEDDING_MODEL` theo tên model tại endpoint `/embeddings` của cùng nhà cung cấp. Nếu model hỗ trợ chọn số chiều, đặt `LLM_BACKUP_EMBEDDING_DIMENSIONS` là số nguyên dương. Để trống thì request bỏ trường `dimensions`.
- Nhãn công khai từ dữ liệu mẫu, món đã duyệt và USDA có thể gửi để dựng chỉ mục mà không cần đồng ý. Các lô này không tính vào hạn mức Redis, nhưng nhà cung cấp có thể tính phí.
- Chỉ khi hồ sơ trong phiên đã đồng ý đúng `notice` hiện hành, backend mới gửi câu tìm, tên món cần gợi ý hoặc tên nguyên liệu cần tra sang API dự phòng. Mỗi lần gọi embedding này dùng một lượt `LLM_BACKUP_DAILY_LIMIT`. Khi chưa đồng ý, hết lượt hoặc thiếu model embedding trên máy chỉ có API, tìm món vẫn khớp chữ và món lạ chưa có dữ liệu trả `manual`.

Chạy `python -m app.presentation.cli.seed_usda` trong container backend sau khi migrate và chạy lại khi đổi model hoặc số chiều. Lệnh tải hai bản phát hành USDA vào thư mục tạm, kiểm SHA-256 rồi lưu vector kèm tên model vào `usda_foods.embedding_model`. Truy vấn chỉ so sánh vector cùng model và cùng số chiều.

- `POST /meals/estimate` nhận `name`, tùy chọn `barcode` và `amount`. Tra món chuẩn trước, rồi nhãn mã vạch nếu có, khẩu phần của hồ sơ và bộ nhớ đệm theo tên món. Với món lạ chưa có dữ liệu, backend phân tích ba lần song song, mỗi lần được thử lại tối đa một lần. Mỗi lần chọn mã USDA trong năm kết quả tìm cho từng nguyên liệu và kiểm mật độ năng lượng cùng khối lượng.
- Cùng endpoint nhận `photo_review_id`, `photo_item_id` và `amount` nếu đã biết lượng cho món ngoài kho trong ảnh. Backend giữ gram quan sát và hai biên cho từng nguyên liệu, tra USDA theo tên và trạng thái chế biến. Model được quyền từ chối toàn bộ ứng viên của một nguyên liệu. Nếu đủ căn cứ, `recipe_label()` tính công thức trung tâm và hai biên từ cùng nguồn. Kết quả ảnh dùng bộ nhớ theo hồ sơ và mã món, tách khỏi cache ước tính theo tên.
- Kết quả `review` có `item.food.nutrition_source` và `item.estimate_error` khi dùng AI. Với yêu cầu từ tên, `percent` ghi độ phân tán giữa ba lần đo và API trả giới hạn khi vượt 20%. Với yêu cầu từ ảnh, giới hạn dùng hai kịch bản lượng quan sát. Giao diện hiện «AI ước tính» và khoảng do API trả. Khoảng ảnh còn phải đo độ bao phủ bằng E6. Kết quả `manual` mời nhập tay. API xem trước chưa ghi bữa.
- Để xác nhận món lạ, gửi `{"source":"ai_estimate","estimate_id":"…","amount":160}` trong `items` qua `POST /meals/log/selection` hoặc lưu nháp rồi xác nhận. Lượng điều chỉnh chỉ ảnh hưởng khẩu phần riêng của hồ sơ. Mỗi request tới API dự phòng dùng một lượt hạn mức, gồm cả lượt phân tích và lượt chọn mã USDA.
- Nếu vượt ngưỡng nhập, API trả 409 với `code: "meal_confirmation_required"` và `warnings` chứa loại ngưỡng, vị trí món và giá trị liên quan. Sau khi người dùng đồng ý, gửi lại với `confirm_unusual: true`. Endpoint xác nhận nháp nhận tùy chọn này qua query. Ngày đã qua có bản ghi dưới 800 kcal nhận trạng thái tuần `possibly_underlogged`.
- Ước tính ảnh có `photo_estimate_id`. Gửi `{"source":"photo_estimate","estimate_id":"…","amount":160}` để lập nháp. Nhãn tạm thuộc hồ sơ, có hạn 10 phút và không đưa công thức vào hàng chờ duyệt. Web và Expo gọi lại endpoint ước tính khi chỉnh gram để hiện đúng khoảng cho lượng mới.
- Khi ghi sau khi xem trước ảnh, gửi lại `photo_review_id` cùng lựa chọn. Quan sát và mã xem trước có hiệu lực 24 giờ để dùng được với hàng đợi Expo. Để chia sẻ lần sửa, người dùng phải đồng ý riêng trên bản xem trước. Khi đó, gửi `share_corrections: true` và `photo_item_ids` gồm mã từng món giữ lại theo đúng thứ tự `items` tới `POST /meals/drafts` hoặc `POST /meals/log/selection`. Backend kiểm tra từng mã theo ảnh của hồ sơ, so món, hệ số, số phần, tuỳ chọn và lượng đã chọn. Chỉ món thay đổi mới có dòng trong `ai_photo_corrections`. Cờ `photo_first_changed` trên bữa chỉ so tên hoặc mã món đầu nếu còn giữ món đó. Khi không chia sẻ, cờ này là `null` và không lưu bản sửa.
- Quản trị đã xác thực hai bước dùng `GET /admin/dish-candidates`, `PUT /admin/dish-candidates/{key}` với `{"approved":true}` hoặc `false`, và `GET /admin/dish-photo-quality`. Cả danh sách và thao tác duyệt đều yêu cầu đủ năm hồ sơ độc lập. Món duyệt chuyển vào kho chuẩn theo khẩu phần trung vị. Mọi tiến trình API đọc các món đã duyệt từ Postgres ở yêu cầu kế tiếp. Phiên bản kho tải về và khóa cache nhận diện ảnh cùng đổi khi kho thay đổi. Thống kê ảnh chỉ trả tổng, số lần đổi, tỉ lệ và cờ vượt 30% trong bảy ngày.
- Chạy riêng E7 bằng `python -m app.presentation.cli.eval_dish_estimates`. `make eval` nối E7 qua điểm vào `eval_coach` hiện có khi bật model. Cần seed USDA trước. E7 đi thẳng qua bộ phân tích, bỏ cache và loại món đang đo khỏi danh sách ví dụ.

## Đo và so sánh model

Trong container backend của project Podman riêng, migrate Postgres và chạy `python -m app.presentation.cli.seed_usda`
với model embedding dùng để đo. Gắn `data/fixtures` và thư mục `/home/nnkienn/nyxara-fit-eval/` chỉ đọc vào
`/workspace/data/fixtures` và `/eval-data`. Có thể truyền `--report` trỏ tới thư mục kết quả có quyền ghi hoặc chuyển
stdout ra file trên máy chủ.

```sh
python -m app.presentation.cli.eval_ai --root /eval-data \
  --local-chat-model qwen3-vl:4b-instruct --report /output/do-ai.md
```

- Lệnh chạy E1/E4, coach, RAG, E2, ảnh Nutrition5k/E6 khi có manifest, và E7 khi có chỉ mục USDA. Dùng `--revision` để
  gắn mã nguồn của lần chạy. Bảng xuất điểm, mẫu số, dữ liệu thiếu, độ trễ, token và chi phí có giá cấu hình.
- Chọn Ollama qua `LLM_LOCAL_BASE_URL`, `LLM_CHAT_MODEL`, `LLM_VISION_MODEL` và `LLM_EMBEDDING_MODEL`. Đặt
  `LLM_RERANK_URL` cho cross-encoder. Mỗi cờ `--local-chat-model` thêm một cột, dùng chung model ảnh cấu hình.
  `--judge-model` chọn model Ollama chấm cố định, mặc định lấy `LLM_CHAT_MODEL`.
- Thêm `--backup` để đo `LLM_BACKUP_MODEL` và lặp `--backup-model TÊN_MODEL` để so thêm model cùng endpoint
  đã được duyệt. Cột API dùng model của cột cho cả chat và ảnh công khai. Muốn đổi nhà cung cấp, chạy lại với bộ
  `LLM_BACKUP_*` của nhà cung cấp đó và giữ nguyên tập, kho, embedding và model chấm. Hạn mức lượt API tính chung trong
  mỗi lần chạy. Khoá đọc từ env, báo cáo in tên nhà cung cấp và model. E6 chỉ chạy qua Ollama local.
- Trong cột API, `usage.*` ghi lượt và chi phí của endpoint API. `local_support.*` ghi riêng lượt embedding và
  lượt chấm qua Ollama. Khi API cung cấp usage và có bảng giá, báo cáo tính được chi phí API dù lượt hỗ trợ local chưa có giá.
  `nutrition5k.usd_per_image` chia chi phí của endpoint đang đo cho tổng số ảnh đã thử.
- `--offline` đo phần dùng code và mẫu cố định. `--check` trả mã 1 khi mọi cột đều trượt hoặc thiếu cổng đo tự động.
  Cổng này kiểm chất lượng trên bộ đo, còn duyệt beta cần đối chiếu thêm ca tác dụng phụ, quyền, hủy kết nối, người chấm Việt và
  thời gian từ chụp đến lưu theo đặc tả. [Ngưỡng duyệt](product/04-ky-thuat-ai.md#7-bộ-đo-và-ngưỡng-duyệt--o)

### Nhập bộ ảnh

Nutrition5k dùng ảnh RGB góc trên từ giao hai split test RGB/depth công bố, hai file nhãn quán ăn và mã đĩa gốc.
Giữ ba nhóm tệp `dish_ids/splits/`, `metadata/` và `imagery/realsense_overhead/<dish_id>/rgb.png` dưới
`/home/nnkienn/nyxara-fit-eval/nutrition5k/`. Chỉ lưu tập con và tệp nhãn bên ngoài Git. Ảnh gốc giữ nguyên, bản
gửi model được làm sạch trong bộ nhớ. Nguồn do Quin Thames và cộng sự, Google Research, công bố tại CVPR 2021. [Nutrition5k](https://github.com/google-research-datasets/Nutrition5k#license--contact) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [Bài báo](https://openaccess.thecvf.com/content/CVPR2021/html/Thames_Nutrition5k_Towards_Automatic_Nutritional_Understanding_of_Generic_Food_CVPR_2021_paper.html)

Đặt ảnh E6 và `e6.csv` trong thư mục `photos/` của bộ đo. Mỗi dòng dùng một bữa độc lập, ảnh chụp khi đã
trừ bì và cân phần ăn được. Các cột bắt buộc là `image,group,grams,kcal,dishes`. `image` là đường dẫn tương đối
tới ảnh JPEG/PNG/WebP. `group` nhận `single`, `multi`, `other`, `hard` hoặc `negative`. `dishes` chứa các mã món
cách nhau bằng khoảng trắng, dùng `other` cho món ngoài kho. Điền `kcal` từ công thức đã kiểm, để trống nếu chỉ biết gram.
Ảnh âm để trống cả ba cột đáp án và dùng cột `negative_kind` với `non_food`, `menu`, `blurred` hoặc `instruction`.

Cột JSON `options` chứa mảng tuỳ chọn cho từng món. Cột JSON `confirmed` chứa các lựa chọn đã chỉnh theo thứ tự
món, dùng hợp đồng `DishSelection`. Ví dụ minh họa một món ngoài kho đã cân có lựa chọn
`[{"dish_id":"other","size":"medium","quantity":1,"grams":180}]`. Gán nhóm và đánh dấu bữa theo ảnh thực tế trước khi đo.

Chạy lệnh nhập với thư mục tương ứng có quyền ghi. Lệnh kiểm ảnh, trùng checksum, nhãn và đường dẫn rồi tạo
`manifest.json`, yêu cầu phiên bản đầu ra mới khi file đã tồn tại. Các ảnh E6, nhãn và manifest nằm ngoài Git.

```sh
python -m app.presentation.cli.eval_photos /eval-data/nutrition5k --nutrition5k
python -m app.presentation.cli.eval_photos /eval-data/photos
```

## Theo dõi AI và phản hồi

Sau `alembic upgrade head` đến `0030_ai_calls`, API ghi từng lần thử vào `ai_calls`. Các lượt thử lại và chuyển model trong cùng yêu cầu có chung `request_id`. Bảng chỉ chứa thông tin vận hành và đánh giá, không chứa câu hỏi, câu trả lời, đối số công cụ, nội dung bữa hay ảnh. Việc hệ thống có `profile_id` trống. Lượt của hồ sơ chỉ được lưu khi đồng ý xử lý dữ liệu vẫn còn hiệu lực.

- `POST /coach/messages` trả `call_id` trong câu trả lời cuối, kể cả khi dùng câu mẫu. Gửi `POST /coach/messages/{call_id}/feedback` với `{"feedback":"up"}` hoặc `{"feedback":"down"}`. Chỉ chính chủ được đánh giá câu trả lời cuối. Thành công trả 204. Với 👎, nếu người dùng chọn gửi kèm, thêm `"share_question":true` và `"question":"…"` dài 1–400 ký tự. Câu hỏi và thời điểm đồng ý nằm riêng trong `ai_questions`. Gửi lại đánh giá không kèm câu hỏi sẽ xoá câu đã chia sẻ.
- Hai lựa chọn chia sẻ độc lập với quyền dùng AI bên thứ ba. `GET /profiles/{profile_id}/data` bao gồm cả ba bảng. Xoá bữa sẽ xoá bản sửa tương ứng. Rút đồng ý xử lý dữ liệu hoặc xoá hồ sơ sẽ xoá theo khoá ngoại cả lượt gọi, câu hỏi và bản sửa của hồ sơ. Khi rút đồng ý, hệ thống cũng dọn bộ nhớ ảnh và hội thoại trong Redis.
- Đặt `AI_PRICES_PER_MILLION` bằng JSON ánh xạ tên model sang cặp giá USD mỗi triệu token đầu vào và đầu ra. Ví dụ minh hoạ `AI_PRICES_PER_MILLION='{"sample":[0.125,1]}'`. Mặc định bảng giá trống. Lượt thiếu giá hoặc số token có `cost_usd=null` và được đếm trong `unpriced`. Tổng tiền và cảnh báo chỉ tính phần đã biết. Lượt không gọi model có chi phí bằng 0.
- Trang quản trị dùng `GET /admin/ai-usage` sau xác thực hai bước. API trả tổng ngày và chi tiết theo luồng và model trong bảy ngày gần nhất theo giờ Việt Nam. Độ trễ p50/p95 tính bằng mili giây. Tỷ lệ kết quả tính trên tất cả lượt, kể cả thử lại, câu mẫu và lượt chạm hạn mức. Tỷ lệ lỗi cộng `timeout`, `invalid_json` và `error`. Tỷ lệ 👎 tính trên các lượt có đánh giá, trả `null` khi chưa có đánh giá.
- Cảnh báo khi tổng chi phí ngày vượt `AI_DAILY_BUDGET_USD` (mặc định 5 USD) hoặc tỷ lệ lỗi ngày vượt `AI_ERROR_THRESHOLD_PCT` (mặc định 10%). Các ngưỡng này chỉ dùng để cảnh báo. `GET /admin/ai-metrics` tiếp tục xuất định dạng Prometheus từ cùng bảng Postgres.

## Quyền riêng tư và chỉ số sản phẩm

- Web công khai có `/privacy`, `/terms` và bản tiếng Anh dưới `/en`. Next đọc `FIT_CONTACT_EMAIL` lúc nhận yêu cầu và ẩn dòng liên hệ nếu biến trống. App mở cùng đường dẫn trên tên miền của `EXPO_PUBLIC_API_URL`.
- `GET /workouts/today` được cả hai chế độ Hôm nay gọi. Với hồ sơ đã thiết lập và còn đồng ý, mỗi ngày địa phương chỉ thêm một dòng `active_days`. Mở buổi tập qua API này cũng được tính. Không tính lời gọi nội bộ của coach.
- `POST /profiles/{profile_id}/events` nhận đúng một trường `kind` bằng `card_shared` hoặc `invite_sent`, chỉ cho chính chủ, thành công trả 204. API lấy ngày theo múi giờ hồ sơ và thời điểm từ máy chủ. Thẻ được tính khi hệ thống báo chia sẻ thành công hoặc người dùng bấm tải trên web. Đây không phải xác nhận người nhận đã xem thẻ. Hai bảng không giữ IP hay nội dung. Cả hai có trong tệp tải dữ liệu và được xóa theo hồ sơ khi rút đồng ý hoặc xóa tài khoản.
- `GET /admin/metrics` yêu cầu quản trị viên đã xác thực hai bước. `weekly` nhóm từ thứ Hai, `cohorts` nhóm theo ngày của sự kiện `registered` đầu tiên trong `auth_events` theo múi giờ hồ sơ, mặc định Asia/Ho_Chi_Minh. Hồ sơ không có sự kiện đăng ký không nằm trong hai nhóm này. D1, D7, D30 đo đúng ngày sau đăng ký, trả `null` khi chưa tới mốc. Không có lịch sử hoạt động trước khi triển khai đo.
- `dau` đếm hồ sơ hoạt động hôm nay. `wau` đếm hồ sơ khác nhau trong hôm nay và sáu ngày trước. Hai tỷ lệ cùng chia cho WAU, trả phần trăm từ 0 đến 100 hoặc `null` nếu WAU bằng 0. `meal_and_movement_pct` yêu cầu có bữa đã xác nhận và ít nhất một buổi `complete` hoặc lần vận động tự do trong cùng cửa sổ. `card_shared_pct` đếm hồ sơ có ít nhất một lần chia sẻ hoặc tải thẻ trong cửa sổ đó.
