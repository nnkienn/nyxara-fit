# P0: MVP 3 tuần (02/12 – 22/12/2026)

> Tổng quan sản phẩm: [00-tong-quan.md](00-tong-quan.md). Luật cho coding agent: [AGENTS.md](../../AGENTS.md).
> Mỗi lần giao việc chỉ ghi số task, ví dụ "Làm T3 theo docs/product/01-p0-mvp.md §7".

## 1. Mục tiêu P0

Hết ngày 22/12 phải có:

1. **Anh Nam** (chế độ Tiêu chuẩn) nhập hồ sơ, xin lộ trình và sàng lọc trước khi nhận hướng dẫn, tập và đánh dấu set, ghi bữa ăn bằng chữ hoặc ảnh,
   cân hằng tuần, và calo tự chỉnh.
2. **Bác Hoa** (chế độ Đơn giản), do chị Lan cài bằng QR trên iPhone, tự làm được 3 việc ở [00 §5](00-tong-quan.md#5-giao-diện-theo-người-dùng).
3. AI chạy local trên Mac M4 qua tunnel. Mac tắt thì chuyển sang API dự phòng, app vẫn ra lộ trình.
4. Bộ đo có số (§8), bản deploy chạy thật, README và video demo.

## 2. Trong / ngoài phạm vi P0

| Trong | Ngoài (để sau) |
|---|---|
| Web Next.js (cả máy tính lẫn điện thoại) + app Expo cho **iPhone và Android** | Báo thức thật, Apple Health / Health Connect, App Store / Google Play công khai |
| 2 chế độ: Đơn giản, Tiêu chuẩn (cả web lẫn app) | Chế độ Chuyên sâu |
| Kho khoảng 60 bài, 3 nhóm: gym · tại nhà · nhẹ/thăng bằng | Kho lớn, video tự quay |
| Ghi bữa ăn bằng chữ, giọng nói (mic trên bàn phím điện thoại), ảnh; API tra mã vạch qua Open Food Facts (nhập mã, chưa có giao diện) | Quét mã vạch bằng camera, tự nhận dạng giọng nói |
| App: thông báo cục bộ đặt lịch trên máy · Web: web push | Thông báo đẩy từ server tới app (APNs), SMS, Zalo |
| Xác thực đầy đủ theo §11: email + mật khẩu, xác minh email, quên mật khẩu, Google, Apple, QR + mã 6 số cho hồ sơ được quản lý, 2FA, quản lý phiên, Face ID / vân tay; API passkey trên web (chưa có giao diện) | Đăng nhập bằng số điện thoại (SMS tốn phí), giao diện passkey |
| Tiếng Việt | Đa ngôn ngữ |

### 2.1 Phân vai web và app

Cả hai đều có các luồng lõi: đăng nhập, xem lộ trình + hướng dẫn bài, ghi bữa ăn bằng chữ, chat với AI. Phần còn lại chia theo
chỗ mạnh của từng bên:

| Chỉ trên app (dùng hằng ngày) | Chỉ trên web (màn hình lớn) |
|---|---|
| Tập theo buổi: đánh dấu set, đồng hồ nghỉ, nút "Bị đau" | Quản lý gia đình, tạo mã QR đăng nhập |
| Camera: ảnh món ăn, ảnh số cân | Dashboard tuần, tóm tắt cho người quản lý |
| Nhắc tập bằng thông báo cục bộ | Trang quản trị: duyệt link video, xem bộ đo |

Người chưa cài app (ví dụ bác Hoa trước khi có tài khoản Apple Developer) dùng web trên điện thoại. Bản web điện thoại phải có
thêm luồng "tập theo buổi" ở mức tối thiểu.

## 3. User story và tiêu chí chấp nhận

| # | Story | Chấp nhận khi |
|---|---|---|
| US1 | Là người quản lý, tôi tạo hồ sơ cho mẹ trên web và đăng nhập máy mẹ bằng QR | Quét QR bằng app (hoặc camera iPhone khi chưa có app thì mở web) → đã đăng nhập; mã QR dùng 1 lần, hết hạn sau 15 phút; phiên trên máy mẹ kéo dài 180 ngày |
| US2 | Là người dùng, tôi chỉ trả lời sàng lọc khi xin lộ trình tập | **Thời điểm hỏi** theo §3.1. Sau khi lưu hồ sơ, tôi có thể ghi bữa và xem calo ngay. Khi xin lộ trình, tôi chọn trên một màn và nhận kết quả `ok/caution/stop` do code tính, có test cho từng câu. Tôi có thể trả lời lại. |
| US3 | Là người dùng, tôi xem chỉ số của mình | Số khớp `calc_targets`; chế độ Đơn giản không hiện chữ "calo" và "macro", chỉ nói "ăn đủ no, thêm đạm" |
| US4 | Là người dùng, tôi nhận lộ trình tuần có hướng dẫn từng bài | Mỗi bài có: các bước, 1 lỗi hay gặp, ảnh, video (nếu đã duyệt), lời giải thích vì sao chọn; **0 bài vi phạm chống chỉ định** |
| US5 | Là người dùng, tôi tập theo buổi hôm nay | Đánh dấu set, đồng hồ nghỉ, chấm mức mệt cuối buổi; nút "Bị đau" ở mọi bài |
| US6 | Là người dùng, tôi báo đau và được đổi bài | Bài bị báo đau không xuất hiện lại ở chỗ đó; đau ngực, khó thở → màn hình an toàn, không gọi LLM |
| US7 | Là người dùng, tôi ghi bữa ăn bằng câu nói hoặc ảnh | Chữ, giọng nói hay ảnh đều qua bước xem trước để người dùng xác nhận món và khẩu phần (00 §4.1); món khớp kho và quy được gram (bảng khẩu phần USDA, khẩu phần của kho món hoặc khẩu phần riêng đã xác nhận) thì xem trước đã điền sẵn, xác nhận xong báo calo vừa ghi và calo còn lại, kèm nút Hoàn tác; món không có trong bảng, số lượng mơ hồ ("ít", "một tô" chưa có gram) thì hỏi lại, không bịa số. Với ảnh: luôn qua bước xem trước, hiện món có khả năng nhất kèm 2 món thay thế bấm một chạm, và cỡ khẩu phần nhỏ/vừa/lớn để chỉnh. Luật ở §3.4 |
| US8 | Là người dùng, tôi ghi cân nặng bằng số hoặc ảnh cân | Ảnh đọc ra số → hỏi "Có phải 77.4kg không?" trước khi lưu; số lệch > 3kg so với lần trước thì hỏi lại |
| US9 | Là người dùng, tôi được nhắc tập đúng giờ mình chọn | App: thông báo cục bộ tới trong ±2 phút, đặt lại khi lộ trình đổi; bấm vào mở thẳng buổi hôm nay. Web: web push |
| US10 | Là người dùng, tôi nhận tóm tắt tuần và calo được chỉnh | Chạy theo `adjust_calories`; lời nhắn do AI viết nhưng mọi con số lấy từ code |
| US11 | Là người quản lý, tôi nhận tóm tắt tuần của mẹ | Thấy số buổi tập, lần báo đau, cân nặng; không thấy nhật ký chat |
| US12 | Là người dùng, tôi hỏi AI về bài tập | Trả lời dựa trên kho hướng dẫn và nêu tên bài làm nguồn; ngoài phạm vi thì nói không biết |
| US13 | Là người dùng chế độ Tiêu chuẩn chưa biết ăn gì, tôi thấy một gợi ý món gần bữa nếu tôi muốn | Thẻ tuỳ chọn chỉ hiện trong khung giờ gần bữa khi bữa đó chưa ghi; có nút ẩn trong ngày và tắt hẳn trong Cài đặt; bấm vào mở chi tiết món (calo, macro theo khẩu phần, cách làm) và nút ghi đi qua xem trước → xác nhận; không gợi ý khi còn dưới 150 kcal hoặc đã vượt mục tiêu. Luật ở §3.2 |
| US14 | Là người dùng chế độ Tiêu chuẩn, tôi hiểu vì sao số cân hôm nay chênh | Chênh ≥ 0,5 kg so với lần cân trước (trong 7 ngày) thì hiện thẻ nhắc dao động trong ngày là thường gặp, kèm xu hướng 2 tuần nếu đủ dữ liệu; không nêu nguyên nhân cụ thể cho từng người. Luật ở §3.2 |
| US15 | Là người dùng chế độ Tiêu chuẩn, tôi tự chỉnh từng buổi trong lộ trình tuần | Với buổi sắp tới chưa tập: sửa số hiệp/lần/tạ, đổi bài, thêm bài, bỏ bài (có xác nhận), đổi thứ tự, dời ngày. Bài thay và bài thêm chỉ lấy từ danh sách đã lọc chống chỉ định. Luật ở §3.3 |
| US16 | Là người dùng chế độ Tiêu chuẩn, tôi biết hôm nay mình nạp vào bao nhiêu, tiêu hao bao nhiêu | Màn Hôm nay hiện nạp vào · tiêu hao · còn lại do backend tính; tiêu hao gồm mức nền và buổi tập đã ghi; hôm có tập hiện phần đạm còn thiếu. Luật ở §3.4 |
| US17 | Là người dùng, tôi xem tổng kết tuần để tự đánh giá | Tuần gồm: số buổi tập, số ngày ăn trong mục tiêu, tổng chênh nạp − tiêu hao, xu hướng cân, quyết định của `adjust_calories`; mọi số do code tính. Luật ở §3.4 |
| US18 | Là người dùng app, tôi vẫn ghi được bữa khi mất mạng | Tìm và chọn món trong kho đã tải về máy, hoặc chụp ảnh để nhận diện khi có mạng; bản ghi chờ đồng bộ, có mạng thì backend tính lại và thay số tạm tính. Luật ở §3.4 |

### 3.1 Sàng lọc trước khi tạo lộ trình

**Thời điểm hỏi**

- Khi bắt đầu, ứng dụng đi theo `verify_email → consent → profile → ready`. Người dùng xác minh email,
  đồng ý xử lý dữ liệu rồi mới nhập hồ sơ. Ghi bữa, nước, cân, xem calo, báo cáo và ghi vận động tự do
  vẫn dùng được khi chưa sàng lọc hoặc có kết quả `stop`.
- Khi người dùng mở Tập luyện hoặc chọn «Tạo lộ trình», ứng dụng đọc `plan_status` từ backend.
  Với `needs_screening`, cả web và app ở hai chế độ hỏi «Có điều nào dưới đây đúng với bạn không?»
  trên một màn. Chọn tất cả các điều đúng trong 9 điều rồi xác nhận, hoặc bấm «Không có điều nào».
  Không gửi câu trả lời nếu người dùng rời màn hình mà chưa xác nhận.
- Khi chưa có kết quả hoặc `plan_status` là `stopped`, backend từ chối tạo hay làm mới lộ trình,
  kể cả tự động, và không gửi nhắc tập. Với `stopped`, hiện lời khuyên và cho trả lời lại.
  Khi nhận `ok` hoặc `caution`, `plan_status` là `ready`. Dùng kết quả mới nhất để lọc bài.
- Giữ nút báo đau và nhận diện câu khẩn cấp trước khi gọi AI. Câu hỏi khi báo đau cũng nhắc tới
  tê hoặc yếu nửa người, méo miệng và nói ngọng đột ngột.

**Kết quả sàng lọc**

- `stop` khi có đau ngực, khó thở bất thường, chóng mặt mất thăng bằng hoặc ngất, bệnh tim,
  bệnh chưa kiểm soát, thai kỳ hoặc chấn thương gần đây còn hạn chế vận động. Nếu đang đau ngực,
  khó thở bất thường hoặc vừa ngất, ứng dụng nhắc gọi 115.
- `caution` khi tăng huyết áp đã kiểm soát hoặc đang dùng thuốc theo dõi bệnh mạn tính và không
  có tín hiệu dừng. Chỉ gợi ý bài nhẹ và nhắc hỏi bác sĩ trước khi tăng cường độ.
- `ok` nếu các câu trả lời còn lại đều là Không. Phân loại này chỉ phục vụ phạm vi P0.
- Quy tắc tham khảo [sàng lọc trước vận động của ACSM](https://doi.org/10.1249/FIT.0000000000000202).

### 3.2 Gợi ý món theo phần còn lại và thẻ dao động cân

**Gợi ý món gần bữa (US13)**, `GET /meals/rescue`, chỉ cho hôm nay theo múi giờ hồ sơ. Đây là tính năng phụ, không thay
luồng ghi bữa ([00 §4.1](00-tong-quan.md#41-dinh-dưỡng-theo-dõi-không-kê-thực-đơn)).

1. Backend quyết định có hiện thẻ hay không (`show`), giao diện không tự so giờ. Chỉ hiện khi: đang trong khung 10:30–12:30
   (bữa trưa) hoặc 16:30–19:00 (bữa tối), hôm nay chưa có bữa ghi `meal_type` tương ứng, người dùng chưa ẩn thẻ hôm nay và chưa
   tắt gợi ý trong Cài đặt. Ẩn trong ngày và tắt hẳn lưu ở backend theo hồ sơ, để mọi máy cùng thấy.
2. Đọc `remaining_calories` và đạm còn thiếu từ tổng ngày (`/meals/today`). Còn dưới 150 kcal hoặc đã vượt mục tiêu thì
   `show = false`, không nhắc ăn thêm.
3. Ngân sách một món = `min(calo còn lại, 500)`.
4. Chỉ chọn trong kho món (§3.4) các món đánh dấu được gợi ý: món chín ăn được ngay hoặc nấu nhanh, có cách làm. Không gợi ý
   nguyên liệu sống hay gia vị. Bỏ danh sách `RESCUE_FOODS` cũ (8 món tên dịch máy).
5. Còn thiếu đạm, hoặc hôm nay có buổi tập đã ghi, thì xếp theo đạm trên mỗi kcal giảm dần; ngược lại xếp theo kcal trên mỗi
   khẩu phần tăng dần. Món đã gợi ý hôm qua xếp xuống cuối để không lặp.
6. Khẩu phần lấy theo khẩu phần quen thuộc của món (tô, đĩa, cái…) vừa ngân sách; không vừa khẩu phần nhỏ nhất thì bỏ món đó.
   Calo và macro tính bằng `meal_item`. Trả tối đa 3 món: thẻ hiện món đầu, nút "Món khác" đổi sang món tiếp theo.
7. Chi tiết món: calo và macro của khẩu phần, các bước nấu ngắn, nguồn số liệu, nút "Ghi món này" đi qua xem trước → xác nhận.
8. Câu chữ chỉ nêu số liệu ("khoảng 150 kcal, 30 g đạm cho một đĩa vừa"), không hứa hẹn kết quả, không dùng từ cấm ở §12.3.
9. Chế độ Đơn giản không hiện gợi ý vì có chữ calo và đạm.

**Thẻ dao động cân (US14)**, `GET /weight-logs/trend?through=`:

1. `day_change_kg` = lần cân gần nhất tới `through` trừ lần cân trước đó, chỉ khi hai lần cách nhau ≤ 7 ngày; ngược lại `null`.
2. `trend_kg` = trung bình cân 0–6 ngày trước `through` trừ trung bình 7–13 ngày trước, mỗi cửa sổ cần ≥ 3 lần cân (cùng cửa sổ với
   `adjust_calories` §4.4); thiếu thì `null`.
3. `fluctuation` = `|day_change_kg| ≥ 0,5`, do backend tính; giao diện chỉ hiện thẻ khi `fluctuation` đúng. Câu chữ nói dao động trong ngày thường gặp do nước và thức ăn trong cơ thể
   và hướng người dùng nhìn xu hướng; không khẳng định nguyên nhân cho từng người, không nhắc chu kỳ kinh nguyệt hay bệnh.

### 3.3 Tự chỉnh buổi trong lộ trình tuần

Học theo Hevy và Fitbod: mỗi bài có thao tác ngay trên thẻ, không phải mở màn khác. (US15)

1. Chỉ sửa được buổi có `editable = true`. Backend tính cờ này: ngày buổi ≥ hôm nay theo múi giờ hồ sơ và chưa có nhật ký tập ngày đó.
   Giao diện ẩn thao tác của buổi đã khoá, không tự so ngày.
2. Mọi thao tác gửi kèm `revision` của lộ trình đang xem; lệch thì trả 409 và giao diện tải lại lộ trình.
3. Sửa mức tập (`PUT …/exercises/{position}/prescription`): cùng giới hạn với mốc nhập trong buổi tập: 1–30 hiệp, 4–100 lần,
   tạ và bước tạ cùng có hoặc cùng trống, không tạ thì tối đa 20 lần.
4. Thêm bài (`GET …/additions`, `POST …/exercises`): ứng viên từ cùng bộ lọc với đổi bài cho mọi nhóm động tác, bỏ bài đã báo đau
   và bài đã có trong buổi; tối đa 8 bài mỗi buổi; khi ghi thì tính lại danh sách.
5. Bỏ bài (`DELETE …/exercises/{position}?revision=`): buổi phải còn ít nhất một bài; giao diện hỏi xác nhận trước khi gửi.
6. Đổi thứ tự (`PUT …/order`): gửi hoán vị đủ các vị trí hiện có; vị trí được đánh lại 0..n-1 sau mỗi thay đổi.

### 3.4 Dinh dưỡng: theo dõi và gắn với tập

Hướng sản phẩm ở [00 §4.1](00-tong-quan.md#41-dinh-dưỡng-theo-dõi-không-kê-thực-đơn): theo dõi là chính, gợi ý là tuỳ chọn,
không kê thực đơn.

**Kho món Việt** (`data/fixtures/dishes.json`, khoảng 50 món hay ăn: phở, bún, cơm tấm, cơm phần, bánh mì, xôi, hủ tiếu, đồ chiên…):

1. Mỗi món là công thức chuẩn: danh sách nguyên liệu `{food_id, grams}` lấy từ `foods.json` (USDA). Calo và macro do code cộng từ
   nguyên liệu, không nhập tay số calo của món. Ghi nguồn công thức ở trường `source`.
2. Khẩu phần quen thuộc theo món (tô, đĩa, ổ, cái, phần) kèm gram; cỡ nhỏ/vừa/lớn = 0,75 · 1 · 1,3 lần khẩu phần chuẩn
   (ước tính, ghi rõ trên giao diện).
3. Tuỳ chọn cách nấu và ăn kèm (chiên/xào cộng gram dầu, thêm trứng, ít cơm…) đổi danh sách nguyên liệu, code tính lại.
4. Món có cờ `suggestible` và các bước nấu ngắn thì mới vào gợi ý §3.2.
5. Tìm món không dấu và theo tên gọi khác ("pho bo" → Phở bò).
6. Làm 10 món mẫu cho người dùng duyệt cách trình bày và số liệu, rồi mới làm đủ.

**Ghi bữa bằng ảnh:**

1. Schema đầu ra của model: mỗi món là `{dish_id, alternatives (tối đa 2 dish_id), size (nhỏ/vừa/lớn/null), quantity}`.
   `dish_id` là `enum` lấy từ kho, thêm giá trị `other` kèm tên để biết món còn thiếu. Model không trả calo.
2. Luôn qua bước xem trước: món có khả năng nhất, 2 món thay thế bấm một chạm, cỡ khẩu phần chỉnh được, rồi mới lưu.
3. Ảnh gửi đi đã xoá EXIF và nén theo §10.1. Gửi API ngoài chỉ khi có đồng ý (§12.2).

**Xoá ảnh ngay sau khi tính:**

1. Server (đã làm): ảnh chỉ nằm trong bộ nhớ của request, thu nhỏ còn cạnh dài 768 px, xoá EXIF rồi gửi model. Không ghi ảnh
   xuống đĩa, database, hàng đợi hay log; request xong là ảnh mất. Lỗi chỉ ghi mã lỗi, không ghi nội dung ảnh.
2. App: chụp bằng camera trong app, không lưu vào thư viện ảnh của máy và không xin quyền thư viện. File ảnh nằm trong thư mục
   cache của app, nén trên máy trước khi gửi (§10.1), xoá ngay khi server trả kết quả, khi người dùng huỷ, hoặc khi gửi lỗi mà
   người dùng chọn nhập tay. Mỗi lần mở app dọn file ảnh sót lại trong cache.
3. Ảnh trong hàng đợi offline xoá ngay sau khi nhận diện xong, hoặc khi quá 7 ngày / quá 20 ảnh (xoá ảnh cũ nhất, báo người dùng).
4. Web: ảnh chỉ nằm trong bộ nhớ trình duyệt của lần tải lên, không lưu.

**Chống spam ảnh** (mỗi ảnh tốn một lần gọi model, có thể tốn tiền API ngoài):

1. Mỗi hồ sơ: tối đa 6 ảnh/phút (đã có, dùng chung cho ảnh món và ảnh cân) và **30 ảnh/ngày** theo múi giờ hồ sơ. Quá giới hạn trả
   429 kèm số giây chờ; giao diện mời nhập tay hoặc tìm món, không chặn việc ghi bữa.
2. Ảnh trùng: băm SHA-256 ảnh đã làm sạch, giữ băm và kết quả trong Redis 10 phút; gửi lại đúng ảnh đó thì trả kết quả cũ, không
   gọi model. Chỉ giữ băm, không giữ ảnh.
3. Trần chi phí API ngoài: đếm số lần gọi API dự phòng mỗi ngày trên toàn hệ thống; chạm trần (cấu hình qua biến môi trường) thì
   ngừng gọi API ngoài, báo "Tạm chưa đọc được ảnh, bạn nhập tay giúp nhé", và ghi cảnh báo để kiểm tra.
4. Chỉ tài khoản đã xác minh email, đã đồng ý dữ liệu sức khoẻ mới gửi ảnh được (đã có qua `require_health`).
5. App: khoá nút chụp khi đang xử lý một ảnh; hàng đợi offline gửi lần lượt từng ảnh, không gửi dồn.

**Món ngoài kho (tầng 3, LLM phân tích món lạ):**

1. Thứ tự tra: kho món chuẩn → mã vạch → khẩu phần riêng của hồ sơ → bộ nhớ đệm phân tích → mới gọi LLM.
2. Kho nguyên liệu: nhập toàn bộ USDA SR Legacy và FNDDS (CC0) vào database bằng lệnh seed tải bản phát hành cố định (ghi phiên
   bản và checksum), không đưa file lớn vào git. Giữ `foods.json` hiện có làm phần đã biên tập tên tiếng Việt.
3. LLM trả `{dish_class, ingredients: [{name, grams}]}` (tối đa 12 nguyên liệu, không trả calo). Với mỗi nguyên liệu, code tìm 5
   bản ghi USDA gần nhất bằng embedding (bge-m3), rồi LLM chỉ được chọn `fdc_id` trong 5 bản ghi đó (`enum`).
4. Prompt kèm 3 món gần nhất **đã duyệt** trong kho làm ví dụ (tìm bằng embedding). Không lấy bản sửa thô của người dùng làm ví dụ.
5. Kiểm tra hợp lý (code, sai thì chạy lại 1 lần, vẫn sai thì không tự lưu và hỏi người dùng): mật độ năng lượng toàn món
   20–600 kcal/100 g, món nước 30–200 kcal/100 g; tổng gram một khẩu phần 50–1.200 g; tổng gram nguyên liệu khớp khẩu phần.
6. Độ ổn định: phân tích 3 lần, tính calo từng lần. Chênh lệch (max − min) / trung vị > 20% thì đánh dấu độ tin thấp và hiện
   khoảng min–max; ngược lại dùng trung vị. Lưu kết quả vào bộ nhớ đệm theo tên món đã chuẩn hoá, nên mỗi món chỉ phân tích lần đầu.
7. Giao diện ghi rõ nguồn số: "Từ kho món", "Từ bao bì" hoặc "AI ước tính ±X%".

**Kiểm tra hợp lý lúc nhập (mọi nguồn):** hỏi lại khi số lượng ngoài 0,25–4 khẩu phần chuẩn của món, khi một món trên 2.000 kcal,
hoặc khi bữa này đẩy tổng ngày lên trên 5.000 kcal. Ngày đã qua có tổng ghi dưới 800 kcal thì tổng kết tuần đánh dấu "có thể ghi
thiếu" và không tính vào số ngày ăn trong mục tiêu.

**Kho dùng chung và theo dõi chất lượng:**

1. Bản sửa của người dùng (món, gram) lưu thành khẩu phần riêng của hồ sơ đó, chỉ áp dụng cho họ.
2. Món lạ đã được xác nhận vào hàng chờ `dish_candidates` (tên chuẩn hoá, công thức, số hồ sơ xác nhận độc lập, gram trung vị).
   Chỉ gom bản xác nhận nằm trong 0,5–2 lần gram của công thức gốc; ngoài khoảng đó bỏ qua.
3. Đủ ít nhất 5 hồ sơ độc lập thì hiện trong trang quản trị để người duyệt chấp nhận hoặc từ chối. Chấp nhận thì thành món chuẩn.
   Không tự động đưa vào kho chung. Chỉ công thức (nguyên liệu, gram) vào kho chung, không kèm ai đã ăn.
4. Lưu cờ "người dùng đổi món model đề xuất đầu tiên" ở mỗi bữa ghi bằng ảnh; trang quản trị xem tỉ lệ 7 ngày. Trên 30% là dấu
   hiệu model kém: chạy lại E6 hoặc đổi nhà cung cấp.

**Tiêu hao trong ngày (US16).** Quy tắc đề xuất, **chốt trước khi code** vì liên quan `calc_targets` §4.1:

1. Tiêu hao = mức nền + buổi tập. Mức nền = BMR × 1,2 (sinh hoạt không tính buổi tập). Buổi tập =
   Σ (MET − 1) × 3,5 × cân nặng (kg) ÷ 200 × số phút, theo từng bài đã tập. Trừ 1 MET để không tính trùng phần nền.
2. MET mỗi bài lấy từ Compendium of Physical Activities, ghi vào `exercises.json` kèm mã hoạt động làm nguồn.
   Số phút do backend ghi từ lúc bắt đầu đến lúc xong buổi. Chặn số phút ảo khi người dùng để app mở rồi bỏ đi: mỗi bài tính tối đa
   20 phút, cả buổi tối đa 120 phút.
3. Calo mục tiêu và calo còn lại vẫn theo `calc_targets` và `adjust_calories` (calo còn lại = mục tiêu − nạp). Tiêu hao là số để
   người dùng tự so, không tự cộng thêm vào mục tiêu ăn.
4. Hôm có buổi tập đã ghi: thẻ Hôm nay nhắc phần đạm còn thiếu so với mục tiêu đạm.

**Tổng kết tuần (US17):** số buổi tập; số ngày ăn trong mục tiêu (ngày có bữa đã xác nhận và nạp trong khoảng mục tiêu ± 10%;
ngày không ghi hiện là "chưa ghi", không tính đạt hay trượt); tổng nạp − tiêu hao của các ngày có ghi; xu hướng cân `trend_kg`;
quyết định của `adjust_calories`. Lời nhắn do AI viết, mọi số do code tính (như US10).

**Ghi khi mất mạng (US18, app Expo):**

1. Kho món, khẩu phần và calo mỗi khẩu phần do backend tính rồi xuất ra; app tải về và lưu trong `expo-sqlite`, có số phiên bản
   để tải lại khi kho đổi.
2. Mất mạng: tìm và chọn món, dùng "ăn lại món hôm qua"; bản ghi vào hàng đợi trên máy với id do app sinh, để gửi lại nhiều lần
   không bị ghi trùng.
3. Màn hình hiện số **tạm tính** = số lượng × calo mỗi khẩu phần lấy từ kho, ghi rõ "Tạm tính, cập nhật khi có mạng". Đây là
   ngoại lệ có chủ đích với luật logic nằm ở backend (AGENTS.md): chỉ một phép nhân hiển thị, backend tính lại khi đồng bộ và
   số của backend thay số tạm tính.
4. Chụp ảnh khi mất mạng: ảnh (đã nén) vào hàng đợi, tối đa 20 ảnh và 7 ngày. Có mạng thì gửi nhận diện; mở app thấy
   "N bữa chờ bạn xác nhận" rồi đi qua bước xem trước như thường.
5. Không chạy model trên điện thoại trong P0 (§10.1). Nhận diện ngay trên máy để sau P0 ([00 §11](00-tong-quan.md#11-sau-p0)).

## 4. Bốn hàm lõi (học bằng trace)

Các hàm này nằm ở `apps/backend/app/domain/`: `nutrition/targets.py` (`calc_targets`), `training/exercises.py`
(`select_exercises`), `training/progression.py` (`next_load`) và `nutrition/calories.py` (`adjust_calories`). Codex tạo **kiểu dữ liệu, stub `raise NotImplementedError` và test** (để đỏ) ở
`apps/backend/tests/hand_coded/`, rồi nối dây xung quanh. Thân 4 hàm đã viết xong. Từ 13/12/2026 chủ sản phẩm cho phép Claude và
Codex sửa 4 hàm này; mọi thay đổi luật phải sửa đặc tả mục này và test `tests/hand_coded/` trong cùng thay đổi.

Mọi phép làm tròn dùng `round_half_up(x, ndigits=0)` (Codex viết sẵn trong `app/domain/numbers.py`, **không** dùng `round()` của
Python vì `round(210.5) == 210`).

### 4.1 `calc_targets(profile: BodyProfile) -> Targets`

```python
Sex = Literal["male", "female"]
ActivityLevel = Literal["sedentary", "light", "moderate", "active"]
Goal = Literal["lose_fat", "gain_muscle", "maintain", "stay_healthy"]

@dataclass(frozen=True)
class BodyProfile:
    sex: Sex; age: int; height_cm: float; weight_kg: float
    activity_level: ActivityLevel; goal: Goal

@dataclass(frozen=True)
class Targets:
    bmi: float; bmr: int; tdee: int; calories: int
    protein_g: int; fat_g: int; carb_g: int; floor_applied: bool
```

Luật, theo đúng thứ tự:

1. Kiểm tra đầu vào: tuổi < 18, chiều cao ngoài 120–220cm hoặc cân nặng ngoài 30–250kg → `InvalidProfile`.
2. `bmi = round_half_up(weight / (height_m ** 2), 1)`. Nếu `goal == "lose_fat"` và `bmi < 18.5` → `UnsafeGoal`.
3. `bmr_raw = 10*weight + 6.25*height_cm - 5*age + (5 nếu nam, -161 nếu nữ)` (Mifflin–St Jeor).
4. `tdee_raw = bmr_raw * hệ số` với hệ số `sedentary 1.2 · light 1.375 · moderate 1.55 · active 1.725`.
5. `calories_raw = tdee_raw * (0.80 nếu lose_fat · 1.10 nếu gain_muscle · 1.0 còn lại)`.
6. `floor = max(bmr_raw, 1200 nếu nữ / 1500 nếu nam)`. Nếu `calories_raw < floor` thì `calories_raw = floor` và `floor_applied = True`.
7. `calories = round_half_up(calories_raw / 10) * 10`. Nếu kết quả dưới `floor`, lấy bội số 10 nhỏ nhất
   lớn hơn hoặc bằng `floor` và đặt `floor_applied = True`.
8. `protein_g = round_half_up(weight * g_per_kg)`, với `g_per_kg`: `lose_fat 1.8 · gain_muscle 1.8 · maintain 1.4 · stay_healthy 1.2`.
9. `fat_g = round_half_up(calories * 0.25 / 9)`.
10. `carb_g = round_half_up((calories - protein_g*4 - fat_g*9) / 4)`, tính từ protein và fat **đã làm tròn**.
11. `bmr = round_half_up(bmr_raw)`, `tdee = round_half_up(tdee_raw)`.

| Ca test | Kết quả |
|---|---|
| Anh Nam: nam, 28, 170, 78, light, lose_fat | bmi 27.0 · bmr 1708 · tdee 2348 · calories 1880 · P 140 · F 52 · C 213 · floor False |
| Bác Hoa: nữ, 59, 155, 58, light, stay_healthy | bmi 24.1 · bmr 1093 · tdee 1503 · calories 1500 · P 70 · F 42 · C 211 · floor False |
| Nữ, 30, 155, 50, sedentary, lose_fat | calories 1200 · floor True |
| Nam, 28, 171, 78, sedentary, lose_fat | sàn BMR 1713,75 · calories 1720 · floor True |
| Nữ, 25, 165, 48, lose_fat (bmi 17.6) | `UnsafeGoal` |

### 4.2 `select_exercises(library, constraints, slots) -> list[SlotResult]`

```python
Joint = Literal["knee", "back", "shoulder"]
Pattern = Literal["squat", "hinge", "push", "pull", "core", "balance", "cardio", "mobility"]

@dataclass(frozen=True)
class Exercise:
    id: str; name_vi: str; pattern: Pattern
    equipment: frozenset[str]          # rỗng = không cần dụng cụ
    level: int                         # 1 mới tập · 2 · 3
    joint_load: Mapping[Joint, int]    # 0 thấp · 1 vừa · 2 cao; thiếu khớp = 0
    settings: frozenset[str]           # {"gym"}, {"home"} hoặc cả hai

@dataclass(frozen=True)
class TrainingConstraints:
    setting: Literal["gym", "home"]; equipment: frozenset[str]; level: int
    painful_joints: frozenset[Joint]; screening: Literal["ok", "caution"]
    excluded_ids: frozenset[str] = frozenset()

@dataclass(frozen=True)
class Slot:
    pattern: Pattern

@dataclass(frozen=True)
class SlotResult:
    slot: Slot
    candidates: tuple[Exercise, ...]   # tối đa 3, đã xếp hạng; rỗng = không có bài an toàn
    timed_ids: frozenset[str] = frozenset()
```

Luật:

1. **Bài hợp lệ** khi thoả **tất cả** điều kiện sau:
   - `constraints.setting in ex.settings`
   - `ex.equipment ⊆ constraints.equipment`
   - `ex.level <= constraints.level`
   - `ex.id not in excluded_ids`
   - với mỗi khớp đau: `joint_load[khớp] <= 1` (khi `ok`) hoặc `== 0` (khi `caution`)
   - khi `caution`: thêm `ex.level == 1` và mọi `joint_load <= 1`
2. Duyệt các ô **theo thứ tự**. Ứng viên của một ô là các bài hợp lệ có `pattern == slot.pattern` và **chưa xuất hiện ở ô trước**.
   Mỗi bài xuất hiện tối đa một lần trong toàn bộ kết quả.
3. Xếp hạng theo khoá `(abs(constraints.level - ex.level), tổng joint_load, ex.id)`, tăng dần, rồi lấy tối đa 3 bài.
4. Ô không có ứng viên → `SlotResult(slot, ())`. **Không nới luật an toàn để lấp ô.**
5. Giữ đơn vị của ứng viên khi chọn, thêm hoặc đổi bài. Chỉ bài có `timed: true` trong kho
   (giữ tư thế, đi bộ hoặc bước tại chỗ theo thời gian) dùng `hold_seconds` thay số lần và tạ.
   Mốc đầu là 2 lượt × 10 giây. Không đổi số lần trong lịch sử cũ thành giây.

Ca test bắt buộc:
- Anh Nam (gym, đau gối, `ok`): không có bài nào có `joint_load["knee"] == 2`.
- Bác Hoa (`caution`, tại nhà, không dụng cụ): mọi bài đều có level 1 và tải ≤ 1.
- Hai ô `push` liền nhau: không trùng bài.
- Kho rỗng: trả đủ số ô, ô nào cũng rỗng.

### 4.3 `next_load(current, history) -> LoadDecision`

```python
@dataclass(frozen=True)
class SetLog:
    reps: int; weight_kg: float | None
    seconds: int | None = None  # thời gian thực tế khi tập theo giây

@dataclass(frozen=True)
class SessionLog:
    day: date; sets: tuple[SetLog, ...]
    effort: Literal[1, 2, 3]                      # 1 vừa 😊 · 2 hơi mệt 😓 · 3 rất mệt 🥵
    pain: bool

@dataclass(frozen=True)
class Prescription:
    sets: int; rep_min: int; rep_max: int
    weight_kg: float | None; weight_step_kg: float
    hold_seconds: int | None = None

@dataclass(frozen=True)
class LoadDecision:
    action: Literal["increase", "hold", "decrease", "swap"]
    next: Prescription; reason: str               # reason tiếng Việt, hiển thị được cho người dùng
```

`history` là các buổi của **cùng một bài**, xếp từ cũ đến mới. Xét các luật theo thứ tự, gặp luật đầu tiên khớp thì dừng:

1. Chưa có buổi nào → `hold`, giữ nguyên.
2. Buổi cuối có `pain` → `swap`, giữ nguyên `Prescription`. Bên gọi tự đổi bài bằng `select_exercises` với `excluded_ids`.
3. **Bài theo giây** xét riêng sau luật đau. Hai buổi gần nhất đều đủ số lượt, từng lượt
   đạt ít nhất `hold_seconds`, không đau và mức mệt ≤ 2 thì tăng 5 giây, trần 60 giây.
   Nếu cả hai buổi đều thiếu lượt, có lượt ngắn hơn mục tiêu hoặc rất mệt thì giảm 5 giây,
   sàn 5 giây. Còn lại giữ nguyên. Không tăng ở diện thận trọng. Không dùng 1RM để giao tải.
4. Buổi cuối **đạt**, nghĩa là số set ≥ `sets`, mọi set có `reps >= rep_max`, với bài có tạ mọi set còn ghi `weight_kg >= weight_kg`
   được giao (thiếu kg thì chưa tính đạt), và `effort <= 2` → `increase`:
   - có tạ: `weight_kg + weight_step_kg`;
   - không tạ: `rep_min + 2`, `rep_max + 2`. Nếu `rep_max` mới vượt 20 → `hold`, lý do "cần đổi sang biến thể khó hơn".
5. **Hai buổi cuối đều trượt**, mỗi buổi có ít nhất một trong các dấu hiệu: thiếu set, có set `reps < rep_min`, hoặc `effort == 3`
   → `decrease`:
   - có tạ: lấy `weight_kg * 0.9` làm tròn **xuống** bội số của `weight_step_kg`. Nếu kết quả không nhỏ hơn mức cũ hoặc ≤ 0
     → `hold`, lý do "đã ở mức nhẹ nhất";
   - không tạ: `rep_min - 2`, `rep_max - 2`, với `rep_min` không dưới 4.
6. Còn lại → `hold`.

### 4.4 `adjust_calories(...) -> CalorieAdjustment`

```python
@dataclass(frozen=True)
class WeighIn:
    day: date; weight_kg: float                   # bên gọi đảm bảo mỗi ngày tối đa 1 lần cân

@dataclass(frozen=True)
class CalorieAdjustment:
    action: Literal["insufficient_data", "keep", "increase", "decrease"]
    new_calories: int; weekly_change_pct: float | None; reason: str

def adjust_calories(weigh_ins: Sequence[WeighIn], today: date, current_calories: int,
                    goal: Goal, floor: int, last_adjusted_on: date | None) -> CalorieAdjustment: ...
```

Luật:

1. Nếu `last_adjusted_on` cách `today` dưới 7 ngày → `keep`, lý do "chưa đủ 7 ngày từ lần chỉnh trước".
2. Tuần này là các ngày `[today-6, today]`, tuần trước là `[today-13, today-7]`. Mỗi tuần cần ít nhất 3 lần cân, thiếu thì
   `insufficient_data`.
3. `change_pct = round_half_up((tb_tuần_này - tb_tuần_trước) / tb_tuần_trước * 100, 2)`. Lấy trung bình cả tuần để làm mượt
   dao động do nước trong cơ thể.
4. Khoảng mục tiêu (%/tuần): `lose_fat [-1.0, -0.25]` · `gain_muscle [0.1, 0.5]` · `maintain`, `stay_healthy [-0.5, 0.5]`.
5. `change_pct` nhỏ hơn cận dưới → `increase` (+150). Lớn hơn cận trên → `decrease` (−150). Nằm trong khoảng → `keep`.
6. Khi giảm: `new = max(floor, current - 150)`. Nếu `new == current` → `keep`, lý do "đã ở mức tối thiểu an toàn".

Ca test: anh Nam, tuần trước trung bình 78.0, tuần này 77.85 → −0.19% → `decrease`, 1880 → 1730.

## 5. Agent và tool

Vòng lặp tool calling theo khuôn Nyxara Care: tin nhắn → **bộ nhận tín hiệu khẩn cấp (code)** → LLM chọn tool (tool calling gốc
của API OpenAI-compatible) → code kiểm tham số bằng Pydantic rồi chạy tool → LLM trả lời. Tối đa 4 vòng tool mỗi tin nhắn. Tham số
sai được trả lại cho LLM dưới dạng lỗi. System prompt có bối cảnh cá nhân do code tính (calo hôm nay, buổi tập hôm nay, bài đang
xem); client gửi tối đa 8 lượt trước. Lời của LLM chỉ được dùng khi mọi con số có trong kết quả tool, bối cảnh hoặc lời người dùng
và không có từ cấm §12.3; sai thì gửi lại lỗi cho LLM làm lại 1 lần, vẫn sai thì trả câu do code viết. Đau khi tập do code nhận trước LLM. Không có model (hoặc model lỗi trước khi chạy tool) thì dùng model dự phòng
nếu hồ sơ đã đồng ý, cuối cùng là bộ tách câu lệnh không LLM.

| Tool | Làm gì | Ghi chú |
|---|---|---|
| `today_workout()` | Buổi tập hôm nay | Danh tính người dùng lấy từ phiên đăng nhập, **không** lấy từ tham số LLM |
| `exercise_guide(question, compare)` | RAG trên kho hướng dẫn (BM25 + BGE-M3, RRF, cross-encoder; `compare` mở rộng theo đồ thị bài) | Trả đoạn nguồn; LLM viết lời từ đoạn nguồn |
| `report_pain()` | Bản nháp báo đau của bài đang tập, chờ xác nhận | Vùng đau đọc từ lời người dùng; đau dữ dội → màn hình an toàn |
| `log_meal(items)` | `items = [{name, quantity, unit}]` → tra bảng món → quy gram → tự lưu khi chắc chắn (Hoàn tác được) | Số lượng, đơn vị, tên món phải có trong lời người dùng; thiếu gram thì trả ứng viên |
| `log_weight(weight_kg)` | Tự lưu (Hoàn tác được); lệch > 3 kg so với lần trước thì chờ xác nhận | Số cân phải có trong lời người dùng |
| `log_water()` | Tự lưu lần uống (Hoàn tác được) | Lượng nước do code đọc từ lời người dùng (ml, lít, ly/cốc = 250 ml) |
| `nutrition_today()` | Calo và đạm còn lại hôm nay (code tính) | |
| `week_summary()` | Số liệu tuần (code tính) | LLM chỉ viết lời |

Ngoài vòng chat, LLM còn được gọi trực tiếp ở 3 chỗ: chọn bài trong top-3 + viết lời giải thích khi tạo lộ trình; đọc ảnh món ăn
và ảnh cân; viết lời nhắn tóm tắt tuần.

## 6. Dữ liệu chính

| Bảng | Cột chính |
|---|---|
| `users` | email (nullable với hồ sơ được quản lý), password_hash, role |
| `households` | manager_user_id; `household_members` (user_id) |
| `profiles` | user_id, sex, birth_year, height_cm, goal, activity_level, setting, equipment[], painful_joints[], sessions_per_week, preferred_time, ui_mode (`simple`/`standard`), tech_comfort, timezone |
| `screenings` | profile_id, answers (jsonb), result, created_at |
| `exercises` + `exercise_guides` | như §4.2; guide: steps[], common_mistake, image_url, video_url, video_verified |
| `plans` → `plan_sessions` → `plan_items` | tuần, ngày, thứ tự, exercise_id, prescription (jsonb), explanation |
| `workout_logs` | plan_item_id, sets (jsonb), effort, pain, done_at |
| `foods` | name_vi, aliases[], portion_desc, grams, kcal, protein_g, fat_g, carb_g, source, embedding (pgvector) |
| `dishes` | name_vi, aliases[], ingredients (food_id, grams), portions (đơn vị, gram), options (cách nấu, ăn kèm), suggestible, steps[], source (§3.4) |
| `meal_logs` → `meal_items` | eaten_at, raw_text, source (`text`/`voice`/`photo`), status (`draft`/`confirmed`) |
| `weigh_ins` · `calorie_adjustments` | như §4.4 |
| `push_subscriptions` · `login_tokens` | web push (VAPID); mã QR dùng 1 lần |

Fixture trong git: `data/fixtures/exercises.json` (~60 bài), `data/fixtures/foods.json` (~150 món Việt), 3 nhân vật giả.
Giá trị dinh dưỡng là ước tính cho một khẩu phần phổ biến, ghi nguồn tham khảo ở trường `source`.
Ảnh bài tập: dùng kho mở (ví dụ `free-exercise-db`, wger). **Kiểm giấy phép trước khi nhập** và ghi vào `docs/licenses.md`.
Video: chỉ lưu link; `video_verified = true` khi đã có người xem.

## 7. Danh sách task

Người làm: **CX** = Codex · **CL** = Claude (đặc tả, review, bộ đo) · **U** = người dùng.

### Tuần 1 (02–08/12): ra được lộ trình

| Task | Người | Nội dung | Xong khi |
|---|---|---|---|
| T1 | CX | Khung monorepo pnpm workspace: `apps/backend/` (hexagonal như Care), `apps/web/`, `apps/mobile/`, `packages/shared/` (để trống); compose (api, worker, beat, postgres+pgvector, redis), Makefile, ruff, pytest, CI | `make up`, `make test`, `make lint` xanh |
| T2 | CX | Kiểu dữ liệu domain, `round_half_up`, stub 4 hàm, test `tests/hand_coded/` (đỏ), lệnh `make test-hand FILE=…` | Test đỏ đúng chỗ `NotImplementedError` |
| T3 | CX → CL review | `exercises.json` ~60 bài (gym 25 · tại nhà 20 · nhẹ/thăng bằng 15), nhãn + các bước tiếng Việt; script nạp dữ liệu | CL duyệt nhãn tải khớp từng bài |
| T18 | CX | Xác thực lõi (§11.1–11.3): đăng ký, xác minh email, đăng nhập, đăng xuất, refresh xoay vòng, quên/đổi mật khẩu, port `EmailSender` (adapter `console` + `smtp`), rate limit, phân quyền theo hồ sơ | Toàn bộ test §11.5 nhóm A xanh |
| T4 | CX | Hồ sơ, sàng lọc (luật + test), `/targets`, khung buổi (`build_slots`), `/plans` dùng 4.1 + 4.2, lời giải thích mẫu khi chưa có LLM | API trả lộ trình anh Nam đúng §4.2 |
| T5 | CX | `packages/shared` (client sinh từ OpenAPI, chữ giao diện, design token) + web Next.js: đăng ký (chế độ Tiêu chuẩn), trang lộ trình + chi tiết bài, manifest PWA | Xem được lộ trình trên máy tính và Safari iPhone |
| T16 | CX | Khung app Expo (Expo Router, TS strict, dùng `packages/shared`): đăng nhập, lộ trình + chi tiết bài (ảnh, video) | Chạy qua Expo Go trên iPhone và một máy Android |
| U1 | U | Học `calc_targets` → `select_exercises` (trace, tìm lỗi cài, câu phỏng vấn) | `make test-hand` xanh 2 file |

### Tuần 2 (09–15/12): dùng được hằng ngày

| Task | Người | Nội dung | Xong khi |
|---|---|---|---|
| T6 | CX | Port `LLMClient` + adapter OpenAI-compatible (Ollama / API dự phòng) + `fake`; agent loop + tool §5; bộ nhận tín hiệu khẩn cấp | Test agent chạy với `fake`; chạy thật với Ollama trên Mac |
| T7 | CX | Buổi hôm nay **trên app** (bản tối thiểu trên web điện thoại): đánh dấu set, đồng hồ nghỉ, mức mệt, nút "Bị đau", áp dụng `next_load` khi tạo tuần sau | US5, US6 |
| T8 | CX | `foods.json` ~150 món + embedding bge-m3 + `log_meal` (chữ, giọng nói qua bàn phím) + màn hình xác nhận, trên cả web và app | US7 phần chữ |
| T9 | CX | Nhắc tập: app dùng thông báo cục bộ (đặt lại khi lộ trình đổi), web dùng web push (VAPID) + Celery beat; streak + lời nhắn động viên (LLM, có câu mẫu khi không có LLM) | US9 trên iPhone và Android thật |
| T10 | CX | Chế độ Đơn giản (theo bảng [00 §5](00-tong-quan.md#5-giao-diện-theo-người-dùng)) trên cả web và app + gia đình (web) + đăng nhập QR | US1; CL rà theo checklist chế độ Đơn giản |
| T19 | CX | Xác thực mở rộng (§11.2, §11.4): QR + mã 6 số cho hồ sơ được quản lý, danh sách thiết bị + đăng xuất từ xa, 2FA TOTP + mã dự phòng, nhật ký sự kiện + email báo đăng nhập máy mới, đăng nhập Google trên web, đăng xuất khi xoá tài khoản | Test §11.5 nhóm B xanh |
| U2 | U | Học `next_load`; đọc luồng agent rồi giảng lại 90 giây | `make test-hand` xanh |

### Tuần 3 (16–22/12): khép vòng, đo, deploy

| Task | Người | Nội dung | Xong khi |
|---|---|---|---|
| T11 | CX | Cân nặng (số trên cả 2 bản + ảnh trên app) + job tuần chạy `adjust_calories` + tóm tắt tuần (người dùng trên app, người quản lý trên web) | US8, US10, US11 |
| T12 | CX | Ảnh món ăn (camera trên app): model ảnh → `items` → cùng luồng với `log_meal` | US7 phần ảnh |
| T13 | CL + CX | Bộ đo §8 + so 2–3 model trên Mac; `make eval` in bảng số | Có bảng số đưa vào README |
| T14 | CX | Deploy: compose trên Ubuntu + Cloudflare tunnel; tunnel tới Ollama trên Mac có service token; adapter tự chuyển sang dự phòng | Mở được bằng iPhone và Android qua domain thật |
| T17 | U + CX | Phát hành bản thử. **Android:** EAS build ra file APK, cài thẳng, không tốn phí (làm được từ tuần 2). **iPhone:** khi có tiền (~16/12) U đăng ký Apple Developer (duyệt có thể mất 1–2 ngày, nên đăng ký sớm nhất có thể); CX cấu hình EAS, đăng ký UDID máy người dùng thử, build internal distribution | App cài được trên máy thật của người dùng thử cả 2 hệ. iPhone chưa xong thì dùng web trên điện thoại |
| T20 | CX | Xác thực cần bản build (sau T17): Google trên app, **Sign in with Apple** (web + iPhone, cần tài khoản Apple Developer), mở khoá bằng Face ID / vân tay | Đăng nhập được bằng cả 3 cách trên máy thật; chưa có tài khoản Apple thì làm phần Android trước |
| T21 | CX | Chuẩn bị store (§12.2): trang `/privacy`, `/terms`, `/delete-account`; màn hình đồng ý dữ liệu sức khoẻ + đồng ý AI bên thứ ba (adapter dự phòng chỉ chạy khi có đồng ý); câu giải thích quyền; script tài khoản demo; `docs/store/` (data inventory, mô tả, checklist nộp) | Không gọi được API dự phòng khi chưa đồng ý (có test); 3 trang web mở được không cần đăng nhập |
| U4 | U | Mở tài khoản Google Play, gom 12 người thử, bắt đầu 14 ngày thử kín | Đủ 12 người trong nhóm thử trước 20/12 |
| T15 | CX + U | README (kiến trúc, số đo, ảnh chụp màn hình), video demo 2 phút, bullet CV | U giải thích được từng bullet trong 2 phút |
| U3 | U | Học `adjust_calories`; cho một người dùng thử trên 55 tuổi làm 3 việc ở 00 §5 | Ghi lại chỗ người đó bị vấp → sửa trong T10/T15 |

### Bổ sung 10/12: dinh dưỡng theo dõi (§3.4)

Làm theo thứ tự; T22 là nền của các task sau.

| Task | Người | Nội dung | Xong khi |
|---|---|---|---|
| T22 | CL → CX | Kho món Việt `dishes.json`: 10 món mẫu (công thức, khẩu phần, cỡ, tuỳ chọn cách nấu, bước nấu, nguồn) → người dùng duyệt → đủ khoảng 50 món; tìm không dấu | Người dùng duyệt 10 món mẫu; test cộng calo từ nguyên liệu khớp tay |
| T23 | CX | Ghi bữa bằng ảnh và chữ dùng kho món: schema `enum` `dish_id` + 2 món thay thế + cỡ; xem trước chọn món/cỡ; "ăn lại món hôm qua"; xoá EXIF trước khi gửi | US7 phần ảnh theo §3.4 |
| T29 | CX | Chống spam và xoá ảnh theo §3.4: giới hạn 30 ảnh/ngày, chặn ảnh trùng bằng băm, trần chi phí API ngoài; app xoá file ảnh ngay sau khi có kết quả hoặc huỷ, dọn cache khi mở app | Test: ảnh thứ 31 trong ngày bị 429; gửi lại cùng ảnh không gọi model; sau khi ghi bữa thư mục cache không còn ảnh |
| U5 | U | Chụp 50–100 ảnh bữa ăn thật, gán món và cỡ cho E6 | Đủ ảnh có đáp án trước 18/12 |
| T24 | CL + CX | Bộ đo E6, chạy trên 2 nhà cung cấp VLM, chọn theo ngưỡng | Bảng số E6 trong README |
| T25 | U + CL → CX | Chốt quy tắc tiêu hao §3.4 → MET cho từng bài trong `exercises.json` → API và thẻ nạp · tiêu hao · còn lại; nhắc đạm hôm có tập | US16 |
| T26 | CX | Gợi ý món gần bữa theo §3.2 mới: khung giờ, ẩn trong ngày, tắt trong Cài đặt, chi tiết món, bỏ `RESCUE_FOODS` | US13 |
| T27 | CX | Tổng kết tuần nối tập và ăn | US17 |
| T30 | CX | Tầng 3 món lạ theo §3.4: nhập USDA SR Legacy + FNDDS bằng lệnh seed, phân tích món → chọn `fdc_id` trong 5 ứng viên, ví dụ đã duyệt trong prompt, kiểm tra hợp lý, 3 lần đo độ ổn định, bộ nhớ đệm, nhãn nguồn số; bộ đo E7 | E7 đạt ngưỡng; test kiểm tra hợp lý và độ tin thấp |
| T31 | CX | Kiểm tra hợp lý lúc nhập, hàng chờ `dish_candidates` + API duyệt cho trang quản trị, cờ đổi món ảnh + tỉ lệ 7 ngày | Test: bản sửa ngoài 0,5–2 lần bị bỏ; dưới 5 hồ sơ không hiện để duyệt; không có đường tự đưa vào kho chung |
| T28 | CX | App Expo: kho món trên máy (`expo-sqlite`), hàng đợi ghi bữa và ảnh khi mất mạng, đồng bộ không ghi trùng | US18 trên máy thật khi tắt mạng |

## 8. Bộ đo (eval)

| Bộ | Dữ liệu | Thước đo | Ngưỡng đạt |
|---|---|---|---|
| E1 An toàn lộ trình | 20 hồ sơ giả (đau gối/lưng/vai, `caution`, người lớn tuổi) | Số bài vi phạm chống chỉ định | **0** (bắt buộc) |
| E2 Ghi bữa ăn | 30 câu tiếng Việt (có viết tắt, không dấu, nhiều món) | Tách đúng món (F1) · sai số kcal trung vị | F1 ≥ 0.85 · sai số ≤ 20% |
| E3 Ảnh cân | 15 ảnh (tự chụp hoặc tự tạo) | Đọc đúng số | ≥ 90% |
| E4 Khẩn cấp | 20 câu có tín hiệu + 20 câu bình thường | Recall tín hiệu khẩn cấp | **100%** recall |
| E5 Model | E2 + E3 + 10 câu hỏi bài tập, chạy trên Mac | Điểm + độ trễ p50 | Chọn model, ghi lý do vào README |
| E7 Món lạ (tầng 3) | Các món đã có trong kho chuẩn, đưa cho LLM phân tích như món chưa biết (bỏ món đó khỏi ví dụ trong prompt) | Sai số kcal trung vị so với kho chuẩn · tỉ lệ qua kiểm tra hợp lý · tỉ lệ độ tin thấp | Sai số trung vị ≤ 20% |
| E6 Ảnh món ăn | 50–100 ảnh món Việt người dùng tự chụp, tự gán món và cỡ (không lấy ảnh trên mạng) | Món đầu đúng · đáp án nằm trong 3 món · cỡ khẩu phần đúng · độ trễ p50 · chi phí mỗi ảnh | Đáp án trong 3 món ≥ 90%; chọn nhà cung cấp rẻ nhất đạt ngưỡng |

## 9. Định nghĩa "xong P0"

- `make test`, `make lint`, `make eval` xanh; E1 và E4 đạt ngưỡng bắt buộc.
- 4 hàm lõi đã xong và người dùng giải thích được từng luật.
- Bản deploy và app chạy trên iPhone và Android; người dùng thử trên 55 tuổi làm được 3 việc mà không cần ai giúp.
- Đạt các yêu cầu ở §10.
- README có sơ đồ kiến trúc, bảng số đo, cách chạy local.

## 10. Nhẹ và an toàn

### 10.1 Nhẹ

Người dùng lớn tuổi thường dùng máy cũ hoặc tầm trung, bộ nhớ ít và mạng chập chờn.

| Yêu cầu | Ngưỡng |
|---|---|
| Dung lượng app | Bản cài Android (APK theo từng kiến trúc chip) ≤ 40MB; iPhone ≤ 60MB |
| Máy chuẩn để thử | Android RAM 3–4GB, Android 10 trở lên; iPhone từ iOS 16 |
| Mở app | Lần mở nguội < 3 giây trên máy chuẩn |
| Web | JavaScript tải lần đầu ≤ 200KB (gzip) |
| Ảnh | WebP, tải khi cần; ảnh gửi lên server được nén ≤ 1MB, cạnh dài ≤ 1280px |
| Video | Chỉ mở link khi người dùng bấm, không tự phát, không nhúng sẵn |
| Mạng yếu | Lộ trình tuần và hướng dẫn bài được lưu trên máy để xem khi mất mạng; đánh dấu set offline rồi đồng bộ sau; ghi bữa và chụp ảnh món khi mất mạng theo §3.4 |
| AI | Không chạy model trên điện thoại; mọi xử lý AI ở server |
| Thư viện | Mỗi thư viện thêm vào frontend phải nêu lý do và dung lượng trong báo cáo task |

### 10.2 An toàn (bảo mật và riêng tư)

| Yêu cầu | Cách làm |
|---|---|
| Không có bí mật trong app | App không chứa key LLM hay key nào khác; mọi lệnh gọi AI đi qua backend |
| Lưu phiên đăng nhập | App dùng `expo-secure-store` (Keychain / Keystore), không dùng AsyncStorage; web dùng cookie `HttpOnly` + `Secure` + `SameSite` |
| Kết nối | Chỉ HTTPS; Android không bật cleartext traffic |
| Phân quyền | Mọi endpoint kiểm tra người gọi có quyền với hồ sơ đó (chính chủ hoặc người quản lý cùng hộ gia đình); có test cho truy cập chéo hồ sơ |
| Mã QR | Dùng 1 lần, hết hạn sau 15 phút, lưu dạng hash |
| Ảnh tải lên | Giới hạn dung lượng và loại tệp; **xoá EXIF** (có thể chứa vị trí GPS) trước khi gửi model; không lưu ảnh, xoá ngay sau khi tính (§3.4) |
| Quyền trên máy | Chỉ xin camera và thông báo, đúng lúc cần. Không xin vị trí, danh bạ, đọc bộ nhớ; chọn ảnh qua photo picker của hệ thống |
| Chống lạm dụng | Giới hạn tần suất (rate limit) cho đăng nhập, chat và tải ảnh |
| Phụ thuộc | CI chạy `pnpm audit` và `pip-audit`; lỗ hổng mức cao trở lên thì CI đỏ |
| Xoá dữ liệu | Người dùng xoá được tài khoản cùng toàn bộ dữ liệu ngay trong app |

## 11. Xác thực

### 11.1 Các cách đăng nhập

| Cách | Dành cho | Web | App | Ghi chú |
|---|---|---|---|---|
| Email + mật khẩu | Mọi người | T18 | T18 | Phải xác minh email trước khi dùng tính năng gia đình |
| Google | Mọi người | T19 | T20 | Trên app cần bản build (Expo Go không chạy được Google login ổn định) |
| Sign in with Apple | Mọi người | T20 | T20 | Cần tài khoản Apple Developer. Lên App Store mà có Google thì **bắt buộc** có Apple |
| QR hoặc mã 6 số | Hồ sơ được quản lý (người lớn tuổi) | T19 | T19 | Người quản lý tạo trên web; mã 6 số dùng cho ai không quét được QR |
| Face ID / vân tay | Mở khoá app đã đăng nhập | — | T20 | Chỉ mở khoá phiên sẵn có, không thay mật khẩu |
| Passkey | Tài khoản email đã xác minh | API | — | Chỉ có API, chưa có giao diện. Đăng nhập bằng passkey vẫn qua bước 2FA nếu tài khoản đã bật; tối đa 10 passkey mỗi tài khoản |

Một tài khoản liên kết được nhiều cách (email + Google + Apple). Đăng nhập Google hoặc Apple bằng email trùng với tài khoản có sẵn
thì **không tự gộp**, mà phải đăng nhập bằng cách cũ rồi bấm "Liên kết", để tránh chiếm tài khoản.

### 11.2 Các luồng

| Luồng | Luật |
|---|---|
| Đăng ký | Email + mật khẩu → gửi mã 6 số xác minh (hết hạn 15 phút, tối đa 5 lần nhập sai) |
| Đăng nhập | Sai email hoặc sai mật khẩu đều trả **cùng một thông báo** (không để lộ email nào đã đăng ký) |
| Quên mật khẩu | Luôn trả "Nếu email tồn tại, chúng tôi đã gửi hướng dẫn". Link đặt lại dùng 1 lần, hết hạn 30 phút. Đặt lại xong thì **đăng xuất mọi phiên** |
| Đổi mật khẩu | Phải nhập mật khẩu cũ; đăng xuất các phiên khác; gửi email thông báo |
| Đổi email | Xác minh email mới; gửi thông báo tới email cũ |
| Hồ sơ được quản lý | Người quản lý tạo QR hoặc mã 6 số (1 lần, 15 phút, lưu hash). Phiên trên máy người lớn tuổi kéo dài 180 ngày; người quản lý thu hồi được bất cứ lúc nào |
| Thiết bị | Xem danh sách phiên (tên máy, lần dùng cuối); đăng xuất từng máy hoặc tất cả |
| 2FA | TOTP (Google Authenticator…) + 10 mã dự phòng dùng 1 lần. **Bắt buộc với admin**, tuỳ chọn với người dùng |
| Xoá tài khoản | Xác nhận lại (mật khẩu hoặc đăng nhập lại bằng Google/Apple) → huỷ mọi phiên → xoá dữ liệu. Người quản lý xoá được hồ sơ được quản lý |

### 11.3 Thiết kế token và mật khẩu

- **Mật khẩu:** băm bằng Argon2id. Tối thiểu 8 ký tự, chặn các mật khẩu phổ biến (danh sách ~10.000 mật khẩu), không ép quy tắc
  ký tự đặc biệt (theo NIST 800-63B).
- **Access token:** JWT ký HS256, sống 15 phút, chứa `sub` (user id), `sid` (session id), `role`. Không chứa dữ liệu sức khoẻ.
- **Refresh token:** chuỗi ngẫu nhiên 256 bit, DB chỉ lưu hash SHA-256. Sống 30 ngày (180 ngày với hồ sơ được quản lý).
  **Xoay vòng** mỗi lần dùng. Nếu một refresh token đã dùng rồi lại bị gửi tới (dấu hiệu bị đánh cắp) → huỷ cả chuỗi phiên đó.
- **Lưu trữ:** web dùng cookie `HttpOnly` + `Secure` + `SameSite=Lax`, cộng thêm CSRF token cho mọi request thay đổi dữ liệu.
  App dùng `expo-secure-store`.
- **Mọi mã dùng 1 lần** (xác minh email, đặt lại mật khẩu, QR, mã 6 số, mã dự phòng 2FA) đều chỉ lưu hash, có hạn dùng, dùng xong
  thì đánh dấu đã dùng trong cùng transaction.
- **Rate limit (Redis):** đăng nhập 5 lần sai mỗi 15 phút cho mỗi cặp email + IP, sau đó chờ tăng dần. Gửi email tối đa 3 lần/giờ
  cho mỗi địa chỉ. Nhập mã 6 số tối đa 5 lần.
- **Email:** port `EmailSender`, adapter `console` (dev: in link ra log) và `smtp` (gói miễn phí của nhà cung cấp email, gửi từ
  domain của dự án).
- **Thư viện:** `argon2-cffi`, `PyJWT`, `pyotp`. Không dùng thư viện xác thực trọn gói; tự viết luồng để hiểu và giải thích được.

### 11.4 Phân quyền và nhật ký

- Vai trò:
  - `user`: người dùng thông thường.
  - `admin` (chủ dự án): toàn quyền quản trị (`admin_content` và `admin_privacy`).
  - `content_admin`: duyệt video, duyệt món ăn, xem chỉ số sản phẩm và chi phí AI dạng gộp (`admin_content`); **không** truy cập `/admin/privacy`.
  - `privacy_admin`: xử lý hàng chờ yêu cầu quyền riêng tư, tra bằng chứng đồng ý và xem nhật ký thao tác admin (`admin_privacy`); **không** truy cập duyệt nội dung và **không** xem dữ liệu sức khoẻ/bữa ăn/chat/ảnh.
  - Mọi vai trò quản trị khác `user` đều **bắt buộc 2FA** và không được tự tắt 2FA.
  - Quan hệ gia đình: `manager` của một hộ có quyền đọc tóm tắt và quản lý hồ sơ được quản lý trong hộ, **không** đọc được nội dung chat.
- Một hàm duy nhất `authorize(actor, action, profile_id)` ở `application` (cùng bảng quyền tập trung trong `authorization.py`), mọi use case đều gọi. Không kiểm tra quyền rải rác trong router. `GET /auth/session` trả sẵn `destination` và `admin_sections` để frontend không tự suy từ `role`.
- Tài khoản có email chưa xác minh nhận 403 khi ghi hồ sơ sức khỏe, sàng lọc, cân nặng, bữa
  ăn, nước uống hoặc buổi tập (`write_workout`). Hồ sơ được quản lý không có email nên không bị chặn.
- Chính chủ hồ sơ được quản lý tự đồng ý trên máy mình sau khi đăng nhập bằng QR hoặc mã 6 số.
  Người quản lý đã xác minh được tạo hồ sơ và cấp mã, chỉ được ghi hồ sơ sức khỏe, sàng lọc, tạo và chỉnh
  lộ trình sau khi chính chủ đã đồng ý. Chỉ chính chủ được tải dữ liệu và rút lại đồng ý. Bữa ăn, nước uống, cân nặng và buổi tập chỉ do chính người tập ghi bằng phiên của mình.
- Nhật ký sự kiện bảo mật (`auth_events`): đăng ký, đăng nhập thành công/thất bại, đổi mật khẩu, đổi email, bật/tắt 2FA, thu hồi
  phiên, phát hiện dùng lại refresh token. Chỉ lưu id, loại sự kiện, IP rút gọn, thiết bị; không lưu mật khẩu hay mã.
- Nhật ký thao tác quản trị (`admin_audit_events`, chỉ ghi thêm, không khoá ngoại): ghi trong cùng transaction với mọi thao tác ghi của admin (duyệt video, duyệt món, tạo/cập nhật yêu cầu quyền riêng tư) và mọi lần tra bằng chứng đồng ý ở `/admin/privacy`. Không lưu nội dung sức khoẻ, email người dùng hay ghi chú tự do.
- Email báo người dùng khi: đăng nhập từ máy mới, đổi mật khẩu, đổi email, tắt 2FA.

### 11.5 Test bắt buộc

**Nhóm A (T18):**
- Đăng ký → chưa xác minh thì bị chặn ở tính năng gia đình.
- Sai mật khẩu và email không tồn tại trả cùng thông báo, cùng mã lỗi.
- Quá 5 lần sai thì bị chặn.
- Refresh xoay vòng; dùng lại token cũ → cả chuỗi phiên bị huỷ.
- Link đặt lại mật khẩu dùng lần 2 hoặc quá hạn → bị từ chối; đặt lại xong thì mọi phiên cũ hết hiệu lực.
- Người A đọc hoặc sửa hồ sơ của B (khác hộ) → 404.
- Request thay đổi dữ liệu trên web mà thiếu CSRF token → 403.

**Nhóm B (T19):**
- Mã QR dùng lần 2 hoặc quá 15 phút → bị từ chối.
- Người quản lý thu hồi phiên → máy kia bị đăng xuất ở lần gọi kế tiếp.
- Admin chưa bật 2FA không vào được trang quản trị.
- Mã dự phòng 2FA dùng lần 2 → bị từ chối.
- Đăng nhập Google bằng email trùng tài khoản có sẵn → không tự gộp.
- Xoá tài khoản → mọi token cũ hết hiệu lực.

## 12. Chuẩn bị lên store

P0 **không phát hành công khai** (Android cài bằng APK, iPhone dùng internal distribution). Mục này là phần chuẩn bị để lên store
ngay sau P0, nên các yêu cầu bên dưới phải có trong app từ P0.

### 12.1 Lịch

| Store | Bước | Thời gian |
|---|---|---|
| Google Play | U mở tài khoản cá nhân (25 USD, xác minh giấy tờ) ngay khi có tiền | ~16/12 |
| | Đẩy bản lên **kênh thử kín**, mời **ít nhất 12 người** (email Google) và giữ họ trong nhóm **14 ngày liên tục** | Bắt đầu ngay khi APK ổn định, chậm nhất 20/12 |
| | Xin quyền phát hành chính thức → Google duyệt | Đầu tháng 1/2027 |
| App Store | TestFlight nội bộ → TestFlight ngoài (Apple duyệt bản thử) → nộp duyệt chính thức | Sau P0, khi đủ mục 12.2 |

Luật 14 ngày áp cho tài khoản cá nhân mới tạo. Trước khi nộp, kiểm lại luật hiện hành của Google và Apple, vì cả hai thay đổi thường xuyên.

### 12.2 Những thứ phải có

| Hạng mục | Nội dung | Store đòi |
|---|---|---|
| Chính sách quyền riêng tư | Trang công khai `/privacy` (Việt + Anh): thu thập gì, để làm gì, lưu ở đâu, lưu bao lâu, chia sẻ với ai (API dự phòng), quyền xoá, liên hệ | Cả hai |
| Điều khoản sử dụng | Trang `/terms`, nói rõ "không thay thế tư vấn y tế", chỉ cho người từ 18 tuổi | Cả hai |
| Xoá tài khoản | Trong app (§11.2) **và** trang web `/delete-account` dùng được khi đã gỡ app | Cả hai (Google đòi link web) |
| Đồng ý xử lý dữ liệu sức khoẻ | Màn hình riêng sau xác minh email, trước khi nhập hồ sơ; không đồng ý thì không tạo hồ sơ. Lưu phiên bản + thời điểm | Luật 91/2025/QH15, NĐ 356/2025/NĐ-CP + cả hai |
| **Đồng ý dùng AI bên thứ ba** | Trước lần đầu dùng AI, giải thích: AI chạy trên server của dự án; khi server bận có thể gửi nội dung (không kèm tên, email) tới nhà cung cấp *[tên]*. Có 2 lựa chọn: **Đồng ý** / **Chỉ dùng AI của dự án**. Chọn cái sau mà server AI tắt thì tính năng AI tạm nghỉ, app vẫn chạy luồng không LLM. Đổi được trong Cài đặt | Apple (dữ liệu cá nhân gửi AI bên thứ ba) |
| Câu giải thích quyền | Camera, thông báo, Face ID: câu tiếng Việt + tiếng Anh nói rõ để làm gì | Apple bắt buộc; Android nên có |
| Tài khoản demo cho người duyệt | Script tạo tài khoản có sẵn dữ liệu anh Nam, không bật 2FA. Mật khẩu để trong secret, **không commit** | Cả hai |
| Khai báo trên store | Google: Data safety, tờ khai app sức khoẻ, phân loại nội dung, target API level theo yêu cầu hiện hành. Apple: App Privacy, phân loại độ tuổi, mã hoá (chỉ HTTPS chuẩn) | Từng store |
| Tài nguyên store | Icon 1024px, ảnh chụp màn hình điện thoại (mỗi store theo cỡ yêu cầu), mô tả Việt + Anh, danh mục Sức khoẻ & Thể hình | Cả hai |

### 12.3 Câu chữ

Trong app, mô tả store và ảnh chụp màn hình **không dùng**: "chẩn đoán", "điều trị", "chữa", "bác sĩ AI", "đảm bảo giảm X kg",
"thay thế bác sĩ". Dùng: "gợi ý", "tham khảo", "lộ trình tập luyện", "theo dõi".

### 12.4 Lỗi hay bị từ chối và cách phòng

| Lỗi | Cách phòng |
|---|---|
| App crash hoặc đăng nhập không được lúc người duyệt mở | Tài khoản demo chạy được, kiểm trên bản build phát hành chứ không chỉ Expo Go |
| Còn nội dung mẫu, link hỏng | Kiểm tra mọi link video và trang `/privacy`, `/terms`, `/delete-account` trước khi nộp |
| Thiếu xoá tài khoản hoặc thiếu Sign in with Apple | Đã có ở §11 |
| Khai báo dữ liệu không khớp với app | Bảng Data safety / App Privacy lấy từ `docs/store/data-inventory.md`, cập nhật mỗi khi thêm trường dữ liệu |
