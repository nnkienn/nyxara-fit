# Nyxara Fit — Phân tích cạnh tranh theo hướng mới

**Thị trường mục tiêu là người trẻ Việt Nam 18–35 tuổi muốn giảm mỡ, tăng cơ, kiểm soát calo và tập luyện đều đặn.**

Sau khi tra cứu lại, mình đánh giá **Wao, the Meal và Macro Mate là ba đối thủ trực tiếp đáng chú ý nhất tại Việt Nam**. Kolia được loại khỏi nhóm cạnh tranh chính.

Cơ hội của Nyxara nằm ở việc kết hợp trải nghiệm dinh dưỡng của Wao với khả năng hướng dẫn tập luyện của Fitbod trong một ứng dụng tiếng Việt.

## 1. So sánh đối thủ

Giá tham khảo từ App Store Việt Nam và website chính thức ngày **12/12/2026**. Các nền tảng có thể áp dụng nhiều mức giá khác nhau.

| Đối thủ | Điểm mạnh | Giá VN | Nyxara có lợi thế | Nyxara còn thiếu |
|---|---|---:|---|---|
| [Cal AI](https://apps.apple.com/vn/app/cal-ai-calorie-tracker/id6480417616) | Chụp món cực nhanh, dễ lan truyền | 249–999k/gói, chưa rõ kỳ hạn | Tiếng Việt, lộ trình tập | Tốc độ, trải nghiệm camera |
| [MyFitnessPal](https://apps.apple.com/vn/app/myfitnesspal-calorie-counter/id341232718) | 20,5 triệu thực phẩm, tích hợp thiết bị | 219k/tháng | Món Việt, AI hướng dẫn tập | Kho dữ liệu, mã vạch, đồng hồ |
| [Fitbod](https://apps.apple.com/vn/app/fitbod-workout-gym-planner/id1041517543) | AI lên bài, phục hồi cơ, tăng tải | 299–399k/tháng | Nhật ký ăn tích hợp, tiếng Việt | Độ sâu thuật toán tập |
| [Hevy](https://apps.apple.com/vn/app/hevy-gym-tracker-workout-log/id1458862350) | Ghi gym, bài tự tạo, biểu đồ, đồng hồ | 69k/tháng | Dinh dưỡng và coach tiếng Việt | Tập tự do, PR, superset |
| [Nike Training Club](https://apps.apple.com/vn/app/nike-training-club/id301521403) | Huấn luyện viên thật, nội dung chuyên nghiệp | Miễn phí | Calo và tăng tải cá nhân | Video, thương hiệu |
| [Home Workout](https://apps.apple.com/vn/app/home-workout-no-equipments/id1313192037) | Tập tại nhà, tiếng Việt, dễ bắt đầu | Từ 399k/năm | Dinh dưỡng và AI coach | Hướng dẫn trực quan, onboarding |
| [the Meal](https://apps.apple.com/vn/app/the-meal-calo-dinh-d%C6%B0%E1%BB%A1ng/id6747251065) | Hơn 5.000 món Việt và quốc tế, hơn 20 loại vận động | 79–149k/tháng | Tăng tải và đổi bài theo phản hồi | Kho món, thiết bị, vận động tự do |
| [Macro Mate](https://apps.apple.com/vn/app/macro-mate-%C4%83n-%C4%91%C3%BAng-%C4%91%E1%BA%BFm-calo/id6834735975) | Hiểu món Việt, AI khẩu phần, kết nối PT | Có gói 99k/tháng | Lộ trình tập tự động, offline | Món Việt, tốc độ ghi bữa |
| [Calories: Eat Clean](https://apps.apple.com/vn/app/calories-eat-clean-diet-track/id1533430697) | Nhật ký, macro, Apple Health | 69k/tháng, 149k/năm | AI coach, tăng tải | Giá, Apple Health |
| [Wao](https://www.wao.vn/) | Kho thực phẩm lớn, AI ảnh/giọng nói, sửa nguyên liệu | 79k/tháng, 599k/năm | Lộ trình tập và hướng dẫn từng bài | Kho món, barcode, Apple Health |

### Wao là đối thủ cần nghiên cứu kỹ nhất

[Wao công bố trên App Store](https://apps.apple.com/vn/app/wao-calorie-counter-tracker/id6737834587) đã có:

- Hơn hai triệu bản ghi món ăn và thực phẩm theo công bố của hãng.
- AI tra dữ liệu dinh dưỡng thay vì tự đoán calo.
- Chụp ảnh, nhập giọng nói, chỉnh từng nguyên liệu.
- Quét mã vạch miễn phí ba lần/ngày.
- Đồng bộ Apple Health.
- Báo cáo dinh dưỡng tuần.

**Điều này làm thay đổi đánh giá trước của mình.** Món Việt và nguyên tắc AI không tự tính calo đều đã có đối thủ triển khai. Nyxara phải chứng minh giá trị ở khả năng kết nối ăn uống với tập luyện.

---

## 2. Nyxara hơn gì, thiếu gì?

### Lợi thế đã có trong code

| Lợi thế | Giá trị cho người trẻ | Bằng chứng |
|---|---|---|
| AI coach gọi công cụ và tra hướng dẫn có nguồn | Hỏi bài tập, ghi bữa, xem tiến độ ngay trong chat | [coach.py](../../apps/backend/app/application/coach.py) |
| Số dinh dưỡng do code tính | Có cơ sở kiểm tra lại khẩu phần và kết quả | [dishes.py](../../apps/backend/app/domain/nutrition/dishes.py), [targets.py](../../apps/backend/app/domain/nutrition/targets.py) |
| Ghi món Việt bằng chữ, ảnh, giọng nói qua bàn phím | Xem trước và chỉnh khẩu phần trước khi lưu | [meals.py](../../apps/backend/app/application/nutrition/meals.py) |
| Lộ trình, tăng tải, đổi bài khi đau | Người mới tập có hướng dẫn và biết khi nào cần thay đổi | [progression.py](../../apps/backend/app/domain/training/progression.py), [exercise_swaps.py](../../apps/backend/app/application/training/exercise_swaps.py) |
| Tự điều chỉnh mục tiêu calo | Phản hồi theo xu hướng cân thực tế | [calories.py](../../apps/backend/app/domain/nutrition/calories.py) |
| Cây thói quen | Tạo động lực, nghỉ một ngày vẫn giữ tiến độ | [habit_tree.py](../../apps/backend/app/domain/habit_tree.py) |
| Web và app, ghi bữa offline | Dùng tại văn phòng, phòng gym hoặc nơi mạng yếu | [offline-store.ts](../../apps/mobile/src/modules/journal/services/offline-store.ts), [nutrition-sync.ts](../../apps/mobile/src/modules/journal/services/nutrition-sync.ts) |

Chưa có bằng chứng đo thực tế cho thấy AI Nyxara chính xác hơn đối thủ. Riêng kiểm tra câu trả lời AI vẫn cho phép một số số nguyên nhỏ ngoài nguồn tại [coach.py](../../apps/backend/app/application/coach.py#L235), nên tránh quảng cáo tuyệt đối rằng AI không bao giờ bịa số.

### Những thứ còn thiếu, xếp theo ảnh hưởng tới quyết định chọn app

| Hạng | Thiếu sót | Ảnh hưởng |
|---:|---|---|
| 1 | Kho món Việt còn nhỏ, chưa chứng minh độ chính xác nhận diện ảnh | 🔴 Rất cao |
| 2 | Onboarding dài, phải qua nhiều bước trước khi thấy giá trị | 🔴 Rất cao |
| 3 | Ghi vận động tự do, tập ngoài lịch, tự tạo buổi tập | 🔴 Rất cao |
| 4 | Video hướng dẫn bài tập đã duyệt | 🔴 Rất cao |
| 5 | Apple Health, Health Connect, bước chân, đồng hồ | 🟠 Cao |
| 6 | Thẻ thành tích, tổng kết tuần có thể chia sẻ | 🟠 Cao |
| 7 | Camera quét mã vạch, món yêu thích, tạo công thức riêng | 🟠 Cao |
| 8 | PR cá nhân, superset, biểu đồ tăng tạ chuyên sâu | 🟡 Trung bình |
| 9 | Theo dõi calo và vận động giữa người thân | 🟡 Thấp |

Đếm trực tiếp dữ liệu trong repo ngày 12/12/2026, Nyxara có [10 công thức](../../data/fixtures/dishes.json), [168 bản ghi thực phẩm](../../data/fixtures/foods.json), [60 bài tập và 0 video được đánh dấu đã duyệt](../../data/fixtures/exercises.json).

Một điểm cần lưu ý khi đổi hướng sản phẩm là [báo cáo gia đình hiện loại dữ liệu dinh dưỡng](../../apps/backend/app/application/tracking/logs.py#L239), nên tính năng xem calo của nhau vẫn cần phát triển.

---

## 3. Định vị và chiến lược thu hút người trẻ

### Định vị một câu

> **Nyxara Fit — Ăn món Việt, tập theo cách của bạn, có AI đồng hành mỗi ngày.**

### Phân khúc ưu tiên

| Nhóm | Ưu tiên | Lý do |
|---|---|---|
| Dân văn phòng 22–32 tuổi mới tập | **1** | Có thu nhập, thiếu thời gian, cần cả calo và hướng dẫn tập |
| Sinh viên 18–24 tuổi | **2** | Dễ lan truyền, nhạy cảm về giá |
| Người tập gym 6–24 tháng | **3** | Quan tâm tăng cơ, protein, tăng tải |
| Người tập gym chuyên sâu | 4 | Yêu cầu cao, Hevy và Fitbod đang mạnh |

Mình sẽ lấy **dân văn phòng mới tập làm khách hàng trả tiền**, sinh viên làm nhóm lan truyền.

### Kênh marketing

| Kênh | Nội dung |
|---|---|
| TikTok, Reels | Quay màn hình chụp tô phở, ghi calo, xem tối nay tập gì |
| Threads | Nhật ký 30 ngày tập lại, chia sẻ quá trình xây app, tình huống ăn ngoài |
| KOC gym, PT | Dùng thử 14–30 ngày, đối chiếu nhật ký thực tế |
| Cộng đồng sinh viên | Thử thách tập đều 21 ngày, mã sinh viên |
| Facebook Groups | Nhóm giảm mỡ, gym, meal prep, dân văn phòng |
| Shopee và thương hiệu đồ tập | Mã dùng thử đi kèm bình nước, dây kháng lực, cân thực phẩm |

**Ba mẫu nội dung nên thử:**

- “Sáng bánh mì, trưa cơm tấm, tối đi gym. Một app theo dõi cả ngày.”
- “Mới đi gym mà không biết tập gì? Để AI xếp buổi đầu tiên.”
- “Tôi thử ghi lại mọi bữa ăn ngoài trong 30 ngày bằng một app Việt.”

### Vòng lặp lan truyền không cần mạng xã hội trong app

```text
Ghi bữa và tập luyện
        ↓
Cây lớn lên, tổng kết tuần
        ↓
Tạo thẻ thành tích đẹp
        ↓
Chia sẻ Story / Threads / Zalo
        ↓
Bạn bè mở link và dùng thử
        ↓
Hai người nhận thêm lượt AI
```

Thẻ chia sẻ mặc định chỉ hiện số buổi tập, số ngày duy trì và hình cây. Cân nặng, calo và thông tin cá nhân chỉ xuất hiện khi người dùng chủ động chọn.

Mời ba mẹ hoặc bạn bè theo dõi tiến độ là tính năng phụ, có thể triển khai sau.

### Giá đề xuất

| Gói | Giá | Quyền lợi |
|---|---:|---|
| Free | 0đ | Ghi tay, tập luyện cơ bản, cây thói quen, lượt AI giới hạn |
| Student | 19.000đ/tháng | AI và ảnh với hạn mức phù hợp |
| **Pro** | **39.000đ/tháng hoặc 299.000đ/năm** | AI nâng cao, nhiều lượt ảnh, báo cáo chuyên sâu, cá nhân hóa |
| Pro dùng thử | 7 ngày | Trải nghiệm đầy đủ |

Ban đầu chỉ cần Free và Pro. Gói sinh viên có thể thử bằng mã ưu đãi để tránh xây thêm hệ thống xác minh.

Giá này cần kiểm chứng bằng chi phí API ảnh và tỷ lệ chuyển đổi thực tế.

### Thời điểm ra mắt

| Thời gian | Chiến dịch |
|---|---|
| 22–31/12/2026 | Beta, tuyển 50–100 người trẻ |
| 01–20/01/2027 | **“Năm mới, bắt đầu tập thật”** |
| Cuối tháng 1 | “Ăn Tết vẫn theo dõi được” |
| 12/02–15/03/2027 | **“Sau Tết, trở lại guồng tập”** |

Mình sẽ dành ngân sách marketing lớn hơn cho đợt sau Tết, khi đã có dữ liệu sử dụng và phản hồi từ tháng 1.

---

## 4. Có nên bỏ sàng lọc sức khỏe?

**Đồng ý rút gọn mạnh. Không đồng ý bỏ hoàn toàn.**

Hiện [ScreeningAnswers](../../apps/backend/app/domain/health/profile.py#L45) có chín câu hỏi, giao diện [Expo](../../apps/mobile/src/modules/health/components/coach-setup.tsx#L267) và [web](../../apps/web/src/modules/health/components/health-forms.tsx#L255) hỏi tuần tự từng câu. Đây là điểm gây ma sát rõ ràng với người chỉ muốn ghi calo.

Mình đề xuất tách theo nhu cầu.

| Người dùng muốn làm gì? | Cách xử lý đề xuất |
|---|---|
| Ghi bữa, xem calo | Không bắt qua sàng lọc vận động |
| Ghi đi bộ, vận động đã hoàn thành | Cho ghi nhanh |
| Nhận lộ trình tập cá nhân | Sàng lọc ngắn theo ngữ cảnh, hỏi sâu khi cần |
| Báo đau khi đang tập | Giữ nút báo đau và giới hạn đổi bài |
| Nhập tín hiệu khẩn cấp | Giữ chặn trước AI, dừng gợi ý và hướng dẫn gọi 115 |

[Khuyến nghị ACSM](https://pubmed.ncbi.nlm.nih.gov/26473759/) cũng hướng tới giảm rào cản sàng lọc, tập trung vào mức vận động hiện tại, triệu chứng hoặc tình trạng đã biết và cường độ dự kiến. [CDC Hà Nội](https://hanoicdc.gov.vn/3132n/chu-dong-kiem-soat-huyet-ap-de-bao-ve-suc-khoe-cua-chinh-minh.html) hướng dẫn gọi 115 khi có dấu hiệu cấp cứu tương ứng.

**Giữ thêm các giới hạn calo tối thiểu, mục tiêu giảm cân và tăng tải hiện có.** Người trẻ vẫn có thể gặp rủi ro ăn quá ít hoặc tập quá sức.

Đây là thay đổi đặc tả cần chốt trước khi sửa logic sàng lọc. Không tự chuyển câu chưa trả lời thành “Không”.

---

## 5. Pháp lý và chính sách store

**Đổi định vị marketing không làm mất nghĩa vụ bảo vệ dữ liệu.**

| Dữ liệu | Đánh giá |
|---|---|
| Calo của một tô phở trong kho chung | Dữ liệu thực phẩm |
| Nhật ký ăn gắn với tài khoản | Dữ liệu cá nhân, có thể phản ánh tình trạng sức khỏe |
| Cân nặng, BMI, xu hướng cân | Nên xử lý như dữ liệu nhạy cảm trong bối cảnh ứng dụng |
| Lịch sử vận động, bước chân, nhịp tim | Thuộc phạm vi Health & Fitness của nền tảng |
| Chấn thương, triệu chứng, câu trả lời sàng lọc | Thông tin sức khỏe nhạy cảm |

[Điều 4 Nghị định 356/2025/NĐ-CP](https://congbaocdn.chinhphu.vn/180507251028987904/2026/1/17/356signed-1768638052103952849513.pdf#page=3) liệt kê tình trạng sức khỏe là dữ liệu cá nhân nhạy cảm. Văn bản không liệt kê riêng từng trường calo, cân nặng hay số bước. Cần xem xét mục đích và khả năng phản ánh sức khỏe của dữ liệu kết hợp.

### Tối thiểu phải giữ

1. Đồng ý xử lý dữ liệu cá nhân rõ ràng, có thể thu hồi. Đồng ý riêng khi gửi dữ liệu sang AI bên thứ ba.
2. Không dùng nhật ký, cân nặng, vận động để nhắm quảng cáo.
3. Chính sách riêng tư, khai báo dữ liệu, xóa tài khoản và dữ liệu.
4. Chia sẻ cho bạn bè, người thân theo lựa chọn của chính chủ.
5. Rà soát nghĩa vụ đánh giá tác động xử lý và chuyển dữ liệu xuyên biên giới. Doanh nghiệp nhỏ trực tiếp xử lý dữ liệu nhạy cảm có thể không được hưởng ngoại lệ dành cho startup. [Nghị định 356](https://congbaocdn.chinhphu.vn/180507251028987904/2026/1/17/356signed-1768638052103952849513.pdf#page=36)

Google Play nêu rõ hai nhóm **Activity and Fitness** và **Nutrition and Weight Management** trong [Health Apps Declaration](https://support.google.com/googleplay/android-developer/answer/14738291). [Apple](https://developer.apple.com/app-store/app-privacy-details/) cũng phân loại Health & Fitness riêng. [Health Connect](https://developer.android.com/health-and-fitness/health-connect/data-types) quản lý quyền truy cập theo từng loại dữ liệu.

Nyxara vẫn có thể định vị hoàn toàn là app fitness. Cần khai báo đúng chức năng và giữ nội dung cảnh báo theo [chính sách Google Play](https://support.google.com/googleplay/android-developer/answer/16679511?rd=2) khi áp dụng.

---

## 6. KPI và năm việc nên làm trước

### KPI đề xuất

Đồng ý với Claude về D30 ≥10%. [UXCam 2026](https://uxcam.com/blog/mobile-app-retention-benchmarks/) ghi nhận trung vị ngành fitness ở D7 là 10%, D30 là 5%. Nhóm tốt đạt D30 khoảng 8–12%.

| Chỉ số | Mục tiêu ban đầu |
|---|---:|
| Hoàn thành onboarding | ≥75% |
| Ghi được bữa đầu hoặc tập thực sự trong ngày đầu | ≥60% |
| Thời gian tới lần ghi bữa đầu | ≤60 giây |
| D1 | ≥35% |
| D7 | ≥18% |
| **D30** | **≥10%** |
| Người dùng hoạt động chia sẻ thành tích tuần | ≥10% |
| Chuyển đổi trả phí | 3–5% |

Nên theo dõi thêm tỷ lệ người dùng **vừa ghi bữa vừa tập trong cùng tuần**. Đây là chỉ số kiểm chứng trực tiếp lợi thế kết hợp hai tính năng của Nyxara.

### Năm việc ưu tiên

| Thứ tự | Việc | Mục tiêu |
|---:|---|---|
| **1** | Rút onboarding, cho chọn ghi calo hoặc bắt đầu tập | Thấy giá trị trong phút đầu |
| **2** | Kho món 10 → 50 → 200, đo chất lượng ảnh và tốc độ ghi bữa | Cạnh tranh Wao, the Meal |
| **3** | Ghi vận động tự do, sửa lỗi buổi 0 hiệp vẫn tính hoàn thành | Nhật ký phản ánh đúng thực tế |
| **4** | Hoàn thiện hướng dẫn trực quan, video và trải nghiệm tập | Giữ chân người mới tập |
| **5** | Thẻ tổng kết tuần, giới thiệu bạn, thử Free/Pro | Kiểm chứng tăng trưởng và doanh thu |

An toàn và quyền riêng tư là điều kiện xuyên suốt trước khi thử với dữ liệu thật. HealthKit và Health Connect là ưu tiên tiếp theo sau P0.

---

**Chốt quan điểm của mình:** Nyxara nên trở thành ứng dụng mà người trẻ mở lúc ăn trưa để ghi calo, mở lúc tan làm để biết hôm nay tập gì, rồi mở cuối tuần để xem mình tiến bộ thế nào. Đó là ba thời điểm sử dụng đáng đầu tư nhất.

Chưa cần phát triển mạng xã hội, quản lý bệnh, hệ sinh thái thiết bị riêng hoặc mở rộng tính năng gia đình.

*Đã kiểm tra lại code và nguồn công khai, chỉ đọc, không sửa file hay commit. Giá đề xuất, KPI và lợi thế trải nghiệm vẫn cần thử nghiệm với người dùng thật. Phần pháp lý là đánh giá sơ bộ, chưa phải kết luận tuân thủ.*
tokens used
173,957
# Nyxara Fit — Phân tích cạnh tranh theo hướng mới

**Thị trường mục tiêu là người trẻ Việt Nam 18–35 tuổi muốn giảm mỡ, tăng cơ, kiểm soát calo và tập luyện đều đặn.**

Sau khi tra cứu lại, mình đánh giá **Wao, the Meal và Macro Mate là ba đối thủ trực tiếp đáng chú ý nhất tại Việt Nam**. Kolia được loại khỏi nhóm cạnh tranh chính.

Cơ hội của Nyxara nằm ở việc kết hợp trải nghiệm dinh dưỡng của Wao với khả năng hướng dẫn tập luyện của Fitbod trong một ứng dụng tiếng Việt.

## 1. So sánh đối thủ

Giá tham khảo từ App Store Việt Nam và website chính thức ngày **12/12/2026**. Các nền tảng có thể áp dụng nhiều mức giá khác nhau.

| Đối thủ | Điểm mạnh | Giá VN | Nyxara có lợi thế | Nyxara còn thiếu |
|---|---|---:|---|---|
| [Cal AI](https://apps.apple.com/vn/app/cal-ai-calorie-tracker/id6480417616) | Chụp món cực nhanh, dễ lan truyền | 249–999k/gói, chưa rõ kỳ hạn | Tiếng Việt, lộ trình tập | Tốc độ, trải nghiệm camera |
| [MyFitnessPal](https://apps.apple.com/vn/app/myfitnesspal-calorie-counter/id341232718) | 20,5 triệu thực phẩm, tích hợp thiết bị | 219k/tháng | Món Việt, AI hướng dẫn tập | Kho dữ liệu, mã vạch, đồng hồ |
| [Fitbod](https://apps.apple.com/vn/app/fitbod-workout-gym-planner/id1041517543) | AI lên bài, phục hồi cơ, tăng tải | 299–399k/tháng | Nhật ký ăn tích hợp, tiếng Việt | Độ sâu thuật toán tập |
| [Hevy](https://apps.apple.com/vn/app/hevy-gym-tracker-workout-log/id1458862350) | Ghi gym, bài tự tạo, biểu đồ, đồng hồ | 69k/tháng | Dinh dưỡng và coach tiếng Việt | Tập tự do, PR, superset |
| [Nike Training Club](https://apps.apple.com/vn/app/nike-training-club/id301521403) | Huấn luyện viên thật, nội dung chuyên nghiệp | Miễn phí | Calo và tăng tải cá nhân | Video, thương hiệu |
| [Home Workout](https://apps.apple.com/vn/app/home-workout-no-equipments/id1313192037) | Tập tại nhà, tiếng Việt, dễ bắt đầu | Từ 399k/năm | Dinh dưỡng và AI coach | Hướng dẫn trực quan, onboarding |
| [the Meal](https://apps.apple.com/vn/app/the-meal-calo-dinh-d%C6%B0%E1%BB%A1ng/id6747251065) | Hơn 5.000 món Việt và quốc tế, hơn 20 loại vận động | 79–149k/tháng | Tăng tải và đổi bài theo phản hồi | Kho món, thiết bị, vận động tự do |
| [Macro Mate](https://apps.apple.com/vn/app/macro-mate-%C4%83n-%C4%91%C3%BAng-%C4%91%E1%BA%BFm-calo/id6834735975) | Hiểu món Việt, AI khẩu phần, kết nối PT | Có gói 99k/tháng | Lộ trình tập tự động, offline | Món Việt, tốc độ ghi bữa |
| [Calories: Eat Clean](https://apps.apple.com/vn/app/calories-eat-clean-diet-track/id1533430697) | Nhật ký, macro, Apple Health | 69k/tháng, 149k/năm | AI coach, tăng tải | Giá, Apple Health |
| [Wao](https://www.wao.vn/) | Kho thực phẩm lớn, AI ảnh/giọng nói, sửa nguyên liệu | 79k/tháng, 599k/năm | Lộ trình tập và hướng dẫn từng bài | Kho món, barcode, Apple Health |

### Wao là đối thủ cần nghiên cứu kỹ nhất

[Wao công bố trên App Store](https://apps.apple.com/vn/app/wao-calorie-counter-tracker/id6737834587) đã có:

- Hơn hai triệu bản ghi món ăn và thực phẩm theo công bố của hãng.
- AI tra dữ liệu dinh dưỡng thay vì tự đoán calo.
- Chụp ảnh, nhập giọng nói, chỉnh từng nguyên liệu.
- Quét mã vạch miễn phí ba lần/ngày.
- Đồng bộ Apple Health.
- Báo cáo dinh dưỡng tuần.

**Điều này làm thay đổi đánh giá trước của mình.** Món Việt và nguyên tắc AI không tự tính calo đều đã có đối thủ triển khai. Nyxara phải chứng minh giá trị ở khả năng kết nối ăn uống với tập luyện.

---

## 2. Nyxara hơn gì, thiếu gì?

### Lợi thế đã có trong code

| Lợi thế | Giá trị cho người trẻ | Bằng chứng |
|---|---|---|
| AI coach gọi công cụ và tra hướng dẫn có nguồn | Hỏi bài tập, ghi bữa, xem tiến độ ngay trong chat | [coach.py](../../apps/backend/app/application/coach.py) |
| Số dinh dưỡng do code tính | Có cơ sở kiểm tra lại khẩu phần và kết quả | [dishes.py](../../apps/backend/app/domain/nutrition/dishes.py), [targets.py](../../apps/backend/app/domain/nutrition/targets.py) |
| Ghi món Việt bằng chữ, ảnh, giọng nói qua bàn phím | Xem trước và chỉnh khẩu phần trước khi lưu | [meals.py](../../apps/backend/app/application/nutrition/meals.py) |
| Lộ trình, tăng tải, đổi bài khi đau | Người mới tập có hướng dẫn và biết khi nào cần thay đổi | [progression.py](../../apps/backend/app/domain/training/progression.py), [exercise_swaps.py](../../apps/backend/app/application/training/exercise_swaps.py) |
| Tự điều chỉnh mục tiêu calo | Phản hồi theo xu hướng cân thực tế | [calories.py](../../apps/backend/app/domain/nutrition/calories.py) |
| Cây thói quen | Tạo động lực, nghỉ một ngày vẫn giữ tiến độ | [habit_tree.py](../../apps/backend/app/domain/habit_tree.py) |
| Web và app, ghi bữa offline | Dùng tại văn phòng, phòng gym hoặc nơi mạng yếu | [offline-store.ts](../../apps/mobile/src/modules/journal/services/offline-store.ts), [nutrition-sync.ts](../../apps/mobile/src/modules/journal/services/nutrition-sync.ts) |

Chưa có bằng chứng đo thực tế cho thấy AI Nyxara chính xác hơn đối thủ. Riêng kiểm tra câu trả lời AI vẫn cho phép một số số nguyên nhỏ ngoài nguồn tại [coach.py](../../apps/backend/app/application/coach.py#L235), nên tránh quảng cáo tuyệt đối rằng AI không bao giờ bịa số.

### Những thứ còn thiếu, xếp theo ảnh hưởng tới quyết định chọn app

| Hạng | Thiếu sót | Ảnh hưởng |
|---:|---|---|
| 1 | Kho món Việt còn nhỏ, chưa chứng minh độ chính xác nhận diện ảnh | 🔴 Rất cao |
| 2 | Onboarding dài, phải qua nhiều bước trước khi thấy giá trị | 🔴 Rất cao |
| 3 | Ghi vận động tự do, tập ngoài lịch, tự tạo buổi tập | 🔴 Rất cao |
| 4 | Video hướng dẫn bài tập đã duyệt | 🔴 Rất cao |
| 5 | Apple Health, Health Connect, bước chân, đồng hồ | 🟠 Cao |
| 6 | Thẻ thành tích, tổng kết tuần có thể chia sẻ | 🟠 Cao |
| 7 | Camera quét mã vạch, món yêu thích, tạo công thức riêng | 🟠 Cao |
| 8 | PR cá nhân, superset, biểu đồ tăng tạ chuyên sâu | 🟡 Trung bình |
| 9 | Theo dõi calo và vận động giữa người thân | 🟡 Thấp |

Đếm trực tiếp dữ liệu trong repo ngày 12/12/2026, Nyxara có [10 công thức](../../data/fixtures/dishes.json), [168 bản ghi thực phẩm](../../data/fixtures/foods.json), [60 bài tập và 0 video được đánh dấu đã duyệt](../../data/fixtures/exercises.json).

Một điểm cần lưu ý khi đổi hướng sản phẩm là [báo cáo gia đình hiện loại dữ liệu dinh dưỡng](../../apps/backend/app/application/tracking/logs.py#L239), nên tính năng xem calo của nhau vẫn cần phát triển.

---

## 3. Định vị và chiến lược thu hút người trẻ

### Định vị một câu

> **Nyxara Fit — Ăn món Việt, tập theo cách của bạn, có AI đồng hành mỗi ngày.**

### Phân khúc ưu tiên

| Nhóm | Ưu tiên | Lý do |
|---|---|---|
| Dân văn phòng 22–32 tuổi mới tập | **1** | Có thu nhập, thiếu thời gian, cần cả calo và hướng dẫn tập |
| Sinh viên 18–24 tuổi | **2** | Dễ lan truyền, nhạy cảm về giá |
| Người tập gym 6–24 tháng | **3** | Quan tâm tăng cơ, protein, tăng tải |
| Người tập gym chuyên sâu | 4 | Yêu cầu cao, Hevy và Fitbod đang mạnh |

Mình sẽ lấy **dân văn phòng mới tập làm khách hàng trả tiền**, sinh viên làm nhóm lan truyền.

### Kênh marketing

| Kênh | Nội dung |
|---|---|
| TikTok, Reels | Quay màn hình chụp tô phở, ghi calo, xem tối nay tập gì |
| Threads | Nhật ký 30 ngày tập lại, chia sẻ quá trình xây app, tình huống ăn ngoài |
| KOC gym, PT | Dùng thử 14–30 ngày, đối chiếu nhật ký thực tế |
| Cộng đồng sinh viên | Thử thách tập đều 21 ngày, mã sinh viên |
| Facebook Groups | Nhóm giảm mỡ, gym, meal prep, dân văn phòng |
| Shopee và thương hiệu đồ tập | Mã dùng thử đi kèm bình nước, dây kháng lực, cân thực phẩm |

**Ba mẫu nội dung nên thử:**

- “Sáng bánh mì, trưa cơm tấm, tối đi gym. Một app theo dõi cả ngày.”
- “Mới đi gym mà không biết tập gì? Để AI xếp buổi đầu tiên.”
- “Tôi thử ghi lại mọi bữa ăn ngoài trong 30 ngày bằng một app Việt.”

### Vòng lặp lan truyền không cần mạng xã hội trong app

```text
Ghi bữa và tập luyện
        ↓
Cây lớn lên, tổng kết tuần
        ↓
Tạo thẻ thành tích đẹp
        ↓
Chia sẻ Story / Threads / Zalo
        ↓
Bạn bè mở link và dùng thử
        ↓
Hai người nhận thêm lượt AI
```

Thẻ chia sẻ mặc định chỉ hiện số buổi tập, số ngày duy trì và hình cây. Cân nặng, calo và thông tin cá nhân chỉ xuất hiện khi người dùng chủ động chọn.

Mời ba mẹ hoặc bạn bè theo dõi tiến độ là tính năng phụ, có thể triển khai sau.

### Giá đề xuất

| Gói | Giá | Quyền lợi |
|---|---:|---|
| Free | 0đ | Ghi tay, tập luyện cơ bản, cây thói quen, lượt AI giới hạn |
| Student | 19.000đ/tháng | AI và ảnh với hạn mức phù hợp |
| **Pro** | **39.000đ/tháng hoặc 299.000đ/năm** | AI nâng cao, nhiều lượt ảnh, báo cáo chuyên sâu, cá nhân hóa |
| Pro dùng thử | 7 ngày | Trải nghiệm đầy đủ |

Ban đầu chỉ cần Free và Pro. Gói sinh viên có thể thử bằng mã ưu đãi để tránh xây thêm hệ thống xác minh.

Giá này cần kiểm chứng bằng chi phí API ảnh và tỷ lệ chuyển đổi thực tế.

### Thời điểm ra mắt

| Thời gian | Chiến dịch |
|---|---|
| 22–31/12/2026 | Beta, tuyển 50–100 người trẻ |
| 01–20/01/2027 | **“Năm mới, bắt đầu tập thật”** |
| Cuối tháng 1 | “Ăn Tết vẫn theo dõi được” |
| 12/02–15/03/2027 | **“Sau Tết, trở lại guồng tập”** |

Mình sẽ dành ngân sách marketing lớn hơn cho đợt sau Tết, khi đã có dữ liệu sử dụng và phản hồi từ tháng 1.

---

## 4. Có nên bỏ sàng lọc sức khỏe?

**Đồng ý rút gọn mạnh. Không đồng ý bỏ hoàn toàn.**

Hiện [ScreeningAnswers](../../apps/backend/app/domain/health/profile.py#L45) có chín câu hỏi, giao diện [Expo](../../apps/mobile/src/modules/health/components/coach-setup.tsx#L267) và [web](../../apps/web/src/modules/health/components/health-forms.tsx#L255) hỏi tuần tự từng câu. Đây là điểm gây ma sát rõ ràng với người chỉ muốn ghi calo.

Mình đề xuất tách theo nhu cầu.

| Người dùng muốn làm gì? | Cách xử lý đề xuất |
|---|---|
| Ghi bữa, xem calo | Không bắt qua sàng lọc vận động |
| Ghi đi bộ, vận động đã hoàn thành | Cho ghi nhanh |
| Nhận lộ trình tập cá nhân | Sàng lọc ngắn theo ngữ cảnh, hỏi sâu khi cần |
| Báo đau khi đang tập | Giữ nút báo đau và giới hạn đổi bài |
| Nhập tín hiệu khẩn cấp | Giữ chặn trước AI, dừng gợi ý và hướng dẫn gọi 115 |

[Khuyến nghị ACSM](https://pubmed.ncbi.nlm.nih.gov/26473759/) cũng hướng tới giảm rào cản sàng lọc, tập trung vào mức vận động hiện tại, triệu chứng hoặc tình trạng đã biết và cường độ dự kiến. [CDC Hà Nội](https://hanoicdc.gov.vn/3132n/chu-dong-kiem-soat-huyet-ap-de-bao-ve-suc-khoe-cua-chinh-minh.html) hướng dẫn gọi 115 khi có dấu hiệu cấp cứu tương ứng.

**Giữ thêm các giới hạn calo tối thiểu, mục tiêu giảm cân và tăng tải hiện có.** Người trẻ vẫn có thể gặp rủi ro ăn quá ít hoặc tập quá sức.

Đây là thay đổi đặc tả cần chốt trước khi sửa logic sàng lọc. Không tự chuyển câu chưa trả lời thành “Không”.

---

## 5. Pháp lý và chính sách store

**Đổi định vị marketing không làm mất nghĩa vụ bảo vệ dữ liệu.**

| Dữ liệu | Đánh giá |
|---|---|
| Calo của một tô phở trong kho chung | Dữ liệu thực phẩm |
| Nhật ký ăn gắn với tài khoản | Dữ liệu cá nhân, có thể phản ánh tình trạng sức khỏe |
| Cân nặng, BMI, xu hướng cân | Nên xử lý như dữ liệu nhạy cảm trong bối cảnh ứng dụng |
| Lịch sử vận động, bước chân, nhịp tim | Thuộc phạm vi Health & Fitness của nền tảng |
| Chấn thương, triệu chứng, câu trả lời sàng lọc | Thông tin sức khỏe nhạy cảm |

[Điều 4 Nghị định 356/2025/NĐ-CP](https://congbaocdn.chinhphu.vn/180507251028987904/2026/1/17/356signed-1768638052103952849513.pdf#page=3) liệt kê tình trạng sức khỏe là dữ liệu cá nhân nhạy cảm. Văn bản không liệt kê riêng từng trường calo, cân nặng hay số bước. Cần xem xét mục đích và khả năng phản ánh sức khỏe của dữ liệu kết hợp.

### Tối thiểu phải giữ

1. Đồng ý xử lý dữ liệu cá nhân rõ ràng, có thể thu hồi. Đồng ý riêng khi gửi dữ liệu sang AI bên thứ ba.
2. Không dùng nhật ký, cân nặng, vận động để nhắm quảng cáo.
3. Chính sách riêng tư, khai báo dữ liệu, xóa tài khoản và dữ liệu.
4. Chia sẻ cho bạn bè, người thân theo lựa chọn của chính chủ.
5. Rà soát nghĩa vụ đánh giá tác động xử lý và chuyển dữ liệu xuyên biên giới. Doanh nghiệp nhỏ trực tiếp xử lý dữ liệu nhạy cảm có thể không được hưởng ngoại lệ dành cho startup. [Nghị định 356](https://congbaocdn.chinhphu.vn/180507251028987904/2026/1/17/356signed-1768638052103952849513.pdf#page=36)

Google Play nêu rõ hai nhóm **Activity and Fitness** và **Nutrition and Weight Management** trong [Health Apps Declaration](https://support.google.com/googleplay/android-developer/answer/14738291). [Apple](https://developer.apple.com/app-store/app-privacy-details/) cũng phân loại Health & Fitness riêng. [Health Connect](https://developer.android.com/health-and-fitness/health-connect/data-types) quản lý quyền truy cập theo từng loại dữ liệu.

Nyxara vẫn có thể định vị hoàn toàn là app fitness. Cần khai báo đúng chức năng và giữ nội dung cảnh báo theo [chính sách Google Play](https://support.google.com/googleplay/android-developer/answer/16679511?rd=2) khi áp dụng.

---

## 6. KPI và năm việc nên làm trước

### KPI đề xuất

Đồng ý với Claude về D30 ≥10%. [UXCam 2026](https://uxcam.com/blog/mobile-app-retention-benchmarks/) ghi nhận trung vị ngành fitness ở D7 là 10%, D30 là 5%. Nhóm tốt đạt D30 khoảng 8–12%.

| Chỉ số | Mục tiêu ban đầu |
|---|---:|
| Hoàn thành onboarding | ≥75% |
| Ghi được bữa đầu hoặc tập thực sự trong ngày đầu | ≥60% |
| Thời gian tới lần ghi bữa đầu | ≤60 giây |
| D1 | ≥35% |
| D7 | ≥18% |
| **D30** | **≥10%** |
| Người dùng hoạt động chia sẻ thành tích tuần | ≥10% |
| Chuyển đổi trả phí | 3–5% |

Nên theo dõi thêm tỷ lệ người dùng **vừa ghi bữa vừa tập trong cùng tuần**. Đây là chỉ số kiểm chứng trực tiếp lợi thế kết hợp hai tính năng của Nyxara.

### Năm việc ưu tiên

| Thứ tự | Việc | Mục tiêu |
|---:|---|---|
| **1** | Rút onboarding, cho chọn ghi calo hoặc bắt đầu tập | Thấy giá trị trong phút đầu |
| **2** | Kho món 10 → 50 → 200, đo chất lượng ảnh và tốc độ ghi bữa | Cạnh tranh Wao, the Meal |
| **3** | Ghi vận động tự do, sửa lỗi buổi 0 hiệp vẫn tính hoàn thành | Nhật ký phản ánh đúng thực tế |
| **4** | Hoàn thiện hướng dẫn trực quan, video và trải nghiệm tập | Giữ chân người mới tập |
| **5** | Thẻ tổng kết tuần, giới thiệu bạn, thử Free/Pro | Kiểm chứng tăng trưởng và doanh thu |

An toàn và quyền riêng tư là điều kiện xuyên suốt trước khi thử với dữ liệu thật. HealthKit và Health Connect là ưu tiên tiếp theo sau P0.

---

**Chốt quan điểm của mình:** Nyxara nên trở thành ứng dụng mà người trẻ mở lúc ăn trưa để ghi calo, mở lúc tan làm để biết hôm nay tập gì, rồi mở cuối tuần để xem mình tiến bộ thế nào. Đó là ba thời điểm sử dụng đáng đầu tư nhất.

Chưa cần phát triển mạng xã hội, quản lý bệnh, hệ sinh thái thiết bị riêng hoặc mở rộng tính năng gia đình.

*Đã kiểm tra lại code và nguồn công khai, chỉ đọc, không sửa file hay commit. Giá đề xuất, KPI và lợi thế trải nghiệm vẫn cần thử nghiệm với người dùng thật. Phần pháp lý là đánh giá sơ bộ, chưa phải kết luận tuân thủ.*
