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

## API nhật ký bữa ăn

| Endpoint | Kết quả |
|---|---|
| `GET /foods?q=pho&limit=20&offset=0` | Tìm tên món, mã trong kho và số kcal theo 100 g. |
| `GET /foods/barcodes/{barcode}` | Tên sản phẩm, đơn vị, calo theo khẩu phần hoặc theo 100 g/100 ml và nguồn Open Food Facts |
| `POST /meals/recognition` | Xem trước món từ văn bản hoặc mic bàn phím. Backend trả món khớp kho và lượng gram nếu đã nhập. |
| `POST /meals/recognition/photo` | Xem trước tên món từ ảnh. Người dùng xác nhận tên và lượng trước khi lập bữa. |
| `POST /meals/drafts` | Bản nháp có lượng đã ăn và calo do backend tính, chưa cộng vào nhật ký |
| `PUT /meals/{meal_id}/confirmation` | Xác nhận lượng ăn trong bản nháp đã xem. Gọi lại giữ nguyên bản ghi |
| `GET /meals/today?limit=20&offset=0` | Tổng calo đã ăn, mức còn lại và các bữa đã xác nhận trong ngày địa phương của hồ sơ |
| `GET /meals?day=2026-12-04&limit=20&offset=0` | Bữa ăn đã xác nhận và tổng kcal của ngày đã chọn. |
| `GET /meals/{meal_id}` | Chi tiết bản nháp hoặc bữa của chính chủ. |
| `PUT /meals/{meal_id}/portions` | Sửa lượng của bữa đã xác nhận và tính lại kcal theo nhãn lưu sẵn. |
| `DELETE /meals/{meal_id}` | Bỏ bản nháp hoặc xóa bữa đã ghi |

Mọi endpoint xác thực qua phiên hiện có. Client web gửi CSRF khi ghi. App dùng bearer token. Luồng ghi yêu cầu tài khoản email đã xác minh. API lấy hồ sơ từ phiên, không nhận mã hồ sơ từ request.

Ví dụ `POST /meals/drafts` với hai nguồn trong cùng một bữa:

```json
{
  "items": [
    {"source": "manual", "name": "Món có nhãn mẫu", "reference_kcal": 120, "unit": "g", "amount": 75},
    {"source": "barcode", "barcode": "3017620422003", "unit": "g", "amount": 25}
  ]
}
```

`reference_kcal` là số trên nhãn cho 100 g, 100 ml hoặc một khẩu phần, tùy `unit`. `amount` là lượng thực tế theo đơn vị đó. Khi dùng mã vạch, backend tra lại dữ liệu nguồn khi lập nháp và chụp lại giá trị để lần xác nhận không phụ thuộc vào thay đổi của nguồn. Bản nháp mặc định lấy ngày tạo theo múi giờ hồ sơ. Phần calo còn lại có thể âm khi tổng đã ăn vượt mục tiêu.

Mã GTIN sai hoặc sản phẩm thiếu kcal hoặc thiếu đơn vị rõ ràng trả 422. Mã hợp lệ chưa có trong nguồn trả 404. Khi nguồn gián đoạn trả 503. Với cả hai trường hợp có sản phẩm thiếu hoặc chưa tra được, người dùng có thể nhập số trên nhãn. Chỉ mã sản phẩm được gửi đến Open Food Facts. Thông tin tài khoản và lượng đã ăn do Nyxara Fit giữ.

Ví dụ nhập văn bản `{"text":"Mình ăn 150g cơm trắng và một tô phở bò"}`. Cơm có `amount_g` và `calories`. Phở có `portion_text` để người dùng kiểm tra và nhập gram. Món chưa khớp có `food_id: null`. Chọn lại qua tìm kiếm hoặc nhập tay. Gửi `{"source":"catalog","food_id":"com-trang","amount":150}` trong danh sách `items` để lập nháp từ mã kho. Có thể gửi thêm `day` để ghi bữa cho ngày trước đó. Khi sửa khẩu phần bữa đã xác nhận, gửi `{"amounts":[150,25]}` theo đúng thứ tự món và đơn vị trong chi tiết bữa.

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
- Chính chủ nhận phần `nutrition`. Người quản lý đã xác minh nhận số liệu tập luyện, báo đau và cân nặng của hồ sơ được quản lý, với `nutrition: null`.

Các API yêu cầu phiên đăng nhập (`401` nếu thiếu). Quyền ghi hoặc quyền gia đình có thể trả `403`. Tài nguyên ngoài quyền hoặc lần ghi không tồn tại trả `404` khi đọc. Hồ sơ thiếu đồng ý hoặc chưa hoàn tất trả `409`. Ngày tương lai, kỳ sai hoặc số đo ngoài phạm vi trả `422`.
