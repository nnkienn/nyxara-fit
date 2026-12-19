# Chat với Trợ lý Fit: phản biện bốn AI và kế hoạch trước beta

Chốt ngày 19/12/2026. Chủ sản phẩm quyết định **dời beta kín từ 22/12 sang 29/12/2026** để làm xong phần AI trước khi mở. Tài liệu này ghi lại câu hỏi, cách rà soát, những gì đã kiểm chứng trong code, chỗ các AI bất đồng và cách chốt, kế hoạch tuần tới và danh sách việc không làm. Các nguyên tắc an toàn, dữ liệu và chế độ Đơn giản vẫn theo AGENTS.md và [04-ky-thuat-ai.md](04-ky-thuat-ai.md). Báo cáo gốc từng AI: [docs/research/2026-12-19-chat-ai-phan-bien.md](../research/2026-12-19-chat-ai-phan-bien.md). Bản trực quan: [Phản biện chat Fit](https://claude.ai/artifact/Vj5qryFYfX9ybSoFjjVmLC) (chỉ chủ sản phẩm xem được).

## 1. Quyết định

- Beta kín dời sang **29/12/2026**. Không mở beta khi việc 1–4 ở §5 chưa đạt tiêu chí. Việc 5 cũng thuộc danh sách trước beta, nhưng nếu thiếu thời gian thì cắt việc 5 trước, không cắt bốn việc đầu.
- Kết luận chung: chat thua thị trường chủ yếu vì **chưa là một cửa**, không phải vì model. Ảnh món, nhãn dinh dưỡng và ảnh cân đã có API nhưng nằm ngoài chat. Trước chuyện trải nghiệm, có hai lỗi làm beta **không có AI** nếu chạy như cấu hình đã chốt.
- Nyxara Care vẫn là ưu tiên. Dời beta không có nghĩa là lấy thêm giờ của Care.

## 2. Câu hỏi và cách rà soát

Chủ sản phẩm hỏi: thị trường app ăn uống và tập luyện có AI năm 2026 rất khắc nghiệt; trợ lý phải nói chuyện thân thiện, cho gửi ảnh và giúp người dùng thấy tiện, thoải mái nhất. Cần cải tiến gì?

| Bước | Làm gì |
|---|---|
| Vòng 1 | Claude (Opus 5.5), Codex (gpt-6.3-astra), Antigravity (Gemini) và Grok (4.7, app desktop) nhận cùng một đề, đọc code `main` ở chế độ chỉ đọc, có tra web, viết bản độc lập theo cùng khung A–F. |
| Kiểm chứng | Claude tự mở code xác nhận mọi phát hiện P0 và các điểm mới (§3). |
| Vòng 2 | Codex, Antigravity và Grok đọc bài của nhau, trả lời năm điểm còn lệch và nộp danh sách 5 việc. Cả bốn chốt cùng danh sách. |
| An toàn | Đối chiếu `git status` trước và sau mỗi lượt chạy: không AI nào sửa file. |

## 3. Đã kiểm chứng trong code

| # | Vấn đề | Bằng chứng | Mức | Ai tìm ra |
|---|---|---|---|---|
| 1 | Chủ sản phẩm đã chốt dùng API làm model chính, không tự host. Nhưng `app.state.llm` và vision chỉ được tạo khi có `llm_local_base_url`, agent chỉ chạy khi có `llm`. Không Ollama thì không chọn công cụ, ảnh trả 503. | [main.py:121-137, 207-212](../../apps/backend/app/presentation/api/main.py#L121), [coach.py:1131](../../apps/backend/app/application/coach.py#L1131), `photo_upload.py:39-43` | P0 | Codex, Antigravity |
| 2 | Trần chi phí `ai_daily_budget_usd` chỉ bật cờ cảnh báo, không tự ngắt. Trần thật hiện có là số lượt `llm_backup_daily_limit`. | [metrics.py:134](../../apps/backend/app/infrastructure/adapters/llm/metrics.py#L134), `rate_limiter.py:171-184` | P0 | Codex, Antigravity |
| 3 | Bảng giá model mặc định trống, nên `cost_usd` ghi rỗng và trần USD không đo được gì. | [config.py:70](../../apps/backend/app/config.py#L70), `metrics.py:26-29` | P0 | Grok |
| 4 | Bước viết câu mở/kết gửi nguyên tin nhắn và kết quả công cụ sang API dự phòng, chưa thấy lọc định danh. | `coach.py:1245-1261` (`coach_framing`) | P0 | Codex |
| 5 | “Sữa chua”, “canh chua” sau khi bỏ dấu khớp từ `chua` (“chưa”) nên bị coi là phủ định, không ghi bữa. | `domain/text.py:6-8`, `coach.py:1644` (`meal_blocked`) | P1, phải sửa trước beta | Codex |
| 6 | Bộ kiểm số chỉ so giá trị và đơn vị, không hiểu nghĩa. Với nguồn “đã ăn 300 kcal”, lời “còn 300 kcal” (sai nghĩa) và “ba trăm kcal” đều lọt. | `coach.py:478-496` (`reply_problems`), Codex chạy thử trực tiếp | P1 | Codex |
| 7 | Chat chỉ nhận chữ ≤400 ký tự, không có ảnh hay mic, dù backend có API ảnh món, nhãn và mặt cân. | `routes/coach.py:58`, `routes/meals.py:334, 443`, `routes/tracking.py:215` | P1 | Cả bốn |
| 8 | Đang có bản nháp thì bắt xác nhận hoặc bỏ qua trước, không cho sửa bằng câu nối tiếp (“nửa tô thôi”). Câu báo kiểu hệ thống. | `coach.py:815, 1103, 2085` | P1 | Codex, Antigravity |
| 9 | Streaming giả: tính xong cả câu rồi mới chia chữ, `sleep 35ms` mỗi cụm, thêm tới khoảng 560 ms. | [routes/coach.py:70-78](../../apps/backend/app/presentation/api/routes/coach.py#L70) | P1 | Cả bốn |
| 10 | Expo: mỗi màn gắn một `FitTabBar` riêng, mỗi bản một `useExerciseThread`, nên đổi tab là mất đoạn chat đang hiện. | `home-overview.tsx:287`, `standard-journal.tsx:544`, `workout-overview.tsx:166` | P1 | Grok |
| 11 | Chế độ Đơn giản không có lối vào chat trên web lẫn Expo. Expo không có gợi ý nhanh. Nút 👍/👎 trên Expo 36×32, nhỏ hơn 44 pt. | `web shell.tsx:57,102`, `mobile fit-tab-bar.tsx:160`, `exercise-questions.tsx:167,246` | P1 | Antigravity, Grok |
| 12 | Đặc tả hứa ghi bữa bằng giọng nói, code chưa có mic. | [00-tong-quan.md:38-39](00-tong-quan.md) | P1 | Grok |
| 13 | Gợi ý câu hỏi nhanh là 3 câu cố định theo màn, chỉ hiện khi chat trống. | `packages/shared/src/copy/standard.ts:917-922` | P1 | Cả bốn |
| 14 | Tải lại trang hoặc mở lại app thì mất đoạn chat đang hiện. Backend vẫn nhớ 6 cặp hỏi đáp + 6 dòng tóm tắt trong Redis 30 phút. | `routes/coach.py:49, 129`, `coach.py:1273` | P2 | Cả bốn |
| 15 | Nhớ dài hạn chỉ bắt 3 mục bằng regex (`spice`, `usual_dish`, `workout_time`). | `application/health/user_memory.py:75-103` | P2 | Antigravity |

**Quan sát ban đầu của Claude sai hai chỗ, đã sửa:** coach có 18 công cụ, không phải 8; đóng khung chat không làm mất lịch sử, chỉ mất khi tải lại trang hoặc đổi tab trên Expo.

**Nên giữ nguyên (cả bốn đồng ý):** chặn khẩn cấp gọi 115 trước hạn mức và model; code tính mọi con số; xem trước rồi mới ghi bữa; hoàn tác cân; gửi lại cùng mã thao tác khi rớt mạng; 18 công cụ gồm tra calo không ghi, sửa/xoá, vườn; nhớ sở thích chỉ khi người dùng xác nhận; 👍/👎 có xin phép riêng trước khi chia sẻ câu hỏi.

## 4. Chỗ bất đồng và cách chốt

| Điểm | Các bên | Chốt |
|---|---|---|
| Thẻ ảnh đầy đủ trong bong bóng chat trước beta | Claude, Antigravity, Grok (“nếu kịp”) muốn. Codex chỉ muốn nút mở luồng Nhật ký. | Trước beta chỉ làm nút. Antigravity và Grok rút đề xuất ở vòng 2 vì làm thật là cỡ L: bản nháp, món `other`, cảnh báo 409, xác nhận trên hai nền tảng. Có thể đưa lên nếu còn giờ (§6). |
| Nâng temperature lời đáp lên 0,4–0,5 | Antigravity muốn, có điều kiện. Codex và Grok không. | Giữ `temperature: 0` đến khi bộ kiểm số hiểu nghĩa (việc 3). Làm ấm giọng bằng câu mẫu, không bằng ngẫu nhiên. Sau beta A/B riêng câu mở/kết. |
| Giọng nói | Antigravity ban đầu muốn Web Speech API. | Mic bàn phím của hệ điều hành, cả bốn đồng ý. Web Speech chạy không đều trên Safari iOS PWA và Expo Go, một số trình duyệt gửi âm thanh lên máy chủ ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)). |
| Mâm cơm chung | Codex, Antigravity, Grok tự đưa ra. | Sau beta. Thêm trường tỷ lệ đã ăn vào hợp đồng chỉnh khẩu phần, không chia đều theo số người. Hiện `PhotoFactor` chỉ có 0,5–2 (`nutrition/meals.py:264-293`). |
| Giữ đoạn chat khi đổi màn | Antigravity, Grok: trước beta. Codex: sau. | Tách hai phần. Trước beta: Expo dùng chung một thread cho mọi tab, chỉ sửa client, xoá khi đổi sang hồ sơ người nhà. Sau beta: nạp lại từ Redis khi tải lại trang, vì `CoachTurn` chỉ lưu chữ còn `pending`/`undo` lưu riêng, nạp nửa vời sẽ hiện câu hỏi xác nhận mà không có nút. |

## 5. Năm việc trước beta 29/12

Theo thứ tự. Mỗi việc có tiêu chí đo được, Claude rà PASS/FAIL theo tiêu chí này.

| # | Việc | Xong khi |
|---|---|---|
| 1 | API ngoài làm model chính cho chat và ảnh. Kiểm đồng ý và lọc định danh ở tin nhắn, lịch sử, kết quả công cụ và bước viết câu mở/kết trước mọi lần gửi ra ngoài. | Với `LLM_LOCAL_BASE_URL=""` vẫn gọi đủ công cụ coach và `/meals/log/photo`. 0 lần gửi ngoài khi chưa đồng ý. 0 email, số điện thoại, tên trong payload của bộ kiểm thử. 0 câu khẩn cấp đi ra model. |
| 2 | Tự ngắt theo trần USD/ngày, tính cả retry và ảnh. Có bảng giá cho model đang cấu hình. | Model chưa có giá thì báo lỗi rõ khi khởi động. Kiểm thử chạy đồng thời, có retry và có ảnh đều không vượt trần. Hết ngân sách vẫn nhập tay và dùng câu mẫu, không lỗi 500. |
| 3 | Sửa hiểu tiếng Việt (`meal_blocked`) và siết bộ kiểm số theo nghĩa. | “Ăn sữa chua”, “canh chua” vào luồng ghi bữa. Với nguồn “đã ăn 300 kcal”, “còn 300 kcal” và “ba trăm kcal” đều bị loại. Bộ ≥40 câu đời thường (teencode, không dấu, nhiều việc một tin) đúng công cụ ≥90%, 0 ghi sai hoặc bịa số. |
| 4 | Làm mềm giọng: mỗi lời một ý, tối đa một câu hỏi lại, bỏ câu kiểu hệ thống, nạp bối cảnh trong ngày (không định danh). Bỏ streaming giả, hiện trạng thái chờ thật. | Giọng ≥8/10 theo rubric đợt O. Không còn sleep nhân tạo. Golden coach ≥90% đúng công cụ, 0 bịa số. |
| 5 | Nút chụp món ngay cạnh ô chat (web + Expo), mở luồng chụp ảnh sẵn có của Nhật ký. Ô nhập gợi ý dùng mic bàn phím. Expo dùng chung một đoạn chat cho mọi tab. | Chụp → xem trước → xác nhận ≤30 giây trên Safari iOS, Chrome Android, Expo Go. Gửi lại cùng mã không ghi trùng. Đổi tab Expo vẫn còn đoạn chat và nút xác nhận; đổi hồ sơ người nhà thì đoạn chat được xoá. |

Thứ tự triển khai đề xuất: việc 1 và 2 trước (cùng chạm `main.py`, `metrics.py`, `rate_limiter.py`), rồi 3 và 4 (cùng `coach.py`, nên một người làm), cuối cùng 5 (client). Trước khi mở beta chạy lại cổng an toàn và riêng tư theo [04 §8](04-ky-thuat-ai.md#8-trình-tự-kp-và-mốc-2212) trên cấu hình beta.

## 6. Còn giờ trước 29/12 thì làm tiếp

Đây là đề xuất, chủ sản phẩm duyệt từng mục. Chỉ bắt đầu khi việc 1–5 đã PASS.

| Thứ tự | Việc | Lợi ích | Công sức |
|---|---|---|---|
| a | Nút 👍/👎 trên Expo ≥44 pt, gợi ý câu hỏi nhanh trên Expo | Đúng chuẩn chạm, ít gõ | S |
| b | Sửa bản nháp bằng câu nối tiếp: “bỏ trứng”, “nửa tô thôi”, “thêm ly trà” | Hội thoại tự nhiên, không phải nhập lại | M |
| c | Gợi ý trả lời nhanh do backend chọn theo giờ, nhật ký hôm nay và kết quả vừa rồi | Ít gõ, người lớn tuổi bấm là xong | M |
| d | Lối “Hỏi Fit” cho chế độ Đơn giản: chữ ≥20 pt, nút ≥56 px, tối đa hai nút, xác nhận mọi thay đổi | Người lớn tuổi tự dùng được | M |
| e | Thẻ ảnh ngay trong bong bóng chat: chụp hoặc chọn ảnh, sửa phần ăn, xác nhận tại chỗ; rồi nhãn dinh dưỡng và ảnh cân | Làm xong cả bữa trong một cuộc trò chuyện | L |

## 7. Sau beta

| Việc | Ghi chú |
|---|---|
| Nạp lại chat khi tải lại trang | Khôi phục cả việc đang chờ xác nhận và hoàn tác, kiểm quyền theo phiên, xoá khi rút đồng ý hoặc đăng xuất. |
| Streaming thật cho phần lời model | Chỉ hiện chữ đã qua bộ kiểm. Không đẩy chữ thô của model ra màn hình. |
| Mâm cơm chung, chỉ tính phần của mình | Xem §9. |
| Hỏi một câu về phần khó thấy | Nước béo, mỡ hành, độ ngọt trà sữa, topping. Gắn với bộ đo E6. |
| “Fit đang nhớ gì?” | Xem và xoá từng mục ngay trong chat. Mở rộng 5–6 nhóm ký ức có cấu trúc (kiêng, nơi hay ăn, chấn thương cần tránh, giờ tập, mức cay), chỉ lưu khi người dùng bấm xác nhận. |
| Nhắc chủ động | Tối Chủ nhật, theo số đã tính, có nút tắt, không kê thực đơn, không nhắc cân nặng trên màn hình khoá. |
| Temperature cho câu mở/kết | A/B sau khi bộ kiểm số hiểu nghĩa. Tool calling luôn ở 0. |
| Nhập giọng nói trong app | Sau khi đo được nhu cầu. Không gọi STT cloud khi chưa có đồng ý. |
| Con chụp hộ bữa của bố mẹ | Qua mục Gia đình sẵn có, theo quyền hồ sơ. |

## 8. Thị trường 2026

Ảnh, giọng nói và coach hội thoại đã là mặc định, không còn là điểm khác biệt. Khoảng trống còn lại: độ đúng với món Việt, sửa kết quả bằng lời và làm xong việc ngay trong chat. Phần lớn bảng dưới là tính năng hãng công bố, chưa phải kiểm định độc lập.

| Tính năng | Ai làm | Nguồn |
|---|---|---|
| Ghi bữa và buổi tập trong hội thoại bằng chữ, ảnh, tệp; nhớ sở thích, chấn thương, người dùng xem và xoá được; 9,99 USD/tháng | Google Health Coach (Gemini) | [Google Help](https://support.google.com/googlehealth/answer/16961408?hl=en), [TechCrunch](https://techcrunch.com/2026/05/07/googles-9-99-per-month-ai-health-coach-launches-may-19/) |
| Chụp ảnh món, nói nhiều món một lượt, Nutrition Coach; ảnh và mã vạch vào gói trả phí ở vài nước; chỉ tiếng Anh | MyFitnessPal (đã mua Cal AI) | [Voice Log](https://support.myfitnesspal.com/hc/en-us/articles/30332897072269-How-to-log-food-with-your-voice), [Nutrition Coach](https://support.myfitnesspal.com/hc/en-us/articles/45212266254221-Introducing-Nutrition-Coach-Your-Nutrition-Assistant) |
| Ảnh kèm chữ mô tả, đọc nhãn dinh dưỡng bằng ảnh | MacroFactor | [AI Food Logging](https://help.macrofactorapp.com/en/articles/258-ai-food-logging) |
| Ảnh món hỏi thêm dầu, sốt | Cronometer, Lose It (Snap It) | [Cronometer](https://support.cronometer.com/hc/en-us/articles/39013533811092-Mobile-Photo-Logging), [Lose It](https://loseit.zendesk.com/hc/en-us/articles/47771695186580-How-to-Use-Snap-It) |
| Chọn phong cách trò chuyện, giờ hỏi thăm, xem và xoá ký ức | Oura Advisor | [Oura](https://support.ouraring.com/hc/en-us/articles/39512345699219-Oura-Advisor) |
| Ký ức có kiểm soát, tổng kết cuối ngày | WHOOP Coach | [WHOOP](https://support.whoop.com/s/article/How-to-Use-the-AI-Powered-WHOOP-Coach?language=en_US) |
| Ảnh, giọng nói, món Việt, tiếng Việt | Wao, Calobo, the Meal | [Wao](https://apps.apple.com/vn/app/wao-calorie-counter-tracker/id6737834587), [Calobo](https://apps.apple.com/co/app/calobo-%C4%91%E1%BA%BFm-calo-b%E1%BA%B1ng-ai/id6793072102), [the Meal](https://apps.apple.com/vn/app/the-meal-calo-dinh-d%C6%B0%E1%BB%A1ng/id6747251065) |
| Ảnh ước tính thiếu trung bình 252–345 kcal/bữa (khoảng 33%) trên 102 bữa cân | Nghiên cứu độc lập trên Cal AI, MyFitnessPal, Lose It, Appediet | [Healio 04/08/2026](https://www.healio.com/news/primary-care/20260804/ai-photobased-calorietracking-tools-underestimate-them-by-33) |

## 9. Điểm khác biệt cho người Việt: mâm cơm chung

Codex, Antigravity và Grok cùng tự đưa ra ý này. App quốc tế gần như đều coi một ảnh là đĩa của một người. Bữa Việt thường là mâm gia đình hoặc bàn gọi chung, chụp lên là bị cộng cả mâm.

> **Bạn:** (ảnh mâm cá kho, canh chua, rau luộc, cơm)
> **Fit:** Mâm này mình ăn chung đúng không? Bạn chọn phần của bạn thôi nha. Cá kho, bạn ăn mấy phần?
> **[Không ăn] [1/4] [1/3] [1/2]**
> **Bạn:** 1 chén cơm, không uống canh.
> **Fit:** Mình để cơm, cá kho và rau vào bản nháp rồi, bạn xem lại trước khi lưu nhé.

- Model chỉ tách món trên mâm. Backend nhân tỷ lệ người dùng chọn theo công thức đã duyệt, không chia đều theo số người.
- Hỏi đúng một thứ ảnh không thấy (mỡ hành, nước mắm, trà đá đường).
- Grok thêm: cùng đoạn chat nối sang buổi tập chiều, gối đang báo đau thì đổi bài. Chỉ gọi công cụ sẵn có (`nutrition_today`, `today_workout`, `report_pain`), số do code tính, đổi bài vẫn hỏi xác nhận. Model không tự kê bữa tối hay tự sửa lộ trình từ ảnh mâm.

## 10. Giọng Fit

Xưng “mình”, gọi “bạn”. Mỗi lời một ý chính, tối đa một câu hỏi tiếp. Không khen thừa, không câu kiểu hệ thống như “Bạn xác nhận hoặc bỏ qua đề xuất đang mở trước nha.”

| Người dùng | Fit trả lời |
|---|---|
| Hôm nay mình lỡ ăn nhiều quá | Một bữa không quyết định cả tuần đâu bạn. Mình xem lại hôm nay cùng bạn nhé? |
| Ăn tô phở mà bỏ nửa bánh | Mình để nửa phần bánh phở nhé. Phần thịt bạn ăn hết không? |
| Mệt quá, nay nghỉ được không? | Bạn muốn nghỉ hôm nay hay dời buổi tập sang hôm khác? |

Câu cuối chỉ dùng sau khi đã qua kiểm tra an toàn, mọi thay đổi lịch vẫn cần xác nhận.

## 11. Không làm

- Chấm tư thế tập qua ảnh hoặc video: ảnh 2D thiếu diễn biến động tác, khuyên sai là chấn thương.
- Để model tự tính kcal hay macro, tự chỉnh mục tiêu, kê thực đơn, đánh giá chấn thương, khuyên tập bù.
- Coach y tế, đọc kết quả xét nghiệm.
- Gửi ảnh hay chat ra API ngoài khi chưa có đồng ý riêng. Xoá EXIF chưa phải đã hết định danh trong ảnh (Luật 91/2025/QH15, NĐ 356/2025).
- Đẩy thẳng chữ thô của model ra màn hình trước khi bộ kiểm duyệt xong.
- Tự lưu ký ức ngầm, lưu vĩnh viễn chat thô, ảnh, âm thanh.
- Giọng nói thời gian thực, chụp cơ thể chấm % mỡ: tốn gấp nhiều lần giá gói Pro và gây áp lực ngoại hình.
- Gọi thêm model chỉ để khen sau mỗi lần ghi nước.
- Làm “bạn tâm giao” cảm xúc.
- Quảng cáo chụp ảnh ra calo chính xác tuyệt đối. Đo nội bộ 14/12 chỉ 2–3/12 ảnh Nutrition5k trả đủ gram và kcal.
- Đua kho hai triệu món: 50–200 món Việt đúng, có xác nhận khẩu phần thắng hơn.
- Nhắc chủ động dày đặc: WHOOP làm được vì có dữ liệu đeo 24/7, Nyxara chưa có.
- Fine-tune, CRAG mới, multi-agent trong tuần này.

## 12. Còn chờ chủ sản phẩm quyết

- Duyệt từng mục ở §6 nếu còn giờ.
- Provider, model và key API cho beta (env máy chủ, không commit), cùng giá token để điền `AI_PRICES_PER_MILLION`.
- Mức `ai_daily_budget_usd` cho beta (mặc định hiện là 5 USD/ngày).
- Mốc 50 món duyệt đang ghi “trước 22/12” ở AGENTS.md §8 và docs/giao-codex.md: giữ hay dời theo beta.

## 13. Prompt triển khai từng phần

Mỗi việc một prompt, giao cho một agent làm trong worktree riêng theo quy trình ở `~/.codex/AGENTS.md`: `git worktree add .worktrees/<task> -b codex/<task>` từ `main`, chạy `codex exec -C .worktrees/<task> -s workspace-write -o .worktrees/<task>.result.md - < prompt.md`. Agent không commit, merge hay push. Claude rà PASS/FAIL theo cột “Xong khi” ở §5, tự chạy test và đọc diff.

**Trước khi giao:** commit file này cùng AGENTS.md, CLAUDE.md, 04 và báo cáo research, vì worktree mới không thấy file chưa commit. Việc 1 và 2 cùng chạm `main.py` nên giao tuần tự (2 sau khi 1 PASS) hoặc giao cùng một agent. Việc 3 và 4 cùng chạm `coach.py`, làm tuần tự 3 rồi 4. Việc 5 chỉ chạm client, chạy song song được với 3–4.

Quy tắc chung đã nằm trong từng prompt để copy được riêng lẻ.

### Việc 1: API ngoài làm model chính

```text
Đọc AGENTS.md, docs/product/05-chat-ai.md (§3 mục 1 và 4, §5 việc 1, §11) và docs/product/04-ky-thuat-ai.md §2 trước khi sửa.

Mục tiêu: chủ sản phẩm đã chốt 18/12 dùng API bên thứ ba làm model chính cho coach và ảnh món, không tự host Ollama.
Hiện code coi API chỉ là dự phòng, nên khi để trống LLM_LOCAL_BASE_URL thì coach không chọn công cụ và ảnh trả 503.

Hiện trạng cần đọc end-to-end trước:
- apps/backend/app/presentation/api/main.py: llm_http, app.state.llm, app.state.food_tracking_vision chỉ tạo khi có llm_local_base_url (khoảng dòng 121–137, 207–212); app.state.llm_backup là OpenAICompatibleLLM tới llm_backup_base_url.
- apps/backend/app/application/coach.py: coach_answer chỉ gọi run_agent khi có llm (khoảng dòng 1131); coach_framing (khoảng 1214–1262) gửi nguyên tools.message và kết quả công cụ sang backup.
- apps/backend/app/application/health/ai_preferences.py: AIBackup.backup_for trả model chỉ khi hồ sơ đã đồng ý đúng phiên bản thông báo.
- apps/backend/app/presentation/api/photo_upload.py local_vision(); routes/meals.py (photo, foods/labels/photo), routes/tracking.py (ảnh cân).
- apps/backend/app/config.py: llm_vision_model đang buộc với llm_local_base_url (khoảng dòng 158).

Việc cần làm:
1. Sửa đúng chỗ chọn model để coach dùng model API (qua AIBackup.backup_for theo hồ sơ) cho cả bước chọn công cụ lẫn câu mở/kết khi không có model nội bộ. Hồ sơ chưa đồng ý hoặc chưa cấu hình API: đi luồng không LLM hiện có (lệnh rõ ràng, câu mẫu, nhập tay), không lỗi 500. Không tạo luồng song song, không đổi tên hàng loạt "backup".
2. Ảnh món, nhãn và ảnh cân: thay local_vision() bằng một hàm chọn vision theo hồ sơ: nội bộ nếu có, không thì vision của API khi hồ sơ đã đồng ý. Thêm biến môi trường cho model ảnh của API (khai báo ở config.py, validate cùng cụm llm_backup_*, ghi vào file env mẫu nếu repo có). Chưa đồng ý thì trả PhotoUnavailable với lời mời bật đồng ý hoặc nhập tay.
3. Viết MỘT hàm lọc định danh dùng chung cho mọi payload ra API ngoài: tin nhắn hiện tại, lịch sử, tóm tắt, kết quả và lỗi công cụ, prompt câu mở/kết. Bỏ email, số điện thoại, tên hồ sơ và tên người nhà. Gọi nó ở một điểm mà mọi lần gửi ngoài đều đi qua, không rải từng chỗ.
4. Giữ chặn khẩn cấp trước hạn mức và model; lượt khẩn cấp cũ không được đi ra model.
5. Đánh dấu mỗi hàm viết mới hoặc sửa logic bằng comment "# nnkienn: <tên thay đổi>" ngay dòng trên.

Test (chỉ test phần sửa): thêm test ở tests/unit hoặc tests/integration cho: (a) không Ollama + hồ sơ đã đồng ý → coach gọi được công cụ và /meals/log/photo chạy; (b) chưa đồng ý → 0 request ra API ngoài, vẫn trả lời bằng luồng không LLM; (c) payload ra ngoài chứa 0 email, 0 số điện thoại, 0 tên hồ sơ; (d) câu khẩn cấp không đi ra model.
Chạy: make test BACKEND_FILES="<các file test đã thêm/sửa>" và make lint BACKEND_FILES="<các file đã sửa>". Nếu đổi schema API thì make openapi.

Không commit, không merge, không push. Báo cáo: nguyên nhân gốc, file đã sửa, code cũ đã xoá, lệnh test và kết quả, việc còn thiếu.
```

### Việc 2: Tự ngắt theo trần chi phí

```text
Đọc AGENTS.md, docs/product/05-chat-ai.md (§3 mục 2–3, §5 việc 2) trước khi sửa. Việc 1 (API làm model chính) đã xong trên nhánh này.

Mục tiêu: không có người trực admin, nên chi phí AI phải tự ngắt khi chạm trần USD/ngày. Hết ngân sách thì app vẫn dùng được bằng nhập tay và câu mẫu.

Hiện trạng cần đọc:
- apps/backend/app/infrastructure/adapters/llm/metrics.py: cost() khoảng dòng 26–29 trả None khi model không có giá; khoảng dòng 107–134 chỉ bật cờ cost_alert khi vượt ai_daily_budget_usd.
- apps/backend/app/config.py: ai_prices_per_million mặc định {} (khoảng dòng 70), ai_daily_budget_usd mặc định 5.
- apps/backend/app/infrastructure/adapters/auth/rate_limiter.py reserve_backup_call (khoảng dòng 171–184) và main.py reserve_backup_call: trần hiện có chỉ là số lượt llm_backup_daily_limit.

Việc cần làm:
1. Khi cấu hình API, mọi model chat và ảnh đang dùng phải có giá trong ai_prices_per_million; thiếu thì báo lỗi rõ lúc khởi động (validator ở config.py), không âm thầm ghi cost rỗng.
2. Cầu dao tự ngắt dùng lại chỗ giữ lượt đang có (reserve trước mỗi request ra API): giữ trước chi phí ước tính tối đa của lần gọi, đối soát lại bằng chi phí thật sau khi có usage, cộng dồn theo ngày theo múi giờ cấu hình. Tính cả retry, câu mở/kết và ảnh. An toàn khi nhiều request đồng thời (dùng Redis nguyên tử như limiter hiện có).
3. Chạm trần: ngừng gọi API ngoài, coach và ảnh rơi về luồng không LLM với câu báo thân thiện, không lỗi 500, nhập tay vẫn lưu được. Ghi log cảnh báo một lần mỗi ngày; giữ cờ cost_alert cho admin.
4. Không tạo nguồn cấu hình thứ hai cho cùng trần. Nếu trần số lượt và trần USD cùng tồn tại, ghi rõ trong báo cáo chúng phối hợp thế nào.
5. Đánh dấu "# nnkienn: <tên thay đổi>" trên mỗi hàm mới hoặc sửa logic.

Test: model thiếu giá → khởi động lỗi; 20 request đồng thời có retry và ảnh không vượt trần; chạm trần → coach trả câu mẫu, POST bữa nhập tay vẫn 2xx; sang ngày mới thì mở lại.
Chạy: make test BACKEND_FILES="<file test>" và make lint BACKEND_FILES="<file đã sửa>".

Không commit, không merge, không push. Báo cáo theo mục 8 AGENTS dùng chung: nguyên nhân gốc, file sửa, code cũ đã xoá, test, việc còn thiếu.
```

### Việc 3: Hiểu tiếng Việt và bộ kiểm số

```text
Đọc AGENTS.md, docs/product/05-chat-ai.md (§3 mục 5–6, §5 việc 3) trước khi sửa.

Mục tiêu: coach ghi đúng câu đời thường tiếng Việt và không để lời model nói sai số.

Lỗi đã tái hiện:
- apps/backend/app/domain/text.py terms() bỏ dấu; apps/backend/app/application/coach.py meal_blocked() (khoảng dòng 1644) có \bchua\b nên "sữa chua", "canh chua" bị coi là phủ định "chưa".
- reply_problems() (khoảng dòng 478–496) chỉ so giá trị và đơn vị: với nguồn "Bạn đã ăn 300 kcal", lời "Bạn còn 300 kcal" (sai nghĩa) và "Bạn còn ba trăm kcal" (số bằng chữ) đều lọt.

Việc cần làm:
1. Sửa nhận diện phủ định ở gốc: phân biệt "chưa" và "chua" bằng chữ có dấu khi người dùng gõ có dấu; với câu không dấu thì chỉ coi "chua" là phủ định khi đứng ở vị trí phủ định (vd. "chua an", "chua uong"), không khi là một phần tên món đã biết. Không thêm danh sách ngoại lệ từng món.
2. Bộ kiểm số: nhận cả số viết bằng chữ tiếng Việt cho các đại lượng đo (kcal, g, kg, ml, phút, hiệp, lần); đối chiếu số kèm vai trò (đã ăn, còn lại, mục tiêu…) với nguồn đã tính, không chỉ giá trị. Số đếm phi đo lường vẫn được phép theo 04 §3.
3. Thêm bộ ≥40 câu đời thường vào bộ đo coach hiện có (apps/backend/app/presentation/cli/eval_coach.py hoặc file golden nó đọc): teencode, không dấu, nhiều việc trong một tin, món có chữ "chua", nước lọc và đồ uống có calo, câu hỏi và câu phủ định. Mỗi câu có công cụ mong đợi.
4. Đánh dấu "# nnkienn: <tên thay đổi>" trên mỗi hàm mới hoặc sửa logic.

Test: unit cho meal_blocked và reply_problems với đúng các câu ở trên (cả có dấu và không dấu); chạy bộ 40 câu, báo tỉ lệ đúng công cụ (ngưỡng ≥90%) và số lần ghi sai hoặc bịa số (ngưỡng 0).
Chạy: make test BACKEND_FILES="tests/unit/<file>" ; make lint BACKEND_FILES="<file đã sửa>" ; bộ đo coach theo lệnh của eval_coach.

Không commit, không merge, không push. Báo cáo: nguyên nhân gốc, file sửa, code cũ đã xoá, kết quả bộ đo có mẫu số.
```

### Việc 4: Làm mềm giọng, bỏ streaming giả

```text
Đọc AGENTS.md, docs/product/05-chat-ai.md (§5 việc 4, §10 Giọng Fit, §11) và docs/product/04-ky-thuat-ai.md §3 trước khi sửa. Việc 3 đã xong trên nhánh này.

Mục tiêu: Fit nói như người, ngắn và ấm, không câu kiểu hệ thống; người dùng thấy tiến trình thật thay vì chờ chữ giả.

Hiện trạng cần đọc:
- apps/backend/app/application/coach.py: các câu mẫu sau công cụ, combine (khoảng dòng 1322–1354), câu "Bạn xác nhận hoặc bỏ qua đề xuất đang mở trước nha." (khoảng dòng 815, 1103, 2085), coach_framing, prompts ở apps/backend/app/application/prompts/coach.py (COACH_AGENT_V4, COACH_FRAME_V1 và bản tiếng Anh).
- apps/backend/app/presentation/api/routes/coach.py answer_stream (khoảng dòng 70–78): chia chữ sau khi tính xong, sleep 0.035 mỗi cụm.
- packages/shared/src/api/client.ts sendCoachMessage: đọc NDJSON progress/text/answer.

Việc cần làm:
1. Viết lại câu mẫu theo §10: xưng "mình", gọi "bạn", mỗi lời một ý chính, tối đa một câu hỏi tiếp, không khen thừa. 2–3 biến thể theo trạng thái cho các câu dùng nhiều (bữa vừa ghi, calo còn nhiều/ít, cân, nước, buổi hôm nay, ngày nghỉ, ngoài phạm vi, đang có bản nháp). Làm cả bản tiếng Anh tương ứng.
2. Nạp vào ngữ cảnh model một dòng bối cảnh trong ngày đã tính sẵn (calo còn lại, buổi hôm nay, lần tưới), không định danh. Giữ temperature 0.
3. Bỏ sleep giả trong answer_stream. Phát sự kiện progress theo bước thật ("đang xem nhật ký", "đang tra món", "đang đọc ảnh") khi bắt đầu từng công cụ; phần lời chỉ gửi khi đã qua bộ kiểm. Giữ client cũ đọc được (cùng loại sự kiện), cập nhật copy hiển thị bước nếu cần.
4. Đánh dấu "# nnkienn: <tên thay đổi>" trên mỗi hàm mới hoặc sửa logic.

Test: unit cho biến thể câu theo trạng thái; test route không còn asyncio.sleep nhân tạo và progress đến trước answer; chạy golden coach (≥90% đúng công cụ, 0 bịa số) và bộ chấm giọng theo rubric đợt O nếu có, báo điểm trên thang 10.
Chạy: make test BACKEND_FILES="<file test>" ; make lint BACKEND_FILES="<file đã sửa>" ; pnpm --filter @nyxara-fit/shared typecheck nếu sửa client.ts.

Không commit, không merge, không push. Báo cáo kèm 10 cặp hỏi–đáp trước/sau để chủ sản phẩm đọc giọng.
```

### Việc 5: Nút chụp món trong chat, mic bàn phím, giữ đoạn chat trên Expo

```text
Đọc AGENTS.md (đặc biệt chế độ Đơn giản và §5 ảnh), docs/product/05-chat-ai.md (§3 mục 7, 10; §4 dòng "Giữ đoạn chat"; §5 việc 5) trước khi sửa. Chỉ sửa client web, Expo và packages/shared; không đổi API backend.

Mục tiêu: từ khung chat chụp được món trong một chạm, và trên Expo đổi tab không mất đoạn chat.

Hiện trạng cần đọc:
- Web: apps/web/src/modules/exercises/pages/exercise-questions.tsx (composer khoảng dòng 233–246), mở từ apps/web/src/components/layout/shell.tsx; luồng chụp ảnh Nhật ký ở apps/web/src/modules/journal/meal-capture.tsx và components/meal-recognition.tsx; Expo ở apps/mobile/src/modules/journal/components/journal-camera.tsx.
- Expo: apps/mobile/src/modules/exercises/components/exercise-questions.tsx (useExerciseThread, ExerciseChat), apps/mobile/src/components/navigation/fit-tab-bar.tsx. FitTabBar đang được gắn riêng ở home-overview.tsx, standard-journal.tsx, workout-overview.tsx, workout-session.tsx nên mỗi màn có thread riêng.
- Copy: packages/shared/src/copy/standard.ts và english.ts mục coach.

Việc cần làm:
1. Thêm nút chụp món cạnh ô nhập (web + Expo), có tên truy cập, vùng chạm ≥44 pt. Bấm là mở đúng luồng chụp hoặc chọn ảnh sẵn có của Nhật ký (xem trước → xác nhận), xong quay lại chat. Không viết luồng ảnh mới. Ảnh vẫn xoá EXIF và nén như luồng cũ.
2. Placeholder ô nhập gợi ý bấm mic trên bàn phím để nói (vi + en). Không thêm thư viện nhận giọng nói.
3. Expo: chuyển thread chat lên một chỗ dùng chung cho mọi tab (provider ở layout gốc hoặc nơi phù hợp sẵn có), bỏ thread riêng theo từng màn. Giữ được nút xác nhận/hoàn tác của lượt đang chờ. Xoá thread khi đổi sang hồ sơ người nhà, đăng xuất hoặc rút đồng ý.
4. Không đổi giao diện chế độ Đơn giản trong việc này.
5. Đánh dấu "// nnkienn: <tên thay đổi>" (TS) hoặc "{/* nnkienn: ... */}" (JSX) trên mỗi component/hàm mới hoặc sửa logic.

Kiểm: pnpm -r --if-present typecheck (chỉ báo lỗi ở file đã sửa); make web-test nếu chạm test web; thử tay trên PWA màn hẹp và Expo Go: chụp → xem trước → xác nhận ≤30 giây, gửi lại không trùng, đổi tab vẫn còn đoạn chat và nút xác nhận, đổi hồ sơ người nhà thì chat trống.

Không commit, không merge, không push. Báo cáo kèm ảnh chụp màn hình trước/sau nếu chụp được.
```

### Nếu còn giờ (§6), chỉ giao khi chủ sản phẩm duyệt mục đó

Mỗi prompt dưới đây dùng chung phần đầu và phần cuối như các việc trên: đọc AGENTS.md và 05 §6 trước, đánh dấu `nnkienn`, chỉ test phần sửa, không commit/merge/push, báo cáo đủ nguyên nhân gốc, file sửa, code xoá, test.

```text
[6a] Expo: nút 👍/👎 trong apps/mobile/src/modules/exercises/components/exercise-questions.tsx đạt vùng chạm ≥44 pt (hiện khoảng 36×32); thêm gợi ý câu hỏi nhanh như web (dùng t.coach.quickQuestions theo màn). Kiểm: typecheck, thử Expo Go với chữ lớn.
```

```text
[6b] Cho sửa bản nháp bằng câu nối tiếp ("bỏ trứng", "nửa tô thôi", "thêm ly trà", "2 quả thôi") khi đang có memory.pending, thay vì báo "xác nhận hoặc bỏ qua trước" (apps/backend/app/application/coach.py khoảng dòng 815, 850–874, 1103, 2085). Sửa xong vẫn hiện xem trước mới và chờ xác nhận; code tính lại số. Test: unit cho từng câu trên, không ghi khi chưa xác nhận, gửi lại cùng mã không trùng.
```

```text
[6c] Backend trả 2–3 gợi ý trả lời nhanh trong CoachAnswer (trường mới, ví dụ suggested_replies) chọn theo giờ, nhật ký hôm nay và kết quả lượt vừa rồi (vd. sau khi ghi bữa: "Còn bao nhiêu calo?", "Sửa bữa vừa rồi"). Web và Expo chỉ hiển thị, bấm là gửi. Bỏ quickQuestions cố định nếu được thay thế hoàn toàn. Chạy make openapi, cập nhật kiểu dùng chung. Test: unit chọn gợi ý theo trạng thái; typecheck client.
```

```text
[6d] Lối "Hỏi Fit" cho chế độ Đơn giản trên web và Expo theo AGENTS.md: chữ ≥20 pt, nút ≥56 px, tối đa hai nút mỗi màn (Chụp bữa ăn · Hỏi bằng câu có sẵn), có chữ "Quay lại", xác nhận mọi thay đổi, không thuật ngữ macro. Hiện chế độ Đơn giản không có lối vào chat (web shell.tsx, Expo home-overview.tsx nhánh simple không gắn FitTabBar). Kiểm: thử bác Hoa đi hết luồng trên PWA và Expo Go với chữ lớn.
```

```text
[6e] Thẻ ảnh ngay trong bong bóng chat: đính ảnh trong composer → gọi /meals/log/photo sẵn có → hiện thẻ xem trước trong bong bóng (đổi cỡ, món other có nút Ước tính, cảnh báo 409, xác nhận) → lưu. Dùng lại component xem trước của Nhật ký, không viết bản thứ hai. Sau đó mới thêm nhãn dinh dưỡng (/foods/labels/photo) và ảnh cân. Test: integration chụp → xác nhận → bữa có trong nhật ký đúng một lần; typecheck; thử Safari iOS, Chrome Android, Expo Go.
```

## 14. Rà sau khi Gemini báo đã sửa xong (Grok, 19/12 tối)

Gemini báo đã sửa toàn bộ lỗi trong file này. Grok rà working tree chưa commit, đọc diff, chạy test và đối chiếu cột “Xong khi” ở §5. Không sửa code. Không có báo cáo Gemini trong repo. `make test` chạy bằng `COMPOSE="podman compose"` vì máy này dùng Podman.

**Kết luận: chưa đạt để mở beta.** Gemini đã sửa nhiều lỗi P0/P1, nhưng tuyên bố “xong toàn bộ” không đứng được trước tiêu chí §5. Bộ test backend đang đỏ, việc 4–5 chưa đo đủ, và có phần §6 làm trước khi chủ sản phẩm duyệt. Beta chỉ mở khi việc 1–4 PASS. Hiện chưa việc nào đủ cột “Xong khi”.

### 14.1 Kết luận theo năm việc trước beta

| Việc | Kết quả | Lý do |
|---|---|---|
| 1. API làm model chính + lọc định danh | Gần đạt, chưa PASS | Không Ollama thì coach và ảnh đi API khi đã đồng ý; chưa đồng ý thì 0 request ngoài; câu khẩn cấp không ra model. Test mới `test_api_primary*` xanh. Test cũ `test_coach_backup_sends_turn_context_without_history_pii` đỏ trên máy đang có Ollama. Tên một từ viết thường (`lan`) vẫn lọt. |
| 2. Trần USD tự ngắt | Chưa PASS | Có validator giá, cầu dao Redis, fallback câu mẫu/nhập tay. Test cầu dao xanh khi chạy riêng, đỏ khi chạy cả suite (`dense` không chạy được vì đã chạm trần). Chủ sản phẩm vẫn chưa chốt giá token và mức ngân sách. |
| 3. Tiếng Việt + bộ kiểm số | Đạt phần chữ đã nêu, còn lỗ | “sữa chua”, “canh chua” vào ghi bữa. “còn 300 kcal” và “ba trăm kcal” bị loại. Bộ 50 câu đời thường: 50/50 đúng công cụ, 0 ghi sai, 0 bịa số — nhưng chạy không LLM. Còn lọt: `300 kcal` không vai trò, và `calories`. |
| 4. Giọng + bỏ streaming giả | FAIL tiêu chí đo | Đã bỏ `sleep`, có progress thật, câu mẫu ấm hơn, `temperature` vẫn 0. Chưa chấm giọng ≥8/10, chưa chạy golden coach với model. |
| 5. Nút chụp, mic bàn phím, giữ chat Expo | FAIL tiêu chí đo | Code có nút ảnh, placeholder mic, `CoachThreadProvider`. Chưa thử Safari iOS / Chrome Android / Expo Go. Việc 5 yêu cầu mở luồng Nhật ký; bản này làm luôn thẻ ảnh trong chat (6e). |

### 14.2 Đã kiểm trong code

Việc 1–2 có xương sống đúng hướng:

- `select_coach_llm` dùng API khi không có model nội bộ, qua `AIBackup.backup_for`.
- Ảnh đi `select_vision`: nội bộ nếu có, không thì vision API khi đã đồng ý.
- `ExternalClient` lọc email, số điện thoại, tên trước mọi lần gửi ngoài.
- Thiếu giá model thì `Settings` báo lỗi lúc khởi động.
- Cầu dao giữ trước cận trên chi phí, đối soát `usage`, hết ngân sách thì coach về câu mẫu, nhập tay vẫn lưu.

Việc 3 sửa đúng gốc `meal_blocked`: có dấu thì chỉ “chưa” mới là phủ định; không dấu thì “chua” chỉ phủ định khi đứng trước động từ như “an/uong”.

Việc 4: `answer_stream` không còn chia chữ giả. Client đọc được `progress.step`.

### 14.3 Chỗ Gemini làm lệch đề

**Làm quá phạm vi trước khi 1–5 PASS.** §6 chỉ bắt đầu khi chủ sản phẩm duyệt từng mục. Working tree đã có 6a (👍/👎 ≥44 pt), 6b (sửa nháp bằng “nửa tô thôi”), 6c (`suggested_replies`), 6d (Hỏi Fit chế độ Đơn giản), 6e (thẻ ảnh, nhãn, cân trong bong bóng). Việc 5 còn ghi rõ: không đổi giao diện Đơn giản.

**Việc 5 bị thay bằng 6e.** Đề chốt trước beta chỉ là nút mở luồng chụp sẵn có. Thẻ ảnh trong chat là cỡ L, đúng chỗ vòng 2 đã rút.

**Chế độ Đơn giản vẫn lộ thuật ngữ.** `SimpleAskFit` hiện nguyên `answer.message` từ backend, trong đó còn `kcal`. Copy Đơn giản không được dùng calo/macro.

**Test cũ bị gãy vì sửa API nội bộ mà không cập nhật test.**

- `DishEstimator._trial` đổi `allow_backup` thành `backup_embedder` → `test_dish_estimator` đỏ.
- `emit_progress` gọi `tools.on_progress` trên `Mock()` → test hướng dẫn tập đỏ.
- `generated.ts` thêm `suggested_replies` bằng tay, không thấy chạy `make openapi`.

### 14.4 Kết quả lệnh đã chạy

- `make lint`: xanh.
- `pnpm -r --if-present typecheck`: xanh.
- `make web-test`: 23/23.
- Bộ câu đời thường `--casual`: 50/50, 0 ghi sai, 0 bịa số, không LLM.
- Bộ test mới việc 1–4 (chạy riêng): 3 failed, 91 passed. Ba ca đỏ: `test_food_history_and_portion_edit` (API lịch sử trả thêm `goal_paused` / `macro_progress`, test cũ chưa cập nhật); `test_photo_meal_log` (máy đang có Ollama nên ảnh trả 200 thay vì 503); `test_coach_backup_sends_turn_context_without_history_pii` (có model nội bộ nên câu mở/kết không đi API dự phòng).
- `make test` cả backend: **24 failed, 372 passed, 2 errors**.

Một phần đỏ đến từ máy đang có `LLM_LOCAL_BASE_URL` (ảnh không còn 503, embedding đi Ollama). Phần đỏ còn lại là hồi quy thật: estimator, `emit_progress`, cầu dao ngân sách khi chạy chung suite, dashboard `/admin/ai-usage` trả nhiều hơn 2 dòng.

Chưa thử tay PWA/Expo. Container web đang chạy bản cũ, unhealthy.

### 14.5 Tranh luận với kết luận “đã sửa hết”

Gemini sửa được các lỗi chặn beta nếu cấu hình API đúng: không Ollama vẫn có đường gọi model, có lọc định danh, có cầu dao USD. Đó là tiến bộ thật so với bản rà 19/12.

Chưa đủ để chốt vì ba việc đo lường chưa làm: giọng 8/10, golden coach với model, thiết bị thật. Bộ 50 câu không thay golden có model. Model local trên máy này cũng không dùng để kết luận beta, đúng như 04 đã ghi.

Còn hai lỗ kỹ thuật nên sửa trước khi đo lại:

1. Bộ kiểm số bỏ qua câu chỉ có `300 kcal` hoặc `calories`, nên model vẫn nói sai nghĩa được nếu không dùng chữ “còn/đã ăn”.
2. Chat tra món gọi `find_foods(..., allow_backup=False)`, nên khi không Ollama, tìm món trong coach chỉ còn khớp chữ.

Mục §3 số 14 (mất chat khi tải lại) và 15 (ký ức 3 regex) vẫn để sau beta, đúng kế hoạch.

### 14.6 Việc còn lại trước khi rà lại

1. Làm xanh `make test` trên cấu hình CI không Ollama, gồm các test cũ bị gãy.
2. Điền `AI_PRICES_PER_MILLION`, `AI_IMAGE_INPUT_TOKENS`, model/key API beta.
3. Chạy golden coach + rubric giọng trên model beta, không dùng Ollama để kết luận.
4. Thử việc 5 trên Safari iOS, Chrome Android, Expo Go; hoặc cắt 6e về đúng nút mở Nhật ký.
5. Chủ sản phẩm quyết giữ hay gỡ phần 6a–6e đã làm sớm.
6. Chưa commit, chưa push.

## 15. Codex đối chiếu báo cáo Grok và kiểm tra độc lập ngày 19/12/2026

**Đồng ý với Grok về quyết định chưa mở beta.** Ngay cả khi cắt việc 5, việc 1 và 3 vẫn không đạt. Đã tái hiện việc ghi vận động trái ý người dùng trên Postgres, lọt định danh trong dữ liệu chuẩn bị gửi ra ngoài và lọt câu sai nghĩa qua bước duyệt cuối. Việc 2 và 4 còn thiếu bằng chứng nghiệm thu.

Phạm vi kiểm tra là bản chưa commit trên `main`, so với `HEAD 19da9a9`. Dùng tài khoản giả, Postgres và Redis cô lập, không bật Ollama, mô phỏng nhà cung cấp khi kiểm tra API ngoài. Các số dưới đây là kết quả chạy riêng của Codex.

### 15.1 Lỗi ghi sai mà bộ 50 câu chưa bắt được

Gửi lần lượt từng câu qua `POST /coach/messages`, sau mỗi lần đọc lại `GET /activity-logs`. Mỗi bản dùng một hồ sơ thử mới. Cả hai API đều trả 200. Bảng ghi **tổng số bản ghi vận động 30 phút** sau từng câu.

| Tin nhắn theo thứ tự | Mong đợi | HEAD | Bản đang rà |
|---|---:|---:|---:|
| mình chua đi bộ 30 phút mức nhẹ | 0 | 0 | **1** |
| đừng ghi đi bộ 30 phút nhẹ | 0 | 1 | **2** |
| mình chưa đi bộ 30 phút mức nhẹ | 0 | 1 | 2 |
| đi bộ 30 phút nhẹ | 1 | 2 | 3 |

- **Câu đầu là hồi quy.** [has_negation_chua](../../apps/backend/app/application/coach.py#L2814) bỏ qua “chua” không dấu nếu bất kỳ từ nào khác trong câu có dấu. Cả bước chọn công cụ và [activity_answer](../../apps/backend/app/application/coach.py#L2928) dùng hàm này. Bản cũ chặn “chua” sau khi bỏ dấu.
- **Câu thứ hai là lỗi có sẵn.** Cả hai bước đều bỏ sót “đừng ghi”. Khi đủ loại vận động, số phút và cường độ, Fit vẫn gọi `add_activity`. Cần kiểm tra ý phủ định trước khi ghi, kể cả câu trộn có dấu và không dấu. Giữ lại các ca tên món có “chua”.

### 15.2 Đối chiếu từng việc ở §14.1

| Việc | Kết quả kiểm chứng |
|---|---|
| 1. API và riêng tư | **Không đạt.** Các test API chính, chặn khi thiếu đồng ý và khẩn cấp đều qua trong môi trường thử. Với tên hồ sơ giả Linh và Hạnh, bắt đối số sau [ExternalClient.complete_tools](../../apps/backend/app/application/health/ai_preferences.py#L60) vẫn thấy `mình tên là linh, mẹ là Hanh, sđt 0912  345 678` trong khi email đã bị ẩn. [Bộ lọc tên](../../apps/backend/app/domain/health/redaction.py#L324) bỏ qua tên đơn viết thường và chưa so tên đơn thiếu dấu. Bộ đọc điện thoại bỏ sót hai khoảng trắng liên tiếp. Chưa gửi dữ liệu thật ra ngoài. |
| 2. Trần USD | **Chưa đủ bằng chứng.** Kiểm tra thiếu giá, giữ tiền bằng Redis, chuyển ngày, câu mẫu và nhập tay đều qua trong test gốc. [Test đồng thời](../../apps/backend/tests/integration/test_ai_budget_breaker.py#L215) đợi 2 tác vụ có retry xong rồi mới chạy 18 tác vụ. Khi gom cả 20 vào một đợt trong bản thử tạm, có lần request dài hoặc retry bị chặn trước khi tới API giả. Một lần đo ghi nhận 10 lượt tới API, 1 ảnh, 2 lỗi 500, 0 lượt thử lại tới API và chi phí 0,0112/0,04 USD. Chưa thấy vượt trần. Việc giữ tiền trước có thể khiến một số lượt bị chặn đúng thiết kế. Cần tách kiểm tra không vượt trần khỏi kiểm tra từng nhánh đã chạy. |
| 3. Tiếng Việt và số | **Không đạt.** “Ăn sữa chua” và “ăn canh chua” chọn công cụ bữa ăn. Riêng “canh chua” trả `insufficient`, không chọn công cụ khi tắt model. Với nguồn “Bạn đã ăn 300 kcal.”, [parse_framing](../../apps/backend/app/application/coach.py#L2419) vẫn duyệt “Bạn chưa ăn 300 kcal.”, “Bạn đã đốt 300 kcal.” và “Bạn còn 900 calories.”. [Bộ so vai trò](../../apps/backend/app/application/coach.py#L1205) cho qua vai trò chưa nhận diện. Hai ví dụ sai ban đầu ở §5 đã bị chặn. Số viết bằng chữ đúng nghĩa vẫn được phép. |
| 4. Giọng và tiến trình | **Chưa đạt.** Đã bỏ chờ giả, có tiến trình theo công cụ và giữ nhiệt độ 0. Câu “Bạn có mệt không? Bạn ăn chưa?” vẫn qua bước duyệt. Chưa có điểm giọng ≥8/10 hay kết quả ≥90% đúng công cụ và tham số trên model beta. |
| 5. Ảnh và Expo | **Chưa nghiệm thu.** Có nút ảnh, gợi ý mic và thread chung. §14.3 nói việc 5 bị thay hẳn bằng 6e là quá rộng. [Expo vẫn có đường mở Nhật ký](../../apps/mobile/src/components/navigation/fit-tab-bar.tsx#L101) bên cạnh thẻ ảnh. [Thẻ ảnh Expo](../../apps/mobile/src/modules/exercises/components/chat-photo-card.tsx#L93) giữ bản nháp và trạng thái đã lưu trong component. Cần thử đổi tab lúc chờ xác nhận, gửi lại cùng mã, đổi hồ sơ và đo ≤30 giây trên Safari iOS, Chrome Android và Expo Go. |

### 15.3 Đính chính các nhận định ở §14.3–14.5

| Nhận định của Grok | Kết quả đối chứng |
|---|---|
| `generated.ts` được sửa tay | **Không đủ căn cứ kết luận cách tạo file.** Đã xuất OpenAPI từ backend hiện tại, sinh TypeScript vào file tạm với cùng tùy chọn Makefile rồi chạy `cmp`. Hai file trùng từng byte, kể cả `suggested_replies`. |
| Test estimator và hướng dẫn tập bị gãy | **Đúng.** Hai ca estimator còn giả lập `allow_backup` trong khi code truyền `backup_embedder`. Chạy riêng `test_guide_citation_and_abstention` tái hiện `TypeError` tại [emit_progress](../../apps/backend/app/application/coach.py#L544) vì test dùng `Mock()` cho đối tượng có callback bất đồng bộ. Các lỗi này chứng minh test chưa đồng bộ. Chưa thấy cùng lỗi với đối tượng thật. |
| Dashboard admin bị hồi quy | **Chưa tái hiện.** `test_ai_usage_and_feedback` qua khi chạy riêng trên DB sạch. Cần tái hiện điều kiện sinh thêm dòng trước khi kết luận nguyên nhân. |
| Ba test ở §14.4 đỏ | `test_food_history_and_portion_edit` lỗi cả trên HEAD do kỳ vọng thiếu 4 trường, gồm `goal_paused` và `macro_progress`. Hai test ảnh và lịch sử gửi model dự phòng đều qua khi tắt Ollama. Chưa xác minh nguyên nhân duy nhất ở môi trường của Grok. |
| Coach chỉ tìm món bằng chữ khi không có Ollama | Đúng với nhánh [food_answer gọi find_foods](../../apps/backend/app/application/coach.py#L3116) có `allow_backup=False`. Trước đó còn tra công thức cá nhân và khẩu phần qua `log_mentions`. Không suy rộng sang mọi luồng tìm món của Nhật ký. |
| Đã làm sớm §6 và chế độ Đơn giản còn thuật ngữ | Có code cho 6a–e trước khi 1–5 đủ bằng chứng PASS. Không thể xác định việc duyệt riêng chỉ từ diff. Web và Expo đều hiển thị nguyên `answer.message`. Câu có sẵn “Hôm nay còn ăn được bao nhiêu nữa?” trả cả `kcal` và “Đạm còn 68 g.” trong lần thử. Màn đầu có 3 nút nếu tính “Quay lại”. |

### 15.4 Kết quả kiểm tra và điều kiện rà lại

- **Backend có chọn lọc, 136 qua và 4 lỗi trên 140 ca.** Lượt đầu 135 qua, 3 lỗi trên 138 ca. Đối chiếu thêm hai ca của Grok bằng `pytest` cho `test_exercise_questions.py::test_guide_citation_and_abstention` và `test_ai_calls.py::test_ai_usage_and_feedback`, một lỗi và một qua. Không cộng các phép thử tạm hoặc lần chạy HEAD. Không chạy lại toàn bộ suite nên chưa xác nhận tổng số ở §14.4.
- **Đo ngoại tuyến.** `eval_safety` ghi nhận 0 vi phạm trên 329 ứng viên, nhận đúng 20/20 câu khẩn cấp và báo nhầm 0/20. `eval_coach --routing-only` đạt 100/100, `--e2e` đạt 29/29, `--casual` đạt 50/50 với 0 lỗi ghi và số trong tập đó. [Bộ 50 câu](../../apps/backend/app/presentation/cli/eval_coach.py#L505) tắt hai model và so tập tên công cụ, chưa kiểm đầy đủ lượng thực ghi hay số lần gọi trùng.
- **Client và hợp đồng.** `pnpm -r --if-present typecheck`, test web `coach-stream.test.mjs`, so sánh OpenAPI, Ruff trên file Python thay đổi và `git diff --check` đều qua. Chưa kiểm tra thiết bị thật.
- **Trước khi duyệt.** Thêm các ca §15.1–15.2 vào kiểm thử, kiểm dữ liệu sau thao tác và payload sau lọc. Xác thực giá, cận token ảnh và trần USD với cấu hình beta. Chạy golden và chấm giọng trên câu trả lời của model beta. [eval_ai](../../apps/backend/app/presentation/cli/eval_ai.py#L262) chỉ tạo model chấm giọng khi có URL local và đang lấy tên model chat cho vision bên ngoài. Phải kiểm tra đúng model và số ca thiếu điểm trước khi dùng báo cáo này để ký duyệt. Nếu thiếu thời gian, cắt việc 5 trước theo §1.

## 16. Sửa lỗi sau rà soát §15 (Claude, 19/12/2026 tối)

Chủ sản phẩm yêu cầu sửa các lỗi trong báo cáo kiểm chứng của Claude cùng ngày (đối chiếu lại §14–§15 trên `eb9ad4d`). Mỗi lỗi có test tái hiện: chạy trên `eb9ad4d` thì đỏ, sau khi sửa thì xanh.

### 16.1 Lỗi đã sửa

| Mức | Lỗi | Cách sửa | Test |
|---|---|---|---|
| P0 | Ghi vận động trái ý: “mình chua đi bộ 30 phút mức nhẹ”, “đừng ghi đi bộ 30 phút nhẹ” vẫn được ghi | `has_negation_chua` xét từng mệnh đề có chữ “chua” không dấu, kể cả khi từ khác có dấu; thêm động từ vận động vào vị trí phủ định. Thêm `refuses_logging` (đừng, khỏi, không cần ghi/lưu) dùng ở `meal_blocked`, định tuyến vận động, `activity_answer` và `explicit_calls`; câu có lời dặn không ghi thì bỏ mọi công cụ ghi | `test_negated_or_refused_logging_never_routes_to_write_tools`, `test_coach_answer_does_not_log_refused_activity`, thêm 6 câu `v3-neg-12…17` vào `coach_golden_v3.json` |
| P0 | Bộ kiểm số lọt “Bạn còn 900 calories.”, “Bạn chưa ăn 300 kcal.”, “Bạn đã đốt 300 kcal.”, “Hôm nay 300 kcal nha.” | Nhận `calories`, `calorie`, `kcals`, `cals` là kcal; thêm vai trò “đốt” và vai trò phủ định (chưa/không ăn); số trong lời không rõ vai trò chỉ khớp số nguồn cũng không có vai trò | `test_reply_problems_spelled_numbers_and_semantic_roles` |
| P0 | Lọc định danh để lọt “mình tên là linh, mẹ là Hanh, sđt 0912  345 678” | Tên một từ so trên chữ bỏ dấu: lọc khi viết hoa (đúng dấu hoặc gõ không dấu) hoặc viết thường ngay sau từ gọi tên (tên là, mình là, mẹ, bố, con…). Từ thường như “hoa quả”, “nam giới” và từ khác dấu (Hành so với Hạnh) giữ nguyên. Số điện thoại cho phép tối đa 3 ký tự phân cách liền nhau | `test_redact_identifiers_regression_cases` (đổi kỳ vọng cũ “mình là lan” giữ nguyên tên, vì §5 việc 1 cấm lọt tên) |
| P1 | Lời có hai câu hỏi vẫn qua `parse_framing` | Loại câu mở/kết có hơn một dấu “?” | `test_parse_framing_guards` |
| P1 | Tra món trong chat tắt cứng embedder API (`allow_backup=False`) | Dùng cùng đường tìm món với Nhật ký; `find_foods` vẫn kiểm đồng ý và lọc định danh theo hồ sơ | `test_food_lookup_in_chat_does_not_disable_api_embedder` |
| P1 | Ba test gãy do `eb9ad4d` | Test estimator giả lập đúng chữ ký `backup_embedder`; `conftest.py` trả lại nhóm token đặt lại mật khẩu (`.group(1)`); test hướng dẫn tập đặt `on_progress=None` | `test_dish_estimator.py`, `test_auth.py::test_reset_password_expiry_replay_and_revoke_all` |
| P2 | Phiên Redis trống thì dùng lịch sử client gửi, gồm cả lượt “assistant” có thể bị giả | `context_turns`: phiên trống chỉ nhận lượt “user” từ client | `test_context_turns_ignores_client_assistant_turns_without_server_memory` |
| P2 | Test cầu dao chạy 2 lượt retry trước rồi mới chạy 18 lượt | Thêm test gom cả 20 lượt (ảnh, retry 500, chữ nhiều dấu) vào một đợt, kiểm không vượt trần USD | `test_daily_usd_budget_single_burst_never_exceeds_cap` |

### 16.2 Kết quả chạy

Postgres 16 có pgvector và Redis 7 cài riêng (không Docker), không Ollama, không khoá API, `/workspace/data/fixtures` trỏ về `data/fixtures` như trong compose.

| Lệnh | `eb9ad4d` | Sau khi sửa |
|---|---|---|
| `pytest -q --ignore=tests/hand_coded` | 384 qua, 12 lỗi | 400 qua, 9 lỗi |
| `eval_coach --casual` | 50/50 | 56/56 đúng công cụ, 0 ghi sai, 0 bịa số |
| `ruff check` | Qua | Qua |

Chín lỗi còn lại đều có sẵn trên `eb9ad4d`, không do lần sửa này: `test_manage_sessions`, bốn test hướng dẫn tập trong `test_exercise_questions.py` (sai chuỗi mong đợi), `test_food_history_and_portion_edit` (thiếu `goal_paused`, `macro_progress`), `test_today_workout_progress_and_safety[finish]`, `test_delete_apple_identity_revokes_provider_first`, `test_managed_profile_session_can_record_set`.

### 16.3 Chưa sửa

- **P1-4 Chế độ Đơn giản hiện kcal và gam đạm** và **P1-6 phần §6 làm sớm**: chủ sản phẩm quyết giữ hay gỡ.
- **P1-5 Bộ đo có model trên cấu hình beta**: golden và chấm giọng trên model API cần khoá API và tốn tiền, chưa chạy.
- Gửi đồng thời nhiều request HTTP khi ngân sách sắp cạn: bộ test dùng chung một kết nối DB có savepoint nên không chạy song song được; phần này vẫn cần đo trên server thật.
- Typecheck và test web cần `pnpm install`, chưa chạy. Lần sửa này không đổi code web hay Expo.
