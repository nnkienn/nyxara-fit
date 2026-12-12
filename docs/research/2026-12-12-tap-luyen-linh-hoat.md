# Rà soát độc lập phần tập luyện — Nyxara Fit

## 1. Kết luận

**Có, Nyxara Fit hiện đang ép người dùng theo lộ trình ở mức khá cao**, dù đã cho phép chỉnh sửa từng buổi rất tốt.

Nguyên nhân nằm ở mô hình dữ liệu. Hệ thống coi việc tập luyện là thực hiện một buổi đã lên lịch. Trong khi thực tế, người dùng còn muốn ghi nhận những vận động họ tự lựa chọn.

| Tình huống thực tế | Nyxara Fit hiện tại |
|---|---|
| Bác Hoa vừa đi bộ 30 phút ngoài công viên, muốn ghi lại | ❌ |
| Chị Lan nhảy theo YouTube 25 phút tại nhà | ❌ |
| Anh Nam muốn tập thêm một buổi vào ngày nghỉ | ❌ |
| Sáng đi bộ, chiều tập gym | ❌ Chưa hỗ trợ độc lập hai buổi trong cùng lộ trình |
| Không thích bài app gợi ý, muốn đổi bài khác | ✅ Có giới hạn an toàn |
| Muốn thêm bài vào buổi đã lên lịch | ✅ Tối đa 8 bài |
| Bận hôm nay, muốn dời buổi chưa bắt đầu | ✅ Trong tuần hiện tại |
| Hôm qua quên tập, hôm nay muốn tập bù | ❌ |
| Muốn chỉ theo dõi vận động, không nhận lộ trình | ❌ |
| Muốn biết tiêu hao từ buổi tập theo lịch | ✅ Có ước tính MET |

Điểm đáng chú ý nhất là **bác Hoa, nhân vật trọng tâm của sản phẩm, lại chưa thể ghi nhận một trong những hoạt động bác cần nhất là đi bộ hằng ngày**.

Đề xuất nguyên tắc sản phẩm:

> Người dùng quyết định mình muốn vận động thế nào. Nyxara Fit giúp ghi nhận, hướng dẫn khi được yêu cầu và giữ giới hạn an toàn.

---

## 2. Bộ 12 câu hỏi rà soát và đối chiếu thị trường

Đã tra cứu tài liệu chính thức của các ứng dụng bên dưới. Đánh giá Nyxara dựa trên mã nguồn hiện tại.

Quy ước đường dẫn để bảng gọn hơn:

- `D/` = `apps/backend/app/domain/`
- `A/` = `apps/backend/app/application/`
- `R/` = `apps/backend/app/presentation/api/routes/`
- `DB/` = `apps/backend/app/infrastructure/adapters/`
- `W/` = `apps/web/src/modules/workout/`
- `M/` = `apps/mobile/src/modules/workout/`
- `S/` = `packages/shared/src/`

### A. Quyền tự quyết của người tập

| # | Câu hỏi | Các app khác xử lý thế nào? | Nyxara Fit hiện tại |
|---|---|---|---|
| 1 | Tôi có thể ghi một hoạt động đã làm mà không cần mở app trước không? | [Google Fit](https://support.google.com/fit/answer/6223934?hl=en-gb), [Strava](https://support.strava.com/en-us/articles/15402188-how-do-i-upload-a-manual-activity-to-strava) cho nhập thủ công hoạt động đã thực hiện. | ❌ API chỉ ghi thao tác của buổi hôm nay, bắt buộc `plan_id`, ngày và phiên bản. `R/workouts.py:16-20,84-125`, `A/training/today_workout.py:149-163`. |
| 2 | Tôi có thể nhảy theo nhạc, aerobic hoặc tự đặt tên hoạt động không? | [Apple Watch](https://support.apple.com/en-gb/105089) có Dance và Other. [MyFitnessPal](https://support.myfitnesspal.com/hc/en-us/articles/360032625831-How-to-create-a-custom-exercise) và [Samsung Health](https://www.samsung.com/us/support/answer/ANS10006858/) cho tạo bài riêng. [Zumba](https://www.zumba.com/en-US/faq/zumbaapp) có lớp nhảy theo yêu cầu. | ❌ Kho 60 bài có đi bộ thong thả, chưa có nhảy/aerobic. Chỉ thêm được ID thuộc danh sách ứng viên. `data/fixtures/exercises.json:1887-1918`, `A/training/training_plan.py:394-432`. |
| 3 | Tôi có thể bắt đầu buổi mới mà không cần lộ trình không? | [Hevy](https://www.hevyapp.com/features/start-empty-workout/) và [Strong](https://help.strongapp.io/article/229-my-first-workout) cho bắt đầu buổi trống rồi thêm bài trong lúc tập. | ❌ Không có lộ trình trả `no_plan`. Không có buổi hôm nay trả `rest_day`. `A/training/today_workout.py:205-224`, `W/pages/workout-page.tsx:507-526`. |
| 4 | Tôi có thể tập thêm buổi thứ hai trong ngày không? | Hevy cho mở buổi mới độc lập bất cứ lúc nào. Strava lưu từng hoạt động riêng. | ❌ Cả buổi kế hoạch và nhật ký đều bị ràng buộc bởi cặp `plan_id + day`. `DB/health/models.py:98-105,118-129`. |
| 5 | Tôi có thể tự sửa buổi tập theo sở thích không? | [Fitbod](https://help.fitbod.me/hc/en-us/articles/9093233634711-Recommend-More-Less-or-Exclude-Exercises) cho ưu tiên, giảm hoặc loại bài. Hevy cho điều chỉnh bài và hiệp. | ✅ Khá tốt. Thêm, bỏ, đổi, sắp xếp, sửa mức tập. Chưa lưu sở thích lâu dài. `A/training/training_plan.py:334-434`, `W/components/week-plan.tsx:261-330`, `M/components/week-plan.tsx:271-330`. |
| 6 | Tôi bận, chỉ có 10 phút hoặc muốn tập bù thì sao? | [Freeletics](https://help.freeletics.com/hc/en-us/articles/360003933780-Adapt-your-Bodyweight-training-session) cho rút ngắn buổi. [Nike Training Club](https://www.nike.com/ca/ntc-app/) có buổi 5–50 phút. [Freeletics](https://help.freeletics.com/hc/en-us/articles/115005747425-Adjust-your-Bodyweight-Journey-preferences) còn cho tập buổi tiếp theo trong ngày nghỉ. | 🟡 Chỉ dời buổi chưa bắt đầu đến ngày trống trong tuần. Không có lựa chọn rút ngắn theo thời gian hoặc tập bù buổi đã qua. `A/training/training_plan.py:67-79,217-245,258-282`. |

### B. Sự thoải mái, sức khỏe và động lực

| # | Câu hỏi | Các app khác xử lý thế nào? | Nyxara Fit hiện tại |
|---|---|---|---|
| 7 | Tôi có thể chủ động nghỉ hoặc kết thúc sớm mà không cảm thấy thất bại không? | [Apple Fitness](https://support.apple.com/en-ie/guide/iphone/iph9a08e004e/27/ios/27) cho tạm dừng vòng hoạt động mà vẫn giữ chuỗi thành tích. [Apple Workout](https://support.apple.com/en-gb/guide/iphone/iph8475d8510/27/ios/27) có tạm dừng và kết thúc. | 🟡 Ngày nghỉ theo lịch và dừng vì an toàn vẫn được tính hoàn thành nhiệm vụ cây. Nhưng thiếu nút nghỉ chủ động hoặc kết thúc sớm trực tiếp. `D/habit_tree.py:16-21,69-77`, `D/training/workout.py:175-201`. |
| 8 | Nếu tôi đau gối hoặc thuộc nhóm cần thận trọng thì sao? | [Fitbod](https://help.fitbod.me/hc/en-us/articles/37629269518103-Injuries-and-Limitations) tiếp nhận giới hạn vận động để điều chỉnh bài. | ✅ Bộ lọc khá chặt. Có `stop`, `caution`, lọc tải khớp, đổi bài khi đau, dừng khi khẩn cấp và gọi 115. `D/training/exercises.py:51-68`, `A/training/exercise_swaps.py:50-108`, `A/training/today_workout.py:165-186`. |
| 9 | Bác Hoa có thể dùng app mà không phải hiểu cách tập gym không? | [Apple Fitness+ dành cho người lớn tuổi](https://fitness.apple.com/us/program/workouts-for-older-adults/1562415709) có bài điều chỉnh, sử dụng ghế hỗ trợ và mức tập nhẹ. | 🟡 Có chữ lớn, hướng dẫn từng bước, dùng từ “lượt”. Tuy nhiên đi bộ vẫn phải ghi lượt và chuyển qua màn nghỉ. Không có thao tác “Tôi đã đi bộ”. `W/pages/workout-page.tsx:322-360`, `M/components/workout-session.tsx:120-173`. |
| 10 | App có thực sự điều chỉnh mức tập theo những gì tôi đã làm không? | [Fitbod](https://help.fitbod.me/hc/en-us/articles/43489869175063-How-does-Fitbod-decide-my-sets-reps-and-weight) dùng số hiệp, số lần và mức tạ thực tế đã ghi. | 🟡 Backend có `next_load`, nhưng cả web và Expo chỉ gửi `record_set` từ nút hoàn thành. Dữ liệu thiếu số lần thực tế bị loại khỏi tính tăng tiến. `A/training/exercise_swaps.py:111-129`, `W/pages/workout-page.tsx:329-337`, `M/components/workout-session.tsx:138-139`. |
| 11 | Tập xong, app có khiến tôi nghĩ mình được ăn thêm không? | [MyFitnessPal](https://support.myfitnesspal.com/hc/en-us/articles/360032623851-Why-your-daily-nutrient-values-and-calorie-goal-change-when-you-log-exercise) mặc định tăng ngân sách ăn khi ghi tập. [Lose It!](https://loseit.zendesk.com/hc/en-us/articles/47648836406420-How-to-Log-Exercise-Without-Adding-Calorie-Burn-to-Your-Budget) cho loại tiêu hao tập khỏi ngân sách. | ✅ Nyxara đang chọn hướng phù hợp với đặc tả. Tiêu hao được tính riêng, phần ăn còn lại bằng mục tiêu trừ lượng đã ăn. `D/nutrition/energy.py:15-44`, `A/nutrition/meals.py:939-956`. |
| 12 | Chị Lan có biết mẹ thực sự vận động đều không, mà vẫn tôn trọng quyền riêng tư? | [Apple Health](https://support.apple.com/en-ca/guide/iphone/iph5ede58c3d/27/ios/27) cho lựa chọn nhóm dữ liệu chia sẻ với gia đình. | 🟡 Có báo cáo tuần, số buổi, báo đau và cân nặng. Người quản lý không được ghi tập thay mẹ. Nhưng hoạt động ngoài lịch chưa được ghi nhận. `A/auth/authorization.py:43-54,63-76`, `A/tracking/logs.py:228-274`, `DB/tracking/store.py:205-216`. |

**Tổng quan:** 3 câu đáp ứng tốt, 5 câu đáp ứng một phần, 4 câu chưa đáp ứng.

---

## 3. Những vấn đề phát hiện thêm từ code

Có một số vấn đề nên xử lý trước khi mở rộng tính năng.

| Mức độ | Phát hiện | Bằng chứng và ảnh hưởng |
|---|---|---|
| 🔴 Cao | **Không tập hiệp nào vẫn được tính là đã tập** | `D/training/workout.py:195-200` cho kết thúc khi số hiệp bằng 0. `DB/tracking/store.py:135-145,208-211` vẫn đếm hoàn thành. Test `apps/backend/tests/integration/test_plan_edits.py:142-172` còn xác nhận hành vi này. Chị Lan có thể nhận báo cáo sai. |
| 🔴 Cao | **Câu hỏi khẩn cấp chưa bao phủ đủ tín hiệu** | `S/copy/standard.ts:755` chỉ hỏi đau ngực, khó thở và ngất. Trong khi `D/health/safety.py:4-21` còn có yếu/tê nửa người, méo miệng, nói ngọng đột ngột. Những dấu hiệu này cần được nhận diện theo hướng dẫn của [Bệnh viện Bạch Mai](https://bachmai.gov.vn/bai-viet/so-cuu-dot-quy-tai-nha-nhung-thao-tac-%E2%80%9Csong-con%E2%80%9D-ban-can-biet?id=66dbd998-49e4-4350-b1c7-042985aa42e0). |
| 🔴 Cao | **Buổi dừng vẫn có thể trả về bài tập kế tiếp** | `A/training/today_workout.py:78-86` đưa cả `stopped` vào nhánh lấy buổi tiếp theo khi còn lộ trình. Giao diện hiện ưu tiên màn an toàn, nhưng API vẫn có thể trả dữ liệu gợi ý. |
| 🟠 Vừa | **Gợi ý dời buổi đã lỡ nhưng không thể dời** | `S/copy/standard.ts:711` bảo người dùng dời ngày. `W/components/week-plan.tsx:242-245` yêu cầu `editable`, trong khi `A/training/training_plan.py:74` luôn khóa ngày quá khứ. |
| 🟠 Vừa | **Tạo lộ trình giữa tuần có thể sinh ngay các buổi “Lỡ”** | `A/training/training_plan.py:135-139,191-192` tính từ thứ Hai. Người mới đăng ký cuối tuần có thể thấy mình đã bỏ tập trước cả lúc đăng ký. |
| 🟠 Vừa | **Thời gian nghỉ có thể bị tính vào tiêu hao** | `D/training/workout.py:159-167,177-197` đo thời gian từ lúc mở bài đến khi chuyển bài. Nghỉ, nghe điện thoại hoặc để app mở đều có thể được tính. |
| 🟠 Vừa | **Đơn giản có thể vượt giới hạn hai thao tác** | Web có “Xong một lượt”, “Bị đau” và thêm “Quay lại” trên header. `W/pages/workout-page.tsx:328-331,431-433`, `apps/web/src/components/layout/shell.tsx:90-92`. |
| 🟠 Vừa | **Báo cáo và tiêu hao dùng hai định nghĩa khác nhau** | Buổi dừng vì đau sau khi ghi hiệp có `finished_at`, đủ điều kiện tính MET tại `D/nutrition/energy.py:31-44`, nhưng không được tính là hoàn thành trong báo cáo. Cần phân biệt vận động thực tế với hoàn thành kế hoạch. |

### Một trường hợp rất đáng suy nghĩ

Bác Hoa được lên lịch tập ba buổi mỗi tuần. Bác không làm theo lịch, nhưng thực tế đi bộ mỗi sáng 30 phút trong cả tuần.

Hiện tại:

- Báo cáo có thể ghi **0 buổi tập**.
- Chị Lan có thể nghĩ mẹ không vận động.
- Những ngày có lịch tập vẫn bị coi là chưa hoàn thành.
- Ngược lại, người bấm bỏ qua tất cả bài rồi lưu lại được tính là đã tập.

Đây là vấn đề về cách sản phẩm định nghĩa thành công.

---

## 4. Đề xuất ưu tiên và câu hỏi cần chủ sản phẩm chốt

### 4.1. Hướng thiết kế đề xuất

Tách rõ ba nhu cầu độc lập:

| Nhu cầu | Ví dụ | Cách vận hành |
|---|---|---|
| **Tập theo lộ trình** | Anh Nam tập gym theo lịch | Giữ luồng hiện tại, lọc an toàn và tăng tiến |
| **Ghi hoạt động đã làm** | Bác Hoa đi bộ, chị Lan nhảy theo nhạc | Nhập loại hoạt động, thời gian, mức độ nếu muốn |
| **Tự tạo buổi tập** | Anh Nam rảnh hôm nay và muốn tập thêm | Chọn bài từ kho đã lọc theo hồ sơ |

Người dùng có thể dùng một hoặc kết hợp cả ba.

### 4.2. Thứ tự triển khai

| Ưu tiên | Backend | Web và Expo | Chế độ Đơn giản | Rủi ro sức khỏe và quyết định cần chốt |
|---|---|---|---|---|
| **P0.1 — Sửa tính đúng và an toàn** | Phân biệt hoàn thành, tập một phần, bỏ qua, dừng an toàn. Đồng bộ báo cáo, chuỗi tuần, cây và tín hiệu khẩn cấp. | Sửa lời nhắc buổi lỡ, thêm kết thúc sớm, đồng bộ màn khẩn cấp. | Giữ tối đa hai thao tác mỗi bước. | Không tạo áp lực tiếp tục khi đau. **Chốt:** Tập một phần có được tính thành một buổi không? |
| **P0.2 — Ghi hoạt động tự do** | Nhật ký hoạt động độc lập với `plan_id`, nhiều bản ghi mỗi ngày, cho sửa/xóa và chống ghi trùng. | Thêm “Ghi vận động” tại Hôm nay, Tập luyện và ghi nhanh. Expo hỗ trợ lưu chờ đồng bộ. | “Tôi đã đi bộ” → chọn số phút → xác nhận. | Hoạt động tự khai không trở thành bài được app khuyến nghị. **Chốt:** Có cho nhập hoạt động tùy tên và ghi ngày quá khứ không? |
| **P0.3 — Cho phép chủ động nghỉ và chỉ theo dõi** | Cho phép dùng nhật ký khi không có lộ trình. Hỗ trợ nghỉ chủ động, dời hoặc lên lại lịch. | “Hôm nay tôi nghỉ”, “Đổi ngày”, “Chỉ theo dõi”. Đồng bộ lịch nhắc. | Hiển thị một việc phù hợp với lựa chọn của bác. | Không tự dồn buổi tập bù. `stop` vẫn chặn gợi ý tập. **Chốt:** Lộ trình có phải là lựa chọn tùy ý ngay từ onboarding không? |
| **P0.4 — Ghi nhận tiến bộ thực tế** | Tách số ngày vận động, số buổi theo lịch, hoạt động tự do và tổng phút. | Báo cáo tuần cá nhân và gia đình. | “Tuần này bác đã vận động 5 ngày”. | Không đánh đồng đi bộ với hoàn thành bài tăng tải. **Chốt:** Hoạt động tự do có được tính cho cây và chuỗi tuần không? |
| **P1.1 — Tự tạo buổi tập** | Định danh từng buổi độc lập, cho thêm buổi ngoài lịch. Dùng lại bộ lọc `select_exercises`. | “Tạo buổi tập”, thêm bài, ghi hiệp/lần/tạ thực tế, lưu mẫu nếu cần. | Giữ thao tác ghi vận động đơn giản, không đưa trình tạo buổi phức tạp vào. | Không vượt `stop`, `caution` hoặc giới hạn khớp. **Chốt:** Cho nhiều buổi hướng dẫn trong ngày hay chỉ thêm nhật ký? |
| **P1.2 — Ước tính MET cho hoạt động tự do** | Tính trong domain, dùng nguồn đã duyệt, kiểm tra trùng thời gian và tính hợp lý. | Hiện nhãn ước tính, cho sửa thời lượng, không cộng ngân sách ăn. | Chỉ hiện thời gian và số lần vận động. | Sai số cá nhân, ăn bù, tập quá mức. **Chốt:** Có thật sự cần hiển thị calo cho hoạt động tự khai ngay P0 không? |
| **P2 — Cá nhân hóa sâu hơn** | Lưu bài yêu thích, không thích, thời gian rảnh, lựa chọn buổi ngắn. | Rút ngắn buổi, tập lại buổi yêu thích, chọn bài theo dụng cụ hôm nay. | Ghi nhớ hoạt động thường làm. | Sở thích không được ghi đè chống chỉ định. **Chốt:** Mức độ tự động điều chỉnh nào cần người dùng xác nhận? |

Mọi thay đổi đều nên dùng backend làm nguồn dữ liệu, client OpenAPI và chữ giao diện dùng chung. Không cần tích hợp Apple Health hay Health Connect trong P0.

### 4.3. Riêng về đề xuất “ghi hoạt động tự do + tính calo theo MET”

**Tôi đồng ý với ghi hoạt động tự do. Tôi chưa đồng ý triển khai tính calo đại trà cho mọi hoạt động tự khai ngay lập tức.**

Code hiện tại đã có công thức:

```text
Tiêu hao ngày = BMR × 1,2
              + Σ (MET − 1) × 3,5 × cân nặng / 200 × số phút

Calo còn lại = Mục tiêu ăn − Lượng đã ăn
```

Nguồn tại `D/nutrition/energy.py:11-44` và `A/nutrition/meals.py:939-956`.

Có tám rủi ro cần giải quyết:

| Rủi ro | Có thể sai thế nào? | Đề xuất |
|---|---|---|
| **1. Tính trùng tiêu hao** | Vừa tập theo lịch vừa ghi thủ công cùng hoạt động. Sau này còn có dữ liệu đồng hồ. | Lưu nguồn, thời điểm và khoảng thời gian. Phát hiện trùng trước khi cộng. |
| **2. Tính trùng mức vận động nền** | `calc_targets` đã dùng hệ số hoạt động 1,2–1,725. Cộng MET vào TDEE hoặc mục tiêu ăn sẽ dễ tính hai lần. | Giữ riêng mục tiêu ăn và tiêu hao quan sát như hiện tại. `D/nutrition/targets.py:13-18,90-95`. |
| **3. Một tên hoạt động có nhiều cường độ** | Nhảy nhẹ và aerobic cường độ cao có thể lần lượt là 4,8 và 8 MET theo [Compendium 2024](https://pacompendium.com/wp-content/uploads/2024/03/1_2024-adult-compendium_1_2024.pdf#page=2). | Chỉ tính khi xác định được loại và mức độ phù hợp. Không tự suy diễn từ tên. |
| **4. Sai số theo từng người** | MET tiêu chuẩn không phản ánh chính xác tuổi, thể trạng và chuyển hóa từng cá nhân. Có riêng [Compendium cho người từ 60 tuổi](https://pacompendium.com/older-adult-compendium/) với mức nền khác. | Ghi rõ là ước tính. Không dùng một bảng duy nhất cho mọi nhóm tuổi mà chưa đánh giá. |
| **5. Người dùng nhập quá thời gian** | Ghi nhảy 90 phút dù chỉ vận động 30 phút, phần còn lại nghỉ hoặc xem hướng dẫn. | Hỏi thời gian thực sự vận động. Xác nhận lại dữ liệu bất thường. Không thưởng theo kcal. |
| **6. Trần tính thời gian hiện tại làm thiếu tiêu hao** | Đi bộ 45 phút nếu áp dụng lại logic giới hạn mỗi bài 20 phút thì bị mất 25 phút. `D/nutrition/energy.py:11-12,35-43`. | Phân biệt thời lượng tự khai đã xác nhận với đồng hồ đo tự động trong bài tập. |
| **7. Khuyến khích ăn bù hoặc tập để bù ăn** | Người dùng nghĩ đốt 400 kcal thì được ăn thêm 400 kcal, hoặc ăn nhiều phải tập để trả lại. | Không cộng kcal tập vào ngân sách ăn. Không dùng thông điệp “đốt”, “trả nợ”, “phạt”. |
| **8. Biến hoạt động tự khai thành lời khuyên thiếu an toàn** | Người dùng tự ghi bài cường độ cao rồi app tự đưa bài đó vào lộ trình hoặc tăng tải. | Nhật ký tự do không đi vào `next_load` hay danh sách đề xuất. LLM không tự gán MET hoặc tính calo. |

Một chi tiết quan trọng: tài liệu `docs/product/01-p0-mvp.md:190-198` vẫn ghi quy tắc tiêu hao cần chốt trước khi code, trong khi backend đã triển khai công thức. Nên xác nhận lại quyết định sản phẩm trước khi mở rộng.

### 4.4. Trải nghiệm tôi đề xuất

**Anh Nam và chị Lan — Tiêu chuẩn**

```text
Tập luyện hôm nay

Buổi tập theo lịch
3 bài · Phòng gym

[ Bắt đầu tập ]

[ + Ghi vận động ]
[ + Tạo buổi tập ]

Đổi ngày · Hôm nay tôi nghỉ
```

Khi chọn ghi vận động:

```text
Bạn vừa làm gì?

Đi bộ            Chạy bộ
Đạp xe           Nhảy theo nhạc
Aerobic          Yoga
Việc nhà         Hoạt động khác

Thời gian: 25 phút

[ Lưu hoạt động ]
```

**Bác Hoa — Đơn giản**

```text
Hôm nay bác muốn làm gì?

[ Tập theo hướng dẫn ]

[ Tôi đã vận động ]
```

Bước tiếp theo có thể nhớ sẵn hoạt động bác thường chọn:

```text
Bác đã đi bộ bao lâu?

        20 phút

[ Xác nhận ]

[ Quay lại ]
```

Mỗi màn một việc, tối đa hai nút, không calo, không MET, không yêu cầu hiểu hiệp tập.

### 4.5. Năm quyết định quan trọng nhất cần chốt

| Câu hỏi | Khuyến nghị của tôi |
|---|---|
| Có bắt buộc tạo lộ trình để sử dụng app không? | **Không.** Cho phép chỉ theo dõi sau các bước hồ sơ và đồng ý cần thiết. |
| Có cho ghi bất kỳ hoạt động nào không? | **Có.** Cho phép ghi tên riêng, kể cả khi chưa có dữ liệu MET. |
| Có cho tập nhiều lần trong ngày không? | **Có** với nhật ký. Buổi hướng dẫn thêm cần kiểm soát an toàn riêng. |
| Đi bộ hoặc nhảy có được công nhận là duy trì thói quen không? | **Có.** Đếm ngày vận động riêng với số buổi hoàn thành kế hoạch. |
| Có cộng calo vận động vào lượng được ăn không? | **Không.** Giữ nguyên nguyên tắc hiện tại. |

---

**Nếu chỉ đủ thời gian làm một tính năng mới trong P0, tôi chọn “Ghi vận động tự do”, trước mắt chỉ cần loại hoạt động và số phút.** Đây là thay đổi đem lại giá trị cho cả ba nhân vật mà không cần đợi giải quyết toàn bộ bài toán MET.

**Phạm vi rà soát:** Đã đọc đặc tả, code backend, web, đối chiếu thêm Expo, dữ liệu mẫu và các test liên quan trên nhánh `main`. Không sửa hoặc xóa file, không commit. Chưa chạy test, thử trên thiết bị thật hay xác minh trải nghiệm trực tiếp với người dùng trên 55 tuổi.