# Rà soát Nyxara Fit — Vận động tự do và kho món ăn

**Kết luận của mình: cả hai vấn đề đều giải quyết được ở mức đủ tốt cho beta 22/12.** Trong đó, kho món ăn đáng ưu tiên hơn vì ảnh hưởng trực tiếp đến trải nghiệm sử dụng mỗi ngày.

| Việc | Ưu tiên | Ngày công ước tính |
|---|---|---:|
| Ghi vận động tự do | P0 | 1,5–2 |
| Tăng 10 → 50 công thức | P0 | 2–3 |
| Nối nhận diện ảnh với bộ ước tính USDA có sẵn | P0 | 1,5–2 |
| Đo độ chính xác ảnh E6 | P0 | 1–2 |
| Quét mã vạch, ăn lại, yêu thích | P0/P1 | 2–3 |
| GPS chạy bộ | P1 | 2–3 |
| HealthKit + Health Connect | Sau P0 | 8–12 |

Ngày công là ước tính triển khai và kiểm tra, có tận dụng code hiện tại. Thời gian thu thập ảnh, duyệt chuyên môn và chờ cấp phép tính riêng.

---

# 1. Các hoạt động khác đo bằng cách nào?

## 1.1. Ba bậc đo vận động

| Phương án | Đo được | Độ tin cậy dự kiến | Pin, quyền | Hiển thị |
|---|---|---|---|---|
| Tự khai | Loại, phút, cường độ | Phụ thuộc người nhập | Gần như không tốn pin, không cần quyền | Phút, sau đó kcal ước tính |
| Đếm bước | Bước đi/chạy khi mang điện thoại | Khá cho số bước, thấp cho kcal | Thấp, quyền vận động | Bước, phút |
| GPS foreground | Quãng đường, tốc độ đi/chạy/đạp xe | Khá ngoài trời, kém trong nhà | Cao, quyền vị trí khi dùng | Km, tốc độ, phút, kcal ước tính |
| Web/PWA | GPS hoặc gia tốc khi trang đang mở | Trung bình đến thấp | GPS tốn pin, cần quyền | Phút, km |
| HealthKit/Health Connect | Buổi tập, bước, quãng đường, năng lượng từ thiết bị | Tùy thiết bị và nguồn | App đồng bộ ít tốn pin, quyền theo loại dữ liệu | Phút, km, kcal có ghi nguồn |

Đây là đánh giá kỹ thuật định tính, chưa phải kết quả đo trên thiết bị thật.

## 1.2. Bậc A — Tự khai và tính theo MET

**Đây là phương án mình chọn cho P0.**

Ví dụ giao diện:

> **Hôm nay bạn vận động gì?**
>
> Pickleball · 60 phút  
> Mức độ: Nhẹ / Vừa / Nặng  
> [Lưu hoạt động]

Cho phép nhập sau buổi hoặc bấm bắt đầu/dừng đồng hồ. Cường độ nên giải thích bằng khả năng nói chuyện.

| Mức | Cách hiểu |
|---|---|
| Nhẹ | Nói chuyện thoải mái |
| Vừa | Nói được nhưng khó hát, khoảng 5–6/10 |
| Nặng | Chỉ nói được vài từ rồi phải lấy hơi, từ khoảng 7–8/10 |

Nguồn [CDC – Talk Test và cường độ vận động](https://www.cdc.gov/physical-activity-basics/measuring/index.html).

### Compendium 2024 có những gì?

Mình đã kiểm tra trực tiếp bảng chính thức.

| Hoạt động | Mã | MET |
|---|---|---:|
| Đi bộ chậm, khoảng 3,2–3,9 km/h | 17152 | 2,8 |
| Đi bộ vừa, khoảng 4,5–5,5 km/h | 17190 | 3,8 |
| Đi bộ nhanh, khoảng 5,6–6,3 km/h | 17200 | 4,8 |
| Chạy khoảng 8–8,4 km/h | 12030 | 8,5 |
| Chạy khoảng 9,7–10,1 km/h | 12050 | 9,3 |
| Đạp xe giải trí dưới 16 km/h | 01010 | 4,0 |
| Đạp xe khoảng 19–22 km/h | 01030 | 8,0 |
| Nhảy hiện đại, tập luyện thông thường | 03010 | 5,0 |
| Bơi thư giãn | 18310 | 6,0 |
| Pickleball | **Không tìm thấy mã riêng** | — |

Nguồn [Đi bộ](https://pacompendium.com/walking/) · [Chạy](https://pacompendium.com/running/) · [Đạp xe](https://pacompendium.com/bicycling/) · [Nhảy](https://pacompendium.com/dancing/) · [Bơi](https://pacompendium.com/water-activities/) · [Toàn bộ bảng 2024](https://pacompendium.com/wp-content/uploads/2024/01/2024-adult-compendium_1_2024.pdf).

Compendium [cho phép sử dụng thương mại](https://pacompendium.com/).

**Riêng pickleball:** nên ghi phút, có thể hỏi đánh đơn/đôi và thời gian thực chơi. Chưa nên lấy MET tennis gán sang vì thời gian nghỉ và mức vận động khác nhau.

Một điểm quan trọng khác: [bảng người lớn 2024](https://pacompendium.com/adult-compendium/) áp dụng cho **19–59 tuổi**, trong khi Nyxara nhắm từ 18 tuổi và còn có người dùng lớn tuổi. Cần xử lý nhóm tuổi trước khi bật tính kcal đại trà.

### Tính trong `energy.py`

[energy.py](../../apps/backend/app/domain/nutrition/energy.py) đã có công thức phù hợp:

```text
Kcal vận động tăng thêm
= (MET − 1) × 3,5 × cân nặng kg ÷ 200 × phút

Tổng tiêu hao ngày
= BMR × 1,2 + tổng kcal vận động tăng thêm
```

Ví dụ người 60 kg chạy 30 phút ở mức 8,5 MET sẽ được ước tính khoảng **236 kcal tăng thêm**.

Đề xuất khi mở rộng:

- Giữ trần hiện tại 20 phút/bài và 120 phút/buổi cho tập theo lộ trình.
- Hoạt động tự do có trần riêng, đề xuất ban đầu 120 phút tính kcal/buổi. Vẫn lưu thời lượng thực và thông báo khi vượt trần.
- Không áp trần 20 phút cho một lượt chạy liên tục.
- Không cộng kcal vận động vào ngân sách ăn.
- Cập nhật đồng bộ báo cáo ngày và tuần qua cùng hàm domain.

Hiện tại, [workout.py](../../apps/backend/app/domain/training/workout.py#L196) cho kết thúc buổi 0 hiệp. `workout_energy()` đã loại buổi này khỏi phép tính, nhưng [tracking/store.py](../../apps/backend/app/infrastructure/adapters/tracking/store.py#L136) vẫn có thể tính vào ngày hoàn thành. Nên sửa cùng đợt.

### Chống khai khống

- Backend kiểm thời điểm, thời lượng và khoảng trùng giữa các buổi.
- Phân biệt nguồn tự khai, đồng hồ bấm giờ, GPS, thiết bị.
- Không thưởng lượt AI hoặc thành tích theo số kcal tự khai.
- Không cộng bước chân cả ngày vào buổi chạy đã ghi.
- Hoạt động bất thường yêu cầu xác nhận lại.

Không thể chống gian lận tuyệt đối bằng điện thoại. Mục tiêu thực tế là tránh nhập nhầm và cộng trùng.

## 1.3. Bậc B — Cảm biến trong Expo Go

Có một giới hạn rất đáng chú ý. Repo đang dùng **Expo SDK 58**.

| Khả năng | iOS Expo Go | Android Expo Go |
|---|---|---|
| `Pedometer.watchStepCount()` | Có | **Không** |
| `getStepCountAsync(start, end)` | Có, tối đa 7 ngày dữ liệu gần nhất | Không |
| Nhận cập nhật bước khi app chạy nền | Không | Không |
| GPS khi mở app | Có | Có |
| Theo dõi GPS nền ổn định | Không nên cam kết | Không nên cam kết |

Tài liệu [Expo Pedometer](https://docs.expo.dev/versions/latest/sdk/pedometer/) ghi rõ Expo Go Android thiếu quyền `ACTIVITY_RECOGNITION`, phải dùng development build.

Kể cả sau khi chuyển development build, API truy vấn bước trong khoảng thời gian của Pedometer vẫn chỉ dành cho iOS.

**GPS:** [expo-location](https://docs.expo.dev/versions/latest/sdk/location/) dùng được với `watchPositionAsync()` khi app ở foreground. Có thể tính quãng đường và tốc độ từ các điểm hợp lệ, loại điểm nhảy bất thường, đoạn mất tín hiệu và thời gian dừng.

Hạn chế lớn là người chạy thường khóa màn hình rồi bỏ điện thoại vào túi. GPS foreground dễ bỏ mất đoạn đường. Độ chính xác cao cũng [làm tăng tiêu hao pin](https://developer.android.com/develop/sensors-and-location/location/battery).

**Web/PWA:**

- [Geolocation.watchPosition](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/watchPosition) dùng được với HTTPS và quyền vị trí.
- [DeviceMotion](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent/requestPermission_static) cung cấp dữ liệu gia tốc, một số trình duyệt yêu cầu xin quyền sau thao tác bấm.
- [W3C Geolocation](https://www.w3.org/TR/geolocation/) quy định cập nhật vị trí chỉ được chuyển tới tài liệu đang hoạt động và hiển thị.

Mình không đề xuất tự viết thuật toán đếm bước bằng gia tốc cho PWA. Chi phí hiệu chỉnh theo máy, vị trí để điện thoại và cách di chuyển quá cao so với lợi ích P0.

## 1.4. Bậc C — Sau P0

Tích hợp [Apple HealthKit](https://developer.apple.com/documentation/healthkit/hkworkout) và [Android Health Connect](https://developer.android.com/health-and-fitness/health-connect/data-types).

Ưu tiên đọc buổi tập, bước, quãng đường và năng lượng vận động. Xin quyền riêng từng loại khi người dùng bật đồng bộ.

Quy tắc quan trọng:

- Một buổi chỉ có một nguồn năng lượng được tính.
- Mặc định dùng phép tính Nyxara, cho phép chọn nguồn ưu tiên theo quyết định trong `02-thi-truong.md` §9.
- Nếu dùng năng lượng vận động từ thiết bị thì không trừ thêm 1 MET.
- Không cộng tổng năng lượng gồm cả phần nghỉ của đồng hồ vào BMR.
- Kiểm tra nguồn và bản ghi nhập tay, chống đồng bộ trùng bằng định danh và thời gian.

**Chốt phần vận động:** trước 22/12 làm loại + phút, đồng hồ tùy chọn và cường độ. Chưa cần GPS, camera hay đồng hồ thông minh để mở beta.

---

# 2. Kho món ăn — Có thực sự thua đến mức AI không dùng được?

## 2.1. Hiện trạng thực tế tốt hơn con số 10 món

Mình đã đọc fixture, luồng backend, frontend và các bộ đánh giá.

| Thành phần | Hiện trạng |
|---|---|
| [dishes.json](../../data/fixtures/dishes.json) | 10 công thức Việt, có gram, khẩu phần, tùy chọn |
| [foods.json](../../data/fixtures/foods.json) | 168 thực phẩm, đủ kcal và ba macro, 168 `fdc_id` khác nhau |
| [food_portions.json](../../data/fixtures/food_portions.json) | 89 bản ghi quy đổi khẩu phần |
| USDA mở rộng | Đã có [lệnh seed](../../apps/backend/app/presentation/cli/seed_usda.py) SR Legacy và FNDDS |
| Nhận diện chữ | Đã có tách món, tìm tên, biệt danh và tìm gần nghĩa |
| Nhận diện ảnh | Chọn mã trong kho hoặc `other`, tối đa hai phương án thay thế |
| Ước tính món lạ | **Đã có** `POST /meals/estimate` |
| Ăn lại | Đã có backend, web, mobile và hàng đợi offline |
| Mã vạch | Đã có backend Open Food Facts |
| Duyệt món cộng đồng | Đã có API quản trị và điều kiện 5 hồ sơ độc lập |
| E6 | Có đặc tả, chưa thấy bộ chạy hoặc kết quả thực tế |
| E7 | Đã có chương trình đo ước tính công thức |

Chưa xác minh database đang chạy đã seed USDA đầy đủ hay chưa.

### Điểm nghẽn lớn nhất nằm ở đây

Luồng ảnh hiện tại trong [meals.py](../../apps/backend/app/application/nutrition/meals.py#L578):

```text
Ảnh
 ├─ Món thuộc kho → chọn khẩu phần → code tính → xác nhận
 └─ other → trả tên món → người dùng phải xử lý tiếp
```

Trong khi đó, [estimates.py](../../apps/backend/app/application/nutrition/estimates.py) đã có một bộ xử lý khá đầy đủ:

```text
Tên món lạ
 → AI phân tích nguyên liệu và gram
 → Tìm 5 ứng viên USDA cho từng nguyên liệu
 → AI chọn fdc_id hợp lệ
 → Code tính kcal và macro
 → Phân tích 3 lần, lấy công thức trung vị
 → Kiểm tra độ phân tán
 → Người dùng xác nhận
```

Hai luồng này chưa nối trực tiếp với nhau.

Thậm chí, một ảnh có trứng chiên và một món `other` không có ứng viên có thể khiến nút xem trước **cả bữa** bị khóa trên [web](../../apps/web/src/modules/journal/components/meal-recognition.tsx#L24) và [mobile](../../apps/mobile/src/modules/journal/components/meal-entry-sheet.tsx#L82).

Test backend đã có tình huống tương tự trong [test_food_tracking.py](../../apps/backend/tests/integration/test_food_tracking.py#L215), nhưng test chỉ gửi lại món đã nhận ra.

**Đây là việc mình sẽ sửa đầu tiên nếu được giao triển khai.**

---

## 2.2. Lấy dữ liệu ở đâu nhanh và hợp lệ?

| Nguồn | Giấy phép và giới hạn | Đề xuất |
|---|---|---|
| [USDA FoodData Central](https://fdc.nal.usda.gov/api-guide/) | Public domain, CC0 | Dùng ngay làm kho nguyên liệu chính |
| [Bảng thành phần thực phẩm Việt Nam 2017](https://www.fao.org/food-composition/tables-and-databases/detail/%28viet-nam--2017%29-vietnamese-food-composition-table/en) | FAO ghi nhận bản sách in, chưa tìm thấy giấy phép mở cho tái sử dụng thương mại | Xin phép Viện Dinh dưỡng hoặc đơn vị giữ quyền |
| [ASEAN Food Composition Database](https://inmu.mahidol.ac.th/aseanfoods/doc/OnlineASEAN_FCD_V1_2014.pdf#page=3) | Giữ bản quyền, sử dụng thương mại có thể mất phí | Xin phép INMU trước khi nhập |
| [FAO/INFOODS](https://www.fao.org/infoods/infoods/tables-and-databases/en) | Danh mục nhiều nguồn, quyền sử dụng tùy từng bộ | Rà từng bộ riêng |
| [Open Food Facts](https://support.openfoodfacts.org/help/en-gb/12-api-data-reuse/94-are-there-conditions-to-use-the-api) | ODbL, ghi nguồn và chia sẻ tương tự | Tra từng mã vạch, tách khỏi kho công thức độc quyền |
| Chuỗi F&B, ví dụ [McDonald's](https://www.mcdonalds.com/us/en-us/about-our-food/nutrition-calculator.html) | Công bố số liệu không đồng nghĩa cấp quyền nhập kho thương mại | Dùng đúng thị trường, khẩu phần, phiên bản và quyền được cấp |
| Công thức Nyxara tự biên tập | Chủ động được nội dung và nguồn nguyên liệu | Ưu tiên cao nhất cho món Việt |

[docs/licenses.md](../../docs/licenses.md) hiện đi đúng hướng với USDA và Open Food Facts.

Không nên tải hàng loạt Open Food Facts rồi trộn thẳng vào kho riêng. Cũng chưa có cơ sở coi bảng thành phần Việt Nam là dữ liệu mở chỉ vì tìm được PDF trên internet.

---

## 2.3. Pipeline tăng kho nhanh

### Luồng biên tập

```text
Danh sách món ưu tiên
       ↓
LLM soạn công thức nháp
       ↓
Đối chiếu nguyên liệu USDA
       ↓
Người duyệt gram, trạng thái chế biến, khẩu phần
       ↓
Code tính kcal và macro
       ↓
Kiểm tra tự động
       ↓
Phát hành vào kho chuẩn
```

LLM chỉ được đề xuất tên, biệt danh, nguyên liệu, gram, cách chế biến và tùy chọn. Mọi số dinh dưỡng vẫn xuất phát từ [recipe_label()](../../apps/backend/app/domain/nutrition/dishes.py).

**Ai duyệt?**

- Chủ sản phẩm hoặc người biên tập am hiểu món Việt duyệt tên, khẩu phần và tính thực tế.
- Cử nhân dinh dưỡng hoặc chuyên gia dinh dưỡng kiểm tra định lượng, nguyên liệu thay thế và các món có độ biến thiên lớn.
- Code kiểm mã nguyên liệu, trùng ID, tổng gram, nguồn và phép tính.

Nên mua và cân một số món bán chạy thực tế tại vài quán để hiệu chỉnh. Đặc biệt là cơm phần, bún, nước dùng, dầu chiên, trà sữa.

### 40 món bổ sung đầu tiên

| Nhóm | Số món thêm | Ví dụ |
|---|---:|---|
| Cơm văn phòng, cơm sinh viên | 10 | Cơm gà xối mỡ, cơm rang, cơm thịt kho, cơm gà luộc |
| Bún, phở, mì | 8 | Phở gà, bún chả, bún riêu, mì Quảng |
| Ăn sáng | 6 | Bánh mì trứng, bánh cuốn, xôi mặn |
| Đồ uống | 6 | Cà phê sữa đá, bạc xỉu, trà sữa, matcha latte |
| Ăn vặt | 5 | Bánh tráng trộn, khoai tây chiên, gà rán |
| Gym, meal prep | 5 | Cơm gạo lứt ức gà, yến mạch, salad gà |
| **Tổng** | **40** | |

Danh sách này là giả thuyết ban đầu. Sau beta, thứ tự bổ sung phải dựa vào nhu cầu thực tế.

## 2.4. Nhận diện ảnh hai tầng

Đề xuất luồng mới:

```text
Chụp ảnh
   ↓
AI nhận diện từng món
   ├─ Có trong kho → dùng công thức chuẩn
   └─ other
       ├─ Người dùng xác nhận/sửa tên
       ├─ Tra kho thực phẩm và bộ nhớ đệm
       ├─ Phân tích nguyên liệu bằng DishEstimator
       └─ Không đủ dữ liệu → nhập nhãn hoặc bỏ riêng món đó
   ↓
Sửa khẩu phần, nguyên liệu, tùy chọn
   ↓
Backend tính lại → xem trước → xác nhận
```

Ví dụ ảnh có cơm trắng, cá kho và rau luộc. Dù chưa có công thức hoàn chỉnh cho suất cơm đó, người dùng vẫn có thể xác nhận từng thành phần.

**Điểm cần phân biệt:** bộ ước tính hiện tại suy ra công thức từ tên món. Nó chưa thực sự nhìn ảnh để xác định từng nguyên liệu. Sau P0 mới nên nâng lên nhận diện thành phần trực tiếp từ ảnh và cho sửa từng thành phần.

Chi phí cũng đáng lưu ý. Theo code hiện tại, một món lạ chưa có cache cần ít nhất **6 lượt gọi LLM** nếu thành công ngay, chưa kể embedding và nhận diện ảnh. Timeout toàn bộ phân tích là 90 giây.

Vì vậy nên cho người dùng chủ động chọn **«Ước tính món này»**, giữ các món đã nhận ra và tránh tự động chạy phân tích cho mọi `other`.

---

## 2.5. Những tính năng giúp thu hẹp khoảng cách nhanh nhất

| Tính năng | Công sức thêm | Giá trị |
|---|---:|---|
| Đưa «Ăn lại» lên màn ghi bữa | 0,5 ngày | Rất cao, đã có API |
| Món thường ăn, yêu thích | 1–1,5 ngày | Rất cao |
| Nhập nhanh nhãn theo 100 g, 100 ml, khẩu phần | 0,5–1 ngày | Cao, backend đã hỗ trợ |
| Quét mã vạch mobile | 1–2 ngày | Cao với đồ đóng gói |
| Công thức cá nhân từ nguyên liệu | 2–3 ngày | Cao với người tập gym |
| OCR nhãn dinh dưỡng | 2–3 ngày | Làm sau khi đo nhu cầu |

Repo đã cài `expo-camera`, [hỗ trợ quét EAN-13, EAN-8 và UPC trong Expo Go](https://docs.expo.dev/versions/latest/sdk/camera/). Đây là cơ hội triển khai nhanh.

### Biến `other` thành danh sách món cần bổ sung

Hiện tại hệ thống đã có hàng chờ duyệt món ước tính, nhưng chưa có thống kê đầy đủ mọi món ảnh không khớp.

Nên bổ sung thống kê tổng hợp:

- Tên món đã được người dùng xác nhận, chuẩn hóa biệt danh.
- Số hồ sơ độc lập yêu cầu.
- Số lần phải nhập tay hoặc bỏ cuộc.
- Tần suất trong 7 và 30 ngày.

Mỗi tuần lấy 10–20 món thiếu nhiều nhất để biên tập. Giữ quy tắc ít nhất 5 hồ sơ độc lập trước khi duyệt món cộng đồng.

Không lưu ảnh, nội dung nhật ký thô hoặc tên người ăn vào danh sách biên tập.

---

# 3. Bao nhiêu món là đủ?

**Mình điều chỉnh nhận định trong `02-thi-truong.md`: 200 món là mục tiêu hợp lý để kiểm chứng, chưa đủ bằng chứng để kết luận 200 món là đủ.**

Một người có thể ăn lặp lại nhiều, nhưng 100 người khác nhau sẽ tạo ra nhu cầu đa dạng theo vùng miền, trường học, văn phòng và thói quen gọi đồ ăn.

| Quy mô | Mục đích | Thời gian dự kiến |
|---|---|---|
| 10 món | Kiểm chứng cơ chế và cách trình bày | Đã có |
| 50 món | Beta kín | 2–3 ngày công biên tập |
| 100 món | Phủ thêm nhu cầu thực tế | Thêm 3–5 ngày công |
| 200 món | Kiểm chứng độ phủ đô thị | Thêm 6–10 ngày công |
| 500+ món | Chỉ mở rộng khi dữ liệu chứng minh cần | Sau beta |

Ước tính dựa trên công thức nháp do AI hỗ trợ, người duyệt trung bình 15–30 phút/món, chưa bao gồm cân đo thực địa diện rộng.

Đề xuất đạt 50 món trước 22/12, 100 món cuối tháng 12 và 200 món trong nửa đầu tháng 1 nếu có người duyệt đều.

### Tiêu chí đủ dùng

| Chỉ số | Mục tiêu thử nghiệm đề xuất |
|---|---:|
| Lượt ghi món khớp trực tiếp kho chuẩn | ≥80% |
| Lượt ghi thành công qua tất cả các nguồn | ≥95% |
| Thời gian ghi món quen | ≤10 giây |
| Thời gian ghi bữa mới | ≤30 giây |
| Lượt phải nhập kcal thủ công | ≤10% |
| Bữa đầu tiên sau đăng ký | ≤60 giây |

Đây là KPI đề xuất, chưa phải số liệu Nyxara đạt được.

Nếu 150 món đạt các ngưỡng này, ưu tiên cải thiện trải nghiệm. Nếu 200 món mới phủ 60% lượt ghi thì tiếp tục mở rộng.

---

# 4. Đo AI chính xác đến đâu?

## E6 — Nhận diện ảnh

Theo [đặc tả P0 §8](../../docs/product/01-p0-mvp.md#8-bộ-đo-eval), cần 50–100 ảnh thật và so sánh hai nhà cung cấp VLM.

Mình đề xuất dùng 100 ảnh có đáp án độc lập:

| Nhóm ảnh | Số ảnh |
|---|---:|
| Món đơn trong kho | 40 |
| Bữa nhiều món | 25 |
| Món ngoài kho | 20 |
| Ảnh khó, thiếu sáng, bị che | 15 |

Đo riêng từng tiêu chí:

- Top-1 đúng tên món.
- Top-3 đúng ≥90% trên món có trong kho, theo đặc tả.
- Tỷ lệ nhận đúng `other`, tránh ép món lạ thành món quen.
- Độ chính xác cỡ khẩu phần.
- Sai số kcal trung vị trên các bữa đã cân, có công thức đối chứng.
- Tỷ lệ bỏ cuộc, thời gian p50/p95, chi phí mỗi ảnh.

Cần báo cáo riêng trường hợp món ngoài kho và bữa hỗn hợp. Nếu chỉ chụp 10 món quen thuộc, kết quả rất dễ đẹp giả.

## E7 — Ước tính công thức

Đã có [eval_dish_estimates.py](../../apps/backend/app/presentation/cli/eval_dish_estimates.py), ngưỡng sai số trung vị ≤20%.

Có hai điểm cần cải thiện:

1. Hiện chỉ có 10 công thức tham chiếu.
2. Hàm tính sai số chỉ xét kết quả hợp lệ. Nếu 10 món mà chỉ 2 món trả được kết quả chính xác, bài đo vẫn có thể qua ngưỡng sai số.

Nên yêu cầu thêm tỷ lệ trả được kết quả hợp lệ, đề xuất ≥90%, và đối chiếu với các khẩu phần thực tế độc lập.

---

# 5. Kế hoạch trước 22/12

Giả định có một người phát triển, một người biên tập/duyệt món và chủ sản phẩm hỗ trợ thu thập ảnh song song.

| Thời gian | Phát triển | Dữ liệu |
|---|---|---|
| 13–14/12 | Sửa luồng `other`, nối `/meals/estimate` | Duyệt 10 món mẫu, lập danh sách 40 món |
| 15–16/12 | Ghi vận động tự do, xử lý buổi 0 hiệp | Tăng lên 30–40 món |
| 17–18/12 | Ăn lại nhanh, nhập nhãn, hoàn thiện E6 | Đủ 50 món và 50–100 ảnh |
| 19–20/12 | Chạy E6/E7, kiểm tra chi phí, sửa lỗi | Hiệu chỉnh khẩu phần sai nhiều |
| 21/12 | Kiểm tra web, Expo Go iOS/Android | Chốt kho beta |
| 22/12 | Beta kín | Bắt đầu đo món thiếu |

Nếu thiếu thời gian, dời mã vạch, yêu thích và GPS sang sau beta. Không cắt bước xác nhận bữa hoặc kiểm tra nguồn dữ liệu.

---

# 6. Những chỗ mình nghĩ phương án này có thể SAI

| Giả định | Rủi ro |
|---|---|
| 200 món là đủ | Ăn uống đô thị có thể phân tán hơn dự kiến |
| USDA đủ cho món Việt | Chả lụa, nước dùng, thịt chế biến và dầu mỡ có thể khác đáng kể |
| AI nhận đúng tên là tính đúng calo | Một tô cùng tên có thể khác nhiều về lượng thịt, dầu và nước |
| Ba lần AI đồng ý là chính xác | Cả ba lần có thể cùng sai. Độ phân tán không phải sai số thực |
| Thêm 200 món vào enum sẽ tăng độ chính xác | Danh sách dài có thể tăng độ trễ và nhầm món gần nhau |
| MET phản ánh đúng từng cá nhân | [Chính Compendium cảnh báo](https://pacompendium.com/corrected-mets/) về giới hạn này |
| Người dùng chấp nhận tự khai vận động | Người chạy thường xuyên có thể coi GPS và đồng hồ là yêu cầu bắt buộc |
| Dùng Open Food Facts là phủ được hàng đóng gói Việt Nam | Chưa đo tỷ lệ tìm thấy và chất lượng nhãn nội địa |

**Sai lầm lớn nhất có thể mắc là dành toàn bộ thời gian trước beta để tăng số lượng món, trong khi người dùng vẫn mất một phút để ghi lại bữa sáng giống hôm qua.**

Mình sẽ ưu tiên theo thứ tự **ghi được món lạ → ghi lại món quen thật nhanh → 50 món chuẩn → đo độ chính xác → mở rộng lên 200 món theo nhu cầu thực**.

---

**Phạm vi rà soát:** chỉ đọc trên nhánh `main`, không sửa file, không commit, không đọc `data/private/`. Đã đối chiếu code và nguồn chính thức. Chưa chạy E6/E7, kiểm tra database USDA hay thử cảm biến trên thiết bị thật. Mọi ngưỡng sản phẩm và ngày công phía trên là đề xuất để kiểm chứng.