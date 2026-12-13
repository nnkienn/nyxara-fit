# Vườn nhỏ và trải nghiệm tập luyện: báo cáo gốc (13/12/2026)

Kết luận đã chốt: [docs/product/03-vuon-va-tap-luyen.md](../product/03-vuon-va-tap-luyen.md).

Cách làm: Claude viết bản riêng, Codex rà độc lập chỉ đọc trên `main` (55cb727), rồi tranh luận một vòng.

**Chỗ lệch và cách chốt**

| Chủ đề | Claude | Codex lúc đầu | Chốt |
|---|---|---|---|
| Luật tưới | Giữ đủ 3 việc, tính ngày nghỉ/dừng an toàn là xong vận động | Một hành động hợp lệ mỗi ngày | Giữ 3 việc (lời hứa nối ăn + tập), sửa đúng nguyên nhân là ngày nghỉ không được tính, bỏ khóc |
| Chương truyện | Gắn với khối tập 4 tuần | Theo số lần tưới cộng dồn | Theo lần tưới cộng dồn (code chưa có khái niệm khối tập) |
| Sau táo | Phải có trong P0 | Vườn nhiều cây để P1 | P0 có thu hoạch, cây thứ hai, truyện đến 42, tính từ lịch sử tưới, chưa cần bảng riêng |
| Mức tập đầu | Hỏi trước hiệp đầu, gửi `initial_load` | Cần chốt nguồn mức tập | Người tập khai báo ở Tiêu chuẩn; Đơn giản không bắt buộc |
| Phát hiện chỉ Codex thấy | — | Vòng tăng tải không chạy, nghỉ bị phạt, thẻ tuần cây cố định, `load_reason` mất, thiếu kết thúc sớm | Đưa hết vào đặc tả |

---

## Bản của Claude


## 1. Vì sao câu chuyện cây ngắn và rỗng

- Cả vòng đời chỉ 6 mốc, hết ở lần tưới thứ 21 (`domain/habit_tree.py` STAGE_DAYS). Sau "Ra táo" không có gì xảy ra tiếp:
  `next_stage=None`, headline "Cây của bạn ra táo rồi nè!" lặp mãi. Người chăm đều ~3–4 tuần là hết truyện.
- Không có "chuyện": không có nhân vật có mong muốn, không có chương, không có điều bất ngờ. Fit chỉ nói ở mốc hạt mầm và
  ra táo; các ngày còn lại cây nói câu nhắc việc ("Khát quá à… thêm 250 ml"). Đó là lời nhắc, không phải chuyện.
- Ba việc ngang nhau và nhị phân: nước, ghi 1 bữa, vận động. Một buổi tập 45 phút theo lịch và đi bộ 10 phút cho cây cùng một
  dấu tích. Cây không phản ánh đã tập gì, tập đều cả tuần hay vừa phá kỷ lục.
- Tưới là thao tác tay sau khi đủ 3 việc; nếu thiếu một việc thì cả ngày coi như không có gì cho cây (không có "tiến bộ
  một phần"), dễ nản.

## 2. Vì sao tập luyện "chưa được"

- Luồng đúng và an toàn (dời ngày, đổi bài, báo đau, dừng 115, tăng tải `next_load`) nhưng cảm giác như sổ ghi: bấm
  "Xong một hiệp" → nghỉ → "Sang bài tiếp" → chọn mức mệt → "Đã lưu buổi tập". Không có khoảnh khắc ăn mừng.
- Tiến bộ không nhìn thấy: `next_load` quyết định tuần sau tăng lần/tạ nhưng người dùng không được kể "tuần trước 10 lần,
  tuần này 12 lần". Kỷ lục cá nhân có nhưng chỉ là một dòng chữ.
- Sau buổi không có "buổi sau sẽ thế nào" và không nối về cây: buổi tập xong chỉ làm ô "Vận động" chuyển sang xong.
- Tuần tập là danh sách ngày, không phải hành trình; không có mục tiêu tuần dễ hiểu ("3/3 buổi").

## 3. Đề xuất

**A. Vườn thay vì một cây, mỗi chương là một mùa ~4 tuần.** Cây ra quả → thu hoạch → cây được trồng xuống vườn (bộ sưu
tập không mất) → nhận hạt mới loài khác cho chương sau. Chương trùng với khối tập 4 tuần nên truyện cây và lộ trình đi
cùng nhịp. Backend: bảng `garden_plants` (loài, ngày bắt đầu/thu hoạch, số lần tưới), loài kế tiếp do backend chọn.

**B. Ba việc = ba thứ cây cần: nước (uống nước), đất/dinh dưỡng (ghi bữa), nắng (vận động).** Mỗi việc xong hiện ngay
trên hình (giọt nước, đất tơi, mặt trời) → có tiến bộ một phần trong ngày. Tưới vẫn đếm khi đủ cả ba để không đổi luật.

**C. Tập luyện để lại dấu riêng trên cây.** Buổi theo lịch hoàn thành = một cành/lá mới; đủ số buổi của tuần = một chùm hoa;
kỷ lục cá nhân hoặc tăng tải = một chú bướm/chim ghé thăm. Trần: tối đa 1 dấu/ngày, chỉ tính buổi trong lịch, dừng vì an
toàn vẫn được tính → không khuyến khích tập quá.

**D. Fit có câu chuyện riêng.** Mỗi mốc mở một trang "nhật ký của Fit" (copy viết sẵn, 2–3 câu, theo loài cây của chương);
mỗi tuần một lá thư ngắn tổng kết bằng số backend tính (số ngày tưới, số buổi, việc làm tốt nhất). Lâu không vào: "mùa
đông", Fit chờ, quay lại có lời chào; không tụt mốc.

**E. Trải nghiệm tập.** Màn kết thúc buổi: ăn mừng + "So với lần trước" (lần/tạ từ log) + "Buổi sau: …" + cây vừa mọc gì.
Tuần tập hiển thị dạng con đường 3 chấm "Buổi 1 · 2 · 3" với chấm sáng khi xong.

## 4. Thứ tự trong 1 tuần

1. Sau mốc cuối: thu hoạch + vườn + hạt mới (A) — sửa đúng chỗ "ngắn quá".
2. Ba thứ cây cần hiện trên hình (B) + dấu tập luyện trên cây (C).
3. Màn kết thúc buổi có so sánh và buổi sau (E).
4. Nhật ký Fit theo mốc (D). Thư tuần và mùa đông để sau.


---

## Báo cáo độc lập của Codex


Mình đã đọc đặc tả, đối chiếu backend, web, Expo, copy dùng chung, báo cáo tuần và nghiên cứu cơ chế của 9 ứng dụng khác.

**Kết luận của mình là Nyxara Fit đang thiếu một câu chuyện xuyên suốt giữa những lần người dùng mở ứng dụng.**

- Cây biết người dùng vừa hoàn thành nhiệm vụ, nhưng không lưu lại ý nghĩa của việc đó.
- Fit có hình ảnh, lời thoại và chatbot, nhưng chưa có ký ức hay sự phát triển của riêng mình.
- Phần tập luyện ghi nhận được hành động, nhưng chưa giúp người dùng nhìn thấy rõ mình đang tiến bộ như thế nào.
- Ba phần này đang tồn tại cạnh nhau, chưa tạo thành một trải nghiệm thống nhất.

Nếu chỉ thêm 10 mốc cây, 100 câu thoại ngẫu nhiên và vài hiệu ứng chúc mừng, mình cho rằng cảm giác trống rỗng sẽ quay lại sau vài tuần.

---

# 1. Vì sao câu chuyện cây hiện tại ngắn và rỗng?

## 1.1. Toàn bộ cuộc đời của cây kết thúc sau 21 lần tưới

Hiện tại có đúng **6 mốc, tương ứng 5 lần thay đổi hình dạng**.

| Số lần tưới cộng dồn | Mốc | Thay đổi hình ảnh | Fit trong vườn |
|---:|---|---|---|
| 0 | Hạt mầm | Mầm nhỏ hai lá | Có |
| 1 | Nảy mầm | Hai lá lớn hơn | Không |
| 3 | Cây con | Thêm lá, thân dài hơn | Không |
| 7 | Cây lớn | Có thân gỗ và tán cây | Không |
| 14 | Nở hoa | Tán cây có hoa hồng | Không |
| 21 | Ra táo | Hoa được thay bằng táo | Có |
| 30 | Ra táo | Giữ nguyên | Có |
| 100 | Ra táo | Giữ nguyên | Có |
| 365 | Ra táo | Giữ nguyên | Có |

Nguồn:

- `apps/backend/app/domain/habit_tree.py:7–14,75–92`
- `packages/shared/src/habit-tree-art.ts:55–64,107–110`
- `packages/shared/src/habit-tree-view.ts:24–40`
- `apps/backend/tests/unit/test_habit_tree.py:20–29`

Sau lần tưới thứ 21, backend tiếp tục tăng `watered_days`, nhưng:

- `stage` luôn là `fruit`.
- `next_stage` và `waterings_to_next` đều là `null`.
- Tiêu đề luôn là **“Cây của bạn ra táo rồi nè!”**
- Không thu hoạch, không có hạt giống mới, không mở thêm vùng đất, không có cây thứ hai.
- Không có sự kiện đặc biệt cho lần tưới thứ 30, 50 hay 100.

Ngay cả test hiện tại cũng xác nhận cây ở lần tưới thứ 30 vẫn giữ trạng thái này.

Cơ chế hiện tại đủ cho một hành trình nhập môn khoảng ba tuần nếu ngày nào cũng tưới. Nó chưa có vòng đời dài hạn cho người dùng ở lại nhiều tháng.

## 1.2. Fit xuất hiện ở đầu và cuối, biến mất trong phần quan trọng nhất

Trong `habit-tree-view.ts:24–34`, điều kiện hiển thị Fit là:

```ts
fitShown: tree.stage === "seed" || fruit
```

Fit chỉ nói khi cây đang ở mốc đầu hoặc cuối, không khóc và chưa ở trạng thái sẵn sàng tưới.

Hai câu thoại riêng của Fit là:

> “Chào bạn, mình là Fit! Hạt mầm này là của bạn, mình cùng chăm cho ra táo nha.”

> “Hii, mình là Fit nè! Mình lớn lên từ thói quen của bạn đó.”

Nguồn: `packages/shared/src/copy/standard.ts:428–438`.

Điều này tạo ra ba vấn đề.

**Thứ nhất, Fit vắng mặt trong gần toàn bộ hành trình.** Người dùng dành 20 lần tưới giữa lúc gieo hạt và lúc ra táo mà không có diễn biến quan hệ với Fit trong vườn.

**Thứ hai, vai trò nhân vật chưa rõ ràng.** Ban đầu Fit là người tặng hạt giống. Cuối cùng Fit lại nói mình lớn lên từ thói quen của người dùng. Trong khi đó, chính cái chậu có mắt, miệng, cảm xúc và tự nói chuyện.

Người dùng khó hiểu Fit là chủ vườn, người bạn đồng hành hay chính là sinh vật được sinh ra từ cây.

**Thứ ba, phần thưởng cuối chưa đủ đặc biệt.** Ở mốc táo, người dùng Tiêu chuẩn có nút “Trò chuyện với Fit”. Nút này mở cùng chatbot vốn đã có trong thanh điều hướng.

- Web: `apps/web/src/modules/today/components/habit-tree.tsx:145–175`
- Expo: `apps/mobile/src/modules/home/components/habit-tree.tsx:223–275`
- Chatbot dùng chung: `apps/web/src/components/layout/shell.tsx:53–66,83–84`, `apps/mobile/src/components/navigation/fit-tab-bar.tsx:73–76,120–123`

Sau 21 lần tưới, người dùng chưa thực sự khám phá điều gì mới về Fit.

## 1.3. Cây có tám mẫu thoại, nhưng chưa có tình tiết

Nhóm `speech` hiện có tám khóa.

| Trạng thái | Nội dung |
|---|---|
| `seed` | Fit giới thiệu |
| `fruit` | Fit giới thiệu lại |
| `ready` | Mời tưới |
| `happy` | Cảm ơn |
| `crying` | Nhắc hôm qua bị khát |
| `water` | Nhắc uống nước |
| `meals` | Nhắc ghi bữa |
| `workout` | Nhắc vận động |

Ngoài ra có câu mẫu khi lên mốc và các dòng trạng thái nhiệm vụ.

Nguồn: `packages/shared/src/copy/standard.ts:393–440`.

Thứ tự chọn câu thoại cũng cố định. Khi có nhiều việc chưa xong, giao diện chọn việc đầu tiên theo thứ tự nước → bữa ăn → vận động.

`packages/shared/src/habit-tree-view.ts:17–31`.

Không có tình tiết phụ thuộc vào:

- Đây là buổi tập đầu tiên.
- Người dùng vừa quay lại sau một tuần nghỉ.
- Người dùng duy trì được lịch tập trong tháng đầu.
- Một bài từng khó nay đã quen.
- Hôm nay đã chủ động nghỉ.
- Cây vừa trải qua tuần đầu tiên được chăm sóc.
- Vườn đã có một kỷ niệm đáng nhớ.

Ngay cả việc lên mốc cũng chỉ thay động từ trong mẫu **“Mình {grow} rồi nè!”**.

Cảm giác hiện tại gần với một danh sách việc cần làm có nhân vật minh họa. Người dùng biết mình cần làm gì để cây lớn, nhưng không có điều gì khiến họ tò mò về ngày mai.

## 1.4. Ba việc đang là ba điều kiện mở cùng một nút

Luồng thực tế:

```text
Ghi đủ 2.000 ml nước ───────────┐
                               │
Xác nhận ít nhất một bữa ───────┼── Đủ cả ba ── Bấm tưới ── +1 ngày
                               │
Tập xong / vận động ≥10 phút ───┘
hoặc dừng vì an toàn
```

Backend tính:

- Nước theo mốc theo dõi 8 ly × 250 ml.
- Bữa ăn chỉ cần ít nhất một bữa đã xác nhận.
- Vận động đạt khi có buổi hoàn tất hoặc tổng vận động tự do trong ngày từ 10 phút.
- Trạng thái dừng an toàn vẫn hoàn thành phần vận động.
- Mỗi hồ sơ chỉ có một lần tưới trong ngày.

Nguồn:

- `apps/backend/app/domain/tracking.py:17–20,97–100`
- `apps/backend/app/domain/habit_tree.py:61–92`
- `apps/backend/app/application/tracking/logs.py:359–388`
- `apps/backend/app/infrastructure/adapters/tracking/store.py:153–168,219–247`
- `apps/backend/app/presentation/api/routes/tracking.py:269–280`

Có những điểm rất đáng giữ. Cây không tụt mốc, bữa ăn được ghi nhận theo hành vi ghi nhật ký, không thưởng ăn ít, không nhân thưởng khi tập nhiều, có xử lý dừng an toàn và chống tưới trùng.

Tuy nhiên, xét về trải nghiệm:

| Việc người dùng làm | Phản hồi lâu dài của cây |
|---|---|
| Ghi một bữa đầu tiên | Chưa có |
| Ghi nước đều cả tuần | Chưa có nếu thiếu việc khác |
| Hoàn thành buổi gym đầu tiên | Chưa có nếu thiếu việc khác |
| Tập đúng lịch ba buổi | Không khác về hình ảnh với ghi vận động tự do |
| Tăng tải đúng lộ trình | Không có |
| Đạt kỷ lục cá nhân | Không có |
| Dừng tập vì đau | Được tính một nhiệm vụ |
| Hoàn thành cả ba nhưng quên bấm tưới | Không tăng ngày tưới |

Mỗi hành động mất đi bản sắc riêng khi được chuyển thành một dấu tích.

## 1.5. Cây đang vô tình gây áp lực vào ngày nghỉ

Đây là điểm mình ưu tiên sửa sớm.

Lịch tập có hỗ trợ chủ động nghỉ, hoàn tác nghỉ, dời buổi và ngày không có lịch.

`apps/backend/app/application/training/training_plan.py:62–80,94–106,268–284`.

Nhưng khi tính cây, backend chỉ truyền vào `point.active` và `view.status == "stopped"`.

`apps/backend/app/application/tracking/logs.py:359–372`.

Do đó:

| Tình huống | Hoàn thành nhiệm vụ vận động của cây? |
|---|---|
| Tập xong buổi có hiệp | Có |
| Đi bộ tự ghi đủ 10 phút | Có |
| Dừng vì đau hoặc khẩn cấp | Có |
| Ngày nghỉ theo lịch, không vận động thêm | Không |
| Chủ động chọn nghỉ, không vận động thêm | Không |
| Kết thúc buổi 0 hiệp | Không |

Nếu người dùng tập đúng lịch ba buổi mỗi tuần và nghỉ hoàn toàn những ngày còn lại, họ chỉ có thể tưới tối đa ba ngày trong tuần, ngay cả khi ghi bữa và nước đều đặn. Để ra táo cần ít nhất bảy tuần theo nhịp này.

Đáng chú ý hơn, cây chuyển sang `crying` nếu đã từng tưới và lần tưới gần nhất cách hôm nay hơn một ngày.

`apps/backend/app/domain/habit_tree.py:75–86`.

Lời thoại là:

> “Hôm qua mình khát khô cả lá… Nay mình làm lại nha?”

Cây còn có hiệu ứng nước mắt và cảnh nền buồn.

`packages/shared/src/habit-tree-art.ts:75–85`, `apps/mobile/src/modules/home/components/habit-tree.tsx:54–56,223–225`.

Đây là một dạng phạt cảm xúc, dù không trừ điểm.

Có một chi tiết nữa: `crying` được ưu tiên trước `can_water` trong lời thoại. Người dùng vừa quay lại và hoàn thành đủ ba việc vẫn có thể thấy cây trách hôm qua, ngay lúc đáng được chào đón nhất.

Ngoài ra, `TodayWorkoutService` gộp cả kết quả sàng lọc `stop` vào trạng thái `stopped`. Vì vậy, cây cũng có thể ghi nhận dừng an toàn trên ngày chưa hề bắt đầu tập.

`apps/backend/app/application/training/today_workout.py:215–220`.

Cần phân biệt rõ nghỉ theo lịch, chủ động nghỉ, dừng trong buổi và chưa được tạo lộ trình. Có thể cùng bảo vệ tiến độ vườn, nhưng không nên kể thành cùng một sự kiện.

## 1.6. Ngay cả thẻ chia sẻ cũng chưa phải cây của người dùng

Đây là phát hiện khá quan trọng.

Trong `apps/web/src/app/api/weekly-card/route.tsx:7`:

```ts
const tree = treeArt(4, "happy");
```

Mọi thẻ chia sẻ web đều dùng **cây nở hoa, đang vui**, bất kể người dùng đang ở hạt mầm hay đã ra táo.

Backend `WeeklyCard` hiện chỉ có ngày bắt đầu, kết thúc, số buổi, chuỗi tuần, số ngày ăn trong mục tiêu và URL.

`apps/backend/app/application/tracking/weekly_card.py:10–37`.

Expo chia sẻ bằng văn bản, chưa có hình cây hoặc chương truyện của tuần đó.

`apps/mobile/src/modules/journal/components/weekly-share.tsx:39–65`.

Cả hai nền tảng đã làm đúng một điểm về riêng tư khi mặc định tắt tên và thông tin ăn trong mục tiêu.

Nhưng một người chăm cây ba tháng vẫn chưa có thứ gì thật sự mang dấu ấn riêng để khoe.

---

# 2. Vì sao trải nghiệm tập luyện vẫn “chưa được”?

Mình đánh giá theo hành trình của một người mới tập, đúng nhóm người dùng mà `docs/product/02-thi-truong.md` đã chốt.

## 2.1. Hôm nay → bắt đầu tập

### Hiện tại

Màn Hôm nay đã có:

- Buổi thứ mấy trong tuần.
- Xem trước tối đa ba bài.
- Trạng thái đang tập, nghỉ, đã hoàn thành.
- Nút bắt đầu hoặc tiếp tục.
- Vườn nhỏ ngay bên cạnh hoặc bên dưới.

Nguồn:

- Web: `apps/web/src/modules/today/components/dashboard.tsx:105–158`
- Expo: `apps/mobile/src/modules/home/components/home-overview.tsx:82–115`
- Chọn hành động: `packages/shared/src/today-action.ts:14–32`

### Vấn đề

Người mới thường có những câu hỏi rất thực tế:

> Hôm nay mình tập phần nào?  
> Có cần chuẩn bị gì không?  
> Buổi này dài khoảng bao lâu?  
> So với lần trước có gì thay đổi?  
> Mình hơi mệt thì làm thế nào?

Màn hình hiện tại chủ yếu trả lời tên bài và vị trí buổi.

Nút “Bắt đầu tập” trên Hôm nay thực tế mở màn tổng quan, sau đó lại có một nút “Bắt đầu tập”. Hai thao tác có cùng tên nhưng ý nghĩa khác nhau.

Đề xuất đổi nút đầu thành **“Xem buổi hôm nay”**, nút trong buổi thành **“Bắt đầu tập”**.

### Một vấn đề lớn hơn về người chưa có lộ trình

Web chưa có lộ trình thì màn Hôm nay chuyển sang bước tạo lộ trình hoặc thông báo dừng. Vườn chỉ xuất hiện khi đã có kế hoạch.

Expo vẫn cho xem tổng quan trước khi có lộ trình.

- Web: `apps/web/src/modules/today/pages/home-page.tsx:58–94`
- Expo: `apps/mobile/src/modules/home/screens/home-screen.tsx:61–84`

Trong khi đó, màn ghi vận động tự do lại nằm bên trong màn Tập luyện được bọc bởi bước kiểm tra sàng lọc và lộ trình.

- Web: `apps/web/src/modules/health/components/training-setup.tsx:22–60`
- Expo: `apps/mobile/app/workout.tsx:4–7`, `apps/mobile/src/modules/home/screens/home-screen.tsx:61–84`
- Form: `apps/web/src/modules/workout/pages/workout-page.tsx:517–520`, `apps/mobile/src/modules/workout/components/workout-overview.tsx:79–83`

Backend đã cho phép ghi vận động độc lập. Tuy nhiên, qua những lối vào giao diện mình tìm thấy, người chỉ muốn ghi một buổi đi bộ vẫn có thể bị đưa vào luồng xin lộ trình trước.

Điểm này lệch với `docs/product/01-p0-mvp.md:68–76` và đặc biệt bất lợi cho người dùng chỉ mở app để ghi bữa và vận động tự do.

**Đây là lỗi phân bố tính năng cần sửa trước khi đầu tư thêm hiệu ứng.**

---

## 2.2. Xem buổi → biết phải tập bao nhiêu

Đây là vấn đề lớn nhất của phần tập luyện hiện tại.

### Lộ trình đầu tiên có thể chưa có mức tập

Khi tạo kế hoạch, backend chọn bài theo khung chuyển động, hồ sơ và điều kiện an toàn. Mức tập được lấy từ kết quả tăng tiến nếu đã có lịch sử phù hợp.

`apps/backend/app/application/training/training_plan.py:174–190,208–224`.

Đoạn quyết định:

```python
load = progress.get(exercise.id)
```

Nếu chưa có lịch sử đủ điều kiện, `prescription` được trả về là `None`.

Cả hai giao diện đều hiển thị:

> “Chưa đặt số hiệp, số lần”

- Web: `apps/web/src/modules/workout/pages/workout-page.tsx:221–225,531–550`
- Expo: `apps/mobile/src/modules/workout/components/workout-overview.tsx:36–43,90–106`
- Copy: `packages/shared/src/copy/standard.ts:723–733`

Với một người đã biết tập, đây có thể là sự linh hoạt.

Với một người mới, đây chính là câu hỏi mà họ tải ứng dụng về để được giải đáp.

### Muốn đặt mức tập phải tự tìm đến chỉnh lịch

Cả hai nền tảng đã có chức năng chỉnh số hiệp, số lần, mức tạ và bước tạ.

- Web: `apps/web/src/modules/workout/components/week-plan.tsx:247–270,293–320`
- Expo: `apps/mobile/src/modules/workout/components/week-plan.tsx:131–138,288–296`

Nhưng form chỉnh sửa đang tự điền mặc định `3`, `8`, `12` ở frontend khi chưa có mức tập.

Đây là giá trị khởi tạo giao diện, chưa phải mức tập cá nhân hóa đã được backend xác nhận. Cần tránh để người mới hiểu đó là khuyến nghị của ứng dụng.

### Vòng tăng tiến có thể không bao giờ bắt đầu

Backend có hỗ trợ gửi `initial_load` khi ghi hiệp.

`apps/backend/app/presentation/api/routes/workouts.py:23–59,111–125`.

Nhưng kiểu `Step` và thao tác ghi hiệp trên cả hai giao diện chỉ sử dụng `action`, `reps`, `weight_kg`.

- Web: `apps/web/src/modules/workout/pages/workout-page.tsx:21–26,349–362`
- Expo: `apps/mobile/src/modules/workout/hooks/use-workout.ts:16–21`
- Expo: `apps/mobile/src/modules/workout/components/workout-session.tsx:67–76`

Trong khi đó, `training_progress()` bỏ qua bài nếu:

- Không có `prescription`.
- Không có dữ liệu số lần của từng hiệp.
- Số hiệp có dữ liệu chi tiết khác số hiệp đã đánh dấu.
- Buổi chưa có đánh giá mức mệt.

`apps/backend/app/application/training/exercise_swaps.py:111–129`.

Hệ quả có thể tái hiện trực tiếp từ luồng code:

```text
Người mới tạo lộ trình
        ↓
Bài chưa có mức tập
        ↓
Tập và bấm Xong một hiệp
        ↓
Lưu buổi thành công
        ↓
Tuần sau không đủ dữ liệu tính tăng tiến
        ↓
Bài tiếp tục chưa có mức tập
```

Kể cả người dùng nhập đầy đủ số lần và kg, nếu không tự đặt mức tập trước đó thì bài vẫn có thể bị bỏ qua.

**Đây là nguyên nhân gốc khiến một tính năng đã có thuật toán nhưng người dùng gần như không cảm nhận được giá trị.**

---

## 2.3. Trong từng bài → người tập phải tự điều phối quá nhiều

### Những gì đã làm tốt

- Có số thứ tự bài và tổng số bài.
- Có số hiệp thực tế.
- Có thể đổi bài.
- Có nút báo đau ngay trong lúc tập và nghỉ.
- Có lưu trạng thái trên backend.
- Có khóa `revision` để xử lý xung đột giữa thiết bị.
- Ứng dụng có phản hồi rung khi thao tác.

Nguồn: `apps/backend/app/application/training/today_workout.py:139–209`, `apps/mobile/src/modules/workout/components/workout-session.tsx:78–85,137–172`.

### Những gì còn thiếu

| Vấn đề | Cảm giác của người dùng |
|---|---|
| Hướng dẫn chi tiết phải mở màn khác ở Tiêu chuẩn | Đang tập phải rời màn tập |
| Chỉ hiện giải thích vì sao chọn bài | Chưa biết động tác cần làm thế nào |
| Không có số liệu lần tập trước ngay tại bài | Không biết mình đang tiến bộ hay lặp lại |
| Ô số lần và kg được gọi là “Ghi kỷ lục” | Người mới dễ bỏ qua vì chưa nghĩ mình cần phá kỷ lục |
| Không có danh sách từng hiệp vừa ghi ngay trên màn | Khó kiểm lại đã nhập gì |
| Chuyển bài chủ yếu do người dùng tự quyết định | Không rõ khi nào nên sang bài |
| Tập theo thời gian và tập theo số lần dùng cùng một kiểu nhập | Không tự nhiên với plank, đi bộ hoặc giữ thăng bằng |

Nguồn:

- `apps/web/src/modules/workout/pages/workout-page.tsx:335–372`
- `apps/mobile/src/modules/workout/components/workout-session.tsx:137–172`
- `packages/shared/src/copy/standard.ts:797–811`

Có một chi tiết đáng sửa ngay. Trong lúc tập, hai giao diện chỉ lấy `.volume` từ `workoutDose`, bỏ phần `weight` dù hàm đã trả cả hai.

- `packages/shared/src/today-action.ts:4–12`
- Web: `workout-page.tsx:346`
- Expo: `workout-session.tsx:144`

Người dùng có thể xem mức tạ ở danh sách trước buổi, nhưng khi vào bài lại thiếu thông tin đó ở nơi cần nhất.

### Vấn đề về loại bài

Kho bài có cả “Chống khuỷu giữ thân” và “Đi bộ thong thả”.

- `data/fixtures/exercises.json:1490–1517`
- `data/fixtures/exercises.json:1891–1917`

Trong khi mô hình ghi chi tiết của `SetLog` chỉ gồm số lần và kg.

`apps/backend/app/domain/training/progression.py:8–12`.

Bài giữ tư thế theo thời gian không nên buộc người dùng diễn giải thành số lần. Đây là hạn chế của mô hình dữ liệu cần xử lý sau P0, trước khi mở rộng mạnh kho bài.

Ngoài ra, mình đếm được **60/60 bài trong fixture hiện tại có `video_verified: false`**. Đây là kết quả từ dữ liệu trong repo, chưa xác minh dữ liệu được duyệt riêng trên server đang chạy.

---

## 2.4. Ghi xong một hiệp → nghỉ

Hiện tại khi bấm xong hiệp, backend lưu thời điểm bắt đầu nghỉ và trả trạng thái `rest`.

`apps/backend/app/domain/training/workout.py:208–229`.

Đồng hồ tính thời gian đã trôi qua từ thời điểm lưu hiệp.

`packages/shared/src/workout-clock.ts:1–6`.

Giao diện có:

- Đồng hồ đếm lên.
- Tên bài hiện tại.
- Số hiệp hoàn tất.
- Tên bài kế tiếp nếu có.
- Tập tiếp bài này.
- Sang bài tiếp.
- Đổi bài.
- Bị đau.

Web: `workout-page.tsx:373–421`.

Expo: `workout-session.tsx:173–213`, `workout-controls.tsx:64–87`.

Giao diện đã có sự đầu tư hình ảnh. Vấn đề nằm ở quyết định người dùng phải đưa ra.

Sau khi đã hoàn thành đủ số hiệp dự kiến, nút chính vẫn là **“Tập tiếp bài này”**.

Không có phân biệt rõ:

- Còn hiệp trong kế hoạch.
- Đã đủ hiệp.
- Không có mức tập.
- Đã đến bài cuối.
- Có thể kết thúc bình thường.

Người dùng phải tự nhớ kế hoạch và cân nhắc.

Đây cũng là chỗ có thể vô tình khuyến khích tập thêm ngoài dự kiến.

Mình đề xuất backend trả sẵn hành động chính phù hợp với trạng thái. Khi đã đủ hiệp thì ưu tiên sang bài tiếp hoặc kết thúc. Mọi gợi ý thời gian nghỉ mang ý nghĩa chuyên môn phải lấy từ quy tắc đã duyệt, không tự đặt một con số chung.

---

## 2.5. Báo đau → đổi bài hoặc dừng

Đây là phần tốt hơn mình dự kiến ban đầu.

Backend đã:

- Kiểm tra vùng đau.
- Loại bài đã báo đau.
- Rà soát những bài còn lại.
- Lọc bài thay có tải phù hợp trên vùng vừa báo.
- Bỏ bài nếu không có phương án phù hợp.
- Giữ lại số hiệp thực tế đã tập trước khi đổi.
- Dừng buổi khi đau kéo dài hoặc có tín hiệu khẩn cấp.

`apps/backend/app/application/training/exercise_swaps.py:20–108`, `today_workout.py:164–192`.

Hai giao diện đều có bước hỏi dấu hiệu khẩn cấp và lối gọi 115.

- Web: `workout-page.tsx:283–325`
- Expo: `workout-session.tsx:89–125`

Vấn đề còn lại là sự đồng bộ giữa các màn.

Khi dừng vì an toàn:

- Cây ghi nhận nhiệm vụ vận động.
- Báo cáo không tính một buổi hoàn tất.
- Lịch tuần chưa có trạng thái riêng cho buổi dừng an toàn. Một ngày như vậy có thể chuyển thành “Chưa tập” khi sang ngày mới.

`apps/backend/app/application/training/training_plan.py:44,70–80,98–106`.

Nên giữ sự khác biệt giữa **buổi hoàn tất** và **buổi dừng an toàn**, đồng thời ghi nhận rằng người dùng đã lựa chọn đúng.

Không nên để hôm nay Fit nói “vẫn tính nha”, đến ngày mai lịch lại khiến người dùng cảm thấy mình bỏ tập.

---

## 2.6. Kết thúc buổi → đánh giá mức mệt

Người dùng chọn:

- Vừa sức.
- Hơi mệt.
- Rất mệt.

Sau đó lưu buổi.

`packages/shared/src/copy/standard.ts:836–841`.

Có một điểm cần cập nhật so với báo cáo thị trường cũ: **lỗi buổi 0 hiệp đã được sửa trong code hiện tại.**

`Workout.phase()` trả `ended` nếu kết thúc mà không có hiệp, và chỉ trả `complete` khi có ít nhất một hiệp.

- `apps/backend/app/domain/training/workout.py:58–76`
- `apps/backend/tests/integration/test_plan_edits.py:242–255`

Không nên tiếp tục đưa lỗi này vào danh sách việc chưa làm.

Tuy nhiên, vẫn còn các vấn đề:

- Một buổi có một hiệp và bỏ hết các bài còn lại vẫn có thể được tính hoàn tất.
- Web có bước xác nhận khi kết thúc với bài chưa tập, nhưng một phần số bài bỏ qua được theo dõi bằng biến phía client.
- Expo Tiêu chuẩn chưa có bước xác nhận tương đương với web.
- Người dùng muốn kết thúc giữa buổi bình thường phải lần lượt chuyển qua các bài còn lại. Hành động `finish` chỉ hợp lệ tại bước `effort`.

Nguồn:

- `apps/backend/app/domain/training/workout.py:15–20,226–234`
- Web: `workout-page.tsx:186–190,245–267,422–445`
- Expo: `workout-session.tsx:55–65,214–226`

Mình đề xuất cho phép **“Kết thúc sớm”** ở bất kỳ bài nào, giữ nguyên dữ liệu đã ghi, xác nhận rõ và phân biệt mức độ hoàn thành trong báo cáo.

Không yêu cầu người dùng tập nốt để nhận thưởng.

---

## 2.7. Sau buổi → khoảnh khắc đáng nhớ nhất đang bị bỏ phí

Màn thành công hiện tại có Fit, tổng số hiệp, tiến độ tuần, vận động tự do và lối xem báo cáo.

- Web: `workout-page.tsx:446–457,517–520`
- Expo: `workout-session.tsx:227–240`
- Expo hiển thị linh vật: `workout-controls.tsx:106–115`

Nhưng chưa trả lời được:

1. Hôm nay mình làm tốt điều gì?
2. So với lần trước có gì khác?
3. Buổi tập này đóng góp gì cho hành trình của mình?
4. Vườn vừa thay đổi như thế nào?
5. Khi nào là buổi tiếp theo?

Backend thực tế đã có khả năng trả `next` sau khi hoàn tất nếu còn buổi phù hợp trong tuần.

`apps/backend/app/application/training/today_workout.py:74–93`.

Hai màn thành công chưa tận dụng thông tin này.

Trong khi đó, phần Dinh dưỡng đã có `HabitTreeStrip` để phản hồi ngay sau khi ghi bữa hoặc nước.

- Web: `apps/web/src/modules/today/components/habit-tree.tsx:193–215`
- Expo: `apps/mobile/src/modules/home/components/habit-tree.tsx:286–315`

Phần tập luyện chưa có cơ chế tương tự.

**Đây là cơ hội có tỷ lệ giá trị trên công sức tốt nhất của tuần tới.**

---

## 2.8. Tuần sau → thuật toán có, trải nghiệm tiến bộ chưa rõ

Backend đã có quy tắc `next_load()` cho bốn quyết định:

| Quyết định | Ý nghĩa |
|---|---|
| `increase` | Tăng mức tập |
| `hold` | Giữ mức hiện tại |
| `decrease` | Giảm mức tập |
| `swap` | Đổi bài khi có báo đau |

`apps/backend/app/domain/training/progression.py:42–82`.

Khi tạo tuần mới, hệ thống lấy tối đa hai buổi đủ dữ liệu gần nhất của từng bài, chỉ áp dụng tăng tiến tự động với sàng lọc `ok`.

- `apps/backend/app/application/training/exercise_swaps.py:111–129`
- `apps/backend/app/application/training/training_plan.py:174–176,216–223`
- `apps/backend/app/infrastructure/adapters/health/store.py:400–411`

Nhưng có bốn khoảng trống.

### A. Người dùng không biết lý do mức tập thay đổi

Backend đã lưu `load_reason` trong `PlanItem`.

`apps/backend/app/domain/health/profile.py:81–87`.

Client OpenAPI cũng đã có trường này.

`packages/shared/src/api/generated.ts:3343`.

Mình không tìm thấy chỗ sử dụng `load_reason` trong giao diện web và Expo hiện tại. Khi chuyển từ kế hoạch sang `WorkoutExercise`, backend cũng chỉ mang theo `explanation` và `prescription`.

`apps/backend/app/application/training/today_workout.py:34–41`.

Như vậy, một phần quan trọng của thuật toán đang bị mất trên đường ra giao diện.

### B. Không thấy lần trước đã tập thế nào

Ứng dụng có kỷ lục cá nhân trong chi tiết bài và báo cáo tuần:

- Web: `apps/web/src/modules/exercises/pages/exercise-page.tsx:66–71`
- Expo: `apps/mobile/src/modules/exercises/screens/exercise-screen.tsx:69–71`
- Báo cáo: `apps/mobile/src/modules/workout/components/week-progress.tsx:85–95`

Nhưng **kỷ lục tốt nhất** và **lần gần nhất** là hai thông tin khác nhau. Người mới cần lần gần nhất để biết hôm nay mình nên bắt đầu từ đâu.

### C. Cần rà lại điều kiện công nhận tăng tải

Theo code hiện tại, điều kiện tăng tải kiểm số hiệp, số lần và mức mệt. Chưa đối chiếu kg thực tế từng hiệp với kg được giao.

`apps/backend/app/domain/training/progression.py:49–56`.

Trong khi API cho phép ghi số lần mà bỏ trống kg.

`apps/backend/app/presentation/api/routes/workouts.py:45–59`.

Về mặt logic, một lần tập có số lần đạt yêu cầu nhưng tạ thực tế thấp hơn hoặc thiếu thông tin vẫn có thể dẫn đến quyết định tăng tải.

Điểm này cũng liên quan trực tiếp đến đặc tả §4.3. Cần chốt lại quy tắc với người phụ trách chuyên môn trước khi thay đổi. Mình không đề xuất tự sửa công thức trong đợt này.

### D. Dữ liệu kỷ lục chưa đủ để kể câu chuyện chính xác

Kỷ lục hiện xét từng hiệp, ưu tiên bài có tạ, dùng tích kg × số lần để so điểm. Bài không tạ so số lần.

`apps/backend/app/domain/training/workout.py:87–114`.

Lần đầu tiên ghi được dữ liệu cũng trở thành kỷ lục. Hàm này còn duyệt các hiệp từ bài trước khi đổi và không tự lọc theo trạng thái hoàn tất.

Điều này hợp lý cho việc lưu thành tích đã ghi, nhưng chưa đủ để luôn tuyên bố người dùng vừa **phá kỷ lục** hoặc **mạnh hơn trước**.

Nên có sự phân biệt:

- Mốc đầu tiên.
- Thành tích tốt nhất đã ghi.
- Kỷ lục mới vượt kỷ lục cũ.
- Mức tập mới được đề xuất cho tuần sau.

---

## 2.9. Báo cáo tuần chưa kể câu chuyện của tuần

Backend hiện chỉ có ba mẫu động viên:

- Duy trì thói quen.
- Có bước khởi đầu.
- Có thể bắt đầu khi sẵn sàng.

LLM chỉ chọn trong các mẫu này.

`apps/backend/app/application/tracking/weekly_summary.py:15–19,46–78`.

Cách này tốt về kiểm soát nội dung và số liệu. Tuy nhiên, câu chuyện rất nghèo vì quyết định chủ yếu dựa trên số buổi hoàn tất.

Ví dụ, người chỉ đi bộ đều cả tuần vẫn có thể nhận lời nhắn:

> “Lịch tuần sẽ giúp bạn chọn buổi phù hợp khi sẵn sàng.”

Chuỗi tuần cũng dựa trên ngày có buổi hướng dẫn hoàn tất, không dựa trên `active_days`.

`apps/backend/app/application/tracking/logs.py:323–357`, `weekly_summary.py:33–43`.

Ngoài ra, tiến độ tuần trên giao diện có nơi dùng `sessions_per_week` trong hồ sơ, trong khi số buổi thực sự được tạo giữa tuần có thể ít hơn.

- Tạo tuần: `training_plan.py:185–188,224–225`
- Backend đã có `week_planned`: `apps/backend/app/application/tracking/today_brief.py:32–46`
- Web: `apps/web/src/modules/journal/use-activity-report.ts:60`
- Expo: `apps/mobile/src/modules/workout/hooks/use-workout.ts:65–75`

Một người đăng ký cuối tuần có thể hoàn thành toàn bộ lịch được giao nhưng vẫn thấy thiếu so với mục tiêu hồ sơ.

Đây là loại chi tiết nhỏ làm giảm niềm tin vào ứng dụng.

---

# 3. Các ứng dụng khác làm gì để giữ người dùng lâu dài?

Mình đối chiếu với tài liệu chính thức và trang giới thiệu tính năng của từng ứng dụng.

Cột cơ chế dưới đây là thông tin có nguồn xác nhận. Cột đánh giá là nhận định sản phẩm của mình, chưa phải kết luận đã được kiểm chứng với người dùng Nyxara Fit.

| Ứng dụng | Cơ chế đã xác minh | Điều đáng học và rủi ro |
|---|---|---|
| **[Finch](https://help.finchcare.com/hc/en-us/articles/37779979512845-Going-on-an-Adventure)** | Hoàn thành việc để nạp năng lượng cho chim đi phiêu lưu. Khi trở về, chim kể chuyện, nhận phản hồi và phát triển tính cách, sở thích. | Rất đáng học cách tạo quan hệ và sự tò mò. Quá nhiều chăm thú, trang phục và hội thoại có thể khiến nhóm thích tập gym thấy trẻ con. |
| **[Forest](https://forestapp.cc/)** | Mỗi phiên tập trung tạo cây, nhiều phiên tạo thành khu rừng. Trong chế độ nghiêm ngặt, bỏ phiên có thể khiến cây héo. | Học cách biến lịch sử thành cảnh quan nhìn thấy được. Bỏ hoàn toàn cơ chế cây chết. |
| **[Plant Nanny](https://fourdesire.helpshift.com/hc/en/8-plant-nanny-1687933580/faq/342-how-can-i-move-a-plant-into-the-greenhouse-tree-hole-1709189343/)** | Ghi nước nuôi cây. Cây đạt cấp trưởng thành có thể chuyển vào nhà kính và tạo hạt giống. | Phù hợp nhất để giải quyết vấn đề sau khi ra táo. Cần tránh khiến người dùng uống thêm chỉ để lấy thưởng. |
| **[Pikmin Bloom](https://niantic.helpshift.com/hc/en/23-pikmin-bloom/faq/2857-pikmin/)** | Đi bộ giúp nuôi mầm. Tăng tình bạn qua nhiều hoạt động, nhận vật trang trí liên quan tới nơi tìm thấy nhân vật. | Học cách gắn kỷ vật với nguồn gốc và hành trình riêng. Không cần sao chép GPS hay đếm bước trong P0. |
| **[Duolingo](https://blog.duolingo.com/how-duolingo-streak-builds-habit/)** | Chuỗi ngày, hiệu ứng ở các mốc, bảo vệ chuỗi. Chính hãng phân tích động lực khi sợ mất thành quả. | Học phản hồi tức thì và sự kiện theo mốc. Tránh tạo nỗi sợ mất chuỗi, đặc biệt với tập luyện và ăn uống. |
| **[Apple Fitness](https://support.apple.com/en-by/guide/iphone/-iph9a08e004e/ios)** | Có thể điều chỉnh mục tiêu và tạm dừng vòng hoạt động đến 90 ngày mà không mất chuỗi thành tích. | Học cách coi nghỉ là trạng thái được hỗ trợ chính thức. Tránh biến việc lấp đầy vòng thành nghĩa vụ mỗi ngày. |
| **[Habitica](https://habitica.com/static/faq)** | Hoàn thành nhiệm vụ để phát triển nhân vật, thu thập vật nuôi, trang bị và tham gia nhiệm vụ. Bỏ nhiệm vụ hằng ngày có thể làm mất máu. | Học hệ thống sưu tầm tùy chọn. Bỏ phạt, mất máu, áp lực đồng đội và nền kinh tế vật phẩm phức tạp. |
| **[Zombies, Run!](https://zrx.app/zombies)** | Đi bộ hoặc chạy trong các nhiệm vụ có cốt truyện âm thanh, thu thập vật tư xây căn cứ. Hãng giới thiệu hơn 500 nhiệm vụ. | Học cách mỗi buổi tập đưa thế giới tiến lên. Không dùng truy đuổi hay ép tăng tốc cho người mới. |
| **[Hevy](https://help.hevyapp.com/hc/en-us/articles/36011896355479-How-to-Use-Previous-Workout-Values-to-Improve-Performance-in-Hevy)** | Đặt thông tin lần tập trước ngay cạnh nơi người dùng ghi lần hiện tại. | Đây là bài học thực dụng nhất cho màn tập. Người dùng thấy tiến bộ mà không phải rời buổi tập để mở báo cáo. |

## 3.1. Điều có bằng chứng về giữ chân

Duolingo công bố việc bổ sung hiệu ứng kéo dài chuỗi làm tăng khả năng người mới vẫn sử dụng ứng dụng sau 7 ngày thêm **1,7%**. Việc cho phép trang bị thêm lượt bảo vệ chuỗi cũng làm tăng lượng người dùng hoạt động hằng ngày theo báo cáo của hãng.

Nguồn: [Phân tích của Duolingo về cơ chế streak](https://blog.duolingo.com/how-duolingo-streak-builds-habit/).

Đây là kết quả do Duolingo công bố trong bối cảnh học ngoại ngữ. Không thể lấy con số đó làm dự báo trực tiếp cho Nyxara Fit.

Mình chưa tìm thấy bằng chứng đủ mạnh để kết luận riêng việc thêm thú nuôi, thêm chương truyện hay thêm nhiều loại cây chắc chắn làm tăng D30 cho ứng dụng tập luyện.

## 3.2. Nhận định của mình về giá trị sử dụng lâu dài

Có bốn cơ chế đáng kết hợp:

| Động lực | Câu hỏi của người dùng | Hình mẫu |
|---|---|---|
| Tò mò | Ngày mai sẽ xảy ra chuyện gì? | Finch, Zombies Run |
| Gắn bó | Fit có còn nhớ mình không? | Finch |
| Sở hữu | Mấy tháng qua mình đã tạo được gì? | Forest, Plant Nanny |
| Năng lực | Mình thực sự tiến bộ ở đâu? | Hevy, Apple Fitness |

Nyxara hiện có một phần cơ chế sở hữu và ghi số liệu. Hai phần tò mò và gắn bó còn rất ít.

Mình sẽ chọn:

**Cây trưởng thành theo Plant Nanny, khu vườn lưu lịch sử theo Forest, Fit có đời sống như Finch, trải nghiệm tập lấy tính thực dụng của Hevy.**

Không cần biến Nyxara thành game nhập vai.

---

# 4. Thiết kế đề xuất cho Nyxara Fit

## 4.1. Cốt truyện chính — “Từ một hạt giống đến khu vườn của tụi mình”

Mình đề xuất giữ tên **Vườn nhỏ**, giữ cây táo, giữ linh vật hiện tại và phát triển câu chuyện xung quanh những tài sản đã có.

### Vai trò nhân vật

**Fit** là người bạn chăm vườn cùng người dùng. Fit tò mò, đôi khi vụng về, thích khám phá và ghi lại những điều nhỏ bé trong ngày.

**Cây** là một sinh vật có cảm xúc riêng, lớn lên cùng thói quen của người dùng. Cây nói ít hơn Fit, thiên về phản hồi trực tiếp những gì vừa xảy ra.

**Người dùng** là người đã giúp một khoảng đất trống trở thành nơi có sức sống.

Fit không cần được cứu. Cây không bị chết khi người dùng bận. Khu vườn luôn là nơi dễ chịu để quay lại.

### Mạch truyện

Fit tìm thấy một hạt táo trong chiếc túi nhỏ. Fit chưa từng trồng được cây nào nên rủ người dùng cùng thử.

Ban đầu chỉ có một chậu cây đặt bên cửa sổ. Khi cây lớn, Fit phát hiện phía sau cửa sổ còn một khoảng sân bỏ trống. Quả táo đầu tiên chứa những hạt giống mới. Từ đó, hai người bắt đầu biến khoảng sân thành khu vườn.

Dần dần xuất hiện những vị khách, những món đồ và những góc nhỏ có câu chuyện riêng.

Lần ra táo đầu tiên trở thành **kết thúc chương mở đầu**.

## 4.2. Vòng đời dài hạn

Các mốc dưới đây là đề xuất thiết kế sản phẩm, tính theo ngày chăm vườn cộng dồn và không yêu cầu liên tiếp.

| Ngày chăm | Chương | Điều xảy ra |
|---:|---|---|
| 0 | Chiếc túi của Fit | Fit tìm thấy hạt giống và tặng người dùng |
| 1 | Một chút màu xanh | Hai chiếc lá đầu tiên xuất hiện |
| 3 | Chiếc chậu vừa vặn | Fit tìm được chiếc chậu hồng |
| 5 | Vị khách đầu tiên | Một chú bướm ghé qua |
| 7 | Cao bằng Fit rồi | Cây có tán, Fit đứng cạnh đo chiều cao |
| 10 | Khoảng sân sau cửa sổ | Fit phát hiện còn một mảnh đất trống |
| 14 | Mùi hoa đầu tiên | Cây nở hoa, có ong ghé thăm |
| 18 | Có gì dưới tán lá | Fit phát hiện quả táo còn xanh |
| 21 | Quả táo đầu tiên | Thu hoạch, mở ra hạt giống và khu vườn |
| 28 | Mảnh đất thứ hai | Có thể chọn một loại cây mới |
| 35 | Chiếc ghế nhỏ | Mở góc nghỉ dưới tán cây |
| 42 | Những người hàng xóm | Một chú chim làm tổ |
| 60 | Khu vườn buổi tối | Mở đèn dây và đom đóm |
| 90 | Mùa thu hoạch | Cây đầu tiên trở thành cây cổ thụ của vườn |
| 120 | Nhà kính của Fit | Lưu lại những cây đã trưởng thành |
| 180 | Những mùa đã qua | Mở album hành trình nửa năm |
| 365 | Một năm bên nhau | Tổng kết năm và một kỷ vật riêng |

Điểm quan trọng là từ ngày 21 trở đi, cuộc hành trình có thể tiếp tục ngay cả khi chưa viết thêm một chương truyện lớn.

Cây đầu tiên vẫn đứng nguyên trong vườn. Hạt mới tạo cây khác. Cây trưởng thành tiếp tục ra hoa, kết quả theo chu kỳ cộng dồn. Người dùng tích lũy một bộ sưu tập có lịch sử.

Không cần viết 365 câu chuyện riêng biệt.

Có thể kết hợp:

- Chương truyện cố định.
- Sự kiện nhỏ theo hành vi thực tế.
- Vòng đời lặp lại của các cây.
- Kỷ vật theo tuần và tháng.
- Những lời chào phù hợp với hoàn cảnh.

### Backend, giao diện và rủi ro

| Thành phần | Đề xuất |
|---|---|
| Backend | Giữ nguyên số ngày đã tưới. Bổ sung chương hiện tại, sự kiện vừa mở, mốc kế tiếp, cây đã trưởng thành và kỷ vật. |
| Web | Khung vườn ngang, mở rộng cảnh quan theo chương, có trang xem lại hành trình. |
| Expo | Cảnh vườn gọn trên Hôm nay, mở chi tiết bằng màn riêng. Tái sử dụng `react-native-svg`, `Animated` và ảnh đã có. |
| Đơn giản | Chỉ hiện cây, Fit, một câu ngắn và hành động cần thiết. Không bắt buộc quản lý nhiều cây. |
| Rủi ro | Quá nhiều vật phẩm làm loãng tính năng chính. Mọi trang trí đều tùy chọn, không giới hạn thời gian nhận. |

---

## 4.3. Viết câu chuyện thật cho 21 ngày đầu

Đây là ví dụ mình sẽ dùng làm hướng biên tập.

### Ngày 0 — Chiếc túi của Fit

**Fit**

> “Chào bạn, mình là Fit! Hôm nay mình tìm được một hạt giống trong túi áo. Mình chưa biết nó sẽ lớn thành cây gì nữa.”

> “Hay là tụi mình trồng thử nha? Mình lo tìm chậu, bạn đặt nó ở đây giúp mình nhé.”

Hình ảnh Fit ngồi cạnh chiếc chậu nhỏ. Có một chiếc túi hạt đặt phía sau.

### Ngày 1 — Một chút màu xanh

**Cây**

> “Ơ… có ai ở ngoài đó không? Mình vừa nhìn thấy ánh sáng nè!”

**Fit**

> “Bạn ơi, nó mọc thật rồi! Hồi sáng mình còn tưởng cái lá bé xíu đó là cọng cỏ.”

### Ngày 3 — Chiếc chậu mới

**Fit**

> “Mình tìm được chiếc chậu hồng này. Hơi rộng một chút, nhưng mình nghĩ bạn nhỏ của tụi mình sẽ cần nó sớm thôi.”

Cây chuyển sang chiếc chậu có gương mặt quen thuộc hiện tại.

### Ngày 5 — Vị khách đầu tiên

**Cây**

> “Có bạn bướm vừa đậu lên lá mình. Nhột ghê!”

Một chú bướm trở thành chi tiết có thể xuất hiện lại trong những ngày sau.

### Ngày 7 — Cao bằng Fit rồi

**Fit**

> “Hôm nay mình đứng kế bên để đo thử. Hình như bạn ấy sắp cao hơn mình rồi đó!”

> “Mình muốn giữ lại khoảnh khắc này. Sau này tụi mình cùng xem lại nha.”

Mở bức ảnh đầu tiên trong album vườn.

### Ngày 10 — Khoảng sân

**Fit**

> “Bạn có để ý phía sau cái chậu không? Hôm nay mình kéo rèm ra mới thấy có cả một khoảng sân nhỏ.”

> “Nếu ở đây có thêm vài cái cây nữa thì vui biết mấy.”

Ở đây người dùng bắt đầu biết sau cây táo còn điều gì khác.

### Ngày 14 — Hoa đầu tiên

**Cây**

> “Mình cứ tưởng mình chỉ biết mọc lá thôi. Hóa ra mình còn biết nở hoa nữa!”

### Ngày 18 — Bí mật dưới tán lá

**Fit**

> “Suỵt… mình vừa tìm thấy một quả bé xíu dưới tán lá. Mình đoán được cây gì rồi, còn bạn thì sao?”

### Ngày 21 — Quả táo đầu tiên

**Fit**

> “Là táo thật nè! Bạn còn nhớ hạt giống bé xíu trong túi mình không?”

> “Trong quả táo này lại có thêm hạt giống. Có vẻ như tụi mình vừa tìm được cách trồng cả một khu vườn rồi.”

Màn hình mở rộng từ chậu cây đến khoảng sân. Cây cũ được giữ nguyên. Người dùng nhận hạt giống đầu tiên.

**Đây là câu chuyện có mở đầu, diễn biến, sự chờ đợi và kết quả.** Không cần lời thoại dài ở mỗi lần mở ứng dụng.

---

## 4.4. Ba việc phải tạo ra ba thay đổi nhìn thấy được

Mình đề xuất thay cơ chế bắt buộc đủ cả ba việc bằng cơ chế **mỗi việc đều có ảnh hưởng riêng, mỗi ngày tăng trưởng tối đa một lần**.

| Hành động | Thay đổi trong vườn | Fit hoặc cây nói gì? |
|---|---|---|
| Ghi nước | Giọt sương, đất ẩm, bình tưới có nước | “Mát quá, chiếc lá nhỏ của mình vừa rung rinh đó.” |
| Xác nhận bữa ăn | Ánh nắng, hoa nhỏ hoặc giỏ đồ ăn của Fit | “Bạn vừa kể mình nghe về bữa ăn rồi. Mình ghi vào sổ nhỏ nha.” |
| Ghi vận động tự do | Gió thổi, bướm bay, lối đi sáng lên | “Có một cơn gió vừa chạy ngang qua vườn mình nè!” |
| Hoàn thành buổi theo lịch | Thêm một chi tiết cho công trình hiện tại trong vườn | “Hôm nay tụi mình đặt được viên gạch đầu tiên cho lối đi rồi.” |
| Chủ động nghỉ | Fit ngồi dưới cây, xuất hiện bóng mát | “Hôm nay tụi mình ngồi đây nghỉ một chút nha.” |
| Dừng vì an toàn | Giữ nguyên tiến độ, không mời tập thêm | “Cảm ơn bạn đã biết dừng lại. Mình giữ chỗ này cho bạn.” |
| Tăng tải hợp lệ | Kỷ niệm về lần thay đổi mức tập | “Mình nhớ lần đầu bạn tập bài này. Hôm nay có một thay đổi nhỏ rồi đó.” |
| Giữ hoặc giảm tải | Một trang nhật ký về việc điều chỉnh | “Mình đã ghi lại mức phù hợp với bạn cho lần tới rồi.” |
| Kỷ lục mới | Một bông hoa đặc biệt trong album | “Mình muốn giữ lại khoảnh khắc hôm nay cùng bạn.” |
| Quay lại sau thời gian nghỉ | Fit mở cửa vườn, đón người dùng | “Bạn về rồi! Mình vẫn giữ chiếc ghế cạnh cây cho bạn nè.” |

### Luật tăng trưởng mình đề xuất

1. Một ngày có ít nhất một hành động chăm sóc hợp lệ thì có thể chăm cây một lần.
2. Hoàn thành thêm các nhóm việc khác làm cảnh vườn phong phú hơn trong ngày, không cộng thêm ngày tăng trưởng.
3. Ngày nghỉ hợp lệ được bảo toàn tiến độ và có phản hồi riêng. Không cần tập bù để tưới.
4. Dừng an toàn vẫn được công nhận, kể cả khi chưa ghi hiệp.
5. Tăng tải và kỷ lục chỉ tạo kỷ niệm. Không tăng tốc độ lớn của cây.
6. Không thưởng theo ml vượt mục tiêu, lượng calo, số kg giảm, số hiệp dư hoặc phút tập vượt kế hoạch.
7. Không có cây khóc vì người dùng vắng mặt.
8. Không có giới hạn thời gian nhận vật phẩm và không bán lượt khôi phục.

Việc chuyển từ đủ ba việc sang một việc hợp lệ là **thay đổi chính sách sản phẩm mình đề xuất**, chưa phải đặc tả đã chốt.

Lý do là người dùng ghi bữa, người tập theo lịch và người chỉ đi bộ đều cần có khả năng phát triển khu vườn của mình.

## 4.5. Fit cần có ký ức

Không cần dùng LLM để tạo ký ức trong P0.

Backend có thể xác định những sự kiện rõ ràng từ dữ liệu đã có:

| Sự kiện | Điều kiện backend | Phản hồi |
|---|---|---|
| Buổi đầu tiên | Lần đầu có buổi hoàn tất | Fit mở trang đầu tiên trong sổ tập |
| Bài quen thuộc | Có lần tập trước đủ dữ liệu | Hiện lần trước bên cạnh mục tiêu hôm nay |
| Tuần đầu tiên | Có tuần đầu ghi nhận hoạt động | Một bức ảnh vườn |
| Quay lại | Có khoảng nghỉ giữa hai lần hoạt động | Lời chào quay lại |
| Chủ động nghỉ | Trạng thái nghỉ theo lịch | Fit nghỉ cùng người dùng |
| Thay đổi mức tập | Có quyết định tăng/giữ/giảm đã duyệt | Fit giải thích bằng câu mẫu |
| Kỷ lục | Có thành tích vượt lần tốt nhất trước đó | Kỷ vật riêng |
| Vừa sang chương | Vượt mốc tăng trưởng | Hội thoại ngắn và cảnh mới |

Fit nên xuất hiện xuyên suốt hành trình, nhưng chỉ nói khi có điều đáng nói.

- Khi xem báo cáo, Fit nhắc một dấu mốc cụ thể.
- Khi người dùng tập, Fit thu nhỏ hoặc biến khỏi vùng thao tác.
- Khi người dùng nghỉ, Fit có thể ngồi đọc sách.
- Khi có cảnh báo an toàn, ẩn toàn bộ hiệu ứng và lời động viên trò chơi.

### Phong cách hình ảnh

- Hồng san hô, đỏ nhẹ làm màu chính.
- Xanh dương cho nước, bầu trời, trạng thái nghỉ.
- Lá xanh ngọc sáng giống linh vật hiện tại.
- Nền trắng hồng, xanh trời nhạt, ánh sáng ấm.
- Không dùng xanh rêu đậm.
- Hạn chế hạt sáng, pháo giấy và chuyển động liên tục.

Người thích sự tối giản có thể chọn thu gọn vườn và giảm lời thoại. Mọi thông tin tiến bộ vẫn xem được khi ẩn yếu tố nhân vật.

---

# 5. Thiết kế lại trải nghiệm tập luyện

## 5.1. Màn Hôm nay

Ví dụ bố cục Tiêu chuẩn, các con số dưới đây chỉ minh họa cách trình bày dữ liệu do backend trả về.

```text
Chào buổi chiều!

┌──────────────────────────────────────┐
│ BUỔI TẬP HÔM NAY                     │
│                                      │
│ Thân trên và giữ thân                │
│ Buổi 2/3 · Tại nhà                   │
│                                      │
│ 01  Chống đẩy vào tường              │
│ 02  Kéo dây đàn hồi                  │
│ 03  Giữ thân                         │
│                                      │
│ Fit: Mình đã chuẩn bị lại bài        │
│ bạn tập tuần trước rồi nè.            │
│                                      │
│        [ Xem buổi hôm nay ]           │
│        [ Hôm nay mình nghỉ ]          │
└──────────────────────────────────────┘

┌──────────────────────────────────────┐
│ VƯỜN NHỎ · CHƯƠNG 2                  │
│                                      │
│       Fit     Cây       Bướm         │
│                                      │
│ “Mình vừa phát hiện một khoảng       │
│ sân phía sau chiếc chậu đó!”          │
│                                      │
│ Nước ✓     Ghi bữa ✓    Vận động ○   │
└──────────────────────────────────────┘

       [ Ghi vận động khác ]
```

Ngày nghỉ sẽ có nội dung khác hẳn.

> **Hôm nay là ngày nghỉ của bạn.**  
> “Mình đã trải ghế dưới tán cây rồi. Hôm nay tụi mình cứ thong thả nha.”

Hiện buổi tiếp theo, lối ghi hoạt động đã thực hiện và tùy chọn dời buổi nếu đủ điều kiện.

Không đặt lời mời tập thêm làm tiêu điểm.

| Yêu cầu | Thực hiện |
|---|---|
| Backend | Tính tên buổi từ nhóm bài, dụng cụ cần thiết, trạng thái nghỉ, buổi kế tiếp, hành động được phép, chương vườn. |
| Web/Expo | Tách ghi vận động tự do khỏi điều kiện phải có lộ trình. Tái sử dụng form hiện tại. |
| Đơn giản | Một việc chính, tối đa hai nút. Ngày nghỉ không mặc định đưa vào màn tập. |
| Rủi ro | Không tạo thêm buổi khi kéo lịch, không gợi ý tập khi `stop`, không suy diễn thời lượng khi chưa đủ dữ liệu. |

## 5.2. Màn xem trước buổi

Mỗi bài cần trả lời bốn câu hỏi.

- Tập gì?
- Tập bao nhiêu?
- Lần trước thế nào?
- Vì sao hôm nay có mức này?

```text
Chống đẩy vào tường

[Ảnh minh họa]

Mức hôm nay
3 hiệp × 8–12 lần

Lần gần nhất
10 · 10 · 9 lần

Mình giữ mức này để bạn tập quen hơn.

[ Xem cách tập ]     [ Chỉnh mức tập ]
```

Nếu chưa có mức tập, hiển thị rõ trạng thái và lối thiết lập ngay tại đây.

```text
Đây là lần đầu bạn tập bài này.

[ Đặt mức tập ban đầu ]
[ Chỉ ghi những gì đã tập ]
```

Với người mới, có thể cung cấp mức khởi đầu theo thư viện bài đã được duyệt. Phần này cần chốt quy tắc chuyên môn trước khi triển khai. Không sử dụng giá trị mặc định của form làm khuyến nghị.

| Yêu cầu | Thực hiện |
|---|---|
| Backend | Mức hiện tại, lần gần nhất, lý do thay đổi, trạng thái đủ dữ liệu, dụng cụ, kiểu đo bài tập. |
| Web/Expo | Hiện thông tin ngay trong danh sách xem trước. Dùng lại luồng sửa mức tập và `initial_load`. |
| Đơn giản | Chỉ hiện hướng dẫn đã duyệt bằng từ ngữ đời thường, không bắt nhập kg hoặc thuật ngữ chuyên môn. |
| Rủi ro | Không tự suy ra mức tạ từ hồ sơ, không tự áp dụng con số khi thiếu dữ liệu. |

## 5.3. Màn đang tập

Mình sẽ đặt ưu tiên vào việc người dùng có thể thao tác bằng một tay, kể cả khi đang mệt.

```text
Bài 2/4                   Kết thúc sớm

Kéo dây đàn hồi

       [Ảnh minh họa động tác]

Giữ thân ổn định.
Kéo chậm và có kiểm soát.

Hôm nay          Lần gần nhất
3 × 10 lần       10 · 10 · 9

Hiệp     Lần trước    Thực tế
  1         10          10 ✓
  2         10         [  ]  ← đang tập
  3          9           —

           [ Xong hiệp 2 ]

[ Đổi bài ]                [ Bị đau ]
```

Những thay đổi quan trọng:

- Đưa hình minh họa và một chỉ dẫn ngắn vào màn tập.
- Hiện kg mục tiêu khi có.
- Đổi “Ghi kỷ lục” thành **“Ghi kết quả hiệp này”**.
- Giữ số liệu hiệp trước làm tham khảo, không tự ghi thành kết quả thực tế.
- Cho xem các hiệp đã ghi.
- Có lối kết thúc sớm.
- Hiện rõ hiệp nào đang thực hiện.

Về sau cần thêm hai kiểu ghi riêng:

- Bài theo thời gian giữ động tác.
- Bài theo thời lượng vận động.

Không ép tất cả bài thành số lần và kg.

| Yêu cầu | Thực hiện |
|---|---|
| Backend | Trả hướng dẫn ngắn, hình ảnh, thông tin hiệp trước, mục tiêu, các hiệp đã lưu, hành động hợp lệ và trạng thái bài. |
| Web/Expo | Web dùng thanh thao tác cố định trên điện thoại. Expo tiếp tục dùng cụm nút dưới màn hình và phản hồi rung hiện có. |
| Đơn giản | Ảnh lớn, hướng dẫn từng bước, “Xong một lượt” và “Bị đau”. Bước tiếp theo có xác nhận. |
| Rủi ro | Không tự đánh dấu hiệp, không tự chép kết quả cũ, không che nút báo đau bằng animation. |

## 5.4. Màn nghỉ giữa hiệp

```text
              Đang nghỉ

                00:42

      Bạn vừa xong hiệp 2/3
          Kéo dây đàn hồi

      Hiệp vừa rồi · 10 lần

   Fit: Mình ngồi nghỉ cùng bạn nha.

          [ Tập hiệp tiếp theo ]

       [ Sang bài ]   [ Bị đau ]
```

Khi đã đủ số hiệp:

```text
          Đã đủ hiệp của bài này

          Tiếp theo · Giữ thân

             [ Sang bài tiếp ]
                  [ Bị đau ]
```

Backend quyết định nút chính theo dữ liệu thực tế.

Đồng hồ hiện tại có thể tiếp tục được sử dụng. Sau này chỉ thêm đếm ngược nếu có thời gian nghỉ được duyệt hoặc do người dùng chủ động đặt. Hết giờ không tự bắt đầu bài mới.

| Yêu cầu | Thực hiện |
|---|---|
| Backend | Trả hiệp vừa ghi, số hiệp còn lại, đã đạt mức dự kiến hay chưa, hành động chính và bài tiếp theo. |
| Web/Expo | Giữ đồng hồ lớn, nền xanh dương, ưu tiên đúng hành động. Dùng phản hồi rung đã có trên Expo khi phù hợp. |
| Đơn giản | Nút chính theo ngữ cảnh và “Bị đau”, tránh phải qua nhiều bước chọn hiệp khi đã có hướng dẫn rõ. |
| Rủi ro | Không thúc tập khi chưa sẵn sàng, không biến nghỉ ngắn thành thành tích. |

## 5.5. Màn kết thúc — nơi kết nối mọi thứ

Đây là màn mình muốn đầu tư nhất trong đợt P0.

```text
              Fit và cây nhỏ

         Mình lưu buổi hôm nay rồi!

       3 bài đã tập · 8 hiệp đã ghi

  ┌──────────────────────────────────┐
  │ Một điều đáng nhớ                │
  │                                  │
  │ Kéo dây đàn hồi                  │
  │ Lần trước     10 · 10 · 9        │
  │ Hôm nay       10 · 10 · 10       │
  └──────────────────────────────────┘

  ┌──────────────────────────────────┐
  │ Vườn nhỏ vừa có thay đổi         │
  │                                  │
  │ “Bạn bướm hôm trước quay lại     │
  │ rồi! Hôm nay còn dẫn bạn theo.”  │
  └──────────────────────────────────┘

  Tuần này                 2/3 buổi
  Buổi tiếp theo           Thứ sáu

           [ Ghé thăm vườn ]
           [ Về Hôm nay ]
```

Trường hợp không có kỷ lục vẫn có điều đáng ghi nhận:

- Buổi đầu tiên.
- Quay lại một bài cũ.
- Hoàn thành một buổi đã dời lịch.
- Ghi đầy đủ dữ liệu.
- Kết thúc sớm và giữ lại những gì đã làm.
- Chủ động điều chỉnh khi thấy mệt.

Không cần tạo thành tích giả.

### Với buổi dừng vì an toàn

Thông báo an toàn và lối gọi hỗ trợ luôn đứng trước. Không có pháo giấy, không mời tập tiếp, không có phần thưởng che cảnh báo.

Sau khi rời màn an toàn, vườn mới phản hồi nhẹ nhàng.

> “Mình đã ghi nhận hôm nay rồi. Bạn không cần tập bù đâu nha.”

| Yêu cầu | Thực hiện |
|---|---|
| Backend | Trả tổng kết buổi, số bài thực tế, số hiệp, kết quả so sánh hợp lệ, sự kiện vườn, buổi kế tiếp và trạng thái an toàn. |
| Web/Expo | Một màn tổng kết ngắn, tối đa một thành tích nổi bật và một diễn biến vườn. Có thể dùng lại dải cây hiện có. |
| Đơn giản | Một câu ghi nhận, tổng số lượt và nút về Hôm nay. |
| Rủi ro | Không thưởng buổi 0 hiệp, không đánh đồng dừng an toàn với hoàn tất toàn bộ, không cổ vũ tập thêm sau buổi. |

## 5.6. Tuần sau — cho người dùng thấy sự tiến bộ

Mình muốn khi mở tuần mới, người dùng nhìn thấy ngay:

```text
Tuần mới của bạn

Fit:
“Mình đã xem lại những buổi tuần trước.
Có vài bài mình chuẩn bị hơi khác một chút.”

Kéo dây đàn hồi
    Mức trước       3 × 8–10
    Mức mới         3 × 10–12
    Lý do           Đã hoàn thành mức trước

Chống đẩy vào tường
    Giữ mức hiện tại

Bài thứ ba
    Đã đổi sang bài phù hợp hơn

[ Xem lịch tuần này ]
```

Mọi con số và lý do lấy từ quyết định backend đã kiểm chứng.

Tăng tải không phải thành tích duy nhất. Giữ mức, điều chỉnh thấp hơn hoặc đổi bài đều là những hướng phát triển bình thường của kế hoạch.

### Báo cáo cuối tuần

Nên có ba phần:

1. **Mình đã làm được gì?** Buổi tập, ngày vận động, số ngày ghi bữa, số ngày chăm cây.
2. **Có gì thay đổi?** Một bài tiến bộ, mức tập được điều chỉnh hoặc hành động quay lại.
3. **Khu vườn tuần này.** Hình cây đúng mốc của tuần, kỷ niệm mới, chương đang diễn ra.

Web có thể dùng lại bộ tạo ảnh hiện có. Expo P0 có thể tiếp tục dùng `Share` với văn bản chứa chương và diễn biến vườn, sau đó mới nâng cấp sang chia sẻ ảnh khi có phương án tương thích Expo Go.

Không mặc định đưa cân nặng, calo, vùng đau, chi tiết sức khỏe hay nội dung bữa ăn lên thẻ.

---

# 6. Backend cần bổ sung gì?

Mình sẽ tận dụng các luồng đang có, tránh tạo thêm một hệ thống game riêng.

## 6.1. Mở rộng hợp đồng hiện tại

| API đang có | Dữ liệu cần bổ sung |
|---|---|
| `GET /habit-tree` | Chương, sự kiện, nhân vật nói, lý do phản hồi, trạng thái nghỉ, tiến độ từng việc, hành động được phép |
| `POST /habit-tree/water` | Sự kiện vừa mở, thay đổi cảnh, kỷ vật được nhận |
| `GET /workouts/today` | Mức tập, lịch sử gần nhất, lý do tải, hướng dẫn ngắn, kiểu bài, hành động chính |
| `POST /workouts/today/actions` | Kết quả hiệp, trạng thái đủ hiệp, số bài bỏ qua, tổng kết khi kết thúc, thay đổi của vườn |
| `GET /profiles/me/today` | Mục tiêu tuần thực tế, trạng thái lịch, hành động chính đã xác định |
| `GET /profiles/{profile_id}/weekly-summary` | Tiến bộ theo bài, ngày chăm vườn, hoạt động tự do, sự kiện nổi bật |
| `GET /profiles/me/weekly-card` | Mốc cây và hình ảnh vườn tại thời điểm kết thúc kỳ báo cáo |

Backend tiếp tục là nơi quyết định toàn bộ ý nghĩa nghiệp vụ.

Ví dụ hợp đồng câu chuyện đề xuất:

```json
{
  "chapter": "first_apple",
  "scene": "garden_window",
  "speaker": "fit",
  "message_key": "first_workout_after_break",
  "next_event": "butterfly_returns",
  "care_today": {
    "earned": true,
    "reason": "planned_workout",
    "can_water": true
  },
  "primary_action": "water_tree"
}
```

Frontend chỉ nhận khóa nội dung, số liệu, trạng thái và hiển thị bằng copy dùng chung. Không tự chọn thông điệp nghiệp vụ theo dữ liệu thô.

## 6.2. Dữ liệu nào cần lưu thật?

P0 có thể sử dụng lịch sử tưới hiện có cho phần lớn mốc cố định.

`apps/backend/app/infrastructure/adapters/tracking/store.py:153–168`.

Các sự kiện có thể suy ra chính xác từ lịch sử thì backend tính trực tiếp.

Chỉ nên lưu thêm khi cần:

- Lựa chọn loại cây của người dùng.
- Sự kiện đã nhận để tránh phát thưởng nhiều lần.
- Kỷ vật có nguồn gốc riêng.
- Trạng thái chương có nhiều nhánh.
- Lựa chọn thu gọn hoặc ẩn vườn.

Phải giữ nguyên toàn bộ `watered_days` của người dùng cũ khi nâng cấp. Không bắt đầu lại từ đầu.

Mọi phần thưởng theo sự kiện phải chống ghi trùng khi gửi lại, đồng bộ nhiều thiết bị hoặc mở lại ứng dụng. Khi rút đồng ý và xóa dữ liệu sức khỏe, dữ liệu vườn gắn với nhật ký cũng cần được xử lý cùng chính sách.

## 6.3. Không cần thêm LLM cho chuyện cây

P0 nên dùng câu thoại biên tập sẵn theo chương và sự kiện.

Cách này bảo đảm:

- Có thể hoạt động khi không có AI.
- Không phát sinh chi phí cho mỗi lần người dùng mở vườn.
- Không đưa số liệu sức khỏe sang model.
- Kiểm soát được giọng xưng “mình”.
- Không vô tình khen ăn ít, giảm cân nhanh hoặc tập quá sức.

LLM sau này có thể chọn giữa các biến thể đã được duyệt, tương tự cơ chế `weekly_message()` hiện có. Chưa cần tạo hội thoại tự do cho cây.

---

# 7. Các ràng buộc bắt buộc khi triển khai

| Rủi ro | Cách xử lý |
|---|---|
| Cảm giác có lỗi khi nghỉ | Bỏ khóc, héo, chết cây và cảnh báo mất chuỗi |
| Tập quá sức để trồng cây nhanh | Tối đa một lần tăng trưởng mỗi ngày, không có thưởng thêm theo khối lượng tập |
| Uống nhiều để nhận thưởng | Không tăng phần thưởng theo lượng nước, không thúc uống vượt mốc |
| Ăn ít để được khen | Chỉ ghi nhận hành vi xác nhận bữa |
| Ám ảnh cân nặng | Không đưa giảm cân vào mốc truyện hoặc phần thưởng |
| Khai gian kết quả | Ghi nhận theo dữ liệu xác nhận, không nhập kết quả dự kiến thay thực tế |
| Trẻ con, rườm rà | Cho thu gọn vườn, lời thoại ngắn, không bắt tương tác với Fit để sử dụng chức năng |
| Màn tập bị phân tâm | Cây và Fit chỉ xuất hiện ở các khoảng chuyển tiếp phù hợp |
| Sự cố an toàn | Luồng an toàn cao nhất, không có animation chúc mừng che mất cảnh báo |
| Riêng tư | Thẻ chia sẻ theo lựa chọn, không đưa nhật ký nhạy cảm vào câu chuyện công khai |
| Dung lượng | SVG, ảnh WebP và animation có sẵn, không thêm native module |
| Đơn giản | Chữ ≥20pt, nút ≥56px, tương phản ≥7:1, một việc và tối đa hai nút mỗi màn, xác nhận trước thay đổi |

Riêng chế độ Đơn giản, cần rà lại **toàn màn hình** khi đếm nút. Hiện `SimpleHome` đã cố gắng thay nút Ghi bữa bằng Tưới cây khi đủ điều kiện, nhưng bên ngoài vẫn có điều hướng cài đặt và các nút thử lại ở một số trạng thái.

- `apps/web/src/modules/today/components/simple-home.tsx:27–45`
- `apps/mobile/src/modules/home/components/home-overview.tsx:47–67`

Không nên bổ sung thêm một nút mở truyện cố định vào màn này.

---

# 8. Ưu tiên triển khai đến 22/12/2026

Với khoảng thời gian còn lại và những đầu việc P0 khác đã chốt trong `AGENTS.md` §8, mình sẽ không cố hoàn thiện toàn bộ trò chơi khu vườn trong đợt này.

Mục tiêu đến ngày 22/12 là người dùng trải nghiệm được một vòng hoàn chỉnh:

**Mở Hôm nay → hiểu buổi tập → tập được → thấy kết quả → vườn thay đổi → có lý do quay lại.**

## P0 — Phải làm trước beta

| Thứ tự | Công việc | Ước tính |
|---:|---|---:|
| 1 | Tách ghi vận động tự do khỏi điều kiện có lộ trình, đồng bộ Hôm nay web và Expo | 0,5–1 ngày |
| 2 | Hoàn thiện luồng đặt mức ban đầu, hiển thị mức tạ, lần trước và lý do thay đổi | 1–1,5 ngày |
| 3 | Sửa hành động chính khi nghỉ, thêm kết thúc sớm, đồng bộ xác nhận hai nền tảng | 0,5–1 ngày |
| 4 | Tổng kết sau buổi có kết quả thực tế, buổi tiếp theo và phản hồi vườn | 1 ngày |
| 5 | Sửa luật chăm cây ngày nghỉ, bỏ khóc, phân biệt dừng an toàn | 0,5–1 ngày |
| 6 | Viết chương mở đầu, Fit xuất hiện xuyên suốt, bổ sung sự kiện ở mốc 21 và sau đó | 1–1,5 ngày |
| 7 | Sửa thẻ tuần dùng đúng cây, dùng mục tiêu tuần thực tế | 0,5 ngày |
| 8 | Kiểm thử tập trung, kiểm tra trên thiết bị và chỉnh copy | 1 ngày |

Tổng ước tính **6–8,5 ngày công**, chưa bao gồm thời gian duyệt nội dung chuyên môn hay sản xuất bộ hình minh họa mới.

Đây là ước tính của mình dựa trên phạm vi code, chưa phải cam kết tiến độ.

### Lịch đề xuất

| Ngày | Kết quả cần có |
|---|---|
| 14/12 | Chốt quy tắc dữ liệu, luồng nghỉ và ghi vận động độc lập |
| 15–16/12 | Người mới hiểu mức tập, ghi được kết quả và lần sau có dữ liệu sử dụng |
| 17/12 | Buổi tập và nghỉ có hành động rõ ràng, kết thúc sớm được |
| 18/12 | Màn tổng kết có kết nối vườn |
| 19–20/12 | Chương truyện đầu, Fit, mốc sau táo và thẻ tuần |
| 21/12 | Kiểm tra web điện thoại, Expo Go, hai chế độ |
| 22/12 | Sửa lỗi chặn beta, hạn chế thêm tính năng |

Nếu nguồn lực phải chia cho kho món, nhận diện ảnh và các đầu việc ra mắt khác, mình sẽ cắt phần trang trí vườn trước. Giữ luồng tập, an toàn, nghỉ, câu chuyện đầu tiên và phản hồi sau buổi.

## P1 — Sau beta, trước chiến dịch tháng 1

- Khu vườn nhiều cây.
- Lựa chọn hạt giống sau khi có táo.
- Album ảnh hành trình.
- Sự kiện 30, 60, 90 ngày.
- Lịch sử từng bài dưới dạng biểu đồ nhỏ.
- Phân biệt bài tập theo thời gian, số lần và thời lượng.
- Video đã duyệt cho các bài phổ biến.
- Tổng kết tiến bộ theo tháng.
- Chia sẻ ảnh vườn từ Expo theo phương án tương thích Expo Go.
- Hoàn thiện ghi hiệp khi mất mạng nếu chưa xử lý được trong P0.

Riêng offline là yêu cầu đã có trong `docs/product/01-p0-mvp.md:544`. Trong luồng ghi hiệp mình đọc, web và Expo đang gửi trực tiếp API rồi báo lỗi nếu thất bại, chưa thấy hàng đợi đồng bộ tương đương phần ghi bữa. Đây là khoảng trống đặc tả cần theo dõi, không nên mặc định coi như đã hoàn thành.

## P2 — Sau khi có dữ liệu giữ chân

- Nhiều vùng vườn.
- Nhà kính.
- Vật trang trí theo mùa.
- Các nhân vật phụ.
- Câu chuyện có lựa chọn.
- Sự kiện Tết, sinh nhật vườn và kỷ niệm một năm.
- Tùy biến tính cách Fit ở mức nhẹ.
- Tổng kết năm.

Không ưu tiên bảng xếp hạng, tiền ảo, vé khôi phục, giao dịch vật phẩm hoặc cơ chế nhiệm vụ giới hạn thời gian.

---

# 9. Đo thế nào để biết trải nghiệm thực sự tốt hơn?

Mình sẽ theo dõi các chỉ số sau ngoài D1, D7 và D30 đã nêu trong tài liệu thị trường.

| Chỉ số | Câu hỏi cần trả lời |
|---|---|
| Tỷ lệ xem buổi → bắt đầu | Màn xem trước có giúp người dùng tự tin bắt đầu? |
| Tỷ lệ bắt đầu → ghi hiệp đầu | Người mới có hiểu phải làm gì? |
| Tỷ lệ ghi hiệp có đủ dữ liệu | Thuật toán tăng tiến có dữ liệu để hoạt động? |
| Tỷ lệ quay lại buổi kế tiếp | Buổi trước có tạo động lực quay lại? |
| Tỷ lệ xem tổng kết → ghé vườn | Cây có liên quan tới tập luyện trong cảm nhận người dùng? |
| Tỷ lệ quay lại sau ngày nghỉ | Vườn có giúp người dùng trở lại mà không thấy có lỗi? |
| Tỷ lệ còn sử dụng sau lần tưới thứ 21 | Chương mới có giải quyết được việc câu chuyện kết thúc quá sớm? |
| Tỷ lệ vừa ghi bữa vừa vận động trong tuần | Nyxara có thực sự kết nối hai nhu cầu? |
| Tỷ lệ ẩn hoặc thu gọn vườn | Cách thể hiện có quá trẻ con hoặc chiếm chỗ? |

Không dùng số lần tập thêm, số calo đốt được hoặc mức giảm cân làm chỉ số thành công của gamification.

Chỉ ghi sự kiện cần thiết theo quy định riêng tư, không ghi nội dung bữa, số cân hoặc nội dung trò chuyện vào log phân tích.

---

# 10. Kết luận và bàn giao

### 1. Đã làm

Đã rà soát độc lập trên nhánh `main`, HEAD `55cb727`, gồm đặc tả sản phẩm, domain, application, route, adapter liên quan, dữ liệu bài tập, hợp đồng OpenAPI, copy và giao diện web/Expo. Đã đối chiếu cơ chế của chín ứng dụng khác.

**Không sửa file, không xóa code, không commit.** Trong quá trình đọc có xuất hiện thay đổi từ bên ngoài ở `apps/backend/tests/integration/test_seed_demo_account.py`. Mình giữ nguyên.

### 2. Cách thử

Năm tình huống nên dùng để đánh giá lại trực tiếp:

1. Tạo tài khoản mới, không tạo lộ trình, thử ghi đi bộ và mở vườn.
2. Tạo lộ trình lần đầu, không chỉnh kế hoạch, tập và ghi kết quả. Kiểm tra dữ liệu tăng tiến ở tuần tiếp theo.
3. Chủ động nghỉ một ngày, ghi nước và bữa đầy đủ, kiểm tra trạng thái cây.
4. Dừng vì an toàn trong buổi tập, đối chiếu Hôm nay, vườn, lịch tuần và báo cáo.
5. Kiểm tra cây ở lần tưới 20, 21 và 30, sau đó tạo thẻ chia sẻ.

Đây là rà soát tĩnh theo yêu cầu chỉ đọc. Mình chưa chạy ứng dụng trên thiết bị, chưa chạy test và chưa thực hiện nghiên cứu trực tiếp với người dùng. Các nhận định về cảm xúc và giữ chân là giả thuyết cần kiểm chứng.

### 3. Lệch đặc tả

Những điểm cần ưu tiên xử lý là khả năng tiếp cận ghi vận động tự do khi chưa có kế hoạch, mức tập ban đầu, dữ liệu tăng tiến, cách ghi nhận nghỉ an toàn, hiển thị tiến độ tuần và khả năng ghi hiệp offline.

Cơ chế chăm cây bằng một hành động hợp lệ, chương truyện dài hạn và kỷ vật là đề xuất mới của mình.

### 4. Câu hỏi treo

Ba quyết định sản phẩm cần chốt trước khi triển khai:

- Mức tập khởi đầu cho người mới lấy từ thư viện đã duyệt hay do người dùng tự thiết lập, và điều kiện đối chiếu tạ thực tế trước khi tăng tải.
- Chuyển từ bắt buộc đủ ba việc sang một ngày chăm sóc hợp lệ, với nghỉ được bảo toàn tiến độ.
- Chọn Fit làm người bạn chăm vườn xuyên suốt, cây có đời sống riêng và quả táo mở đầu cho khu vườn nhiều cây.

**Khuyến nghị cuối cùng của mình:** dành khoảng 60% công sức đợt này cho trải nghiệm tập luyện, 30% cho câu chuyện và kết nối vườn, 10% cho hiệu ứng hình ảnh.

Điều khiến người dùng muốn quay lại sau ba tháng nên là cảm giác **“Mình đã tiến bộ, Fit vẫn nhớ hành trình của mình, và khu vườn này là thành quả của những ngày mình đã dành thời gian cho bản thân.”**

---

## Vòng tranh luận

### Claude gửi

Claude đã đọc báo cáo của bạn và đối chiếu với bản riêng của Claude (file .worktrees/tree-story.claude.md, đọc được). Đồng ý phần lớn,
đặc biệt các phát hiện Claude bỏ sót: vòng tăng tiến không bao giờ chạy vì bài chưa có prescription và client không gửi initial_load;
ngày nghỉ khiến cây khóc và không tưới được; thẻ tuần dùng cây cố định; load_reason không lên UI; "Tập tiếp bài này" vẫn là nút
chính khi đã đủ hiệp; không có kết thúc sớm. Claude bỏ ý gắn chương với khối tập 4 tuần, theo mốc cộng dồn của bạn.

Còn 4 chỗ lệch, hãy phản biện (đồng ý thì nói đồng ý, không thì đưa lý do và bằng chứng trong code/đặc tả):

1. Luật tưới. Bạn: một hành động hợp lệ/ngày là đủ. Claude: giữ "đủ 3 việc" nhưng ngày nghỉ theo lịch, chủ động nghỉ, dừng an toàn,
   sàng lọc stop đều tính là xong việc vận động; mỗi việc xong hiện hiệu ứng riêng ngay trong ngày (bạn cũng đề xuất). Lý do: lời hứa
   sản phẩm là nối ăn + nước + vận động (docs/product/02 §…); một ly nước mà lớn cây thì câu chuyện rẻ đi; nguyên nhân gốc của áp
   lực là ngày nghỉ không được tính, sửa đúng chỗ đó là đủ. Bỏ hẳn trạng thái khóc, thay bằng lời chào quay lại. Bạn thấy sao?
2. Mức tập ban đầu. Đặc tả hiện ghi mốc tập đầu do người tập khai báo (InitialLoadInput trong routes/workouts.py). Claude đề xuất:
   bài chưa có prescription thì ngay trước hiệp đầu hỏi một bước ngắn "Hôm nay bạn định tập mấy hiệp, mỗi hiệp khoảng mấy lần
   (và mức tạ nếu có)?" rồi gửi initial_load cùng record_set đầu tiên; không lấy 3/8/12 mặc định của frontend. Chế độ Đơn giản
   thế nào cho ≤2 nút? Có phương án tốt hơn mà không phải viết lại next_load (một trong 4 hàm lõi, người dùng tự học, Codex không sửa)?
3. Sau táo trong P0. Bạn để vườn nhiều cây ở P1. Người dùng phàn nàn đúng chỗ "ngắn quá", nên Claude cho rằng P0 tối thiểu phải có:
   thu hoạch ở mốc 21 → cây cũ giữ lại trong vườn (hình nhỏ) → nhận hạt mới bắt đầu cây thứ hai, cùng 9 mốc truyện ngày 0–21 của bạn
   và vài mốc sau (28, 35, 42). Chưa cần chọn loài, album, nhà kính. Bạn đồng ý cắt như vậy không?
4. Hãy chia việc P0 đã thống nhất thành tối đa 3 đợt giao Codex (workspace-write) có thể chạy song song không đụng file nhau,
   mỗi đợt ghi rõ file/thư mục được sửa, API/field mới, test cần có. Ước tính thực tế với hạn 22/12.

Trả lời ngắn gọn, đánh số theo 4 mục, kết thúc bằng bảng "Đã thống nhất / Còn lệch".


### Codex trả lời

## 1. Luật tưới — Đồng ý giữ đủ ba việc trong P0

Mình đồng ý với Claude sau khi đối chiếu lại định vị sản phẩm.

- `docs/product/02-thi-truong.md:28` xác định lợi thế cạnh tranh là nối ăn uống với tập luyện.
- Dòng `113` mô tả vòng “Ghi bữa + tập → cây lớn”.
- Dòng `180` lấy tỷ lệ vừa ghi bữa vừa tập trong tuần làm chỉ số chứng minh lợi thế.

Đề xuất một hành động/ngày ban đầu của mình giải quyết được áp lực nhưng làm yếu mối liên kết này. Hiệu ứng riêng cho từng việc là phương án tốt hơn để ghi nhận tiến bộ một phần.

**Chốt luật đề xuất:**

| Trạng thái | Hoàn thành việc vận động |
|---|---|
| `complete` | Có |
| Vận động tự do tổng ≥10 phút | Có |
| `rest_day` | Có |
| `skipped` | Có |
| `stopped` do đau, khẩn cấp hoặc sàng lọc | Có |
| `ended` với 0 hiệp | Không |
| `no_plan`, `no_exercises` | Có nếu đạt vận động tự do |

Chỉ thay đổi cách tính nhiệm vụ cây, giữ nguyên cách đếm buổi hoàn tất trong báo cáo.

Backend hiện đã phân biệt đủ các trạng thái tại `application/training/today_workout.py:215–237`. Chỉ cần truyền đầy đủ trạng thái vào `habit_goals()` thay vì riêng cờ `stopped` như `application/tracking/logs.py:368–371`.

Bỏ hoàn toàn `crying`, nước mắt và lời trách. Thay bằng lời chào quay lại.

**Điều kiện bắt buộc:** phải mở được ghi nước và vận động tự do khi chưa có lộ trình, kể cả Đơn giản. Hiện `apps/web/src/modules/journal/pages/journal-page.tsx:25` chuyển Đơn giản sang màn chỉ ghi bữa, còn `simple-home.tsx:37–40` không truyền `quickWater`. Giữ ba việc mà thiếu lối hoàn thành một việc thì cây vẫn bị kẹt.

## 2. Mức tập ban đầu — Đồng ý, bổ sung hai chi tiết

Claude đề xuất đúng luồng backend đã hỗ trợ.

Có sẵn cả test chứng minh gửi `initial_load` cùng hiệp đầu sẽ tạo được mức tập mới và `load_reason` tuần sau tại `apps/backend/tests/integration/test_adaptive_coach.py:37–71`.

Không cần sửa `next_load`.

### Tiêu chuẩn

Khi bài chưa có `prescription`, mở bước ngắn trước hiệp đầu:

- Số hiệp dự định.
- Khoảng số lần.
- Mức tạ và bước tăng tạ nếu có.

Hai lựa chọn **“Đặt mức tập”** và **“Chỉ ghi buổi tập”**.

Giữ dữ liệu dự định tạm thời, gửi cùng số lần thực tế khi xác nhận hiệp đầu. Không điền sẵn 3/8/12.

Lưu ý API bắt buộc có cả mức tạ **và bước tạ**, đồng thời `initial_load` phải đi kèm `reps` thực tế.

`apps/backend/app/presentation/api/routes/workouts.py:23–59`.

### Đơn giản

Mình đề xuất **không bắt người dùng Đơn giản thiết lập mức tải trong P0**.

| Màn | Hai nút tối đa |
|---|---|
| Trước bài | Bắt đầu · Quay lại |
| Đang tập | Xong một lượt · Bị đau |
| Nghỉ | Tiếp tục theo hướng dẫn · Bị đau |
| Xác nhận chuyển bài | Đồng ý · Quay lại |
| Kết thúc | Lưu buổi tập · Quay lại |

Nếu đã có mức tập do người dùng hoặc người quản lý thiết lập, hiển thị bằng lời đơn giản. Nếu chưa có, cho ghi lượt như hiện tại, không giả định số lần hay kg để kích hoạt tăng tiến.

Giới hạn cần công khai: những bài chỉ đánh dấu lượt sẽ chưa đủ dữ liệu tăng tải tự động. Đây là đánh đổi hợp lý cho Đơn giản. `training_plan.py:174–175` vốn cũng chỉ áp dụng tăng tiến tự động với sàng lọc `ok`.

**Một điểm cần chốt riêng:** `progression.py:49–56` chưa kiểm kg thực tế khi quyết định tăng. Không sửa hàm lõi trong task này, nhưng cần ghi nhận rủi ro trước khi quảng bá tăng tải cá nhân hóa.

## 3. Sau táo — Đồng ý đưa cây thứ hai vào P0

Claude thuyết phục ở điểm này. Người dùng phàn nàn trực tiếp về độ dài, nên bản beta cần cho thấy rõ câu chuyện tiếp diễn sau táo.

| Lần tưới cộng dồn | Diễn biến |
|---:|---|
| 0, 1, 3, 5, 7, 10, 14, 18 | Tám tình tiết mở đầu đã đề xuất |
| 21 | Thu hoạch táo, giữ cây đầu tiên, nhận hạt mới |
| 28 | Cây thứ hai lớn, Fit mở rộng khoảng sân |
| 35 | Cây thứ hai nở hoa, xuất hiện chiếc ghế nghỉ |
| 42 | Thu hoạch lần hai, mở vòng tiếp theo |

**P0 chưa cần bảng `garden_plants`.**

`infrastructure/adapters/tracking/store.py:153–168` đã có lịch sử tưới theo ngày, đủ để backend tính số cây trưởng thành, tuổi cây hiện tại và mốc truyện nếu vòng đời cố định, chưa có lựa chọn loài.

- Thu hoạch tự động khi vượt mốc, không thêm thao tác bắt buộc.
- Giữ `watered_days` cộng dồn trọn đời.
- Cây trưởng thành thu nhỏ ở hậu cảnh, cây mới ở tiền cảnh.
- Sau mốc 42 tiếp tục vòng 21 lần tưới, tránh tạo một điểm kết thúc mới.
- Tái sử dụng SVG hiện tại. Thêm bướm, táo, hạt và ghế. Chưa cần nhà kính hay album.

Cách này còn bảo toàn tiến độ cho tài khoản đã vượt 21 lần tưới.

## 4. Chia thành ba đợt giao Codex song song

Đề xuất ba worktree riêng, cùng xuất phát từ một HEAD, mỗi đợt sở hữu độc quyền các file bên dưới. Không commit, merge hoặc push.

Quy ước đường dẫn:

- `BE` = `apps/backend/app`
- `W` = `apps/web/src/modules`
- `M` = `apps/mobile/src/modules`
- `S` = `packages/shared/src`

### Đợt A — Backend và hợp đồng API

**Worktree:** `.worktrees/garden-api`

**Được sửa:**

- `BE/domain/habit_tree.py`
- `BE/domain/training/workout.py`
- `BE/application/tracking/{logs,weekly_summary,weekly_card,today_brief}.py`
- `BE/application/training/{today_workout,training_plan,exercise_swaps}.py`
- `BE/presentation/api/routes/{tracking,workouts}.py`
- `BE/domain/ports/{health,tracking}.py` và adapter `store.py` tương ứng nếu cần.
- `S/api/generated.ts` thông qua `make openapi`.
- Test backend liên quan trực tiếp.

**Hợp đồng bổ sung đề xuất:**

| Model | Field mới |
|---|---|
| `HabitTree` | `cycle_number`, `cycle_waterings`, `mature_tree_count`, `story_key`, `speaker`, `scene`, `returning` |
| `WorkoutGoal` | Mở rộng `state` cho nghỉ và sàng lọc |
| `WorkoutExercise` | `previous_sets`, `load_reason`, `needs_initial_load` |
| `TodayWorkout` | `primary_action`, `remaining_sets`, `untrained_count`, `completion` |
| `WeeklyCard` | `tree_stage_index`, `mature_tree_count`, `story_key` |
| `WorkoutStepInput` | Thêm hành động `end_early` |

Dùng lại `initial_load` và `next` hiện có. Không sửa `progression.py`.

**Test:** mở rộng `test_habit_tree.py`, `test_tracking.py`, `test_today_workout.py`, `test_plan_edits.py`, `test_adaptive_coach.py`. Bao phủ ngày nghỉ, stop, 0 hiệp, tưới trùng, mốc 20/21/22/42/43, kết thúc sớm, lịch sử hiệp, tuần sau và thẻ tuần đúng kỳ.

**Ước tính:** 2,5–3,5 ngày công.

### Đợt B — Vườn, câu chuyện Fit và Hôm nay

**Worktree:** `.worktrees/garden-story`

**Được sửa:**

- `S/habit-tree-{art,view}.ts`
- `S/copy/{standard,simple,english}.ts` — sở hữu toàn bộ copy, kể cả chữ tập luyện mà C cần.
- `S/today-action.ts`, `S/today-brief.ts`
- `W/today/**`
- `M/home/**`
- `apps/web/src/app/api/weekly-card/route.tsx`
- `W/journal/components/weekly-share.tsx`
- `M/journal/components/weekly-share.tsx`
- `packages/shared/tests/habit-tree-view.test.mjs`, `today-brief.test.cjs`.

**Phạm vi:** 12 mốc truyện, Fit xuyên suốt, cây thứ hai, hiệu ứng riêng ba việc, bỏ khóc, thẻ tuần đúng cây, Hôm nay khi chưa có kế hoạch, lối ghi nước và vận động độc lập.

**Test:** lời thoại và hình đúng mốc, tài khoản cũ vượt 21 ngày, nghỉ không khóc, giảm chuyển động, hiển thị màn hẹp, Đơn giản tối đa hai nút.

**Ước tính:** 3–4 ngày công.

### Đợt C — Trải nghiệm tập luyện web và Expo

**Worktree:** `.worktrees/workout-experience`

**Được sửa:**

- `W/workout/**`
- `M/workout/**`
- `W/health/components/training-setup.tsx`
- `apps/mobile/app/workout.tsx`
- `S/workout-clock.ts`, `S/plan-edits.ts`
- `packages/shared/tests/plan-edits.test.cjs`
- File test mới dành riêng cho workout dưới `apps/web/tests/`, `apps/mobile/tests/` hoặc `packages/shared/tests/`.

**Phạm vi:**

- Hỏi mức ban đầu và gửi `initial_load`.
- Bỏ mặc định 3/8/12.
- Hiện mức tạ, lần tập trước, `load_reason`.
- Nút nghỉ theo `primary_action`.
- Kết thúc sớm, xác nhận và bảo toàn hiệp đã ghi.
- Tổng kết sau buổi, so sánh hợp lệ, buổi kế tiếp và dải vườn.
- Cho B sử dụng lại component `FreeActivity` ở Hôm nay, không sao chép form.

**Test:** payload hiệp đầu, bỏ qua nhập mức, bài có tạ, đủ hiệp, kết thúc sớm, 0 hiệp, báo đau lúc nghỉ, lỗi mạng, xung đột revision và Đơn giản.

**Ước tính:** 3,5–4,5 ngày công.

### Cách phối hợp và hạn 22/12

| Thời gian | Việc |
|---|---|
| 14/12 | Chốt tên field, kiểu dữ liệu, khóa copy và giao diện component dùng chung trước khi ba đợt bắt đầu |
| 14–18/12 | Ba worktree triển khai song song |
| 19/12 | Đối chiếu API sinh thực tế, ghép thay đổi khi được chủ repo chỉ đạo |
| 20–21/12 | Test tích hợp đúng luồng, Safari mobile, Chrome Android, Expo Go hai hệ |
| 22/12 | Sửa lỗi chặn beta, không thêm phạm vi |

Tổng khoảng **9–12 ngày công**, tương đương **6–8 ngày lịch** khi chạy song song và có người rà soát tích hợp.

Ba đợt độc lập về file nhưng B và C phụ thuộc hợp đồng A. Chỉ A sinh OpenAPI, chỉ B sửa copy. Không viết kiểu API tạm ở frontend. Chạy `make test FILE=…`, `make lint FILE=…` và typecheck lọc file thay đổi sau tích hợp.

Nếu trễ, cắt trang trí phụ và hiệu ứng trước. Giữ cây thứ hai, luật nghỉ, luồng mức tập ban đầu và tổng kết sau buổi.

Mình đã đọc bản Claude và kiểm tra lại trên `main` tại `5379045`. Chưa sửa file, tạo worktree, giao agent hay chạy test.

## Đã thống nhất / Còn lệch

| Nội dung | Đã thống nhất | Còn lệch |
|---|---|---|
| Luật tưới | Giữ ba việc, nghỉ và dừng an toàn được tính, bỏ khóc | Cần bảo đảm lối ghi nước và vận động độc lập |
| Mức tập đầu | Người tập khai báo, gửi `initial_load` cùng hiệp đầu, bỏ 3/8/12 | Đơn giản cho phép chỉ ghi lượt, chấp nhận chưa tăng tải tự động |
| Sau táo | P0 có thu hoạch, giữ cây cũ, cây mới và truyện đến 42 | Mình đề xuất tính theo lịch sử tưới, chưa cần bảng cây riêng |
| Tiến bộ tập luyện | Lần trước, lý do tải, nghỉ đúng ngữ cảnh, kết thúc sớm, tổng kết gắn vườn | Cần chốt riêng điều kiện kg thực tế của hàm lõi |
| Phân công | Ba worktree, một chủ mỗi file, tích hợp trước beta | Không còn bất đồng lớn về phạm vi P0 |
