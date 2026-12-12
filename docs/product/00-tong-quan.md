# Nyxara Fit: đặc tả tổng quan

> Trợ lý sức khoẻ có AI: tính nhu cầu ăn uống, lên bài tập và chỉ cách tập, nhắc lịch, rồi tự chỉnh lộ trình
> theo dữ liệu thật của từng người. Giao diện hợp với từng lứa tuổi, kể cả người ít dùng điện thoại.
>
> Phạm vi 3 tuần đầu (P0) xem [01-p0-mvp.md](01-p0-mvp.md). Tài liệu này mô tả toàn bộ sản phẩm, gồm cả những phần làm sau P0.

## 1. Bài toán

Người muốn khoẻ hơn thường vướng ba chỗ:

1. **Không biết tập gì và ăn bao nhiêu.** Lời khuyên trên mạng là cho số đông, không tính đến tuổi, chấn thương hay dụng cụ đang có.
2. **Không biết tập đúng cách.** Tập sai thì đau, đau thì bỏ.
3. **Không duy trì được.** Lộ trình cố định không chỉnh theo thực tế: giảm cân chậm, bận, mệt, đau khớp.

Người lớn tuổi còn vướng thêm chỗ thứ tư: **app quá phức tạp**, chữ nhỏ, nhiều menu, nhiều thuật ngữ.

## 2. Người dùng

Ba nhân vật dùng xuyên suốt trong đặc tả, test và demo. Tất cả là dữ liệu giả.

| Nhân vật | Hồ sơ | Cần gì | Chế độ giao diện |
|---|---|---|---|
| **Anh Nam** | Nam, 28 tuổi, 170cm, 78kg, làm văn phòng, đau gối, tập 3 buổi/tuần ở gym | Giảm 8kg, tập không hại gối | Tiêu chuẩn |
| **Bác Hoa** | Nữ, 59 tuổi, 155cm, 58kg, ít dùng app, huyết áp đã ổn định nhờ thuốc | Khoẻ hơn, chống ngã, đi bộ đều | Đơn giản |
| **Chị Lan** | Nữ, 32 tuổi, con gái bác Hoa | Cài app cho mẹ, xem mẹ có tập đều không | Tiêu chuẩn + quản lý gia đình |

## 3. Hành trình chính (kể theo bác Hoa)

1. **Cài đặt:** chị Lan tạo hồ sơ cho mẹ trên máy mình rồi quét mã QR trên iPhone của mẹ. Từ đó app nằm trên màn hình chính của
   máy bác Hoa và không bao giờ đòi mật khẩu.
2. **Sàng lọc:** app hỏi vài câu có/không về tim mạch, huyết áp, chóng mặt, đau ngực khi gắng sức, bệnh mạn tính và thuốc đang dùng.
   Bác có huyết áp cao nhưng đã kiểm soát bằng thuốc, nên app cho phép tập nhẹ, kèm lời nhắc hỏi bác sĩ trước khi tăng cường độ.
3. **Mục tiêu:** bác chọn "Khoẻ hơn, đi lại vững". Code tính nhu cầu năng lượng và protein mỗi ngày.
4. **Lộ trình:** code lọc ra các bài an toàn cho bác (tại nhà, tải khớp thấp, có bài thăng bằng). AI chọn bài trong danh sách đó và
   giải thích bằng lời dễ hiểu: "Bài đứng một chân giúp bác đi lại vững hơn, đỡ bị ngã".
5. **Hằng ngày:** đến 7 giờ sáng, điện thoại báo: "Sáng nay bác đi bộ 20 phút nhé". Mở app ra chỉ thấy một việc và một nút to
   **Bắt đầu**. Mỗi bài có các bước bằng chữ to, ảnh minh hoạ và video.
6. **Ăn uống:** bác bấm mic trên bàn phím, nói "trưa nay ăn cơm với cá kho với canh rau". AI hiểu câu, code tra bảng món ăn và ghi
   lại. Bác không cần biết calo là gì.
7. **Cuối tuần:** AI viết tóm tắt cho bác ("Tuần này bác đi bộ 5 buổi, nhiều hơn tuần trước 2 buổi") và cho chị Lan.
   Nếu bác báo đau gối, lộ trình tuần sau tự đổi bài.

Anh Nam đi cùng hành trình đó, nhưng màn hình của anh có lộ trình tuần, số calo còn lại và luật tăng tạ.

## 4. Các khối tính năng

| Khối | Nội dung | P0? |
|---|---|---|
| Tài khoản + xác thực | Email + mật khẩu, Google, Apple, QR + mã 6 số cho người lớn tuổi, 2FA, quản lý thiết bị, Face ID / vân tay (chi tiết [01 §11](01-p0-mvp.md#11-xác-thực)) | Có |
| Hồ sơ + sàng lọc | Tuổi, giới, chiều cao, cân nặng, mức vận động, mục tiêu, dụng cụ, nơi tập, chỗ đau, mức thạo điện thoại; câu hỏi sàng lọc sức khoẻ | Có |
| Chỉ số | BMI, BMR, TDEE, calo mục tiêu, macro (code tính) | Có |
| Kho bài tập | Khoảng 60 bài gắn nhãn: kiểu chuyển động, dụng cụ, độ khó, tải lên gối/lưng/vai, nơi tập; các bước bằng tiếng Việt, ảnh, video | Có |
| Lộ trình | Khung buổi theo số buổi/tuần + mức độ; code lọc bài, AI chọn trong danh sách đã lọc rồi giải thích | Có |
| Buổi tập | Danh sách bài hôm nay, đánh dấu từng set, đồng hồ nghỉ, chấm mức mệt cuối buổi | Có |
| Tăng tiến | Tăng, giữ hoặc giảm tải theo lịch sử tập | Có |
| Nhật ký ăn | Chụp, gõ hoặc nói; AI chọn món trong kho món Việt, người dùng xác nhận khẩu phần, code tính calo. Ghi được cả khi mất mạng (§4.1) | Có |
| Cân bằng năng lượng | Nạp vào · tiêu hao · còn lại theo ngày và tuần; tiêu hao gồm mức nền và buổi tập đã ghi (§4.1) | Có |
| Gợi ý món gần bữa | Thẻ tuỳ chọn trước bữa trưa, tối khi bữa đó chưa ghi; bấm vào ra cách làm và nút ghi (§4.1) | Có |
| Cân nặng | Nhập số hoặc chụp số trên cân; chỉnh calo hằng tuần | Có |
| Quét mã vạch bằng camera | Đồ đóng gói, tra Open Food Facts (API đã có) | Sau |
| Nhắc + động lực | Thông báo đúng giờ rảnh, streak không phạt, lời khen do AI viết, tiến bộ nhìn thấy được | Có |
| AI coach | Hỏi đáp về bài tập (RAG trên kho hướng dẫn), đổi bài khi đau, tóm tắt tuần | Có |
| Gia đình | Một người quản lý nhiều hồ sơ, đăng nhập bằng QR, nhận tóm tắt | Có |
| Chế độ Chuyên sâu | Biểu đồ, RPE, macro chi tiết | Sau |
| App iPhone + Android (Expo) | Dùng hằng ngày: buổi tập, camera (món ăn, cân), nhắc tập | Có |
| Mở rộng app | Báo thức thật, Apple Health / Health Connect, widget | Sau |
| AI chạy trên điện thoại | Nhận diện món trong ảnh khi mất mạng (§4.1) | Sau |

### 4.1 Dinh dưỡng: theo dõi, không kê thực đơn

Chốt ngày 10/12/2026.

- **Việc chính là theo dõi.** Người dùng chụp hoặc nhập bữa đã ăn, app tính calo và macro, so nạp vào với tiêu hao theo ngày và
  tuần, chỉnh mục tiêu dần theo `adjust_calories`, cuối tuần có tổng kết để tự đánh giá. App không bảo người dùng phải ăn gì,
  nấu gì.
- **Không kê thực đơn theo ngày.** Thực đơn đúng nghĩa cần chuyên gia dinh dưỡng và huấn luyện viên duyệt. Chỉ làm khi có chuyên
  gia tham gia.
- **Gợi ý món chỉ là tuỳ chọn.** Thẻ nhỏ hiện gần bữa trưa, tối khi bữa đó chưa ghi ("Chưa biết trưa nay ăn gì? Thử tôm luộc…").
  Người dùng ẩn trong ngày hoặc tắt hẳn được. Câu chữ chỉ nêu số liệu, không hứa hẹn kết quả.
- **Kho món Việt là nền chung** cho cả ghi bữa và gợi ý: mỗi món là công thức chuẩn ghép từ nguyên liệu có nguồn (USDA), có khẩu
  phần quen thuộc (tô, đĩa, ổ, cái), tuỳ chọn cách nấu (luộc, chiên, xào) và vài bước nấu ngắn. Calo là ước tính và ghi rõ nguồn.
- **Ba tầng nguồn số liệu:** kho món chuẩn (đã duyệt) → mã vạch (số trên bao bì) → món lạ do LLM phân tích thành nguyên liệu,
  code tra USDA và tính, gắn nhãn "AI ước tính". Kho chuẩn lớn dần theo món người dùng thật sự ăn, nên phần phải gọi LLM nhỏ dần.
- **Hệ thống tự cải thiện, không fine-tune model:** bộ nhớ đệm kết quả phân tích, chỗ người dùng sửa, món đã duyệt đưa vào prompt
  làm ví dụ, món lạ lên kho chuẩn sau khi duyệt. Kiến thức nằm trong database của mình, model đổi được bất cứ lúc nào.
- **Cái cân là đáp án cuối cùng.** Từng bữa có thể lệch (người dùng nhập sai, ảnh phân tích sai); `adjust_calories` chỉnh mục
  tiêu theo xu hướng cân thật nên sai lệch tích tụ được sửa. Bản sửa của một người chỉ áp dụng cho chính họ; muốn vào kho chung
  phải nhiều người xác nhận và có người duyệt.
- **Calo sai nhiều nhất ở khẩu phần**, nên ảnh hay chữ đều qua bước người dùng xác nhận món và cỡ khẩu phần trước khi lưu.
- **Gắn với tập luyện:** tiêu hao trong ngày gồm mức nền và buổi tập đã ghi; hôm có tập thì nhắc phần đạm còn thiếu; tổng kết tuần
  đặt số buổi tập cạnh số ngày ăn trong mục tiêu và xu hướng cân.
- **Mất mạng vẫn ghi được.** Kho món tải về máy; ghi bằng tìm và chọn món, hoặc chụp ảnh để nhận diện khi có mạng. Backend tính
  lại khi đồng bộ (chi tiết [01 §3.4](01-p0-mvp.md#34-dinh-dưỡng-theo-dõi-và-gắn-với-tập)).

## 5. Giao diện theo người dùng

App hỏi tuổi **và** "Bạn dùng điện thoại có thạo không?" để chọn chế độ, vì tuổi thôi chưa đủ. Người dùng hoặc người quản lý gia
đình đổi chế độ được bất cứ lúc nào.

| | **Đơn giản** | **Tiêu chuẩn** |
|---|---|---|
| Màn hình chính | 1 việc hôm nay + 1 nút chính | Lộ trình tuần, calo còn lại, streak |
| Cỡ chữ / nút | Chữ thân ≥ 20pt, nút ≥ 56px, tương phản ≥ 7:1 | Theo mặc định của hệ thống |
| Mỗi màn hình | 1 việc, tối đa 2 nút | Bình thường |
| Điều hướng | Không có menu ẩn, không vuốt, nút "Quay lại" bằng chữ | Thanh tab |
| Từ ngữ | Không dùng thuật ngữ: "Thấy mệt không? 😊 Vừa · 😓 Hơi mệt · 🥵 Rất mệt" | Có thể dùng calo, set, rep |
| Nhập liệu | Ưu tiên nói, bấm chọn; hạn chế gõ | Gõ, nói hoặc chụp |
| Xác nhận | Hỏi lại trước khi xoá hoặc thay đổi | Có hoàn tác |

**Thước đo:** bác Hoa (hoặc một người trên 55 tuổi) tự làm được 3 việc "bắt đầu buổi tập hôm nay", "ghi bữa trưa" và
"xem tuần này tập mấy buổi" mà không cần ai giúp.

## 6. AI trong sản phẩm

### 6.1 Nguyên tắc (bất di bất dịch)

1. **Con số do code tính.** Calo, macro, tải tập và mức chỉnh calo đều là hàm thuần, có test. LLM không bao giờ tự đưa ra con số
   dinh dưỡng hay mức tạ. Ngoại lệ duy nhất: với món không có trong kho, LLM được ước lượng **gram từng nguyên liệu**; calo vẫn do
   code tính từ USDA, phải qua kiểm tra hợp lý, đo độ ổn định, gắn nhãn ước tính và người dùng xác nhận
   ([01 §3.4](01-p0-mvp.md#34-dinh-dưỡng-theo-dõi-và-gắn-với-tập)).
2. **LLM chỉ chọn trong danh sách code đưa cho.** Bài tập do LLM chọn phải là `exercise_id` có trong danh sách ứng viên đã lọc.
   Code kiểm tra lại đầu ra; sai thì lấy ứng viên đầu tiên.
3. **Tín hiệu khẩn cấp do code nhận** (đau ngực, khó thở, ngất, yếu nửa người…). Gặp tín hiệu đó, app ngừng mọi gợi ý tập, khuyên
   gọi 115 và không chuyển câu cho LLM.
4. **Không chẩn đoán, không kê thuốc, không thay bác sĩ.**
5. **Chạy được khi không có LLM.** Thiếu LLM thì app vẫn ra lộ trình (lấy ứng viên đầu tiên, dùng câu giải thích mẫu), chỉ mất phần trò chuyện.

### 6.2 AI ở từng tình huống

| Tình huống | AI làm | Code làm |
|---|---|---|
| Đăng ký | Hỏi chuyện tự nhiên và rút ra các trường hồ sơ | Kiểm tra giá trị hợp lệ, chạy luật sàng lọc |
| Lên lộ trình | Chọn trong top-3 ứng viên mỗi ô, viết lời giải thích | Lọc chống chỉ định, xếp hạng ứng viên |
| Ghi bữa ăn | Tách câu, giọng nói hoặc ảnh thành `{mã món, số lượng, đơn vị, cỡ}`; với ảnh, chọn mã món trong danh sách kho (`enum`) và trả 3 món có khả năng nhất | Tra kho món, quy gram, cộng calo và macro |
| Cân nặng | Đọc số trên ảnh cân | Kiểm tra giá trị hợp lý, chạy `adjust_calories` |
| Hỏi về bài tập | Trả lời dựa trên kho hướng dẫn (RAG), kèm nguồn là bài nào | Tìm đoạn liên quan |
| Báo đau | Hỏi thêm đau ở đâu, đau thế nào | Đổi bài bằng `select_exercises`, gặp cờ đỏ thì khuyên đi khám |
| Cuối tuần | Viết tóm tắt và lời động viên | Tính số liệu tuần |

### 6.3 Model (chạy local)

| Việc | Model đề xuất | Ghi chú |
|---|---|---|
| Chat + tool calling | Qwen3 8B (lên 14B khi có GPU) | Tiếng Việt tốt, tool calling ổn |
| Đọc ảnh | Qwen2.5-VL 7B hoặc Gemma 3 | Ảnh món ăn, ảnh số cân |
| Embedding | bge-m3 | Tìm món ăn và đoạn hướng dẫn |

Ảnh món ăn trên bản chạy thật dùng VLM qua API (ứng viên: Gemini Flash-Lite/Flash, Qwen-VL Flash/Plus bản Singapore), vì Mac tắt
thì mất model ảnh local. Không dùng API chuyên nhận diện đồ ăn (kho món thiên về món Âu Mỹ, trả calo theo bảng riêng) và chưa tự
huấn luyện model. Chọn nhà cung cấp bằng bộ đo E6 ([01 §8](01-p0-mvp.md#8-bộ-đo-eval)).

Model nào dùng thật sẽ chọn bằng bộ đo tiếng Việt (P0 tuần 3), không chọn theo cảm tính. Không dùng model suy luận như DeepSeek-R1
cho agent, vì trả lời chậm và tool calling yếu.

Mọi lệnh gọi đi qua port `LLMClient`, với một adapter **OpenAI-compatible**. Ollama và các API giá rẻ dùng chung adapter này, chỉ
khác `base_url`. Thêm adapter `fake` để chạy test.

## 7. An toàn sức khoẻ

- **Sàng lọc trước khi lên lộ trình.** Bộ câu hỏi có/không về tim mạch, đau ngực, chóng mặt, bệnh mạn tính, thai kỳ, chấn thương
  gần đây. Câu trả lời xếp người dùng vào 3 mức:
  `ok` (lên lộ trình bình thường) · `caution` (chỉ cho bài nhẹ + nhắc hỏi bác sĩ) · `stop` (không lên lộ trình, khuyên đi khám).
  Luật sàng lọc nằm trong code và có test.
- **Ngưỡng dinh dưỡng:** calo mục tiêu không được thấp hơn `max(BMR, 1200 với nữ, 1500 với nam)`. Không cho đặt mục tiêu giảm cân
  khi BMI < 18.5. Tốc độ giảm tối đa 1% cân nặng/tuần.
- **Tuổi:** P0 chỉ phục vụ người từ 18 tuổi trở lên.
- **Trong buổi tập:** bài nào cũng có nút "Bị đau". Đau nhói hoặc đau ngực thì dừng buổi tập và hiện hướng dẫn an toàn.
- **Câu chữ:** mọi lời khuyên có dòng "Thông tin tham khảo, không thay thế tư vấn y tế" ở chỗ hợp lý (không lặp ở mỗi câu).

## 8. Kiến trúc

```
App iPhone + Android (Expo)               Web (Next.js, máy tính + điện thoại)
          └──────────────┬──────────────────────┘
                         │ HTTPS (Cloudflare tunnel)
              Server Ubuntu (docker compose)
     api (FastAPI) · worker + beat (Celery) · Postgres 16 + pgvector · Redis
                         │ HTTPS + token (tunnel riêng)
              Mac M4 ở nhà: Ollama (chat · ảnh · embedding)
                         └─ dự phòng: API OpenAI-compatible giá rẻ khi Mac tắt
```

- **Backend:** Python 3.11, FastAPI, SQLAlchemy 2 async, Alembic, Pydantic v2, Celery + Redis, pytest, ruff. Kiến trúc
  hexagonal giống Nyxara Care.
- **Web:** Next.js (App Router) + TypeScript + Tailwind, chạy được cả trên điện thoại (PWA). Dùng làm bản dự phòng cho người chưa
  cài app.
- **App iPhone + Android:** một codebase Expo (React Native) + Expo Router + TypeScript. Yêu cầu nhẹ và an toàn ở
  [01 §10](01-p0-mvp.md#10-nhẹ-và-an-toàn). Nhắc tập bằng **thông báo cục bộ** đặt lịch ngay trên máy, nên
  không cần server đẩy thông báo trong P0.
- **Dùng chung (`packages/shared`):** client API sinh từ OpenAPI của backend, chữ giao diện tiếng Việt cho 2 chế độ, design token.
  Repo là monorepo pnpm workspace.
- **Phân phối app:** dev bằng Expo Go (miễn phí). Android: file APK cài thẳng, không tốn phí. iPhone: khi có tài khoản Apple
  Developer (99 USD/năm), build bằng EAS rồi cài lên máy người dùng thử bằng internal distribution (đăng ký UDID, không cần Apple
  duyệt). TestFlight, App Store và Google Play để sau P0.
- **Ollama không bao giờ mở ra internet mà không có xác thực.** Tunnel tới Mac phải có service token.

## 9. Dữ liệu và riêng tư

- Dữ liệu sức khoẻ là **dữ liệu cá nhân nhạy cảm** (Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 và NĐ 356/2025/NĐ-CP, hiệu lực 01/01/2026). Người dùng phải đồng ý rõ ràng trước khi app xử lý.
  Dữ liệu lưu ở server của mình, LLM chạy local.
- API dự phòng là bên thứ ba: **chỉ dùng khi người dùng đã đồng ý**, không gửi tên hay thông tin liên lạc, chỉ gửi nội dung
  cần xử lý (chi tiết [01 §12](01-p0-mvp.md#12-chuẩn-bị-lên-store)).
- Ảnh món ăn và ảnh cân **xoá ngay sau khi tính xong**, chỉ giữ kết quả. Server không ghi ảnh xuống đĩa, database hay log; app
  xoá file ảnh trên máy ngay khi có kết quả hoặc người dùng huỷ (chi tiết [01 §3.4](01-p0-mvp.md#34-dinh-dưỡng-theo-dõi-và-gắn-với-tập)).
  Trước khi gửi ra API bên ngoài: xoá EXIF (có toạ độ GPS), thu nhỏ; chỉ dùng gói API trả phí không lấy dữ liệu để huấn luyện.
- Trong git chỉ có dữ liệu giả. Người dùng xoá được tài khoản cùng toàn bộ dữ liệu.

## 10. Ngoài phạm vi (cả sản phẩm, không riêng P0)

Chẩn đoán bệnh, kê thực đơn điều trị bệnh (tiểu đường, thận…), thực đơn theo ngày khi chưa có chuyên gia duyệt, người dưới 18 tuổi, phụ nữ mang thai, mạng xã hội hay bảng xếp hạng
công khai, bán hàng hay thực phẩm chức năng.

## 11. Sau P0

1. Chế độ Chuyên sâu (biểu đồ, RPE, macro chi tiết).
2. Mở rộng app: báo thức thật, Apple Health / Health Connect (bước chân, nhịp tim), widget, thông báo đẩy từ server,
   TestFlight / App Store / Google Play.
3. Thuê GPU, nâng model lên 14B; chuyển sang vLLM khi có nhiều người dùng.
4. AI chạy trên điện thoại: bộ phân loại ảnh nhỏ (MobileNetV3 / EfficientNet-Lite, 5–15MB, qua `react-native-fast-tflite` hoặc
   ExecuTorch, cần dev build) huấn luyện trên đúng danh sách kho món, trả 3 món có khả năng nhất khi mất mạng; có mạng thì VLM kiểm
   lại. Dữ liệu: ảnh tự chụp, và ảnh người dùng tự bấm "Góp ảnh" với đồng ý riêng (mặc định không giữ ảnh nào); bộ ảnh công khai
   phải kiểm giấy phép dùng thương mại. Không chạy VLM
   trên máy (nặng, chậm, nhận món Việt kém).
5. Quét mã vạch bằng camera cho đồ đóng gói.
