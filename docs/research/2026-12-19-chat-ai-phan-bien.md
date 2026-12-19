# Phản biện chat Trợ lý Fit: bốn AI (19/12/2026)

Kết luận và kế hoạch đã chốt: [docs/product/05-chat-ai.md](../product/05-chat-ai.md). File này giữ đề bài và bài gốc của từng AI.

Câu hỏi của chủ sản phẩm: trợ lý chat phải nói chuyện thân thiện, cho gửi ảnh, giúp người dùng thấy tiện và thoải mái nhất. Cần cải tiến gì trước sức ép thị trường?

**Cách làm.** Claude (Opus 5.5), Codex (gpt-6.3-astra, high), Antigravity (Gemini) và Grok (4.7, app desktop) nhận cùng một đề, đọc code trên `main` ở chế độ chỉ đọc, có tra web. Vòng 2: Codex, Antigravity và Grok đọc bài của các bên rồi tranh luận năm điểm còn lệch; cả bốn chốt cùng danh sách năm việc. Claude tự kiểm lại các phát hiện P0 trong code. Không AI nào sửa file (đối chiếu `git status` trước và sau). Bản trực quan: https://claude.ai/artifact/Vj5qryFYfX9ybSoFjjVmLC

## Kết luận đã chốt

Chat thua thị trường chủ yếu vì chưa là một cửa (ảnh, nhãn, cân có API nhưng nằm ngoài chat), không phải vì model. Trước đó có hai lỗi làm beta không có AI.

| # | Việc trước beta 22/12 | Xong khi |
|---|---|---|
| 1 | API ngoài làm model chính cho chat và ảnh, kiểm đồng ý, lọc định danh trước mọi lần gửi ngoài | Không Ollama vẫn chat và nhận ảnh; 0 lần gửi ngoài khi chưa đồng ý; 0 định danh lọt trong bộ kiểm thử |
| 2 | Tự ngắt theo trần USD/ngày, tính cả retry và ảnh; trước đó có bảng giá cho model đang dùng (`ai_prices_per_million` mặc định `{}` → `cost_usd` rỗng, Grok tìm ra) | Model chưa có giá thì báo lỗi rõ khi khởi động; kiểm thử đồng thời, retry, ảnh không vượt trần; hết tiền vẫn nhập tay, không 500 |
| 3 | Sửa hiểu tiếng Việt (`meal_blocked`: “sữa chua”, “canh chua” → “chua”) và bộ kiểm số (số viết bằng chữ, sai nghĩa) | “ăn sữa chua/canh chua” vào luồng ghi bữa; nguồn “đã ăn 300 kcal” thì “còn 300 kcal” và “ba trăm kcal” bị loại; ≥40 câu đời thường, đúng công cụ ≥90%, 0 ghi sai hoặc bịa số |
| 4 | Làm mềm giọng (một ý, tối đa một câu hỏi, bối cảnh trong ngày), bỏ streaming giả | Giọng ≥8/10 theo rubric đặc tả O; không còn sleep nhân tạo |
| 5 | Nút chụp món cạnh ô chat mở luồng Nhật ký sẵn có; gợi ý mic bàn phím; Expo dùng chung một đoạn chat cho mọi tab | Web và Expo chụp → sửa → xác nhận ≤30 giây, gửi lại không trùng; đổi tab Expo vẫn còn đoạn chat và nút xác nhận; đổi hồ sơ người nhà thì xoá đoạn chat |

Thiếu thời gian thì cắt việc 5 trước, không hạ tiêu chuẩn ba việc đầu.

## Claude kiểm chứng

- `presentation/api/main.py:121-137` + `application/coach.py:1131`: agent chỉ chạy khi có `llm_local_base_url`. Đúng P0 (Codex, Antigravity tìm ra; Grok sót ở vòng 1, công nhận ở vòng 2).
- `infrastructure/adapters/llm/metrics.py:134`: `ai_daily_budget_usd` chỉ bật cờ. Đúng P0.
- `config.py:70` `ai_prices_per_million = {}` và `metrics.py:26-29`: model chưa có giá thì `cost_usd` rỗng, trần USD không đo được. Grok tìm ra ở vòng 2, đúng.
- `application/coach.py:1214-1262` `coach_framing`: gửi nguyên `tools.message` ra API dự phòng, chưa thấy lọc định danh.
- `domain/text.py` + `coach.py:1644`: “sữa chua” → `sua chua` khớp `\bchua\b`. Lỗi thật.
- Expo: `FitTabBar` gắn riêng ở `home-overview.tsx:287`, `standard-journal.tsx:544`, `workout-overview.tsx:166`, mỗi bản một `useExerciseThread` → đổi tab mất đoạn chat. Grok tìm ra, đúng.
- Quan sát ban đầu của Claude sai hai chỗ: có 18 công cụ (không phải 8); đóng khung chat không mất lịch sử, chỉ mất khi tải lại trang hoặc đổi tab Expo.

## Chỗ lệch và cách chốt

| Điểm | Các bên | Chốt |
|---|---|---|
| Thẻ ảnh đầy đủ trong bong bóng trước beta | Claude, Antigravity, Grok (“nếu kịp”) muốn; Codex không | Chỉ làm nút mở luồng Nhật ký. Antigravity và Grok rút đề xuất ở vòng 2: thực chất cỡ L |
| Temperature 0,4–0,5 cho lời đáp | Antigravity muốn; Codex thử `reply_problems` thấy “còn 300 kcal” sai nghĩa và “ba trăm kcal” đều lọt | Chưa nâng trước beta (Grok đồng ý Codex, Antigravity muốn nâng có điều kiện); sau beta A/B riêng câu mở/kết |
| Giọng nói | Antigravity ban đầu muốn Web Speech API | Mic bàn phím OS (cả bốn đồng ý sau vòng 2) |
| Mâm cơm chung | Codex, Antigravity, Grok tự đưa ra | Sau beta; thêm trường tỷ lệ đã ăn ở hợp đồng chỉnh khẩu phần, không chia đều theo số người. Vế nối buổi tập chỉ qua tool sẵn có (`nutrition_today`, `today_workout`, `report_pain`), đổi bài vẫn xác nhận |
| Giữ chat khi đổi màn | Antigravity, Grok: trước beta; Codex: sau | Tách: Expo dùng chung thread (chỉ client) trước beta, xoá khi đổi hồ sơ người nhà; nạp lại từ Redis sau beta vì `pending`/`undo` lưu riêng (Grok đồng ý) |

---

## Đề bài

# Phản biện độc lập: chức năng Chat với AI (Trợ lý "Fit") của Nyxara Fit

Bạn là 1 trong 4 AI (Claude, Codex, Antigravity/Gemini, Grok) được mời phản biện ĐỘC LẬP cùng một câu hỏi.
Chủ sản phẩm hỏi: "Thị trường app sức khoẻ/fitness có AI năm 2026 cực kỳ khắc nghiệt. Trợ lý chat của chúng ta phải
nói chuyện thân thiện, cho up ảnh, và giúp người dùng thấy tiện và thoải mái nhất. Cần cải tiến gì?"

**CHỈ ĐỌC. Không sửa, không tạo file trong repo, không chạy git ghi (commit/checkout/stash...).** Được đọc code và tra web.
Trả lời bằng tiếng Việt. Ngày hôm nay: 19/12/2026. Beta kín: 22/12/2026 (còn 3 ngày).

## Bối cảnh sản phẩm (đọc thêm để kiểm chứng, đừng tin mù)
- Repo: thư mục hiện tại (`nyxara-fit`). Luật: `AGENTS.md`, `CLAUDE.md`. Đặc tả AI: `docs/product/04-ky-thuat-ai.md`.
  Thị trường: `docs/product/02-thi-truong.md`. Tổng quan: `docs/product/00-tong-quan.md`.
- Người dùng VN, cả người trẻ lẫn người lớn tuổi (có "chế độ Đơn giản" chữ to, ít nút, xác nhận trước mỗi thay đổi).
- Giọng thương hiệu: dễ thương, trợ lý/cây xưng "mình", gọi "bạn"; "Vườn nhỏ của bạn", đếm "lần tưới".
- Định hướng dinh dưỡng: theo dõi nạp/tiêu hao + tổng kết. KHÔNG kê/ép thực đơn.
- Nguyên tắc cứng: model chỉ nhận diện/chọn, CODE tính mọi con số (kcal, gram...). Chặn khẩn cấp (gọi 115) trước model.
  Dữ liệu sức khoẻ theo luật BVDLCN VN: API ngoài chỉ khi người dùng đồng ý, bỏ thông tin định danh, không log nội dung chat/ảnh.
  Model chính dự kiến là API (không tự host), có trần chi phí tự ngắt.

## Hiện trạng chat mà Claude đã thấy (hãy tự kiểm chứng trong code)
- Backend: `apps/backend/app/application/coach.py` (~2200 dòng), prompt + 18 công cụ ở `apps/backend/app/application/prompts/coach.py`,
  route `apps/backend/app/presentation/api/routes/coach.py` (`POST /coach/messages`, feedback 👍/👎).
- Web: `apps/web/src/modules/exercises/pages/exercise-questions.tsx` (khung chat, mở từ linh vật nổi ở `components/layout/shell.tsx`).
  Expo: `apps/mobile/src/modules/exercises/components/exercise-questions.tsx`, mở từ tab AI ở `fit-tab-bar.tsx`.
  Client chung: `packages/shared/src/api/client.ts` (`sendCoachMessage`). Copy: `packages/shared/src/copy/standard.ts` (mục `coach`).
- Quan sát ban đầu: chat CHỈ nhận chữ (≤400 ký tự), không có nút gửi ảnh / giọng nói; nhận diện ảnh món nằm ở luồng
  Nhật ký riêng (`/meals/log/photo`). Lịch sử hội thoại chỉ nằm trong state React (đóng là mất), gửi tối đa 8 lượt.
  "Streaming" thật ra là trả lời xong rồi cắt chữ gửi dần (sleep 35ms). Nhiều câu trả lời là câu mẫu do code ghép.
  Gợi ý câu hỏi nhanh là 3 câu cố định theo màn. Chủ sản phẩm từng chê coach "không thân thiện, không linh hoạt".

## Việc bạn cần làm
1. Tra web đối thủ/chuẩn thị trường 2026 về trợ lý AI trong app ăn uống/tập luyện/sức khoẻ (ví dụ chụp ảnh ghi bữa,
   coach hội thoại, giọng nói, chủ động nhắc, ký ức...). Ghi nguồn (link). Chỉ lấy điều kiểm chứng được.
2. Phản biện thẳng: chat hiện tại thua thị trường ở đâu, cái gì đang tốt nên giữ. Phản biện cả những quan sát của Claude
   ở trên nếu sai.
3. Đề xuất cải tiến tập trung 3 trục: (a) giọng thân thiện, tự nhiên; (b) gửi ảnh ngay trong chat (món ăn, nhãn dinh dưỡng,
   ảnh cân, ảnh tư thế tập?...) — cái nào nên/không nên; (c) tiện và thoải mái (ít gõ, ít bước, nhớ ngữ cảnh, chế độ Đơn giản,
   người lớn tuổi, mạng yếu, riêng tư).
4. Nói rõ cái KHÔNG nên làm (bẫy thị trường, rủi ro pháp lý/an toàn, tốn chi phí).

## Định dạng trả lời (bắt buộc, để ghép 4 bản)
### A. Kết luận 5 dòng
### B. Đối thủ/chuẩn thị trường (bảng: tính năng · ai làm · nguồn)
### C. Điểm yếu hiện tại (bảng: vấn đề · bằng chứng file:dòng · mức P0/P1/P2)
### D. Đề xuất xếp hạng (bảng 8–12 dòng: ý tưởng · lợi ích người dùng · công sức S/M/L · trước beta 22/12 hay sau · file chính bị ảnh hưởng)
### E. Không nên làm
### F. Một ý tưởng "khác biệt" mà đối thủ chưa làm tốt, hợp người Việt
Ngắn gọn, không văn mẫu. Tối đa ~1200 từ.

---

## Bản độc lập: Claude


### A. Kết luận
1. Thua thị trường không phải vì model yếu mà vì chat chưa là "một cửa": ảnh, mã vạch, nhãn dinh dưỡng đều có ở backend nhưng nằm ở Nhật ký, chat chỉ nhận chữ ≤400 ký tự.
2. Việc đáng làm nhất trước beta: nút 📷 trong khung chat, dùng lại `/meals/log/photo` + đọc nhãn, trả về đúng thẻ xem trước → xác nhận như bữa ghi bằng chữ.
3. Thân thiện = bớt câu mẫu khô, hỏi lại đúng 1 câu khi chưa chắc, gợi ý trả lời nhanh (chip) do backend chọn theo trạng thái thật trong ngày.
4. Tiện = đóng chat không mất cuộc trò chuyện (backend đã giữ `memory.turns`, chỉ thiếu API đọc lại), mic dùng chính bàn phím điện thoại, Đơn giản chỉ 3 nút lớn.
5. Không đua làm "bạn tâm giao", không chấm tư thế qua ảnh, không để model tự ra kcal.

### B. Thị trường
| Tính năng | Ai làm | Nguồn |
|---|---|---|
| Chụp ảnh ghi bữa, giọng nói, mã vạch, có AI Coach trong app; ảnh/mã vạch bị đưa vào gói trả phí ở vài nước | MyFitnessPal (mua Cal AI) | wareable.com/…myfitnesspal-nutrition-ai-coach, jotform.com/ai/best-ai-calorie-tracker |
| Chụp ảnh miễn phí (Snap It) | Lose It! | jotform.com/ai/best-ai-calorie-tracker |
| Coach nhớ sở thích/chấn thương, người dùng xem và xoá "Coach Notes", chủ động nêu xu hướng | Google Health Coach (Gemini), 9,99 USD/tháng | store.google.com/magazine/google-health-coach, techcrunch 07/05/2026 |
| Ghi bữa bằng AI + nhận xét tức thì sau khi ghi | MyNetDiary PlateAI, Welling, Fitia | nutritioninsight.com, welling.ai |
| Ảnh ước tính thiếu 250–345 kcal/bữa trung bình | Cal AI, MFP, Lose It (nghiên cứu độc lập) | healio.com 04/08/2026 |

Rút ra: ảnh + giọng + coach đã là mặc định, không còn là điểm khác biệt. Chỗ còn trống: độ đúng với món Việt và việc hỏi lại phần "khó thấy".

### C. Điểm yếu
| Vấn đề | Bằng chứng | Mức |
|---|---|---|
| Chat chỉ nhận chữ, không đính ảnh | `routes/coach.py:58` (`max_length=400`), web composer không có input file | P0 |
| Đóng khung chat là mất transcript; backend vẫn nhớ, người dùng thì không thấy | `exercise-questions.tsx` (turns trong `useState`), `coach.py:1273 remember_turn` | P1 |
| "Streaming" giả: tính xong cả câu rồi chia chữ, sleep 35ms → người dùng vẫn chờ nguyên thời gian LLM | `routes/coach.py:70-78` | P1 |
| Gợi ý câu hỏi cố định 3 câu/màn, không theo dữ liệu thật | `copy/standard.ts:917` | P1 |
| Câu xác nhận kiểu hệ thống ("Bạn xác nhận hoặc bỏ qua đề xuất đang mở trước nha.") | `coach.py:815, 1103, 2085` | P2 |
Sửa quan sát ban đầu: lịch sử không "mất hẳn" — backend giữ 12 lượt + tóm tắt 6 dòng; chỉ UI mất.

### D. Đề xuất xếp hạng
| # | Ý tưởng | Lợi ích | Công | Khi | File |
|---|---|---|---|---|---|
| 1 | Nút 📷 trong chat → nhận diện món/nhãn dinh dưỡng → thẻ xem trước trong bong bóng | Một cửa, khỏi đổi màn | M | Trước beta | `routes/coach.py`, `meals.py` photo, 2 composer |
| 2 | Chip trả lời nhanh do BE trả (`suggested_replies`) theo giờ + nhật ký hôm nay | Ít gõ, người lớn tuổi bấm là xong | S | Trước beta | `CoachAnswer`, 2 composer |
| 3 | Khi chưa chắc: hỏi đúng 1 câu kèm 2–3 nút ("Tô nhỏ/vừa/lớn", "Có nước béo?") | Đúng hơn mà không phiền | S | Trước beta | `coach.py`, `meals.py` |
| 4 | `GET /coach/thread` trả transcript gần nhất, mở lại là thấy | Cảm giác "nó nhớ mình" | S | Trước beta | `routes/coach.py`, 2 client |
| 5 | Mic = gợi ý dùng micro bàn phím OS (không tự làm STT) | Giọng nói miễn phí | S | Trước beta | copy placeholder |
| 6 | Giọng: 2–3 biến thể/câu mẫu, câu mở/kết do model viết từ kết quả đã kiểm (đã có `COACH_FRAME_V1`), cấm câu "hệ thống" | Bớt khô | S | Trước beta | `coach.py` |
| 7 | Streaming thật cho phần lời model; tool chạy thì hiện "Fit đang xem nhật ký…" | Bớt cảm giác chờ | M | Sau beta | `coach.py`, route |
| 8 | Ghi chú Fit nhớ (sở thích) xem/xoá được ngay trong chat | Minh bạch, đúng BVDLCN | S | Có sẵn ở Cài đặt, nối lối vào | `user-memory.tsx` |
| 9 | Nhắc chủ động tối CN theo số thật (không kê thực đơn) | Giữ chân | M | Sau beta | push + weekly_summary |
| 10 | Chế độ Đơn giản: chat = 3 nút lớn (Chụp món · Uống nước · Hôm nay tập gì), không ô gõ mặc định | Hợp người lớn tuổi | S | Trước beta | composer Simple |

### E. Không nên
- Bạn tâm giao/AI cảm xúc, nhân vật "người yêu ảo" — lệch sản phẩm, rủi ro sức khoẻ tinh thần.
- Chấm tư thế tập qua ảnh/video: sai là chấn thương, tốn GPU.
- Model tự ra kcal, gợi ý thực đơn ép buộc, chẩn đoán.
- Lưu ảnh gốc lâu dài hay gửi ảnh ra API ngoài khi chưa đồng ý.
- Tự làm STT/TTS trước beta.

### F. Khác biệt
"Hỏi một câu về phần khó thấy" cho món Việt: phở → nước béo/không, cơm tấm → mỡ hành, trà sữa → % đường, topping. Đối thủ ước thiếu 250–345 kcal chính vì phần này. Kết hợp gia đình: con chụp hộ bữa của bố mẹ qua chat (module family đã có).

---

## Bản độc lập: Codex

### A. Kết luận 5 dòng

1. Fit đang có nền tảng nghiệp vụ tốt, nhưng trải nghiệm trò chuyện vẫn giống nhập lệnh bằng tiếng Việt.
2. Điểm thua lớn nhất là người dùng phải rời cuộc trò chuyện để hoàn thành một việc rất thường xuyên — ghi bữa bằng ảnh.
3. Muốn thân thiện hơn, ưu tiên hiểu đúng câu đời thường, hỏi lại đúng chỗ và nhớ việc đang làm dở.
4. **Trước 22/12, phải xử lý ba vấn đề về API ngoài, bảo mật và trần chi phí.** Đây là rủi ro lớn hơn chuyện giao diện.
5. Lợi thế đáng đầu tư của Fit là hiểu cách người Việt ăn, tập và trò chuyện, kết hợp với Vườn nhỏ không gây áp lực.

### B. Đối thủ/chuẩn thị trường

| Tính năng | Ai làm | Nguồn |
|---|---|---|
| Ghi bữa, buổi tập ngay trong hội thoại bằng chữ, ảnh, tệp | Google Health Coach | [Google Help](https://support.google.com/googlehealth/answer/16961408?hl=en) |
| Đối thoại ngắn gọn hơn, cập nhật mục tiêu và hoàn cảnh qua chat | Google Health Coach | [Google, 7/5/2026](https://blog.google/products-and-platforms/products/google-health/google-health-coach/) |
| Nói nhiều món một lượt, sửa từng khẩu phần trước khi lưu | MyFitnessPal Premium, hiện giới hạn tiếng Anh | [Hướng dẫn Voice Logging](https://support.myfitnesspal.com/hc/en-us/articles/30332897072269-How-to-log-food-with-your-voice) |
| Chọn phong cách trò chuyện, giờ và tần suất hỏi thăm, xem/xóa ký ức | Oura Advisor | [Oura, cập nhật 18/12/2026](https://support.ouraring.com/hc/en-us/articles/39512345699219-Oura-Advisor) |
| Chủ động tổng kết cuối ngày, nhắc chuẩn bị nghỉ ngơi | WHOOP Coach | [WHOOP Support](https://support.whoop.com/s/article/How-to-Use-the-AI-Powered-WHOOP-Coach?language=en_US) |
| Nhận diện món Việt qua ảnh, sửa bằng lời như “ít cơm hơn” | Calobo | [Mô tả trên App Store](https://apps.apple.com/co/app/calobo-%C4%91%E1%BA%BFm-calo-b%E1%BA%B1ng-ai/id6793072102) |
| Chụp món ăn để ghi nhận dinh dưỡng tại thị trường Việt Nam | the Meal | [App Store Việt Nam](https://apps.apple.com/vn/app/the-meal-calo-dinh-d%C6%B0%E1%BB%A1ng/id6747251065) |

Đây là tính năng được công bố, chưa phải kiểm định độc lập về độ chính xác hoặc chất lượng hội thoại.

**Nhận định:** Đến cuối 2026, chụp ảnh đã là tính năng phổ biến. Khả năng sửa kết quả bằng lời và tiếp tục công việc ngay trong chat mới đáng để cạnh tranh.

### C. Điểm yếu hiện tại

Quy ước `BE` là `apps/backend/app`, `W/M` là web/mobile. P0 chặn phát hành luồng liên quan, P1 ảnh hưởng trực tiếp trải nghiệm, P2 cải tiến tiếp theo.

| Vấn đề | Bằng chứng file:dòng | Mức |
|---|---|---|
| Chỉ cấu hình API ngoài thì agent không chạy bước chọn công cụ. Ảnh món, nhãn và cân vẫn cần vision nội bộ | `BE/presentation/api/main.py:194–212`, `application/coach.py:1120–1135`, `photo_upload.py:39–43` | P0 |
| Có kiểm đồng ý nhưng bước viết lời mở/kết chuyển nguyên tin nhắn và kết quả công cụ sang API ngoài, chưa thấy lọc định danh | `BE/application/coach.py:1245–1261`, `openai_compatible.py:100–105` | P0 |
| Trần lượt API có thật, trần USD mới là cảnh báo thống kê | `BE/presentation/api/main.py:116–139`, `infrastructure/adapters/llm/metrics.py:107–134` | P0 |
| Bỏ dấu khiến “sữa chua”, “canh chua” bị hiểu thành phủ định “chưa”. Đã tái hiện trực tiếp ở hàm `meal_blocked` | `BE/domain/text.py:6–8`, `application/coach.py:1644–1656` | P1 |
| Chat chỉ nhận chữ, tối đa 400 ký tự, thiếu ảnh và giọng nói | `routes/coach.py:55–66`, W `exercise-questions.tsx:233–246`, M `:298–310` | P1 |
| Đang có nháp bữa thì yêu cầu người dùng xác nhận hoặc bỏ qua trước, khó sửa tự nhiên bằng câu nối tiếp | `BE/application/coach.py:810–816,850–874` | P1 |
| Chờ xử lý xong mới phát từng đoạn chữ, cộng thêm tối đa khoảng 560 ms | `routes/coach.py:70–78,157–186` | P1 |
| Web có ba gợi ý cố định theo màn, Expo chưa có tương đương. Web Đơn giản không mở chat từ thanh điều hướng | `shell.tsx:57,102–114`, M `exercise-questions.tsx:262–268`, `standard.ts:917–922` | P1 |
| Lời đáp dễ dài vì ghép câu mở, nội dung công cụ và câu kết. Câu không hiểu dùng lại cùng ví dụ | `BE/application/coach.py:1328–1354` | P2 |

**Phản biện quan sát của Claude**

- **“Đóng là mất lịch sử” chưa đúng.** Web giữ component sau lần mở đầu, Expo giữ thread bên ngoài modal. Backend còn lưu Redis theo phiên 30 phút, sáu cặp hỏi đáp và tóm tắt trạng thái cũ. Giới hạn tám tin là trường input mà hai client hiện không gửi. Xem `shell.tsx:56–61,114`, `fit-tab-bar.tsx:79,150–160`, `routes/coach.py:49,138–175`, `application/coach.py:1273–1289`.
- Đã có 18 công cụ, ghi nhớ sở thích sau xác nhận, model viết lời mở/kết và phản hồi 👍/👎. Nhận định về streaming là đúng.
- **Nên giữ** chặn khẩn cấp trước quota/model, code tính số, xem trước bữa, hoàn tác cân, gửi lại cùng mã thao tác khi mạng đứt và xin phép riêng trước khi chia sẻ câu hỏi đánh giá xấu.

### D. Đề xuất xếp hạng

S/M/L là công sức tương đối. Ba ngày còn lại nên ưu tiên các mục đầu, không cố phát hành toàn bộ.

| # | Ý tưởng | Lợi ích người dùng | Sức | Thời điểm | File chính bị ảnh hưởng |
|---|---|---|---|---|---|
| 1 | Hoàn thiện luồng API chính, kiểm đồng ý và lọc định danh trước mọi lần gửi ngoài | Chat hoạt động đúng, an tâm chia sẻ | L | Trước beta nếu bật API | `main.py`, `coach.py`, `ai_preferences.py` |
| 2 | Tự ngắt theo ngân sách USD, tính cả retry và ảnh. Hết ngân sách vẫn nhập tay | Không gián đoạn Nhật ký | M | Trước beta | `metrics.py`, `rate_limiter.py`, `main.py` |
| 3 | Sửa nhận diện tiếng Việt có dấu, phủ định, câu viết tắt. Bổ sung ca sữa chua, canh chua | Bớt phải giải thích lại | S | Trước beta | `application/coach.py`, test coach |
| 4 | Mỗi câu trả lời có một ý chính, tối đa một câu hỏi tiếp. Bỏ lời động viên thừa | Tự nhiên, đọc nhanh | S | Trước beta | `coach.py`, `prompts/coach.py`, `standard.ts` |
| 5 | Bỏ sleep giả, hiện trạng thái chờ ngay, giữ nút thử lại cùng mã | Mạng yếu đỡ sốt ruột | S | Trước beta | `routes/coach.py`, `client.ts` |
| 6 | Nút **Chụp món ăn** ngay cạnh ô chat, dùng lại luồng Nhật ký hiện có nếu vision sẵn sàng | Ít bước, không tìm menu | S | Trước beta | `exercise-questions.tsx`, `meal-capture.tsx`, `fit-tab-bar.tsx` |
| 7 | Thẻ ảnh ngay trong chat, chọn thư viện/chụp, sửa phần ăn bằng lời, xác nhận tại chỗ | Hoàn thành cả bữa trong một cuộc trò chuyện | L | Sau beta | `coach.py`, `meals.py`, `use-meal-journal.ts`, `use-journal.ts` |
| 8 | Cho sửa nháp bằng “bỏ trứng”, “nửa tô thôi”, “thêm ly trà” | Không cần nhập lại | M | Sau beta | `coach.py`, `meals.py` |
| 9 | Gợi ý theo trạng thái thật, có trên cả Expo. Ví dụ “Ghi lại bữa sáng hôm qua” | Ít gõ, dễ khám phá | M | Sau beta | `coach.py`, `shell.tsx`, `exercise-questions.tsx` |
| 10 | Giao diện Đơn giản riêng, chữ ≥20pt, nút ≥56px, tối đa hai nút, xác nhận mọi thay đổi | Người lớn tuổi tự sử dụng được | M | Sau beta | `shell.tsx`, `fit-tab-bar.tsx`, `simple.ts` |
| 11 | Nhập bằng giọng nói qua bàn phím hệ thống trước, cho sửa bản chữ rồi gửi | Tiện khi bận tay, ít quyền ứng dụng | S | Sau beta | `exercise-questions.tsx`, `standard.ts` |
| 12 | Hiện “Fit đang nhớ gì?”, cho quên từng mục và chủ động hỏi thăm theo giờ tự chọn | Cá nhân hóa có kiểm soát | M | Sau beta | `user_memory.py`, `coach.py`, Cài đặt |

**Giọng Fit nên hướng tới**

| Người dùng | Fit trả lời |
|---|---|
| “Hôm nay mình lỡ ăn nhiều quá” | “Một bữa không quyết định cả tuần đâu bạn. Mình xem lại hôm nay cùng bạn nhé?” |
| “Ăn tô phở mà bỏ nửa bánh” | “Mình để nửa phần bánh phở nhé. Phần thịt bạn ăn hết không?” |
| “Mệt quá, nay nghỉ được không?” | “Bạn muốn nghỉ hôm nay hay dời buổi tập sang hôm khác?” |

Câu cuối chỉ áp dụng khi đã qua kiểm tra an toàn. Các thao tác thay đổi vẫn cần xác nhận tương ứng.

**Thứ tự hỗ trợ ảnh**

- **Món ăn trước:** xem trước, hỏi một chi tiết ảnh hưởng lớn nhất, sửa lượng, xác nhận. Không cộng cả mâm vào một người.
- **Nhãn dinh dưỡng tiếp theo:** đã có `/foods/labels/photo` ở `routes/meals.py:443`. Kiểm tra đơn vị trên 100 g hay mỗi khẩu phần.
- **Ảnh cân sau đó:** dùng lại `routes/tracking.py:219–225`, yêu cầu xác nhận số đọc được.
- **Ảnh tư thế tập:** chưa triển khai. Một ảnh tĩnh thiếu diễn biến động tác, góc máy và bối cảnh đau.

### E. Không nên làm

- Không mở API ngoài bằng cách giả làm model nội bộ. Không coi xóa EXIF là đã loại hết định danh trong ảnh. Rà soát nghĩa vụ theo [Luật 91/2025/QH15](https://vanban.chinhphu.vn/?docid=214590&pageid=27160).
- Không quảng cáo chụp ảnh chính xác tuyệt đối. Đợt đo nội bộ 14/12 chỉ có 2/12 và 3/12 ảnh Nutrition5k trả đủ gram và kcal. Đây là số liệu thăm dò của hai cấu hình cũ, chưa đại diện API dự kiến.
- Không lưu toàn bộ chat, ảnh, âm thanh mặc định. Không chủ động nhắc cân nặng hoặc ăn quá mức trên màn hình khóa.
- Không để model tự tính số, tự ghi bữa, kê thực đơn, khuyên tập bù hay đánh giá chấn thương.
- Không gọi thêm model chỉ để nói “Tuyệt vời quá bạn ơi!” sau mỗi lần ghi nước.
- Chưa cần voice realtime, fine-tune hoặc lưu ký ức vô hạn. Đo trước tỷ lệ ghi thành công, số lần phải sửa, thời gian phản hồi và chi phí mỗi bữa.

### F. Một ý tưởng "khác biệt" mà đối thủ chưa làm tốt, hợp người Việt

**“Mâm cơm chung, phần của mình.”**

Người dùng chụp mâm cơm gia đình có cá kho, canh chua, rau luộc và cơm.

> **Fit:** Mâm này mình ăn chung đúng không? Bạn kể mình phần bạn ăn thôi nhé.  
> **Bạn:** Một chén cơm, hai miếng cá, ít rau, không uống canh.  
> **Fit:** Mình để cơm, cá kho và rau vào bản nháp rồi. Hai miếng cá cỡ nhỏ hay vừa?  
> **[Nhỏ] [Vừa]**

Backend tính lại bằng công thức đã duyệt. Lần sau có thể hỏi “Chén cơm như lần trước?” nếu người dùng đã đồng ý ghi nhớ.

Đây là khoảng trống đáng thử nghiệm trong các sản phẩm đã khảo sát. Cơm nhà Việt Nam thường ăn chung nhiều món, trong khi trải nghiệm nhận diện ảnh phổ biến vẫn xoay quanh một đĩa thức ăn cá nhân.

**Giới hạn phản biện:** Chỉ đọc repo, tra nguồn công khai và kiểm tra riêng hàm nhận diện phủ định. Chưa đo API sản xuất hoặc thử trên thiết bị thật. Không sửa file hay thực hiện thao tác Git ghi.
---

## Bản độc lập: Antigravity

### A. Kết luận 5 dòng

1. **Nền an toàn–chính xác của Nyxara đang là tài sản hiếm trên thị trường**: chặn 115 trước model, code tính mọi con số, xác nhận trước khi ghi, idempotency và chống rò PII — tuyệt đối giữ nguyên.
2. **Đứt gãy P0 nghiêm trọng nhất trước 22/12**: nếu chạy **model chính bằng API ngoài (không tự host Ollama)**, `app.state.llm` và `food_tracking_vision` bị `None` nên `run_agent()` và đọc ảnh bị bỏ qua hoàn toàn; trần USD (`ai_daily_budget_usd`) hiện chỉ cảnh báo chứ **chưa tự ngắt**.
3. **Fit bị chê "khô và cứng"** do 3 nguyên nhân kỹ thuật: `temperature=0` cố định, gọi tuần tự 2 vòng (mẫu cứng + 1 câu mở `coach_framing` dán ghép), và thiếu bối cảnh sống trong ngày (calo còn lại, buổi tập, vườn) trong prompt.
4. **Không nên đập đi làm lại luồng ảnh trong chat**: backend đã có sẵn 3 API ảnh (món ăn, nhãn, mặt cân) — chỉ cần nối nút đính kèm trong khung chat thành thẻ xem trước/sửa cỡ/ước tính `other` ngay tại chỗ.
5. **Chế độ Đơn giản hiện không mở được chat** ở cả web lẫn mobile, còn mobile lại thiếu gợi ý câu hỏi nhanh — cần bổ sung lối vào tối giản + chip bấm 1 chạm thay vì bắt gõ.

---

### B. Đối thủ/chuẩn thị trường

| Tính năng | Ai làm (2025–2026) | Nguồn |
|---|---|---|
| Chat đa phương thức (ảnh món + giọng nói + chữ + mã vạch) trong 1 khung | Lifesum (Multimodal/AI Tracker), Welling, Wao | [Lifesum](https://lifesum.com), [Welling](https://welling.ai), [Wao App Store VN](https://apps.apple.com/vn/app/wao-calorie-counter-tracker/id6737834587) |
| Chụp nhanh 1 chạm + sửa thành phần/khẩu phần ngay trên thẻ xác nhận | Cal AI (MyFitnessPal mua lại 3/2026), MacroFactor | [MyFitnessPal News](https://news.myfitnesspal.com/myfitnesspal-expands-its-position-as-the-leading-player-in-digital-nutrition-tracking-with-cal-ai-acquisition/), [Cal AI VN](https://apps.apple.com/vn/app/cal-ai-calorie-tracker/id6480417616) |
| Coach bám dữ liệu nhật ký thực tế ("còn X calo/đạm nên chọn gì") | MyFitnessPal AI Coach (Summer 2026), Oura Advisor | [MyFitnessPal](https://www.myfitnesspal.com), [Oura](https://ouraring.com) |
| Bộ nhớ dài hạn có cấu trúc, người dùng xem/sửa được (mục tiêu, sở thích, chấn thương, lịch trình) | WHOOP Coach (*My Memory* 7 nhóm) | [WHOOP](https://www.whoop.com) |
| Coach chủ động hỏi thăm theo ngữ cảnh (ngủ/lịch/thói quen) bằng Gemini | Fitbit / Google Personal Health Coach, WHOOP Coach | [Google Blog](https://blog.google), [WHOOP](https://www.whoop.com) |
| Giọng nói rảnh tay ghi nhiều món trong 1 câu | MyFitnessPal Voice Logging, Lifesum, Wao | [MyFitnessPal](https://www.myfitnesspal.com), [Lifesum](https://lifesum.com) |

---

### C. Điểm yếu hiện tại

*Kiểm chứng nhận xét của Claude:* Hai điểm cần đính chính: (1) Backend **đã có** bộ nhớ phiên Redis 30 phút (12 lượt + tóm tắt 6 tool, client thực tế không còn gửi `history`) và đóng modal không làm mất state — chỉ **tải lại trang/đổi màn** mới mất lịch sử hiển thị vì thiếu `GET /coach/messages`; (2) Backend **đã có** `coach_framing` viết câu mở/kết bằng LLM, nhưng bị `temperature=0` và cấu trúc "dán câu mở lên mẫu cứng" làm giọng vẫn robot.

*Điểm tốt cần giữ:* Chặn 115 trước quota/LLM ([routes/coach.py:98](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/presentation/api/routes/coach.py#L98)), kiểm số đo+đơn vị ([coach.py:478-496](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/application/coach.py#L478-L496)), khóa Redis + idempotency + xác nhận/hoàn tác ([routes/coach.py:115-167](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/presentation/api/routes/coach.py#L115-L167)), lọc PII và `share_question` opt-in riêng.

| Vấn đề | Bằng chứng `file:dòng` | Mức |
|---|---|---|
| Không tự host Ollama (`llm_local_base_url=""`) làm `app.state.llm` và `food_tracking_vision` thành `None`; `run_agent()` không dùng `backup` → chat API ngoài bị liệt tool calling và đọc ảnh | [main.py:207-212](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/presentation/api/main.py#L207-L212), [coach.py:1146-1161](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/application/coach.py#L1146-L1161) | **P0** |
| Trần chi phí USD `ai_daily_budget_usd` chỉ bật cờ cảnh báo admin, **chưa tự ngắt** (chỉ có trần số lượt `llm_backup_daily_limit`) | [config.py:71](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/config.py#L71), [metrics.py:134](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/infrastructure/adapters/llm/metrics.py#L134) | **P0** |
| Chat chỉ nhận chữ (≤400 ký tự), không gửi được ảnh món/nhãn/cân dù backend đã có đủ 3 endpoint ảnh | [routes/coach.py:53](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/presentation/api/routes/coach.py#L53), [routes/meals.py:322,415](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/presentation/api/routes/meals.py#L322), [routes/tracking.py:209](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/presentation/api/routes/tracking.py#L209) | **P0** |
| Giọng khô, chậm gấp đôi: `temperature: 0` cứng + `coach_framing` gọi LLM vòng 2 dán lên mẫu cứng + thiếu bối cảnh calo/tập/vườn hôm nay | [openai_compatible.py:107](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/infrastructure/adapters/llm/openai_compatible.py#L107), [coach.py:1147-1158,1214-1261](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/application/coach.py#L1147-L1158) | **P0** |
| `pending` đơn lẻ khóa cứng hội thoại: người dùng nhắn sửa lượng thay vì bấm Đồng ý/Bỏ qua thì bị từ chối | [coach.py:809,871,1124,1851](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/application/coach.py#L809) | **P1** |
| Món thiếu lượng hoặc `other` đuổi người dùng sang màn Nhật ký thay vì cho chọn cỡ/ước tính ngay trong chat | [coach.py:780,794](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/application/coach.py#L780), [web exercise-questions.tsx:112](file:///home/nnkienn/My-project/nyxara-fit/apps/web/src/modules/exercises/pages/exercise-questions.tsx#L112) | **P1** |
| Chế độ Đơn giản **ẩn hoàn toàn** nút mở chat trên cả web và mobile (CSS `.simple-mode .fit-coach-chat` có nhưng không tới được) | [shell.tsx:66,102](file:///home/nnkienn/My-project/nyxara-fit/apps/web/src/components/layout/shell.tsx#L66), [home-overview.tsx:287,293](file:///home/nnkienn/My-project/nyxara-fit/apps/mobile/src/modules/home/components/home-overview.tsx#L287) | **P1** |
| Mobile không hiện gợi ý câu hỏi nhanh; nút 👍/👎 kích thước `36×32` nhỏ hơn chuẩn chạm 44pt | [fit-tab-bar.tsx:160](file:///home/nnkienn/My-project/nyxara-fit/apps/mobile/src/components/navigation/fit-tab-bar.tsx#L160), [mobile exercise-questions.tsx:167,246](file:///home/nnkienn/My-project/nyxara-fit/apps/mobile/src/modules/exercises/components/exercise-questions.tsx#L167) | **P1** |
| "Streaming" giả ngủ `35ms/cụm` sau khi xong toàn bộ request (thêm ~560ms trễ vô ích, không báo tiến trình thực) | [routes/coach.py:64-72](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/presentation/api/routes/coach.py#L64-L72) | **P1** |
| Tải lại trang/mở lại app mất sạch đoạn chat vừa nói vì thiếu endpoint nạp lại phiên Redis; 1 số nhánh đổi/xóa hardcode tiếng Việt khi `locale=en` | [routes/coach.py:44,129](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/presentation/api/routes/coach.py#L44), [coach.py:1693-1955](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/application/coach.py#L1693-L1955) | **P2** |
| Bộ nhớ dài hạn chỉ bắt regex cứng 3 mục (`spice`, `usual_dish`, `workout_time`), bỏ lỡ ngữ cảnh đời thường | [user_memory.py:75-103](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/application/health/user_memory.py#L75-L103) | **P2** |

---

### D. Đề xuất xếp hạng

| # | Ý tưởng | Lợi ích người dùng | Công sức | Thời điểm | File chính bị ảnh hưởng |
|---:|---|---|---|---|---|
| 1 | **Cho phép API ngoài làm model chính (chat + vision) khi đã đồng ý, gắn cầu dao tự ngắt theo trần USD/ngày** (rơi êm về câu mẫu + nhập tay khi chạm trần) | Beta 22/12 chạy thật bằng API ngoài không bị liệt coach/ảnh và không cháy ví | **M** | **Trước 22/12** | `api/main.py`, `application/coach.py`, `photo_upload.py`, `llm/metrics.py` |
| 2 | **Nâng cấp giọng tự nhiên + nạp bối cảnh gọn trong ngày** (calo/đạm còn lại, trạng thái buổi tập, lần tưới — không PII), nâng `temperature` lời đáp lên `0.4–0.5` (giữ `0` cho tool JSON), gộp viết lời tự nhiên quanh thẻ số thay vì dán câu mở lên mẫu cứng | Fit nói ấm áp, hiểu ngay "tối nay ăn gì cho nhẹ" mà không phải hỏi vòng vo, giảm 1 lượt gọi LLM | **S** | **Trước 22/12** | `prompts/coach.py`, `application/coach.py`, `openai_compatible.py` |
| 3 | **Nút 📷 trong khung chat (nối thẳng 3 API ảnh sẵn có: món ăn / nhãn / mặt cân)** + phân loại tự động loại ảnh, trả thẻ xem trước ngay trong luồng chat (chọn cỡ, nút *Ước tính* cho `other`, *Đồng ý/Bỏ qua*) | Chụp bát phở, nhãn hộp sữa hay mặt cân ngay trong chat — 1 chỗ làm hết, ảnh nén client 768px chạy tốt trên 4G yếu | **M** | **Trước 22/12** | `web & mobile exercise-questions.tsx`, `routes/coach.py`, `routes/meals.py`, `meal-capture.tsx` |
| 4 | **Sửa UX mobile + chip gợi ý động theo bối cảnh sau mỗi lượt** (thêm quick chips trên mobile, trả `follow_ups` 2–3 nút từ backend như *"Ước tính món này"*, *"Ghi thêm 1 ly nước"*, tăng nút 👍/👎 lên ≥44pt) | Ít gõ tối đa, mở chat biết bấm gì ngay, không sai kích thước chạm | **S** | **Trước 22/12** | `application/coach.py`, `fit-tab-bar.tsx`, `mobile & web exercise-questions.tsx` |
| 5 | **Cho phép sửa trực tiếp đề xuất `pending` bằng câu nối tiếp** (vd: *"đổi thành 2 quả trứng"*, *"sửa thành tô nhỏ"*) thay vì báo lỗi bắt hủy | Hội thoại tự nhiên như nhắn bạn, không cụt hứng khi nhập lệch lượng | **S** | **Trước 22/12** | `application/coach.py` |
| 6 | **Bỏ giả streaming `sleep 35ms` → bắn tiến trình thật theo bước** (*"Đang đọc ảnh…"*, *"Đang tìm món…"*, *"Đang tính calo…"*) và hiện kết quả ngay khi kiểm xong | Giảm cảm giác đợi, loại bỏ 560ms trễ nhân tạo, nhẹ pin/mạng yếu | **S** | **Trước 22/12** | `routes/coach.py`, `packages/shared/src/api/client.ts` |
| 7 | **Endpoint `GET /coach/session` nạp lại lượt chat gần nhất trong phiên** (chỉ lưu Redis có TTL + xóa ngay khi rút đồng ý/đăng xuất) | Đổi tab hoặc tải lại PWA không mất biến đoạn chat vừa trao đổi | **S** | **Sau beta** | `routes/coach.py`, `web & mobile exercise-questions.tsx` |
| 8 | **Mở "Hỏi Fit" bản Đơn giản cho người lớn tuổi** (màn riêng tối đa 2 nút: *Chụp ảnh bữa/cân* + *Nói/Chọn câu mẫu chữ ≥20pt*, tắt stream, bỏ thuật ngữ calo/macro, xác nhận rõ) | Đúng cam kết cho bác Hoa mà vẫn tuân thủ luật Đơn giản | **M** | **Sau beta** | `shell.tsx`, `home-overview.tsx`, `copy/simple.ts`, `application/coach.py` |
| 9 | **Nút 🎤 nhập giọng nói trực tiếp trong ô chat** (Web Speech API miễn phí trên Chrome/Safari + gợi ý mic bàn phím/Expo audio sau P0, không gọi STT cloud tốn phí ở beta) | Đọc *"trưa ăn cơm tấm sườn bì"* nhanh hơn gõ 3 lần, cực hợp người lớn tuổi & dân văn phòng đang bận | **S–M** | **Sau beta** | `web & mobile exercise-questions.tsx` |
| 10 | **Mở rộng `UserMemory` có cấu trúc (5–6 mục: dị ứng/kiêng, nơi hay ăn, chấn thương cần tránh, giờ tập, mức cay)** — LLM đề xuất lưu, người dùng bấm xác nhận | Fit nhớ lâu như WHOOP *My Memory* mà vẫn tuân luật BVDLCN (xem/sửa/xóa được) | **M** | **Sau beta** | `user_memory.py`, `application/coach.py`, `0031_user_memory` |

---

### E. Không nên làm

- **Chấm tư thế tập qua ảnh/video trong chat**: ảnh 2D thiếu chiều sâu, dễ khuyên sai gây chấn thương khớp, tốn token vision lớn và sai số cao — chỉ giữ hướng dẫn kho đã duyệt + nút Báo đau.
- **Cho LLM tự tính kcal/macro, tự chỉnh mục tiêu hay kê thực đơn theo ngày**: vi phạm nguyên tắc lõi và rủi ro pháp lý dinh dưỡng/y tế.
- **Gửi ảnh gốc chưa xóa EXIF, chưa nén hoặc chứa mặt/thông tin định danh sang API bên thứ ba khi chưa có đồng ý riêng**: vi phạm Luật BVDLCN 91/2025/QH15 và NĐ 356/2025.
- **Streaming token thô từ LLM trực tiếp ra màn hình**: sẽ để lọt số bịa hoặc từ cấm trước khi `reply_problems()` kiểm duyệt.
- **Tự lưu ký ức/sở thích ngầm từ chat không qua nút xác nhận**, hoặc lưu vĩnh viễn lịch sử chat thô vào DB (tăng rủi ro rò dữ liệu nhạy cảm và chi phí token ngữ cảnh).
- **Tích hợp voice-to-voice thời gian thực (Realtime Audio API) hay chụp ảnh cơ thể chấm % mỡ**: đốt chi phí API gấp 10–20 lần gói Pro 39k/tháng và gây áp lực ngoại hình.

---

### F. Một ý tưởng "khác biệt" mà đối thủ chưa làm tốt, hợp người Việt

**"Chụp mâm ăn chung → Gạt phần của mình" ngay trong chat.**  
Mọi app quốc tế (Cal AI, MyFitnessPal, Lifesum) đều mặc định **1 ảnh = 1 đĩa của 1 người**. Nhưng bữa ăn Việt thật sự là **mâm cơm gia đình, bàn cơm văn phòng gọi chung, nồi lẩu/nướng 4 người** — người dùng chụp mâm lên là app Tây bó tay hoặc cộng cả mâm thành 2.500 kcal.

Trong chat Fit: khi chụp ảnh nhiều món hoặc người dùng nhắn kèm *"ăn chung 4 người"*, Fit tách danh sách món trên bàn thành thẻ check đơn giản ngay trong bong bóng chat: mỗi món có 1 hàng chip **phần của bạn** (`Không ăn` · `1/4` · `1/3` · `1/2` · `1 phần`) + ô `1 chén cơm`. **Code backend** tự nhân tỷ lệ từ công thức kho/ước tính — không để AI đoán — rồi nối thẳng với phần đạm còn thiếu và buổi tập tối nay. Chi phí thêm gần như bằng 0 (tận dụng đúng luồng ảnh hiện có), nhưng giải trúng nỗi đau lớn nhất của người Việt mà chưa đối thủ nào làm mượt.

---

## Bản độc lập: Grok

### A. Kết luận 5 dòng

Chat Fit đã có nền an toàn và công cụ thật: 18 công cụ, xác nhận, hoàn tác, chặn 115, số do code tính. Thị trường 2026 thắng ở **ít gõ**: ảnh, giọng, chip hỏi tiếp, hội thoại lưu lại. Quan sát của Claude **lệch code hiện tại** ở số công cụ, trí nhớ server và “mất lịch sử khi đóng”. Trước 22/12 chỉ nên nối chat với luồng ảnh sẵn có, làm lời ấm hơn, chip theo ngữ cảnh, và giữ hội thoại khi đổi màn. Ảnh tư thế, giọng nói trong app, coach tự kê thực đơn để sau beta.

### B. Đối thủ/chuẩn thị trường

| Tính năng | Ai làm | Nguồn |
|---|---|---|
| Chụp/tải ảnh món → khớp kho → sửa khẩu phần | MyFitnessPal Meal Scan (Premium, tiếng Anh) | [MFP Meal Scan](https://www.myfitnesspal.com/features/meal-scan) |
| Ảnh + chữ mô tả, nhiều ảnh | MacroFactor Snap / Describe | [MacroFactor AI Food Logging](https://help.macrofactorapp.com/en/articles/258-ai-food-logging) |
| Đọc nhãn dinh dưỡng bằng ảnh | MacroFactor (7/2026) | [MacroFactor Monthly 7/2026](https://macrofactor.com/mm-july-2026/) |
| Ảnh món, hỏi dầu/sốt ẩn | Cronometer Photo Log; Lose It Snap It | [Cronometer](https://support.cronometer.com/hc/en-us/articles/39013533811092-Mobile-Photo-Logging) · [Lose It](https://loseit.zendesk.com/hc/en-us/articles/47771695186580-How-to-Use-Snap-It) |
| Ghi bữa bằng giọng | MFP Voice Log; Lose It Say It (tiếng Anh) | [MFP Voice](https://support.myfitnesspal.com/hc/en-us/articles/30332897072269-How-to-log-food-with-your-voice) · [Lose It](https://loseit.zendesk.com/hc/en-us/articles/49210381551380-How-to-Log-Food-in-Lose-It) |
| Coach hội thoại, chip hỏi tiếp, lưu chat | MFP Nutrition Coach (Premium, EN, vài nước) | [MFP Coach](https://support.myfitnesspal.com/hc/en-us/articles/45212266254221-Introducing-Nutrition-Coach-Your-Nutrition-Assistant) · [MFP AI Coach](https://www.myfitnesspal.com/features/ai-coach) |
| Ký ức có kiểm soát, nhắc chủ động | WHOOP AI / My Memory | [WHOOP AI](https://www.whoop.com/us/en/thelocker/new-ai-guidance-from-whoop/) |
| Coach theo nhật ký, ghi chú nhớ | Crono Coach (Gold, 7/2026) | [Crono Coach](https://cronometer.com/blog/crono-coach/) |
| Ảnh/giọng/món Việt, tiếng Việt | Wao (ảnh, giọng, “AI tìm món, không đoán calo”) | [Wao App Store VN](https://apps.apple.com/vn/app/wao-calorie-counter-tracker/id6737834587) |
| Ảnh món Việt + chatbot dinh dưỡng | the Meal | [the Meal App Store VN](https://apps.apple.com/vn/app/the-meal-calo-dinh-d%C6%B0%E1%BB%A1ng/id6747251065) |
| Ảnh 2D hay **ước thấp** kcal | NIH, 102 bữa cân: ~33% thấp hơn | [CDN abstract](https://cdn.nutrition.org/article/S2475-2991(26)01103-0/fulltext) · [Healio](https://www.healio.com/news/primary-care/20260804/ai-photobased-calorietracking-tools-underestimate-them-by-33) |

MFP/Lose It Meal Scan và Voice Log yêu cầu app tiếng Anh. Người Việt đang dùng Wao/the Meal.

### C. Điểm yếu hiện tại

Phản biện quan sát Claude: **8 công cụ đã sai** — `COACH_TOOLS_V2` có 18. **Lịch sử không chỉ ở React**: Redis giữ 6 cặp / 30 phút (`MEMORY_TTL = 1800`). Client **không gửi** `history`. Đóng dialog web (`coachOpened` giữ mount) và đóng modal Expo (`thread` nằm trên `FitTabBar`) **không xóa** hội thoại. Mất khi tải lại trang, hoặc Expo đổi tab vì mỗi màn gắn `FitTabBar` riêng.

| Vấn đề | Bằng chứng | Mức |
|---|---|---|
| Chat chỉ chữ, ≤400 ký tự; không camera/mic | `routes/coach.py:58`; web `exercise-questions.tsx:237`; Expo `:302` | P0 |
| Ảnh món/cân/nhãn đã có nhưng tách khỏi chat | `/meals/log/photo` `meals.py:334`; cân `tracking.py:215`; nhãn `meals.py:443` | P0 |
| Streaming giả: xong mới cắt chữ, sleep 35ms | `routes/coach.py:70-77` | P1 |
| Lời công cụ còn khô; câu mở/kết phụ thuộc model | `coach.py:1466-1467`, `combine` `:1322`; `COACH_FRAME_V1` | P0 |
| Chip hỏi chỉ 3 câu cố định, chỉ lúc trống | `standard.ts:917-920`; web `:202` | P1 |
| Expo đổi tab mất transcript UI; server vẫn nhớ 30 phút | `home-overview.tsx:287`; `standard-journal.tsx:544`; `coach.py:49,1112` | P1 |
| Chế độ Đơn giản **không có lối vào chat** | web `shell.tsx:57,102`; Expo simple `home-overview.tsx:171-194` không `FitTabBar` | P1 |
| Đặc tả 00 nói ghi bữa bằng giọng; code không có mic | `00-tong-quan.md:38-39`; grep voice/Speech = 0 | P1 |
| Hạn 22s rồi mới stream; RAG từng p50 6–8s | `coach.py:1118`; `CLAUDE.md` đo 14/12 | P1 |
| Kho món / E6 / E7 còn yếu → ảnh trong chat vẫn sai nếu kho mỏng | `02-thi-truong.md` §3; `CLAUDE.md` | P0 chất lượng |

**Nên giữ:** chặn khẩn cấp trước model; 18 công cụ gồm tra calo không ghi, sửa/xoá, vườn; xác nhận/hoàn tác; 👍/👎 có đồng ý gửi câu hỏi; sở thích 3 mục xem/xoá được; ảnh món 2 bước + xem trước; code tính kcal.

### D. Đề xuất xếp hạng

| Ý tưởng | Lợi ích | Công | Khi nào | File chính |
|---|---|---|---|---|
| Nút ảnh trong chat → gọi luồng `/meals/log/photo` sẵn, trả xem trước vào bong bóng | Ghi bữa ít gõ, đúng chuẩn thị trường | M | Trước beta nếu kịp nối UI; không viết pipeline ảnh mới | web/Expo chat, `meals.py` |
| Nút ảnh cân / nhãn từ chat, cùng xác nhận | Người lớn tuổi khỏi tìm menu | S | Trước beta nếu tái dùng API | chat UI, `tracking.py`, `foods/labels/photo` |
| Chip hỏi tiếp theo **kết quả vừa rồi** (còn kcal, buổi hôm nay, sửa bữa lúc nãy) | Ít gõ, giống MFP | S | Trước beta | `standard.ts`, chat UI |
| Giữ transcript khi đổi tab Expo; khôi phục vài lượt từ Redis khi mở lại | Cảm giác “Fit nhớ mình” | S | Trước beta | `fit-tab-bar.tsx`, coach memory |
| Viết lại câu mẫu công cụ cho ấm, ngắn; Đơn giản không hiện kcal nếu chưa cần | Hết cảm giác máy | S | Trước beta | `coach.py` các `case` |
| Hiện tiến trình thật (đang tra / đang xem ảnh), bỏ sleep giả | Mạng yếu đỡ sốt ruột | S | Trước beta | `routes/coach.py`, client stream |
| Một lối “Nhắn Fit” ở Đơn giản: 1 câu + 2 nút, xác nhận to | Bác Hoa dùng được | M | Sau beta trừ khi còn giờ | simple home, copy simple |
| Mic: dùng bàn phím hệ thống trước; STT trong app sau | 00 đã hứa giọng | S / M | Bàn phím: trước beta (không code). STT: sau | chat placeholder |
| Hỏi 1 câu về dầu/nước dùng/đường sau ảnh | Giảm sai số món Việt | M | Sau beta, gắn E6 | photo preview |
| Streaming token thật sau khi số đã kiểm | Cảm giác nhanh | M | Sau beta | LLM adapter, coach route |
| Nhắc chủ động theo số đã tính, có tắt | Giữ thói quen | M | Sau beta (`04` §6) | reminders |
| Ảnh tư thế tập | Đối thủ lớn chưa làm chuẩn | L | Không làm | — |

### E. Không nên làm

- Để model tự ra kcal từ ảnh. NIH 2026: 4 app ảnh đều ước thấp ~33%. Giữ xem trước + người xác nhận.
- Ảnh/video chấm tư thế trước beta: rủi ro chấn thương, chưa có bộ đo, thị trường chưa thành chuẩn.
- Chatbot kê thực đơn, “nên ăn gì tối nay” kiểu meal plan — trái `00` §4.1.
- Coach y tế, đọc xét nghiệm (the Meal đang làm) — ngoài định vị, rủi ro pháp lý.
- Gửi ảnh/chat ra API ngoài khi chưa đồng ý; log nội dung.
- Fine-tune, CRAG mới, multi-agent trong 3 ngày.
- Cạnh tranh kho 2 triệu món. 50–200 món Việt đúng + xác nhận khẩu phần thắng hơn.
- Bật nhắc chủ động dày. WHOOP làm được vì có dữ liệu đeo 24/7; Nyxara chưa có.

### F. Ý tưởng khác biệt hợp người Việt

**“Một tin nhắn cho cả mâm cơm Việt.”** Người dùng gửi ảnh mâm + một câu kiểu «trưa nay cơm tấm sườn, thêm trứng, mình ăn hết phần cơm». Chat nhận diện món trong kho, **hỏi đúng 1 thứ ảnh không thấy** (mỡ hành, nước mắm, trà đá đường), code tính kcal, rồi nói luôn buổi chiều còn tập gì / gối đang báo đau thì đổi bài. Wao mạnh ảnh+giọng món; MFP Coach mạnh hỏi đáp tiếng Anh và **không** gộp tập. Nyxara thắng nếu một hội thoại tiếng Việt nối **mâm cơm + lộ trình + xác nhận**, không cần mở 3 màn.

---

## Vòng 2: đề tranh luận

# Vòng 2: tranh luận chéo (vẫn CHỈ ĐỌC, không sửa file, không git ghi)

Ba bản độc lập đã xong. Đọc bản của hai AI kia rồi trả lời.
- Claude: /tmp/claude-1000/s/950056629229/scratchpad/claude.md
- Codex: /tmp/claude-1000/s/950056629229/scratchpad/codex.md
- Antigravity: /tmp/claude-1000/s/950056629229/scratchpad/agy.md
(Grok chưa tham gia được vì CLI chưa đăng nhập.)

Claude đã tự kiểm lại trong code và xác nhận:
1. `main.py:121-137`: `app.state.llm` chỉ có khi có `llm_local_base_url`; `coach.py:1131` chạy agent chỉ khi `llm` có → chủ sản phẩm đã chốt 18/12 "API là model chính, không tự host" thì agent + ảnh liệt. Đúng P0.
2. `metrics.py:134`: `ai_daily_budget_usd` chỉ bật cờ, không tự ngắt. Đúng P0.
3. `coach.py:1644` `meal_blocked`: "sữa chua", "canh chua" → `sua chua` khớp `\bchua\b` → bị coi là phủ định. Lỗi thật.
4. Quan sát "đóng là mất lịch sử" của Claude sai một nửa: chỉ mất khi tải lại/mở lại app.
5. Codex và Antigravity cùng đưa ý "mâm cơm chung → phần của mình" một cách độc lập.

Điểm còn lệch, mỗi bạn cho ý kiến dứt khoát (đồng ý / không, vì sao, 1–3 câu mỗi điểm):
a. Ảnh trong chat trước beta: Codex nói chỉ "nút mở luồng Nhật ký sẵn có" (S), thẻ ảnh trong bong bóng để sau beta (L). Antigravity + Claude nói làm thẻ xem trước ngay trong chat trước beta (M). Với 3 ngày còn lại, chọn bên nào?
b. Antigravity đề xuất nâng `temperature` lời đáp lên 0.4–0.5. Có rủi ro gì với bộ kiểm số `reply_problems`? Nên không?
c. Giọng nói: Antigravity muốn Web Speech API; Claude + Codex chỉ dùng mic bàn phím OS. Chọn gì cho beta?
d. "Mâm cơm chung": làm được bằng luồng ảnh hiện có không, hay cần đổi hợp đồng `photo_item` (phần chia)? Đưa trước hay sau beta?
e. `GET /coach/session` nạp lại chat: trước hay sau beta?

Cuối cùng: **danh sách chốt 5 việc trước beta 22/12** theo thứ tự, mỗi việc 1 dòng + tiêu chí xong (đo được). Tối đa ~500 từ, tiếng Việt.

---

## Vòng 2: Codex

## 1. Tranh luận chéo

**a. Ảnh trong chat — Giữ quan điểm Codex.**  
Trước beta chỉ thêm nút mở luồng ghi ảnh Nhật ký. Claude và Antigravity đánh giá thấp công sức đồng bộ bản nháp, sửa khẩu phần, món `other`, xác nhận và chống ghi trùng trên hai nền tảng. Khi ba P0 backend chưa giải quyết, thẻ ảnh hoàn chỉnh nên để sau beta.

**b. Temperature 0.4–0.5 — Không đồng ý trước beta.**  
Mình vừa thử trực tiếp `reply_problems()` với nguồn “Bạn đã ăn 300 kcal”:

| Lời model | Kết quả kiểm |
|---|---|
| Bạn còn 700 kcal | Chặn đúng |
| Bạn còn 300 kcal | Lọt dù đổi ý nghĩa |
| Bạn còn ba trăm kcal | Lọt |

Bộ kiểm đối chiếu giá trị và đơn vị, chưa hiểu quan hệ ngữ nghĩa. Tăng temperature có thể tăng biến thể vượt kiểm soát. Sau beta thử A/B riêng phần mở/kết, giữ tool calling ở 0.

**c. Giọng nói — Đồng ý Claude, dùng mic bàn phím OS.**  
Web Speech API chưa tương thích rộng, một số trình duyệt mặc định gửi âm thanh lên máy chủ nhận dạng ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)). Beta chỉ cần gợi ý nhập bằng giọng nói, cho sửa chữ trước khi gửi. Antigravity thực tế cũng xếp tính năng này sau beta.

**d. Mâm cơm chung — Đồng ý ý tưởng, sau beta.**  
Có thể tái sử dụng nhận diện và `photo_item_id`. `DishSelection` đã nhận `quantity` dạng số thực và `grams`, nhưng `portion_factor` hiện chỉ hỗ trợ một số hệ số so với khẩu phần vừa (`meals.py:264–293`). Nên bổ sung trường tỷ lệ ăn ở hợp đồng **chỉnh khẩu phần**, để backend tính phần thực ăn từ lượng quan sát, không cần đổi schema nhận diện. Không mặc định chia đều theo số người.

**e. GET /coach/session — Sau beta.**  
Đồng ý Antigravity. `CoachTurn` chỉ giữ vai trò và chữ, còn `pending` và `undo` nằm riêng. Chỉ nạp lại transcript có thể khiến người dùng thấy lời hỏi xác nhận nhưng thiếu nút thực hiện. Cần khôi phục đồng bộ trạng thái và kiểm quyền theo phiên.

## 2. Chốt 5 việc trước beta 22/12

| # | Việc | Tiêu chí xong |
|---|---|---|
| 1 | API chính và bảo mật | Không Ollama vẫn chat và nhận ảnh được. 0 lần gửi ngoài khi chưa đồng ý, 0 lộ định danh trong bộ kiểm thử. |
| 2 | Tự ngắt ngân sách USD | Kiểm thử đồng thời, retry và ảnh đều không vượt trần. Hết tiền vẫn nhập tay được. |
| 3 | Sửa nhận diện tiếng Việt và kiểm số | ≥40 câu kiểm thử, đúng công cụ ≥90%, 0 ghi sai hoặc bịa số. |
| 4 | Làm mềm giọng, bỏ streaming giả | Giọng đạt ≥8/10 theo đặc tả O, không còn sleep nhân tạo. |
| 5 | Nút chụp món từ chat | Web và Expo đều chụp → sửa → xác nhận thành công, thử gửi lại không ghi trùng. |

**Nếu thiếu thời gian, cắt mục 5 trước. Không hạ tiêu chuẩn ba mục đầu để kịp lịch.**

Đã đọc cả ba bản và kiểm chứng riêng bộ kiểm số. Chưa thử API thật hay thiết bị thật, không sửa file.
---

## Vòng 2: Antigravity

### Phản hồi 5 điểm còn lệch

**a. Ảnh trong chat trước beta — Đồng ý với Codex (nút 📷 mở luồng Nhật ký sẵn có, S), rút lại đề xuất thẻ inline trước beta.**  
Chỉ còn 3 ngày và đường găng đã kín bởi P0 API ngoài + cầu dao USD. Nhúng thẻ xem trước đầy đủ vào bong bóng (chỉnh cỡ, `other`, cảnh báo 409, xác nhận) trên cả web lẫn Expo thực chất tốn sức **L** và dễ lệch hợp đồng với Nhật ký; nút 📷 gọi thẳng luồng Nhật ký sẵn có cho người dùng "chụp ngay từ chat" với rủi ro gần như bằng 0, thẻ inline để ngay sau beta.

**b. Nâng `temperature` lên `0.4–0.5` — Đồng ý CÓ ĐIỀU KIỆN: chỉ nâng `0.35–0.4` cho bước viết lời tự nhiên, giữ `0` cho tool calling và JSON.**  
[reply_problems](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/application/coach.py#L478-L496) chặn số bịa và từ cấm *sau* khi model sinh chữ nên không lọt số sai; rủi ro duy nhất là tăng nhẹ tỷ lệ bị `parse_framing` loại rồi rơi về mẫu. Chạy đo trên bộ golden coach: nếu tỷ lệ loại >5% thì hạ về `0.2`.

**c. Giọng nói cho beta — Đồng ý với Claude + Codex (dùng mic bàn phím OS), rút Web Speech API về sau beta.**  
Web Speech API trên Safari iOS PWA thiếu ổn định, dễ ngắt câu tiếng Việt và không chạy trên Expo Go, trong khi mic bàn phím OS miễn phí, không xin thêm quyền ứng dụng (đúng ràng buộc quyền tối thiểu) và hoạt động ngay trên cả iOS/Android.

**d. "Mâm cơm chung" — Làm SAU beta, có cần mở rộng hợp đồng.**  
Kiểm trong [meals.py:264-279](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/application/nutrition/meals.py#L264-L279): `PhotoFactor` hiện chỉ có `(0.5, 0.75, 1, 1.25, 1.5, 2)` — thiếu `0.25` (1/4), `0.33` (1/3), còn món ngoài kho (`PhotoQuoteInput`) chỉ nhận `amount` theo gram. Tuy tái dùng được luồng ảnh lõi, vẫn cần thêm tỷ lệ chia phần + prompt nhận diện bàn chung + UI bỏ món không ăn, không nên nhồi vào 3 ngày cuối.

**e. `GET /coach/session` nạp lại chat — ĐỒNG Ý làm TRƯỚC beta (S).**  
Backend đã lưu sẵn `CoachMemory.turns` trong Redis ([routes/coach.py:129](file:///home/nnkienn/My-project/nyxara-fit/apps/backend/app/presentation/api/routes/coach.py#L129)) và đã lọc câu 115; chỉ thêm 1 endpoint `GET` kiểm `authorize` + `consent_held` (~2 giờ cả BE+FE) là giải quyết dứt điểm lỗi PWA Safari tải lại tab bị trắng khung chat.

---

### Danh sách chốt 5 việc trước beta 22/12

1. **Bật API ngoài làm model chính (chat + vision) kèm kiểm đồng ý và lọc PII ở cả tin nhắn, lịch sử lẫn kết quả tool** — *Xong khi:* chạy với `LLM_LOCAL_BASE_URL=""` gọi đủ tool coach và `/meals/log/photo`; test an toàn/riêng tư xanh 100% (0 PII, 0 câu 115, 0 gọi ngoài khi chưa đồng ý).
2. **Cầu dao tự ngắt theo trần ngân sách USD/ngày (`ai_daily_budget_usd`) tính cả retry và vision** — *Xong khi:* test vượt trần USD lập tức ngắt gọi API ngoài, không trả 500 và rơi êm về câu mẫu + nhập tay.
3. **Sửa lỗi phủ định có dấu (`meal_blocked` sữa chua/canh chua), bỏ `sleep 35ms` giả stream, làm gọn giọng (nạp bối cảnh ngày, `temperature=0.35` riêng bước viết lời, cho sửa `pending`) và bổ sung quick chips + nút 👍/👎 ≥44pt trên Expo** — *Xong khi:* "ăn sữa chua/canh chua" vào đúng luồng `meal`; golden coach ≥90% đúng tool, 0 bịa số, độ trễ p50 giảm ≥500ms; mobile đạt chuẩn chạm 44pt.
4. **Thêm nút 📷 cạnh ô chat (web + Expo) mở thẳng luồng chụp món Nhật ký sẵn có + gợi ý mic bàn phím ở placeholder** — *Xong khi:* bấm 📷 từ khung chat trên Safari iOS, Chrome Android và Expo Go chụp/chọn ảnh → xem trước → lưu bữa thành công ≤30 giây.
5. **Thêm `GET /coach/session` nạp lại lượt hội thoại trong phiên Redis** — *Xong khi:* tải lại trang PWA hoặc đổi tab Expo vẫn hiện các lượt vừa trao đổi; rút đồng ý hoặc đăng xuất xóa sạch dữ liệu trả về.

---

## Vòng 2: Grok

### Kiểm lại code

Hai P0 Claude nêu **đúng**. `main.py:121-128,207-212`: `llm` và `food_tracking_vision` chỉ tạo khi có `llm_local_base_url`. `coach.py:1120,1135`: agent chỉ chạy khi có `llm`; `run_agent` nhận `backup` để chạy tool, không dùng backup để chọn tool. Ảnh: `photo_upload.py:39-43` thiếu vision thì 503. `metrics.py:134`: `ai_daily_budget_usd` chỉ bật `cost_alert`. Trần thật hiện có là số lượt `llm_backup_daily_limit` (`rate_limiter.py:171-184`). `meal_blocked` (`coach.py:1644-1650`) khớp `\bchua\b` sau `terms()` bỏ dấu — «sữa chua», «canh chua» bị chặn ghi bữa.

Bản vòng 1 của tôi **sót** hai P0 này, và sót luôn việc `coach_framing` gửi nguyên tin + kết quả tool sang backup (`coach.py:1247-1261`) mà không thấy hàm lọc định danh.

### a–f

**a. Rút thẻ ảnh inline.** Giữ nút 📷 mở luồng Nhật ký sẵn có. Thẻ xem trước, `other`, 409, xác nhận trên hai client là L; 3 ngày không đủ sau khi vá API/USD.

**b. Không nâng temperature trước beta.** `reply_problems` đối chiếu số+đơn vị, chưa hiểu nghĩa: «còn 300 kcal» và «ba trăm kcal» lọt. Giữ `temperature: 0` (`openai_compatible.py:84,104`). Ấm giọng bằng câu mẫu, không bằng ngẫu nhiên.

**c. Đồng ý mic bàn phím OS.** Không làm STT/Web Speech trước beta.

**d. Mâm cơm sau beta.** Hỏi phần mình ăn, không chia đều theo số người; backend nhân tỷ lệ. Nối buổi tập/gối: chỉ gọi tool sẵn `nutrition_today` / `today_workout` / `report_pain`, số do code, đổi bài vẫn xác nhận. Không để model tự kê bữa tối hay tự sửa lộ trình từ ảnh mâm.

**e. Đồng ý tách của Claude.** Trước beta: Expo dùng chung một thread mọi tab (client). `GET /coach/session` sau beta. Rủi ro nếu nạp transcript sớm: `CoachTurn` chỉ chữ, `pending`/`undo` nằm riêng — user thấy câu hỏi xác nhận mà mất nút. Đổi hồ sơ gia đình phải xóa thread client.

**f. Đồng ý cả hai P0.** P0 còn sót: (1) gửi ngoài chưa lọc định danh ở bước framing; (2) `meal_blocked` với món Việt có chữ «chua» — P1 về mức, nhưng beta VN thì phải sửa vì ghi bữa hỏng. `cost_usd` chưa có bảng giá thì cầu dao USD cũng không đo được.

### Năm việc trước 22/12

1. **API làm model chính cho chat + vision, kiểm đồng ý, lọc định danh trước mọi lần gửi ngoài.** Xong khi: `LLM_LOCAL_BASE_URL=""` vẫn gọi được tool coach và `/meals/log/photo`; 0 lần gửi ngoài khi chưa đồng ý; 0 email/SĐT trong payload kiểm thử.
2. **Cầu dao USD/ngày, tính cả retry và ảnh; hết trần vẫn nhập tay.** Xong khi: vượt trần thì ngắt gọi ngoài, không 500, Nhật ký tay vẫn lưu được.
3. **Sửa `meal_blocked` + siết kiểm số nghĩa.** Xong khi: «ăn sữa chua / canh chua» vào luồng ghi bữa; «còn 300 kcal» và «ba trăm kcal» bị loại khi nguồn là «đã ăn 300 kcal».
4. **Làm mềm câu mẫu, bỏ `sleep 35ms`, hiện trạng thái chờ.** Xong khi: không còn sleep nhân tạo; golden coach ≥90% đúng tool, 0 bịa số.
5. **Nút 📷 từ chat mở luồng ảnh Nhật ký + gợi ý mic bàn phím.** Xong khi: web và Expo chụp → xem trước → xác nhận lưu được; gửi lại cùng mã không ghi trùng.

Thiếu giờ thì cắt mục 5. Không hạ chuẩn mục 1–2.
