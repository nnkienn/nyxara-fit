# Nyxara Fit: so sánh thị trường và cách thu hút người dùng

> Ngày 12/12/2026. Claude và Codex rà soát độc lập, trao đổi ba vòng rồi thống nhất. Giá đối thủ tra trên App Store Việt Nam
> và website chính thức cùng ngày; giá đề xuất, KPI và lợi thế trải nghiệm là giả thuyết, cần thử với người dùng thật.

## 0. Định hướng sản phẩm (chủ sản phẩm chốt 12/12)

- Nyxara Fit là app **calo + tập luyện + AI**, nhắm **người trẻ 18–35 tuổi**. Không định vị là app sức khỏe hay y tế.
- Ba mẹ chỉ là tính năng phụ: xem calo và mức vận động của nhau. Không theo dõi bệnh, thuốc hay chỉ số y tế.
- Hệ quả: đối thủ chính là app đếm calo và app tập luyện. App quản lý bệnh như Kolia không còn là đối thủ trực tiếp.

## 1. Đối thủ trực tiếp

| Đối thủ | Điểm mạnh | Giá VN | Nyxara hơn | Nyxara thiếu |
|---|---|---:|---|---|
| [Wao](https://apps.apple.com/vn/app/wao-calorie-counter-tracker/id6737834587) | Hãng công bố hơn 2 triệu món và thực phẩm, AI tra dữ liệu thay vì đoán calo, ảnh và giọng nói, sửa từng nguyên liệu, mã vạch, Apple Health | 79k/tháng, 599k/năm | Lộ trình tập, hướng dẫn từng bài, tăng tải | Kho món, mã vạch, Apple Health |
| [the Meal](https://apps.apple.com/vn/app/the-meal-calo-dinh-d%C6%B0%E1%BB%A1ng/id6747251065) | Hơn 5.000 món Việt và quốc tế, AI chụp món, hơn 20 loại vận động, kế hoạch ăn | 79–149k/tháng | Tăng tải, đổi bài khi đau | Kho món, vận động tự do, thiết bị |
| [Macro Mate](https://apps.apple.com/vn/app/macro-mate-%C4%83n-%C4%91%C3%BAng-%C4%91%E1%BA%BFm-calo/id6834735975) | Hiểu món Việt, AI khẩu phần, kết nối PT qua QR | Có gói 99k/tháng | Lộ trình tập tự động, offline | Món Việt, tốc độ ghi bữa |
| [Calories: Eat Clean](https://apps.apple.com/vn/app/calories-eat-clean-diet-track/id1533430697) | Nhật ký, macro, Apple Health | 69k/tháng, 149k/năm | AI coach, tăng tải | Giá rẻ, Apple Health |
| [Cal AI](https://apps.apple.com/vn/app/cal-ai-calorie-tracker/id6480417616) (MyFitnessPal [mua lại 3/2026](https://news.myfitnesspal.com/myfitnesspal-expands-its-position-as-the-leading-player-in-digital-nutrition-tracking-with-cal-ai-acquisition/)) | Chụp món cực nhanh, dễ lan truyền trên TikTok | 249–999k/gói | Tiếng Việt, lộ trình tập | Tốc độ, trải nghiệm camera |
| [MyFitnessPal](https://apps.apple.com/vn/app/myfitnesspal-calorie-counter/id341232718) | 20,5 triệu thực phẩm, thiết bị | 219k/tháng | Món Việt, AI hướng dẫn tập | Kho dữ liệu, mã vạch, đồng hồ |
| [Fitbod](https://apps.apple.com/vn/app/fitbod-workout-gym-planner/id1041517543) | AI lên bài, phục hồi cơ, tăng tải | 299–399k/tháng | Nhật ký ăn tích hợp, tiếng Việt | Độ sâu thuật toán tập |
| [Hevy](https://apps.apple.com/vn/app/hevy-gym-tracker-workout-log/id1458862350) | Ghi gym, bài tự tạo, buổi trống, biểu đồ | 69k/tháng | Dinh dưỡng, coach tiếng Việt | Tập tự do, PR, superset |
| [Nike Training Club](https://apps.apple.com/vn/app/nike-training-club/id301521403) | Huấn luyện viên thật, video chuyên nghiệp | Miễn phí | Calo, tăng tải cá nhân | Video, thương hiệu |
| [Home Workout](https://apps.apple.com/vn/app/home-workout-no-equipments/id1313192037) | Tập tại nhà, tiếng Việt, dễ bắt đầu | Từ 399k/năm | Dinh dưỡng, AI coach | Hướng dẫn trực quan, onboarding |

**Đối thủ cần nghiên cứu kỹ nhất là Wao.** Món Việt và nguyên tắc "AI không tự tính calo" đều đã có người làm. Nyxara không thể
thắng chỉ bằng hai điểm này. Nyxara phải thắng bằng việc **nối ăn uống với tập luyện** trong một app tiếng Việt.

## 2. Nyxara hơn gì (đã có trong code)

| Lợi thế | Giá trị cho người trẻ | Code |
|---|---|---|
| Ăn và tập trong cùng một vòng: mục tiêu calo, tiêu hao từ buổi tập, tự chỉnh mục tiêu theo xu hướng cân | Một app thay cho hai (Wao + Fitbod) | `domain/nutrition/energy.py`, `domain/nutrition/calories.py` |
| AI coach gọi công cụ và tra hướng dẫn có nguồn (RAG), chặn tín hiệu khẩn cấp trước AI | Hỏi bài tập, ghi bữa, xem tiến độ ngay trong chat | `application/coach.py` |
| Số calo và macro do code tính, AI chỉ chọn món trong kho | Có cơ sở kiểm lại | `domain/nutrition/dishes.py`, `targets.py` |
| Ghi món Việt bằng chữ, giọng nói, ảnh, luôn có bước xem trước | Sửa khẩu phần trước khi lưu | `application/nutrition/meals.py` |
| Lộ trình theo dụng cụ và nơi tập, tăng tải, đổi bài khi đau, sửa bài, dời buổi | Người mới tập biết hôm nay tập gì | `domain/training/progression.py`, `application/training/exercise_swaps.py` |
| Cây thói quen không phạt khi nghỉ | Động lực nhẹ nhàng, không áp lực mất chuỗi | `domain/habit_tree.py` |
| Web + app, ghi bữa khi mất mạng | Dùng ở văn phòng, phòng gym | `apps/mobile/src/modules/journal/services/offline-store.ts` |

Lưu ý: chưa có số đo thực tế cho thấy AI của Nyxara chính xác hơn đối thủ. Phần kiểm tra câu trả lời AI vẫn cho lọt một số số
nguyên nhỏ không có trong nguồn (`coach.py:235`). Vì vậy **không quảng cáo "AI không bao giờ bịa số"**.

## 3. Nyxara thiếu gì (xếp theo mức ảnh hưởng tới việc người trẻ chọn app)

| # | Thiếu | Mức | Ghi chú |
|---:|---|---|---|
| 1 | Kho món: mới có **10 công thức**, 168 thực phẩm. Chưa đo độ chính xác khi nhận diện ảnh | 🔴 | Wao công bố 2 triệu món, the Meal hơn 5.000 |
| 2 | Onboarding dài: sàng lọc sức khỏe 9 câu hỏi tuần tự trước khi thấy giá trị | 🔴 | Người trẻ chỉ muốn ghi calo ngay |
| 3 | Không ghi được vận động tự do (chạy bộ, pickleball, nhảy, đi bộ), không có buổi trống, không thêm được buổi | 🔴 | Gym lớn đóng cửa từ 7/2026, người trẻ chuyển sang chạy bộ, pickleball, tập tại nhà ([Vietcetera](https://vietcetera.com/vn/cac-phong-gym-lon-dong-loat-dong-cua-dan-tinh-khong-con-man-ma-voi-viec-tap-luyen-nua)) |
| 4 | Video hướng dẫn: **0/60** bài có video đã duyệt | 🔴 | NTC, Home Workout mạnh ở điểm này |
| 5 | Apple Health, Health Connect, bước chân, đồng hồ | 🟠 | Không chạy trên Expo Go, cần development build |
| 6 | Thẻ thành tích hay tổng kết tuần để chia sẻ ra ngoài | 🟠 | Cơ chế lan truyền chính (§5) |
| 7 | Quét mã vạch, món yêu thích, công thức tự tạo | 🟠 | API Open Food Facts đã có |
| 8 | PR cá nhân, superset, biểu đồ tăng tạ | 🟡 | Hevy và Fitbod mạnh |
| 9 | Xem calo và vận động của ba mẹ hoặc bạn bè | 🟡 | Báo cáo gia đình hiện **bỏ dữ liệu dinh dưỡng** (`application/tracking/logs.py:239`) |

Lỗi khiến nhật ký báo sai, phải sửa trước khi có người dùng thật (xem lại đợt A):

- Kết thúc buổi khi chưa tập hiệp nào vẫn được tính là đã tập (`domain/training/workout.py:196`).
- Buổi lỡ bị khóa nên nút «Dời ngày» không bao giờ hiện (`application/training/training_plan.py:74`).
- Lộ trình tạo giữa tuần sinh luôn các buổi «Lỡ» cho những ngày đã qua.

## 4. Không nên chạy theo

| Tính năng | Lý do |
|---|---|
| Mạng xã hội, bảng xếp hạng trong app | Ngoài phạm vi, tăng áp lực và rủi ro riêng tư |
| Kho hàng triệu thực phẩm | Tốn nguồn lực, chưa giải quyết độ chính xác khẩu phần món Việt. Làm 200 món hay ăn cho thật đúng là đủ |
| Camera đo calo khi tập tự do | Sai số chưa kiểm chứng (khung xương ~29% so với máy đo chuyển hóa, [nghiên cứu 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12540514/)), tạo cảm giác chính xác giả |
| Kế hoạch ăn hay thực đơn kê sẵn | Cần chuyên gia, đi ngược hướng "theo dõi, không ép" (00 §4.1) |
| Quản lý bệnh, thuốc, xét nghiệm | Không phải app sức khỏe (§0) |
| Phạt mất chuỗi, bán lượt khôi phục | Đi ngược tinh thần cây thói quen |
| Strava, Google Fit API | Strava cấm đưa dữ liệu vào AI và cấm gộp với dữ liệu khác; Google Fit hết hỗ trợ cuối 2026 |

## 5. Định vị và cách thu hút

### Định vị

> **Nyxara Fit: ăn món Việt, tập theo cách của bạn, có AI đồng hành mỗi ngày.**

Ba lúc người dùng mở app: **trưa** để ghi bữa, **tan làm** để biết hôm nay tập gì, **cuối tuần** để xem mình tiến bộ ra sao.

### Phân khúc

| Ưu tiên | Nhóm | Vai trò |
|---:|---|---|
| 1 | Dân văn phòng 22–32 tuổi mới tập | Khách hàng trả tiền (gói Pro) |
| 1 | Sinh viên 18–24 tuổi | Khách hàng trả tiền qua mã sinh viên, đồng thời là nhóm lan truyền |
| 3 | Người tập gym 6–24 tháng | Quan tâm protein, tăng tải |
| 4 | Người tập chuyên sâu | Chưa nhắm, Hevy và Fitbod đang mạnh |

### Kênh và nội dung

| Kênh | Nội dung |
|---|---|
| TikTok, Reels | Quay màn hình: chụp tô phở thấy calo, "tối nay tập gì" |
| Threads | Nhật ký 30 ngày tập lại, chuyện ăn ngoài, chuyện build app |
| KOC gym, PT | Dùng thử 14–30 ngày, đối chiếu nhật ký thật |
| Cộng đồng sinh viên | Thử thách tập đều 21 ngày, mã sinh viên |
| Facebook Groups | Nhóm giảm mỡ, gym, meal prep, dân văn phòng |
| Shopee, thương hiệu đồ tập | Mã dùng thử kèm bình nước, dây kháng lực, cân thực phẩm |

Mẫu câu: «Sáng bánh mì, trưa cơm tấm, tối đi gym. Một app theo dõi cả ngày.» · «Mới đi gym mà không biết tập gì? Để AI xếp buổi
đầu tiên.» · «Mình thử ghi mọi bữa ăn ngoài trong 30 ngày bằng một app Việt.»

Không hứa hẹn kết quả về cân nặng hay sức khỏe. Không dùng nhật ký, cân nặng hay vận động để nhắm quảng cáo.

### Vòng lan truyền (không cần mạng xã hội trong app)

```text
Ghi bữa + tập → cây lớn, tổng kết tuần → thẻ thành tích đẹp → chia sẻ Story/Threads/Zalo
→ bạn bè mở link mời, đăng ký và xác minh email → nhận thêm ngày Pro
```

- Thẻ mặc định chỉ hiện số buổi tập, số ngày duy trì và hình cây. Cân nặng và calo chỉ hiện khi người dùng tự bật.
- Tiền lệ: Strava cho lưu và chia sẻ từng thẻ trong tổng kết năm (Year in Sport) lên Instagram, TikTok, Facebook
  ([Strava](https://support.strava.com/hc/en-us/articles/22067973274509-Your-Year-in-Sport)).
- Mời ba mẹ hoặc bạn bè xem calo và vận động là nhánh phụ, làm sau.

### Giá (giả thuyết để thử)

| Gói | Giá | Quyền lợi |
|---|---:|---|
| Free | 0đ | Ghi tay, tập cơ bản, cây thói quen, lượt AI giới hạn |
| Pro | 39.000đ/tháng hoặc 299.000đ/năm, dùng thử 7 ngày | AI nhiều lượt, nhận diện ảnh, báo cáo sâu |
| Sinh viên | Mã giảm giá (~19.000đ/tháng) | Không cần xây hệ thống xác minh |

Pro rẻ hơn Wao và the Meal (79k/tháng) nhưng phải tính lại theo chi phí API nhận diện ảnh thực tế. Không bán quảng cáo trong app.

### Quy tắc beta đã chốt

- Gói theo tài khoản. Hồ sơ được quản lý hưởng gói của chủ hộ. Mỗi tài khoản Free chưa từng dùng thử có thể tự bấm dùng thử 7 ngày Pro một lần.
- Mỗi hồ sơ Free có 3 ảnh món và ảnh cân cộng chung, 10 tin nhắn coach và 2 lượt ước tính món mỗi ngày. Pro có lần lượt 30, 100 và 20 lượt. Lượt mới bắt đầu lúc nửa đêm theo múi giờ hồ sơ. Nhập tay và ghi bằng chữ khớp danh mục vẫn dùng được khi hết lượt.
- Mỗi tài khoản có một liên kết mời ổn định. Người mới đăng ký kèm mã hợp lệ và xác minh email, kể cả qua OAuth, được thêm 7 ngày Pro. Người mời nhận thêm 7 ngày cho mỗi người mới, tối đa 5 lần. Không tự mời, không tính lại cùng tài khoản. Ngày thưởng cộng tiếp từ hạn Pro còn hiệu lực hoặc từ hiện tại nếu đã hết hạn.
- Beta chỉ cấp Pro thủ công, dùng thử hoặc nhận thưởng mời bạn. Nút Nâng cấp thông báo sắp có thanh toán. Chưa thu tiền.

### Lịch

| Thời gian | Việc |
|---|---|
| 22–31/12/2026 | Beta kín, 50–100 người trẻ |
| 01–20/01/2027 | «Năm mới, bắt đầu tập thật» |
| Cuối tháng 1 | «Ăn Tết vẫn theo dõi được» (Tết Đinh Mùi 6/2/2027) |
| 12/02–15/03/2027 | **«Sau Tết, trở lại guồng tập»**, đợt dồn ngân sách chính |

Tài khoản Google Play cá nhân mới phải có 12 người thử liên tục 14 ngày trước khi phát hành công khai. Theo Codex, mình chưa
tự xác minh. Vì vậy **trong tháng 1 nên chạy bằng PWA** và cho beta trên store chạy song song.

## 6. An toàn tối thiểu và pháp lý

Không quảng cáo là app sức khỏe, nhưng vẫn giữ những thứ sau:

| Giữ | Bỏ hoặc rút gọn |
|---|---|
| Nút báo đau trong buổi tập, đổi bài khi đau | Sàng lọc 9 câu trước khi dùng app |
| Nhận câu "đau ngực, khó thở…" → khuyên dừng tập, gọi 115, chặn trước AI | Câu chữ mang tính y tế trên giao diện |
| Sàn calo tối thiểu, giới hạn tăng tải | |
| Sàng lọc **ngắn, chỉ khi người dùng xin lộ trình tập**. Ghi bữa và xem calo không phải qua bước này | |

Việc sửa logic sàng lọc cần đặc tả trước. Không được tự hiểu câu chưa trả lời là "Không".

Theo nhận định của Codex, đổi cách định vị không làm mất nghĩa vụ bảo vệ dữ liệu. Mình chưa đối chiếu nguyên văn các văn bản dưới đây:

- [Luật 91/2025/QH15](https://thuvienphapluat.vn/van-ban/Cong-nghe-thong-tin/Luat-Bao-ve-du-lieu-ca-nhan-2025-91-2025-QH15-625628.aspx)
  và [NĐ 356/2025/NĐ-CP](https://www.ey.com/vi_vn/technical/tax/tax-and-law-updates/nghi-dinh-so-356-2025-nd-cp-quy-dinh-chi-tiet-mot-so-dieu-va-bien-phap-thi-hanh-luat-bao-ve-du-lieu-ca-nhan)
  có hiệu lực từ 1/1/2026, thay NĐ 13/2023 mà AGENTS.md đang trích. "Tình trạng sức khỏe" là dữ liệu nhạy cảm. Cân nặng, nhật ký
  ăn và chỗ đau gắn với một người nên xử lý như dữ liệu nhạy cảm.
- Google Play xếp app vào nhóm **Activity and Fitness** và **Nutrition and Weight Management** trong
  [Health Apps Declaration](https://support.google.com/googleplay/android-developer/answer/14738291). Apple cũng có mục Health & Fitness.
- Tối thiểu cần có: đồng ý rõ ràng và thu hồi được, đồng ý riêng khi gửi dữ liệu cho AI bên thứ ba, chính sách quyền riêng tư,
  xóa tài khoản và dữ liệu, chia sẻ chỉ khi chính chủ chọn. Cần rà nghĩa vụ đánh giá tác động và chuyển dữ liệu ra nước ngoài.
- `application/auth/authorization.py:38` cho người quản lý ghi đồng ý thay hồ sơ được quản lý. Cần sửa: chính chủ phải tự đồng ý.

## 7. Chỉ số

Trung vị ngành Health & Fitness: D7 khoảng 10%, D30 khoảng 3,4–5%; app tốt đạt D30 8–12%
([UXCam 2026](https://uxcam.com/blog/mobile-app-retention-benchmarks/), AppsFlyer 2026 qua Business of Apps).

| Chỉ số | Mục tiêu ban đầu |
|---|---:|
| Hoàn thành onboarding | ≥75% |
| Ghi bữa đầu hoặc tập thật trong ngày đầu | ≥60% |
| Thời gian tới lần ghi bữa đầu | ≤60 giây |
| D1 / D7 / **D30** | ≥35% / ≥18% / **≥10%** |
| Tỷ lệ vừa ghi bữa vừa tập trong cùng tuần | Theo dõi. Đây là chỉ số chứng minh lợi thế "ăn + tập" |
| Người dùng hoạt động chia sẻ thẻ tuần | ≥10% |
| Chuyển đổi trả phí | 3–5% |

Chỉ ghi sự kiện cần để đo. Không gửi nội dung bữa ăn, nội dung chat hay cân nặng sang nền tảng quảng cáo.

## 8. Năm việc làm trước

| # | Việc | Đạt khi |
|---:|---|---|
| 1 | Rút gọn onboarding: chọn «Ghi calo» hay «Bắt đầu tập», sàng lọc chỉ khi xin lộ trình | Thấy giá trị trong phút đầu, ghi bữa đầu ≤60 giây |
| 2 | Kho món 10 → 50 → 200 món hay ăn, đo độ chính xác nhận diện ảnh và tốc độ ghi bữa | Có số đo để so với Wao và the Meal |
| 3 | Ghi vận động tự do (chạy bộ, pickleball, nhảy, đi bộ: loại + phút), sửa lỗi buổi 0 hiệp vẫn tính đã tập | Nhật ký đúng với thực tế |
| 4 | Video hoặc ảnh hướng dẫn cho các bài hay dùng | Người mới tập làm theo được |
| 5 | Thẻ tổng kết tuần để chia sẻ, giới thiệu bạn, thử Free/Pro | Đo được lan truyền và doanh thu |

An toàn tối thiểu và quyền riêng tư (§6) là điều kiện trước khi có dữ liệu người thật. HealthKit và Health Connect làm ngay sau P0
(xem [docs/research/2026-12-12-do-van-dong-va-tich-hop-suc-khoe.md](../research/2026-12-12-do-van-dong-va-tich-hop-suc-khoe.md)).

## 9. Claude và Codex đã lệch nhau ở đâu, chốt thế nào

| Điểm | Ban đầu | Chốt |
|---|---|---|
| Đối thủ chính | Codex: Kolia, the Meal (khi còn hướng gia đình) | Wao, the Meal, Macro Mate (sau khi chủ sản phẩm đổi hướng) |
| D30 | Codex ≥20%, Claude ≥10% | ≥10%, vì ≥20% cao gấp bốn lần trung vị ngành |
| Calo cho hoạt động tự ghi | Claude: tính MET ngay. Vòng 13/12 Codex cũng đề xuất tính ngay | Sửa 13/12, cập nhật 16/12 (xem §11): hiện phút là số chính. Tính «kcal ước tính» theo Corrected MET bằng BMR cho mọi hồ sơ ≥18 tuổi và đủ 7 loại × 3 mức cường độ (gồm pickleball và Khác khi chọn mức); để trống cường độ thì chỉ ghi phút |
| Đồng hồ hay MET khi cùng một buổi | Codex: đồng hồ luôn thắng | Mặc định dùng số Nyxara tính, người dùng tự chọn nguồn ưu tiên. Không cộng hai nguồn |
| Sàng lọc sức khỏe | Chủ sản phẩm: không làm sức khỏe | Rút gọn mạnh, chỉ hỏi khi xin lộ trình. Giữ báo đau và nhận diện câu khẩn cấp |

## 10. Chủ sản phẩm đã chốt (12/12/2026)

1. **Phân khúc trả tiền:** cả **dân văn phòng 22–32 tuổi mới tập** lẫn **sinh viên 18–24 tuổi**. Sinh viên trả qua mã giảm giá
   (~19k/tháng).
2. **Giá thử:** Pro 39.000đ/tháng hoặc 299.000đ/năm, dùng thử 7 ngày.
3. **Sàng lọc:** rút gọn. Ghi bữa và xem calo không phải qua sàng lọc. Chỉ hỏi ngắn khi người dùng xin lộ trình tập. Giữ nút báo
   đau và nhận diện câu khẩn cấp (khuyên dừng tập, gọi 115). Cần đặc tả trước khi sửa logic.
4. **Ra mắt:** beta kín cuối tháng 12, PWA chạy chiến dịch năm mới trong tháng 1, dồn ngân sách cho đợt «Sau Tết». Beta trên store
   chạy song song.
5. **Ba mẹ xem calo và vận động:** để sau đợt ra mắt.

## 11. Đo hoạt động tự do và lấp khoảng trống dữ liệu món (Claude + Codex, 13/12/2026)

Bản đầy đủ của Codex: [docs/research/2026-12-13-hoat-dong-tu-do-va-kho-mon.md](../research/2026-12-13-hoat-dong-tu-do-va-kho-mon.md).

### 11.1 Đo hoạt động khác ngoài lộ trình

| Bậc | Cách đo | Khi nào |
|---|---|---|
| A | Tự khai loại + phút + mức Nhẹ/Vừa/Nặng (giải thích bằng «còn nói chuyện được không»), hoặc bấm đồng hồ bắt đầu/dừng | P0, ~1,5–2 ngày công |
| B | iOS Expo Go đọc bước chân. GPS khi app đang mở cho đi/chạy/đạp xe | Sau beta. Android Expo Go không đọc được bước, GPS mất đoạn khi khoá màn hình |
| C | HealthKit / Health Connect | Sau P0, cần bản build riêng |

- Calo (cập nhật 16/12): dùng Corrected MET theo BMR `(MET − 1) × (BMR ÷ 1440) × phút` qua `energy.py` cho mọi hồ sơ ≥18 tuổi để phản ánh đủ giới tính, tuổi, chiều cao và cân nặng. Bảng MET đủ 7 loại × 3 mức Nhẹ/Vừa/Nặng (đi bộ 2,8/3,8/4,8 · chạy 6,0/8,5/9,3 · đạp xe 4,0/8,0/10,0 · nhảy 3,0/5,0/7,3 · bơi 6,0/8,0/9,8 · pickleball 4,0/5,5/7,0 · khác 3,0/4,8/7,0 khi chọn cường độ; để trống cường độ ở pickleball/khác thì chỉ ghi phút).
- Hoạt động tự do có trần riêng 120 phút tính calo/buổi, không áp trần 20 phút/bài. Không cộng calo vận động vào ngân sách ăn. Không
  thưởng theo số calo tự khai. Backend chặn buổi trùng giờ.
- Sửa cùng đợt: buổi kết thúc với 0 hiệp vẫn bị tính là đã tập.

### 11.2 Kho món ăn

Thực tế không chỉ có 10 món. Repo có 168 thực phẩm, 89 khẩu phần, lệnh nạp USDA, nhận diện chữ, `POST /meals/estimate` (AI tách
nguyên liệu + gram, code tính số), ăn lại, mã vạch Open Food Facts phía backend. **Điểm nghẽn thật:** ảnh nhận ra món ngoài kho
(`other`) không được nối sang bộ ước tính, và một món `other` không có ứng viên khoá luôn nút xem trước cả bữa (web
`meal-recognition.tsx`, mobile `meal-entry-sheet.tsx`).

Thứ tự làm: **ghi được món lạ → ghi lại món quen thật nhanh → 50 món chuẩn → đo độ chính xác → mở rộng theo nhu cầu thật.**

1. Ảnh `other`: giữ các món đã nhận ra, cho người dùng bấm «Ước tính món này» (≥6 lượt gọi AI nên không tự chạy), hoặc nhập nhãn,
   hoặc bỏ riêng món đó.
2. Ghi nhanh: «Ăn lại» ngay trên màn ghi bữa (0,5 ngày), món hay ăn/yêu thích (1–1,5), nhập nhãn theo 100 g (0,5–1), quét mã vạch
   bằng `expo-camera` (1–2), công thức cá nhân (2–3).
3. Tăng kho: AI soạn công thức nháp → khớp nguyên liệu USDA → người duyệt 15–30 phút/món → `recipe_label()` tính số. Mục tiêu 50 món
   trước 22/12, 100 cuối tháng 12, 200 giữa tháng 1. 40 món đầu: cơm văn phòng 10, bún/phở/mì 8, ăn sáng 6, đồ uống 6, ăn vặt 5,
   gym 5.
4. Mỗi tuần lấy 10–20 món `other` được nhiều hồ sơ độc lập ghi nhất để biên tập. Không lưu ảnh hay tên người ăn vào danh sách này.
5. Nguồn dữ liệu: USDA (CC0) dùng ngay. Bảng thành phần thực phẩm Việt Nam 2017 và ASEAN FCD chưa có giấy phép mở, phải xin phép.
   Open Food Facts (ODbL) chỉ tra từng mã vạch, không trộn vào kho.
6. Đo: E6 100 ảnh (40 món trong kho, 25 bữa nhiều món, 20 món ngoài kho, 15 ảnh khó). E7 thêm điều kiện ≥90% món trả được kết quả
   hợp lệ, vì hiện chỉ tính sai số trên kết quả hợp lệ.

Chỉ số đủ dùng (đề xuất): ≥80% lượt ghi khớp kho chuẩn, ≥95% ghi thành công, món quen ≤10 giây, bữa mới ≤30 giây, ≤10% phải gõ
calo tay.

## 12. Ba quyết định về sự thoải mái của người dùng (13/12/2026)

Claude rà các app khác rồi chốt theo hướng ít ép buộc nhất, dùng lại luồng sẵn có.

**Tập thêm ngoài lịch.** Freeletics cho kéo buổi kế tiếp sang hôm nay và gợi ý bài giãn cơ ở ngày nghỉ. Peak Strength, Built With
Science cho thêm buổi ở ngày nghỉ. Moves gợi ý đi bộ, chạy nhẹ vào ngày nghỉ. Chốt:

- Ngày không có buổi: nút «Tập luôn buổi kế tiếp» dời buổi sắp tới sang hôm nay bằng luồng dời ngày đã có. Lịch tuần không tăng
  thêm buổi nên không tăng tải ngoài ý muốn.
- Đã xong buổi hôm nay: không tạo buổi có hướng dẫn thứ hai. Gợi ý «Ghi vận động» (đi bộ, nhảy…) nếu người dùng còn muốn vận động.
- Sàng lọc `caution` dùng chung luật trên. `stop` không có lối này.

**Đồng ý xử lý dữ liệu của hồ sơ được quản lý.** Fitbit chỉ cho phụ huynh đồng ý thay trẻ chưa đủ tuổi, đến tuổi thì trẻ tự quản.
Hồ sơ được quản lý của Nyxara là người lớn (ba mẹ), đăng nhập được bằng QR. Chốt: chính chủ tự bấm đồng ý trên máy mình lần đầu
đăng nhập. Người quản lý tạo hồ sơ và mã QR, nhưng chỉ nhập hồ sơ, sàng lọc sau khi chính chủ đã đồng ý.

**Rút lại đồng ý và tải dữ liệu.** MyFitnessPal có tải dữ liệu, xoá tài khoản và trung tâm yêu cầu quyền riêng tư. Chốt cho Nyxara:

- «Tải dữ liệu của tôi» trong Cài đặt: một file JSON gồm hồ sơ, bữa ăn, nước, cân, buổi tập, vận động tự do, trả ngay.
- «Rút lại đồng ý» trong Cài đặt: gợi ý tải dữ liệu trước, xác nhận hai bước, rồi xoá dữ liệu sức khoẻ, ăn uống, tập luyện của hồ sơ.
  Tài khoản vẫn giữ. Muốn dùng lại thì đồng ý lại từ đầu.

Nguồn: [Freeletics on-demand](https://www.freeletics.com/en/blog/posts/new-freeletics-app-feature-on-demand-training/) ·
[Freeletics nghỉ ngơi](https://www.freeletics.com/en/blog/posts/rest-day-activities/) ·
[Peak Strength](https://intercom.help/peak-strength/en/articles/11071723-how-do-i-add-bonus-workouts-to-my-training-plan) ·
[Moves](https://intercom.help/moves-app/en/articles/15705527-can-i-add-a-walk-run-or-extra-cardio-on-a-rest-day) ·
[Fitbit tài khoản trẻ em](https://support.google.com/product-documentation/answer/14874452) ·
[MyFitnessPal quyền riêng tư](https://support.myfitnesspal.com/hc/en-us/articles/34887801585549-What-are-my-Privacy-Rights)

## Nguồn khác

[Wao](https://www.wao.vn/) · [MyFitnessPal Premium](https://www.myfitnesspal.com/premium-plus) ·
[Kolia (VnEconomy)](https://vneconomy.vn/ung-dung-ai-vao-quan-ly-benh-man-tinh-giam-ap-luc-cho-he-thong-y-te.htm) ·
[Gen Z và gym (Tiền Phong)](https://tienphong.vn/mat-tien-ma-van-khong-co-cho-tap-khi-mua-the-gym-dai-han-gen-z-thay-doi-lua-chon-uu-tien-post1866987.tpo) ·
[Người trẻ tập luyện (Vietcetera)](https://vietcetera.com/vn/nguoi-tre-tap-luyen-khong-co-don-nang-luong-cong-dong-lam-nen-thoi-quen-ben-vung) ·
[Strava Year in Sport 2026 (Tom's Guide)](https://www.tomsguide.com/wellness/fitness/you-collected-6-legendary-cards-whats-new-with-stravas-personalized-year-in-sport-stats-for-2026) ·
[ACSM sàng lọc](https://pubmed.ncbi.nlm.nih.gov/26473759/) ·
Bản đầy đủ của Codex (hướng người trẻ): [docs/research/2026-12-12-thi-truong-nguoi-tre.md](../research/2026-12-12-thi-truong-nguoi-tre.md).
