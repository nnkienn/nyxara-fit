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

Router tập luyện dùng chung `presentation/api/health_dependencies.py`. Điều kiện hồ sơ đã hoàn tất và đồng ý xử lý dữ liệu nằm ở `application/health_profile.py`. Router nhật ký nối `application/meals.py` với `domain/meals.py`, `domain/ports/meals.py` và `infrastructure/adapters/meals/`. Migration nằm trong `alembic/versions/`.

## Phân quyền dữ liệu sức khỏe

`application/authorization.py` kiểm quyền theo phiên và hồ sơ đích. Tài khoản có email chưa xác minh nhận `403` với `code: "email_verification_required"` khi ghi đồng ý, hồ sơ sức khỏe, sàng lọc, lộ trình, bữa ăn, nước uống, cân nặng, buổi tập hoặc truy cập tùy chọn AI và thông báo. Phiên của hồ sơ được quản lý không có email vẫn ghi được dữ liệu của chính hồ sơ đó.

Người quản lý đã xác minh có thể đọc hồ sơ và báo cáo được cấp quyền, cập nhật hồ sơ, quản lý tài khoản trong hộ, ghi đồng ý, ghi hồ sơ sức khỏe, sàng lọc, tạo và chỉnh lộ trình. API bữa ăn, nước uống, cân nặng và buổi tập lấy hồ sơ từ phiên của chính người tập. Nếu use case yêu cầu quyền ghi các dữ liệu này trên hồ sơ được quản lý, `authorize` trả lỗi `NotFound` (HTTP 404).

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

Trong `POST /workouts/today/actions`, gửi `action: "record_set"`, `plan_id`, `day` và `revision` như trước. Để tập theo mốc cá nhân, gửi thêm `reps` thực tế và `weight_kg` nếu có tạ. Khi bài chưa có mốc, gửi `initial_load` cùng hiệp đầu. Ví dụ mốc không tạ `{"sets":2,"rep_min":6,"rep_max":8}`. Với bài dùng tạ, mốc cần cả `weight_kg` và `weight_step_kg` do người tập chọn. Ghi hiệp không có `reps` tiếp tục hoạt động cho client cũ.

Khi tạo tuần mới, backend xét buổi đã hoàn thành trước tuần đó, có mức mệt và có số lần của tất cả các hiệp dùng để so sánh. Người dùng có kết quả sàng lọc `ok` nhận `prescription` và `load_reason` nếu cùng bài có lịch sử đủ dữ liệu. Đổi bài chủ động bỏ mốc của bài cũ để mốc không bị áp sang bài khác.

## API nhật ký bữa ăn

| Endpoint | Kết quả |
|---|---|
| `GET /foods?q=pho&limit=20&offset=0` | Tìm tên, mã trong kho, kcal và macro theo 100 g. |
| `GET /foods/barcodes/{barcode}` | Tên sản phẩm, đơn vị, kcal và macro theo khẩu phần hoặc theo 100 g/100 ml, kèm nguồn Open Food Facts. |
| `POST /meals/log` | Ghi bữa bằng câu (`text`, tùy chọn `day`, `meal_type`). Trả `status = saved` kèm bữa đã lưu và `remaining_calories` hôm nay khi mọi món chắc chắn, hoặc `status = review` kèm `suggestions` để người dùng chọn món và nhập gram. |
| `POST /meals/log/photo?day=&meal_type=` | Cùng luồng với ảnh JPEG/PNG/WebP. Ảnh bỏ metadata, thu còn 768 px trước khi gửi model. |
| `POST /meals/drafts` | Bản nháp có lượng đã ăn, calo và macro mỗi món và cả bữa, chưa cộng vào nhật ký. Món từ kho nhận thêm `quantity`, `unit` để nhớ khẩu phần riêng. |
| `PUT /meals/{meal_id}/confirmation` | Xác nhận lượng ăn trong bản nháp đã xem. Gọi lại giữ nguyên bản ghi |
| `GET /meals/today?limit=20&offset=0` | Mục tiêu, kcal và macro đã ăn và còn lại, cùng các bữa đã xác nhận trong ngày địa phương của hồ sơ. |
| `GET /meals?day=2026-12-04&limit=20&offset=0` | Bữa ăn đã xác nhận và tổng kcal, macro của cả ngày đã chọn. |
| `GET /meals/{meal_id}` | Chi tiết bản nháp hoặc bữa của chính chủ. |
| `PUT /meals/{meal_id}/portions` | Sửa lượng của bữa đã xác nhận và tính lại kcal, macro theo nhãn lưu sẵn. |
| `DELETE /meals/{meal_id}` | Bỏ bản nháp hoặc xóa bữa đã ghi |

### Ghi bữa tự động

1. Model tách `{name, quantity, unit}` theo JSON Schema (`response_format: json_schema`). Thứ tự model: model nội bộ (`LLM_CHAT_MODEL` cho chữ, `LLM_VISION_MODEL` cho ảnh), rồi model dự phòng nếu hồ sơ đã đồng ý dùng AI bên thứ ba, rồi bộ tách regex (chỉ cho chữ). Sai schema thì hỏi lại 1 lần.
2. Code chỉ giữ số lượng và đơn vị có trong câu người dùng. Ảnh chỉ được đếm theo chén, quả, ly, lát, cuốn, bắp, muỗng, tối đa 10. Loại bữa đọc từ "sáng/trưa/tối/bữa phụ" hoặc từ `meal_type`.
3. Món được chọn khi trùng tên hoặc biệt danh, hoặc là kết quả khớp một phần duy nhất, hoặc là món duy nhất hồ sơ đã từng ghi. Các trường hợp khác trả ứng viên.
4. Gram = số lượng × gram mỗi đơn vị, lấy từ `meal_portions` của hồ sơ trước, rồi `data/fixtures/food_portions.json`. Calo và macro do `meal_item` tính.
5. Khi mọi món có gram, backend tạo bản nháp và xác nhận ngay. Hoàn tác bằng `DELETE /meals/{meal_id}`, sửa bằng `PUT /meals/{meal_id}/portions`.
6. Mỗi lần xác nhận hoặc sửa khẩu phần, backend lưu gram mỗi đơn vị của món đó vào `meal_portions` cho hồ sơ.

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

Ví dụ nhập văn bản `{"text":"Mình ăn 150g cơm trắng và một tô phở bò"}`. Cơm có `amount_g` và `calories`. Phở có `portion_text` để người dùng kiểm tra và nhập gram. Món chưa khớp có `food_id: null`. Chọn lại qua tìm kiếm hoặc nhập tay. Gửi `{"source":"catalog","food_id":"com-trang","amount":150}` trong danh sách `items` để lập nháp từ mã kho. Có thể gửi thêm `day` để ghi bữa cho ngày trước đó. Khi sửa khẩu phần bữa đã xác nhận, gửi `{"amounts":[150,25]}` theo đúng thứ tự món và đơn vị trong chi tiết bữa.

API `/foods` ưu tiên tên và bí danh trong 149 mục tham chiếu USDA. Khi có `LLM_EMBEDDING_MODEL=bge-m3`, API tìm thêm món gần nghĩa bằng vector giữ trong bộ nhớ. Món gợi ý trong `candidates` cần được người dùng chọn trước khi backend áp nhãn calo. Nếu Ollama gián đoạn, tìm theo chữ vẫn hoạt động.

API ảnh nhận **byte ảnh trực tiếp** với `Content-Type` là `image/jpeg`, `image/png` hoặc `image/webp`. Backend kiểm tối đa 5 MB và 16 megapixel, xóa metadata trước khi gửi đến Ollama nội bộ và không lưu ảnh. `LLM_VISION_MODEL` là tên model đọc ảnh đã cài ở `LLM_LOCAL_BASE_URL`. API trả `503` nếu model chưa cấu hình hoặc không trả được dữ liệu hợp lệ. Ảnh chỉ phục vụ xem trước. Thực hiện các API lập nháp và xác nhận để lưu.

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

`GET /profiles/me/calorie-review` trả lần xét gần nhất của phiên. Worker xét hai cửa sổ cân kết thúc vào Chủ nhật theo múi giờ hồ sơ. Hai cửa sổ cần ít nhất ba lần cân mỗi tuần. Mục tiêu đã thay đổi tự áp dụng vào `/targets/{profile_id}` và `/meals/today`. Worker chạy lại cùng tuần giữ nguyên quyết định đã đủ dữ liệu. Mức calo vẫn áp dụng sàn của công thức mục tiêu.

## API coach và xác nhận AI dự phòng

`POST /coach/messages` nhận `{"message":"Trưa nay ăn 1 chén cơm, mình cân 77,4 kg","exercise_id":null,"history":[{"role":"user","content":"…"},{"role":"assistant","content":"…"}]}`. `history` tối đa 8 lượt, client tự giữ; `exercise_id` thu hẹp hướng dẫn vào bài đang xem. Model chọn công cụ theo [P0 §5](product/01-p0-mvp.md#5-agent-và-tool), tối đa bốn vòng. Phản hồi trả `results` (mỗi công cụ một mục `tool`, `status`, `message`), `sources` khi tra hướng dẫn, và dữ liệu đã lưu hoặc chờ xác nhận. Tín hiệu khẩn cấp dừng xử lý trước khi gọi model. Hạn mức 6 tin nhắn mỗi phút theo hồ sơ.

| Trường | Ý nghĩa | API dùng tiếp |
|---|---|---|
| `meal` | Bữa đã tự lưu | Hoàn tác: `DELETE /meals/{meal_id}` |
| `suggestions` (status `review`) | Món chưa chắc khẩu phần | Chọn lại trong Nhật ký (`POST /meals/drafts` rồi `PUT /meals/{meal_id}/confirmation`) |
| `saved_weight` | Số cân đã tự lưu | Hoàn tác: `DELETE /weight-logs/{day}` |
| `saved_water` | Lần uống nước đã tự lưu | Hoàn tác: `DELETE /water-logs/{entry_id}` |
| `weight.reading`, `weight.confirmed_previous` | Lệch hơn 3 kg, chưa lưu | `PUT /weight-logs/{day}` với `weight_kg` và `confirmed_previous` |
| `pain` | Bản nháp báo đau | `POST /workouts/today/actions` với `action: "report_pain"` cùng các trường trong `pain` |

Đặt `LLM_BACKUP_BASE_URL`, `LLM_BACKUP_MODEL`, `LLM_BACKUP_PROVIDER` và `LLM_BACKUP_API_KEY` để bật hãng dự phòng. `GET /profiles/me/ai-preferences` trả tên hãng và `notice`. Sau khi người dùng đọc thông báo, gửi `PUT` cùng đường dẫn với `{"notice":"…","allowed":true}`. Đặt `allowed: false` để thu hồi. Backend kiểm đúng phiên chính chủ và đúng thông báo trước khi gọi hãng. Lộ trình dự phòng chỉ nhận các ứng viên và lựa chọn có kiểu cố định. Chat dự phòng nhận tin nhắn, các lượt trước và bối cảnh calo/lịch tập do code tính, không có tên, email hay số điện thoại. Ghi bữa dự phòng nhận câu ghi bữa hoặc ảnh món. Tóm tắt nhận tín hiệu tổng hợp. Ghi chú hồ sơ không gửi đi.

## API đăng ký nhắc tập trên web

| Endpoint | Kết quả |
|---|---|
| `GET /push-subscriptions` | Khóa VAPID công khai và mã đăng ký của phiên. `public_key: null` khi chưa bật. |
| `PUT /push-subscriptions` | Nhận `{endpoint, keys: {p256dh, auth}}` từ trình duyệt. Trả mã đăng ký dùng lại khi gửi lại cùng endpoint. |
| `DELETE /push-subscriptions/{subscription_id}` | Hủy đăng ký trong phạm vi phiên. |

Đặt `PUSH_VAPID_PRIVATE_KEY` là khóa riêng P-256 dạng base64url 32 byte và `PUSH_VAPID_SUBJECT` là địa chỉ liên hệ `mailto:` hoặc HTTPS. Worker kiểm lịch, giờ nhắc địa phương và trạng thái buổi mỗi phút. Chỉ gửi nếu buổi hôm nay còn chưa bắt đầu. Đăng ký hết hạn được gỡ khi dịch vụ trả `404` hoặc `410`. Service worker mở `/app/workout` khi bấm thông báo. [PyWebPush](https://pypi.org/project/pywebpush/) · [RFC 8292](https://www.rfc-editor.org/rfc/rfc8292)
