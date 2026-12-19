# CLAUDE.md: Nyxara Fit

> Claude tự nạp file này mỗi session. Luật cho mọi coding agent: [AGENTS.md](AGENTS.md).
> Sản phẩm: [docs/product/00-tong-quan.md](docs/product/00-tong-quan.md) · Phạm vi P0 + task: [docs/product/01-p0-mvp.md](docs/product/01-p0-mvp.md).

## Vai trò

- **Codex** triển khai phần lớn code theo số task trong docs/product/01 §7.
- **Claude** viết và sửa đặc tả, review báo cáo + diff của Codex (đặc biệt AGENTS.md §2 sức khoẻ và chế độ Đơn giản), viết bộ đo,
  viết 4 hàm lõi trong buổi học và dạy luồng nghiệp vụ. Từ 13/12/2026 Claude và Codex được sửa 4 hàm lõi theo AGENTS.md §6.
- **Người dùng** trace, tìm lỗi và giải thích 4 hàm ở docs/product/01 §4, hiểu luồng (agent, tool calling, deploy) đủ để trả lời phỏng vấn.
- Beta kín dời từ 22/12 sang **29/12/2026** (chủ sản phẩm chốt 19/12) để làm xong chat AI trước:
  [docs/product/05-chat-ai.md](docs/product/05-chat-ai.md). Project chạy song song với Nyxara Care, Care vẫn là ưu tiên: không để project này ăn giờ của Care.

## AI còn thiếu, sửa sau (ghi 15/12/2026, hôm đó quay lại Care)

Nguồn: [rà bàn giao 14/12](docs/research/2026-12-14-ra-soat-ban-giao-fit.md) · [đo AI 14/12](docs/research/2026-12-14-do-ai.md).
Code K–R đã lên `main`; còn thiếu là chất lượng, cấu hình và quyết định.

- **Làm trước (không chờ chủ sản phẩm):**
  1. E7 ước tính công thức: 1/10 ca hợp lệ, MdAPE 95–98% (ngưỡng ≥90% hợp lệ, ≤20%). Gần như không ra kết quả → lỗi luồng, trace trước khi sửa.
  2. Runbook deploy lệch code: bảo để trống `LLM_LOCAL_*` nhưng ảnh món/ảnh cân cần `local_vision()` (thiếu → 503);
     `make prod-up` chưa ghép `compose.rerank.yml`.
- **Chưa đạt ngưỡng:** ảnh Nutrition5k chỉ 2–3/12 trả đủ gram/kcal · RAG có rerank recall 15/15 nhưng answer relevancy 2/13,
  p50 6–8 giây · giọng coach thiếu lượt chấm (qwen3-vl 0/10).
- **Thiếu dữ liệu/cấu hình:** E6 (ảnh món Việt tự chụp + cân) trống · chưa đo API ngoài, mới baseline Ollama · `cost_usd` chưa có
  bảng giá model · đợt S Sentry chưa làm (chờ cho thêm thư viện).
- **Chủ sản phẩm quyết:** cấu hình beta (model coach, vision nội bộ, bật rerank đổi lấy độ trễ) · P thêm "chỗ đau tự khai" hay giữ
  3 mục · tự chụp/cân E6 · duyệt ≥40 món nháp cho mốc 50 · thử máy thật (Safari iOS, Chrome Android, Expo Go).

## Định hướng mới và nghiên cứu (13/12/2026)

- Định hướng, quyết định đã chốt và thứ tự đợt A: [AGENTS.md §8](AGENTS.md#8-định-hướng-mới-và-nghiên-cứu-đã-làm-cập-nhật-13122026).
  Ghi ở AGENTS.md để Codex cũng đọc được. Không chép lại nội dung sang đây.
- Kết luận chung: [docs/product/02-thi-truong.md](docs/product/02-thi-truong.md). Báo cáo gốc của Codex: [docs/research/](docs/research/).
- **Cách rà soát hai AI** (người dùng muốn dùng cho mọi phân tích lớn): Claude tự nghiên cứu, Codex rà độc lập bằng
  `codex exec -s read-only -o <báo cáo>.md - < <prompt>.md`, đối chiếu rồi `codex exec resume` để tranh luận chỗ lệch. Kết luận
  ghi vào docs/product/, báo cáo gốc lưu ở docs/research/ đặt tên `YYYY-MM-DD-<chủ-đề>.md`, ghi rõ chỗ hai bên lệch và cách chốt.
- Docs chưa commit thì worktree mới của Codex không thấy. Muốn Codex dùng nghiên cứu khi triển khai thì phải commit docs trước.

## Rà soát kỹ thuật AI (13/12/2026, chờ rà cùng Codex)

Đây là phân tích của Claude, **chưa chốt**. Bước tiếp theo: Codex rà độc lập theo `.worktrees/photo-ai-review.prompt.md` (chỉ đọc,
có tra web), Claude đối chiếu, tranh luận bằng `codex exec resume`, chủ sản phẩm duyệt. Kết luận ghi vào `docs/product/04-ky-thuat-ai.md`,
báo cáo gốc ở `docs/research/2026-12-13-ky-thuat-ai.md`, rồi thêm một dòng ở AGENTS.md §8 để Codex dùng khi triển khai. Chỉ sửa code
sau khi chủ sản phẩm duyệt bản chốt. Không đưa phần này cho Codex trước khi nó rà xong, để hai bên độc lập.

### Chủ sản phẩm báo

- Chụp ảnh món phải ra calo đáng tin. Test bằng Ollama trên máy chưa thuyết phục.
- Coach trả lời **không thân thiện** và **không linh hoạt**.
- Kỹ thuật AI chưa theo cách làm chuẩn (RAG, CRAG, fine-tune) mà người dùng đang học.

### Hiện trạng trong code

**Đang đúng hướng:** tra hướng dẫn bài tập dùng RAG lai BM25 + `bge-m3` + RRF + reranker
([exercise_retrieval.py](apps/backend/app/application/training/exercise_retrieval.py)). Tìm món kết hợp chữ với embedding, ngưỡng 0.58
([food_search.py](apps/backend/app/application/nutrition/food_search.py)). Coach là agent gọi công cụ. Model chỉ nhận diện, code tính calo.
Câu khẩn cấp bị chặn trước model.

**Ảnh món** ([meals.py](apps/backend/app/application/nutrition/meals.py) `recognize_photo`, `meal_photo_schema`, `DishRecognition`):
1. «Ước tính món này» (`DishEstimator.analyze`) đoán nguyên liệu và gram **chỉ từ tên món, bỏ mất ảnh**. Đây là lỗi nặng nhất.
2. Kho chỉ có 10 món, nên phần lớn ảnh thật rơi vào `other`, tức là rơi vào lỗi 1.
3. Model không chọn được tuỳ chọn món (thêm trứng, thêm bò) dù dữ liệu món có `options`.
4. Khẩu phần chỉ có 3 cỡ. Không có độ tin cậy, không có khoảng kcal, không hỏi lại khi model không chắc.
5. Phần khó thấy (dầu mỡ, nước dùng, sốt, đường trong đồ uống) không được hỏi.
6. Đo sai chỗ: dev dùng `qwen3-vl:4b-instruct` cho cả chat lẫn vision, không phải model chạy thật. Ảnh trên mạng không có gram cân,
   nên không đo được sai số calo.

**Coach** ([coach.py](apps/backend/app/application/coach.py), [prompts/coach.py](apps/backend/app/application/prompts/coach.py)):
- *Không thân thiện:* `run_agent` trả `None` ngay sau khi chạy công cụ ghi hoặc tra số, nên người dùng chỉ nhận câu mẫu khô do code
  viết, kiểu «Hôm nay bạn đã ăn X trên Y kcal, còn Z kcal.». Câu dự phòng trong `combine` («Mình có thể ghi bữa ăn, cân nặng…») nghe
  như máy. `reply_problems` loại cả câu ấm chỉ vì có một số không nằm trong nguồn, rồi rơi về câu mẫu. Model 4B viết tiếng Việt cứng.
- *Không linh hoạt:* chỉ có 8 công cụ. Chat không ghi được vận động tự do, không tra calo món mà không ghi, không sửa hay xoá bữa vừa ghi,
  không xem ngày khác, không dời buổi, không đánh dấu ngày nghỉ, không xem vườn hay lượt AI. Luật cấm số chặn câu hỏi thường gặp có số.
  Chỉ nhớ 8 lượt, không tóm tắt, không viết lại câu hỏi theo ngữ cảnh. Luồng không LLM chỉ hiểu vài câu lệnh.
- *Về kỹ thuật:* chưa có CRAG (chấm độ liên quan, sửa truy vấn khi truy xuất kém). Coach dán nguyên đoạn hướng dẫn sau
  «Theo hướng dẫn trong kho bài tập:» chứ không viết câu trả lời bám tài liệu có trích nguồn. Chưa có chỉ số kiểu RAGAS hay
  LLM-as-judge. Chưa fine-tune gì.

### Kỹ thuật đề xuất

| Luồng | Kỹ thuật | Khi nào |
|---|---|---|
| Ghi bữa bằng chữ | Structured output (JSON schema) + regex dự phòng. Khớp món bằng hybrid retrieval (BM25 + `bge-m3` + RRF) + reranker. Điểm thấp thì hỏi lại bằng 3 lựa chọn. CRAG nhẹ: truy xuất kém mới cho LLM viết lại truy vấn (không dấu, teencode, tên gọi khác). Code tính calo. | Trước beta |
| Ảnh món | Nhận diện có truy xuất 2 bước: VLM mô tả món, thành phần, dấu hiệu khẩu phần → lấy top-k món ứng viên → VLM chọn món, tuỳ chọn, hệ số khẩu phần (0,5–2) kèm độ tin cậy. Không chắc thì hỏi 1 câu. Món ngoài kho: VLM tách nguyên liệu + gram **nhìn từ ảnh** → khớp USDA bằng truy xuất → code tính. Hiện khoảng kcal. | Trước beta |
| Coach | Agent gọi công cụ (giới hạn vòng), thêm công cụ dùng lại service sẵn có, hỏi xác nhận trước khi sửa hay xoá. Trí nhớ: N lượt cuối + tóm tắt cuộn + trạng thái thực thể (bữa vừa ghi) để hiểu «cái lúc nãy». Lớp lời: code điền số vào câu thân thiện có biến thể, model viết câu mở và kết. Nới bộ kiểm số cho số nhỏ không phải số đo. | Trước beta |
| Tra hướng dẫn bài tập | Giữ RAG lai, thêm CRAG theo điểm reranker. Đúng: model viết câu trả lời bám đoạn, có trích nguồn. Mơ hồ: viết lại hoặc tách câu hỏi rồi truy xuất lại. Sai: nói hướng dẫn chưa có. Không dùng web làm nguồn. | Trước beta |
| An toàn | Chặn khẩn cấp trước model (đã có). Coi đoạn truy xuất và kết quả công cụ là dữ liệu, không phải lệnh (chống prompt injection). Kiểm đầu ra: số đo, hành động đã ghi. | Trước beta |
| Đánh giá | Bộ golden cho từng luồng. Chỉ số kiểu RAGAS (context precision/recall, faithfulness, answer relevancy). LLM-as-judge có rubric (đúng, giọng, linh hoạt). Bộ hơn 40 câu đời thường (teencode, không dấu, nhiều việc một tin). Ảnh: Nutrition5k (kiểm giấy phép) + bộ E6 tự chụp và cân món Việt. So nhiều model API trên cùng bộ để chọn model. | Trước beta |
| Fine-tune | SFT LoRA/QLoRA Qwen nhỏ cho tool calling và tách món tiếng Việt. DPO cho giọng. Fine-tune embedding (contrastive trên cặp tên gọi khác) cho tìm món. LoRA Qwen-VL cho nhận diện món Việt khi có vài nghìn ảnh gán nhãn. Dữ liệu từ lần sửa của người dùng (có đồng ý) và E6. | Sau beta |
| Không dùng | GraphRAG, multi-agent, RAG từ web, để model tự ra số kcal. | — |

Nguyên tắc giữ nguyên: model nhận diện và chọn, code tính mọi con số. Một ảnh 2D không cho calo chính xác tuyệt đối. Mục tiêu đề xuất:
nhận đúng món ≥90%, sai số kcal trung vị ≤20–25% sau khi người dùng xác nhận cỡ. Model local chỉ để chạy thử miễn phí, không dùng
để kết luận. Muốn đo đúng model chạy thật thì cần key API trong biến môi trường máy (không in, không commit).

### Phần còn thiếu để thành app thiên AI

| # | Phần | Ví dụ trong Nyxara | Khi nào |
|---|---|---|---|
| 1 | Cá nhân hoá dài hạn | Nhớ sở thích và thói quen («không ăn cay», «sáng hay ăn bánh mì ốp la», «tập buổi tối», «gối hay đau»). Coach và ghi bữa dùng lại. Người dùng xem và xoá được. | Bản gọn trước beta |
| 2 | AI chủ động | Tối Chủ nhật nhắc theo dữ liệu thật («đạm thiếu 4/7 ngày, thử thêm trứng bữa sáng nha»). Không kê thực đơn. | Sau beta |
| 3 | Vòng phản hồi (data flywheel) | 👍/👎 dưới lời coach. Lưu lần sửa món hoặc khẩu phần sau khi chụp ảnh (có đồng ý). Đưa vào bộ đo, sau này fine-tune. | Trước beta |
| 4 | Theo dõi AI (LLMOps) | Mỗi lần gọi ghi phiên bản prompt, model, thời gian, token, chi phí, công cụ đã gọi, có rơi về câu mẫu không. Không ghi nội dung nhạy cảm. Có bảng ở admin. | Trước beta |
| 5 | Tốc độ và chi phí | Coach hiện chữ dần (streaming). Câu dễ dùng model rẻ, câu khó dùng model mạnh. Cache câu lặp. | Streaming trước beta, chọn model sau beta |

Nếu thiếu thời gian trước 22/12, thứ tự giữ lại: (1) coach thân thiện và linh hoạt + vòng phản hồi, (2) ảnh món có độ tin cậy
và hỏi lại, (3) theo dõi AI, (4) còn lại sau beta. Care vẫn là ưu tiên.

Sau khi chốt, phần CRAG cho tra hướng dẫn và pipeline fine-tune dạy theo cách 4 hàm lõi: Claude viết, người dùng trace và giải thích.

**Chủ sản phẩm đồng ý (13/12 tối):** Codex làm nốt toàn bộ code còn lại và phần kỹ thuật AI ở trên. Thứ tự: rà hai AI → Claude chốt
bản kỹ thuật (ghi docs/product/04) → Codex triển khai theo đợt → Claude rà PASS/FAIL, test, gộp `main`. Push vẫn chờ lệnh.

### Triển khai và theo dõi

- **Một server cho cả web và app.** App Expo đóng gói giao diện trong file cài, chỉ gọi cùng API với web (`EXPO_PUBLIC_API_URL`).
  Server prod theo `compose.prod.yml`. Expo Go không lên store được: sau beta làm EAS Build (`eas.json`), người dùng có Mac để build iOS,
  cần tài khoản Apple Developer và Google Play. Beta 22/12 dùng PWA; bản Expo chỉ cho vài người thử nội bộ.
- **Bốn lớp theo dõi:** (1) còn sống: dịch vụ ngoài gọi `/api/health` mỗi phút, báo khi sập; (2) lỗi: Sentry cho FastAPI, Next.js,
  Expo, tắt gửi nội dung request và dữ liệu người dùng (thêm thư viện cần chủ sản phẩm đồng ý); (3) AI: bảng `ai_calls` trong
  Postgres (luồng, phiên bản prompt, model, thời gian, token, chi phí, công cụ, có rơi về câu mẫu, 👍/👎), xem ở admin, cảnh báo chi
  phí hoặc tỷ lệ lỗi; không ghi nội dung chat, bữa ăn, ảnh; không dùng Langfuse hay LangSmith bản cloud vì dữ liệu sức khoẻ;
  (4) sản phẩm: `/admin/metrics` đã có. Hiện chỉ có bộ đếm AI trong bộ nhớ ([metrics.py](apps/backend/app/infrastructure/adapters/llm/metrics.py)),
  mất khi khởi động lại.
- **Mỗi sáng trong beta:** xem cảnh báo → `/admin` (chỉ số, chi phí AI, tỷ lệ rơi về câu mẫu, câu bị 👎) → đưa câu 👎 vào bộ đo và
  sửa. Sao lưu `make prod-backup` hằng ngày bằng cron, thỉnh thoảng thử khôi phục.

## Rà soát giao diện từ hai app tham khảo

Đối chiếu ngày 06/12/2026 từ 12 ảnh trong `/home/nnkienn/Documents/UI tham khảo`, mã Nyxara Fit web/PWA và Expo, cùng ảnh chụp web ở kích thước điện thoại. Hai nhóm ảnh được gọi theo luồng nhìn thấy trên màn hình. Bảng dưới đây là thứ tự đề xuất cho các task UI tiếp theo. Phạm vi P0 và các ràng buộc về chế độ hiển thị vẫn theo đặc tả. [Phạm vi P0](docs/product/01-p0-mvp.md) · [Hai chế độ giao diện](docs/product/00-tong-quan.md#5-giao-diện-theo-người-dùng)

### Cách hai app tổ chức màn hình

- **App kế hoạch tập** tách tổng quan, lịch và tra cứu. Tổng quan đưa buổi kế tiếp lên trước. Lịch cho xem tiến độ từng buổi. Màn chi tiết liệt kê bài theo thứ tự, cho xem trước khối lượng hoặc thời lượng, rồi đặt nút **Bắt đầu tập** ở vùng dễ với tới. Trong buổi chỉ nổi bật bài hiện tại và vị trí trong chuỗi. Sổ tay là lối tra cứu riêng, chia theo chủ đề và có ô tìm kiếm. Ảnh đối chiếu `5baceccb1d519d0fc440.jpg`, `1be0a1ef5075d02b8964.jpg`, `3de1445cb5c635986cd7.jpg`, `d1959a126b88ebd6b299.jpg`, `04a08ec77f5dff03a64c.jpg` và `eb6ce106119c91c2c88d.jpg`.
- **App nhật ký dinh dưỡng** đặt ngày đang xem ở đầu và làm nổi bật calo còn lại, với calo đã nạp và tiêu hao ở hai bên. Ba macro và tiến độ nước nằm bên dưới. Nút **+** mở bảng chọn bữa sáng, trưa, tối, bữa phụ hoặc tập luyện ngay trên nhật ký. Chỉ số BMI và mục tiêu nước nằm ở Cá nhân. Màn Cài đặt dành cho tùy chọn, tài khoản và trợ giúp. Ảnh đối chiếu `714c26ec5971d92f8060.jpg`, `efbcb5d07c4cfc12a55d.jpg`, `1c65c3f40a688a36d379.jpg` và `5852f481051b8545dc0a.jpg`.

### Nyxara Fit còn thiếu gì

| Ưu tiên | Hiện trạng | Việc bổ sung |
|---|---|---|
| 1. Luồng Đơn giản | Trang Nhật ký trên web và Expo chuyển người dùng chế độ Đơn giản về Hôm nay. Hai tác vụ «ghi bữa trưa» và «xem tuần này tập mấy buổi» trong đặc tả chưa có lối vào phù hợp ở các màn đã rà. [Gác route web](apps/web/src/modules/journal/use-journal-profile.ts#L21) · [Nhật ký Expo](apps/mobile/src/modules/journal/screens/journal-screen.tsx#L46) · [Hôm nay trên Expo](apps/mobile/src/modules/home/screens/home-screen.tsx#L312) | Đưa hai tác vụ vào luồng Đơn giản theo ngữ cảnh. Mỗi màn một việc, tối đa hai nút, có chữ «Quay lại», giữ cỡ chữ, độ tương phản và xác nhận theo đặc tả. Dùng cùng nguồn nhật ký và thống kê hiện có, theo quyền của hồ sơ. |
| 2. Điều hướng Tiêu chuẩn | Web đã có **Hôm nay · Tập luyện · Nhật ký · Cài đặt**, hiển thị ở đáy trên điện thoại. Expo dùng Stack, mở Nhật ký từ Hôm nay và phụ thuộc vào thao tác quay lại để đổi mục. [Web Shell](apps/web/src/components/layout/shell.tsx#L12) · [Expo Router](apps/mobile/app/_layout.tsx#L16) · [Hôm nay trên Expo](apps/mobile/src/modules/home/screens/home-screen.tsx#L323) | Dùng cùng tên và thứ tự mục chính trên Expo. Giữ điều hướng Stack cho chi tiết bài và các bước cần tập trung. Đưa nút **Ghi nhật ký** vào ngữ cảnh Hôm nay hoặc Nhật ký để người dùng vào thẳng việc cần làm. |
| 3. Nhật ký theo ngày và ghi nhanh | Web có bộ chọn ngày, tổng calo và báo cáo. Expo chỉ tải bữa ăn và nước của hôm nay, biểu mẫu ăn, nước, cân nằm trong cùng màn. Backend đã có mục tiêu, lượng đã dùng và lượng còn lại theo macro cho hôm nay. Bản ghi bữa ăn hiện chưa có loại bữa. [Nhật ký web](apps/web/src/modules/journal/pages/journal-page.tsx#L44) · [Nhật ký Expo](apps/mobile/src/modules/journal/screens/journal-screen.tsx#L203) · [Hợp đồng bữa ăn](apps/backend/app/domain/nutrition/meals.py) | Đặt ngày, calo còn lại, ba macro và nước đã uống lên đầu. Cho chuyển ngày nhanh và mở biểu mẫu theo việc cần ghi. Dùng lại luồng nhập chữ/ảnh → xem trước → xác nhận. Nếu triển khai nhóm sáng/trưa/tối/phụ, lưu loại bữa ở backend và có cách hiển thị bản ghi cũ chưa phân loại. API lịch sử hiện chỉ trả lượng đã ghi, nên ngày cũ chỉ hiện số có dữ liệu. |
| 4. Kế hoạch và tiến độ | Lộ trình tuần đã xem được, dời ngày và đổi bài được. Màn đang tập đã có số thứ tự bài, ghi hiệp, nghỉ và báo đau. Màn sẵn sàng mới có nút bắt đầu, còn lịch tuần chủ yếu là danh sách mở rộng. API tóm tắt tuần đã có chuỗi tuần tập. [Lịch web](apps/web/src/modules/workout/components/week-plan.tsx#L76) · [Buổi tập Expo](apps/mobile/src/modules/workout/screens/workout-screen.tsx#L192) · [Tóm tắt tuần](apps/backend/app/application/tracking/weekly_summary.py) | Đặt buổi kế tiếp lên đầu. Cho xem trước các bài và khối lượng hoặc thời lượng ở ngay màn bắt đầu. Khi triển khai thẻ tiến độ từng buổi, lấy trạng thái từ backend và phân biệt đã tập, đang tập, sắp tới, ngày nghỉ bằng chữ. Hiện chuỗi tuần tập khi có dữ liệu. Giữ thao tác báo đau dễ thấy trong buổi. |
| 5. Cá nhân, nước và cài đặt | Cài đặt web đã phân nhóm hồ sơ, hiển thị, tài khoản, nhắc tập và trợ giúp. API đã tính BMI, nhật ký đã ghi nước và cân. `WaterDay` hiện trả tổng ml và các lần ghi, chưa có mục tiêu nước theo hồ sơ hoặc luồng nhắc uống nước. [Cài đặt web](apps/web/src/modules/home/pages/home-page.tsx#L320) · [Chỉ số](apps/backend/app/domain/nutrition/targets.py) · [Hợp đồng nước](apps/backend/app/domain/tracking.py#L24) | Đưa chỉ số, lần cân gần nhất và lối **Cập nhật cân nặng** vào phần Cá nhân của chế độ Tiêu chuẩn. Cho ghi nhanh lượng nước phổ biến bằng API hiện có. Chỉ thêm thanh tiến độ và lịch nhắc uống khi có mục tiêu và cấu hình đã được đặc tả. |
| 6. Sổ tay | Hướng dẫn bài tập mở theo ID từ lộ trình hoặc buổi tập. Backend đã có API tìm thực phẩm, nhưng chưa có điểm tra cứu độc lập gom danh mục bài tập và thực phẩm cho người dùng. [API bài tập](apps/backend/app/presentation/api/routes/exercise_guides.py#L50) · [API tìm thực phẩm](apps/backend/app/presentation/api/routes/meals.py#L137) | Sau các luồng hằng ngày, thêm lối **Tra cứu** theo nhu cầu. Ưu tiên tìm bài theo dụng cụ, nhóm vận động và tìm món từ dữ liệu hiện có. Mở đúng màn chi tiết đã có. Bài viết chỉ dùng nội dung có nguồn và được phép sử dụng. |

### Tiêu chí khi triển khai

- Trong Tiêu chuẩn, mỗi màn ưu tiên một việc chính. Đặt số và trạng thái cần đọc ở đầu, chi tiết và tùy chọn phía sau. Dùng chung nhãn và token Nyxara Fit. Chừa safe area cho điều hướng và nút cố định. Nút chỉ có biểu tượng cần tên truy cập. Chỉ số và trạng thái cần có chữ hoặc giá trị đi kèm. [Token dùng chung](packages/shared/src/theme.ts)
- Dùng phản hồi backend cho ngày theo múi giờ hồ sơ, trạng thái buổi, tổng và mục tiêu. Giữ giá trị chưa có dữ liệu ở trạng thái chưa có. Calo còn lại là mục tiêu trừ calo ăn đã xác nhận. Calo tiêu hao tính theo quy tắc ở docs/product/01 §3.4. [Tổng ngày và lịch sử](apps/backend/app/application/nutrition/meals.py)
- Superset, chia sẻ lộ trình, mục yêu thích, chế độ tối và tự chỉnh macro cần đặc tả riêng nếu được ưu tiên sau. Mạng xã hội nằm ngoài phạm vi sản phẩm. [Giới hạn phạm vi](docs/product/00-tong-quan.md#10-ngoài-phạm-vi-cả-sản-phẩm-không-riêng-p0)
- Khi có thay đổi UI, thử trên PWA ở màn hẹp và trên Expo Go. Đi hết đường bắt đầu/tiếp tục buổi tập, ghi và xác nhận bữa, đổi ngày, thêm nước, xem tiến độ và quay lại. Kiểm tra cả trạng thái đang tải, trống, lỗi, chữ lớn và nội dung sát thanh điều hướng. Đợt rà soát này dựa trên ảnh tĩnh và mã nguồn, chưa kiểm thử tương tác trên app tham khảo hoặc thiết bị Expo.

## Dạy 4 hàm lõi (đọc · trace · giải thích, giống Care từ 02/12)

1. Bài giảng 5 mục đánh số: bài toán · kiến thức cần · lời giải đủ · trace trên anh Nam hoặc bác Hoa · việc phải làm.
2. **Claude viết đủ thân hàm** (bản dài, tường minh, có comment) và **cài sẵn lỗi chạm bản chất** (an toàn, nghiệp vụ, làm tròn),
   không cài lỗi cú pháp.
3. Việc của người dùng mỗi bài: chạy thật và in đường đi dữ liệu → dự đoán kết quả khi đổi một chỗ → tìm lỗi đã cài →
   viết câu trả lời phỏng vấn 3–5 câu. Không giao ô trống cú pháp. Gõ tay chỉ khi người dùng tự xin.
4. Mỗi lượt 1 câu hỏi, loại "vì sao / nếu đổi thì hậu quả gì / đánh đổi gì", không hỏi đố vặt. Nói "đúng X, sai Y vì…";
   trích nguyên đoạn code thay vì số dòng.
5. Bản có lỗi cài **không commit**. Chỉ commit khi lỗi đã sửa và `make test-hand` xanh.

## Commit & push

- Commit chỉ chứa thay đổi sản phẩm. Ghi chép cá nhân và nhật ký học không commit vào đây.
- Message **tiếng Anh**, Conventional Commits (`feat(plan): …`, `fix(meals): …`). Không ghi số task nội bộ, không ghi ai gõ phần nào.
- Trailer: `Co-Authored-By: nnkienn <nnkienn@gmail.com>` rồi `Co-Authored-By: Claude …`.
- Chỉ commit/push khi người dùng bảo.

## Chạy dự án

Lệnh cụ thể sẽ có sau T1 (Makefile). Mac: Docker = OrbStack (`orb start`); Ollama cài khi bắt đầu T6.
