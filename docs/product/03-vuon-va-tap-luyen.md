# Vườn nhỏ và trải nghiệm tập luyện (chốt 13/12/2026)

Người dùng phàn nàn: câu chuyện cây ngắn, chưa thành chuyện; phần tập luyện "chưa được". Claude và Codex phân tích độc lập
rồi tranh luận một vòng. Báo cáo gốc và vòng tranh luận: [docs/research/2026-12-13-vuon-nho-va-tap-luyen.md](../research/2026-12-13-vuon-nho-va-tap-luyen.md).
Mục này là đặc tả cho đợt triển khai trước hạn 22/12. Luật AGENTS.md §1–§2 và chế độ Đơn giản vẫn áp dụng nguyên văn.

## 1. Vì sao (nguyên nhân gốc)

| Triệu chứng | Nguyên nhân trong code |
|---|---|
| Chuyện hết sau 21 lần tưới | `domain/habit_tree.py` có 6 mốc, sau "Ra táo" `next_stage=None`, không có gì xảy ra nữa |
| Fit chỉ nói ở đầu và cuối, cây chỉ nhắc việc | `habit-tree-view.ts` chỉ cho Fit nói ở mốc hạt mầm và ra táo; 8 câu thoại là lời nhắc, không có tình tiết |
| Nghỉ đúng lịch vẫn bị "phạt" | `application/tracking/logs.py` chỉ truyền `active` và `stopped` vào `habit_goals()`; ngày nghỉ theo lịch hoặc chủ động nghỉ không xong việc vận động, cây không tưới được và chuyển `crying` |
| Tăng mức tập không bao giờ chạy với người mới | Lộ trình đầu không có `prescription`; web và Expo không gửi `initial_load`; `training_progress()` bỏ qua bài thiếu prescription → tuần sau vẫn "Chưa đặt số hiệp, số lần" |
| Không thấy mình tiến bộ | `load_reason` có trong API nhưng không lên UI; không có "lần trước" tại bài; màn kết thúc không có so sánh, buổi kế tiếp hay thay đổi của vườn |
| Thao tác tập rối | Sau khi đủ hiệp nút chính vẫn là "Tập tiếp bài này"; không có kết thúc sớm; khi tập mất mức tạ (`workoutDose().weight` bị bỏ) |
| Thẻ tuần không phải cây của người dùng | `apps/web/src/app/api/weekly-card/route.tsx` vẽ cố định `treeArt(4, "happy")` |
| Ghi vận động tự do bị kẹt sau bước tạo lộ trình | Lối vào nằm trong màn Tập luyện, bị bọc bởi sàng lọc và lộ trình |

## 2. Luật vườn

1. **Giữ đủ ba việc mới được tưới** (nước, ghi một bữa, vận động). Lời hứa sản phẩm là nối ăn uống với tập luyện
   (02-thi-truong.md). Mỗi việc xong hiện hiệu ứng riêng ngay trong ngày: giọt nước/đất ẩm, ánh nắng/giỏ đồ ăn của Fit, gió/bướm.
2. **Việc vận động xong khi:** buổi `complete`; vận động tự do tổng ≥10 phút; `rest_day`; `skipped` (chủ động nghỉ); `stopped`
   do đau, khẩn cấp hoặc sàng lọc. **Không** xong khi `ended` với 0 hiệp. `no_plan`/`no_exercises` xong nếu đủ vận động tự do.
   Chỉ đổi cách tính nhiệm vụ cây, báo cáo vẫn đếm buổi hoàn tất như cũ.
3. **Bỏ hẳn `crying`**, nước mắt và lời trách. Vắng lâu rồi quay lại thì có lời chào (`returning`).
4. Cây không tụt mốc, tối đa một lần tưới mỗi ngày, không thưởng theo ml vượt mốc, calo, kg giảm, số hiệp dư hay phút vượt lịch.
   Tăng tải và kỷ lục chỉ tạo kỷ niệm, không làm cây lớn nhanh hơn.
5. Phải luôn có lối ghi nước và vận động tự do ngay ở Hôm nay, kể cả khi chưa có lộ trình và ở chế độ Đơn giản.

## 3. Vòng đời và câu chuyện

`watered_days` giữ cộng dồn trọn đời. Backend tính mọi thứ từ lịch sử tưới, P0 chưa cần bảng cây riêng.

| Lần tưới | Chuyện | Người nói |
|---:|---|---|
| 0 | Chiếc túi của Fit: Fit tìm thấy hạt giống, rủ bạn trồng thử | Fit |
| 1 | Một chút màu xanh: hai lá đầu tiên | Cây, rồi Fit |
| 3 | Chiếc chậu hồng: Fit tìm được chậu mới | Fit |
| 5 | Vị khách đầu tiên: bạn bướm ghé | Cây |
| 7 | Cao bằng Fit rồi: Fit đứng cạnh đo | Fit |
| 10 | Khoảng sân sau cửa sổ | Fit |
| 14 | Hoa đầu tiên | Cây |
| 18 | Bí mật dưới tán lá: quả còn xanh | Fit |
| 21 | Quả táo đầu tiên: tự thu hoạch, cây cũ ở lại (thu nhỏ, hậu cảnh), nhận hạt mới | Fit |
| 28 | Cây thứ hai lớn, Fit mở rộng khoảng sân | Fit |
| 35 | Cây thứ hai nở hoa, có chiếc ghế nghỉ | Cây |
| 42 | Thu hoạch lần hai, mở vòng tiếp theo | Fit |

Sau 42 lặp vòng 21 lần tưới (cây thứ ba, thứ tư…), không còn điểm kết thúc. Thu hoạch tự động, không thêm thao tác bắt buộc.
Lời thoại viết sẵn trong copy dùng chung, cây và Fit xưng "mình"; không dùng LLM cho chuyện cây. Mẫu câu tham khảo ở báo cáo gốc
§4.3. Fit nói khi có điều đáng nói, thu nhỏ khi người dùng đang tập, ẩn hết hiệu ứng khi có cảnh báo an toàn.

**Hợp đồng `HabitTree` bổ sung:** `cycle_number`, `cycle_waterings`, `mature_tree_count`, `story_key`, `speaker` (`fit`|`tree`),
`scene`, `returning`; bỏ `crying` khỏi `mood`. `WorkoutGoal.state` mở rộng cho nghỉ và sàng lọc. `WeeklyCard` thêm
`tree_stage_index`, `mature_tree_count`, `story_key` để thẻ tuần vẽ đúng cây của người dùng tại cuối kỳ.

## 4. Trải nghiệm tập luyện

1. **Mức tập ban đầu (Tiêu chuẩn).** Bài chưa có `prescription`: ngay trước hiệp đầu hỏi một bước ngắn: số hiệp dự định,
   khoảng số lần, mức tạ + bước tạ nếu có. Hai nút "Đặt mức tập" · "Chỉ ghi buổi tập". Gửi `initial_load` cùng `record_set`
   đầu tiên (API đã có, test `test_adaptive_coach.py`). Bỏ mặc định 3/8/12 ở frontend. Không sửa `next_load`.
2. **Đơn giản** không bắt đặt mức tập. Đã có mức (người dùng hoặc người quản lý đặt) thì hiện bằng lời; chưa có thì ghi lượt như
   cũ và chấp nhận chưa tăng tải tự động. Mỗi màn ≤2 nút: Trước bài (Bắt đầu · Quay lại), Đang tập (Xong một lượt · Bị đau),
   Nghỉ (Tiếp tục theo hướng dẫn · Bị đau), Chuyển bài (Đồng ý · Quay lại), Kết thúc (Lưu buổi tập · Quay lại).
3. **Trong bài:** hiện mức tạ, "Lần trước" (số lần/kg các hiệp gần nhất của bài), `load_reason` bằng câu dễ hiểu.
4. **Nghỉ giữa hiệp:** backend trả `primary_action` và `remaining_sets`; đủ hiệp thì nút chính là sang bài tiếp hoặc kết thúc.
5. **Kết thúc sớm** ở bất kỳ bài nào (`end_early`), xác nhận rõ, giữ hiệp đã ghi, báo cáo phân biệt mức hoàn thành.
   Web và Expo cùng có bước xác nhận khi còn bài chưa tập (`untrained_count` do backend tính).
6. **Màn tổng kết sau buổi:** số bài và hiệp thực tế, tối đa một điều đáng nhớ (so lần trước hợp lệ, buổi đầu tiên, quay lại
   bài cũ, kết thúc sớm có giữ dữ liệu…), một thay đổi của vườn, tiến độ tuần theo số buổi thực sự được xếp, buổi kế tiếp.
   Dừng vì an toàn: thông báo an toàn đứng trước, không chúc mừng, không mời tập tiếp.
7. **Tuần mới:** liệt kê bài đổi mức (trước → mới, lý do), giữ mức, đổi bài, lấy từ quyết định backend.
8. Nút ở Hôm nay đổi thành "Xem buổi hôm nay"; nút trong màn buổi là "Bắt đầu tập".

**Hợp đồng bổ sung:** `WorkoutExercise.previous_sets`, `load_reason`, `needs_initial_load`; `TodayWorkout.primary_action`,
`remaining_sets`, `untrained_count`, `completion` (tổng kết sau buổi gồm điều đáng nhớ, thay đổi vườn, buổi kế tiếp);
`WorkoutStepInput.action` thêm `end_early`.

**Rủi ro ghi nhận, chưa sửa:** `domain/training/progression.py` (`next_load`, hàm lõi người dùng tự học) chưa đối chiếu kg thực
tế với kg được giao khi quyết định tăng. Không sửa trong đợt này; cần chốt trước khi quảng bá tăng tải cá nhân hóa.

## 5. Chia việc

Đợt A làm trước vì B và C dùng hợp đồng của A. B và C chạy song song từ kết quả A, mỗi file một chủ.

| Đợt | Phạm vi | File được sửa |
|---|---|---|
| A — `garden-api` | Luật vườn, vòng đời, story_key, hợp đồng tập luyện, `end_early`, tổng kết, thẻ tuần, OpenAPI | `apps/backend/app/domain/habit_tree.py`, `domain/training/workout.py`, `application/tracking/{logs,weekly_summary,weekly_card,today_brief}.py`, `application/training/{today_workout,training_plan,exercise_swaps}.py`, `presentation/api/routes/{tracking,workouts}.py`, ports + store tương ứng, test backend liên quan, `packages/shared/src/api/generated.ts` |
| B — `garden-story` | Vườn nhiều cây, 12 mốc truyện, Fit xuyên suốt, hiệu ứng ba việc, bỏ khóc, Hôm nay khi chưa có lộ trình, lối ghi nước + vận động độc lập, thẻ tuần đúng cây; copy mọi nhóm trừ `workout` | `packages/shared/src/habit-tree-{art,view}.ts`, `packages/shared/src/copy/*`, `packages/shared/src/today-{action,brief}.ts`, `apps/web/src/modules/today/**`, `apps/mobile/src/modules/home/**`, `apps/web/src/app/api/weekly-card/route.tsx`, `weekly-share.tsx` (web + mobile), test shared tương ứng |
| C — `workout-experience` | Mục §4: mức ban đầu, lần trước, load_reason, nút theo `primary_action`, kết thúc sớm, tổng kết, tuần mới; cho B dùng lại `FreeActivity` | `apps/web/src/modules/workout/**`, `apps/mobile/src/modules/workout/**`, `apps/web/src/modules/health/components/training-setup.tsx`, `apps/mobile/app/workout.tsx`, `packages/shared/src/{workout-clock,plan-edits}.ts`, test workout mới. và khoá mới chỉ trong nhóm `workout` của `packages/shared/src/copy/*` |

Nếu trễ: cắt trang trí phụ và hiệu ứng trước; giữ cây thứ hai, luật nghỉ, mức tập ban đầu và tổng kết sau buổi.

## 6. Đo

Tỷ lệ xem buổi → bắt đầu, bắt đầu → ghi hiệp đầu, hiệp có đủ dữ liệu tăng tải, quay lại buổi kế tiếp, xem tổng kết → ghé vườn,
quay lại sau ngày nghỉ, còn dùng sau lần tưới 21, vừa ghi bữa vừa vận động trong tuần, ẩn/thu gọn vườn. Không dùng số lần tập
thêm, calo đốt hay mức giảm cân làm chỉ số thành công. Không log nội dung bữa, cân nặng hay trò chuyện.

## 7. Phản biện bốn AI (19/12)

Claude, Codex, Antigravity và Grok rà độc lập phần tập luyện (chức năng, giao diện, gym ↔ nhà, Apple Health/Health Connect)
rồi tranh luận một vòng. Đề, bài gốc và chỗ lệch: [docs/research/2026-12-19-tap-luyen-phan-bien.md](../research/2026-12-19-tap-luyen-phan-bien.md).

**Trước beta 29/12 chỉ sửa lỗi**, không thay 5 việc chat ở [05-chat-ai.md §5](05-chat-ai.md):

1. `add_exercise` giữa buổi (`application/training/today_workout.py`) dùng chung bộ lọc an toàn với thêm bài vào lịch tuần
   (nơi tập, dụng cụ, level, khớp đau, `caution`, `pain_exercise_ids`) và trần 8 bài. Xong khi bài trái bộ lọc hoặc bài thứ 9 → 409.
2. `record_set` lúc đang nghỉ (`domain/training/workout.py`) chỉ cộng thời gian của hiệp vừa tập; sửa/xoá hiệp tính lại
   `elapsed_seconds`. Xong khi 30 s + nghỉ 60 s + 30 s, ghi hiệp 2 không `resume` → khoảng 60 s.
3. Đơn giản đúng ≤2 điều khiển mỗi màn (bỏ công tắc «Kết thúc sớm» khỏi màn tập); mở lại buổi phải xác nhận, web và Expo.
4. Web: «Bị đau» cùng hàng nút chính lúc tập và nghỉ.
5. Web: thanh tiến độ chỉ đánh dấu xong bài có hiệp thật.

**Tháng 1, theo thứ tự:** (1) ghi hiệp nhanh: điền sẵn từ hiệp trước, nút ±, sửa/xoá hiệp; (2) nghỉ đếm ngược theo mốc backend,
rung/âm báo, giữ màn sáng, xem bước + lỗi thường gặp tại chỗ; (3) «Hôm nay tập ở đâu · mấy phút · cần yên tĩnh» chỉ cho buổi hôm nay;
(4) đổi bài theo dụng cụ buổi này, khôi phục mức cũ của bài đã từng tập; (5) ≥12 video ngắn có giấy phép + duyệt kho nháp, thêm bài
kéo không dụng cụ; (6) development build + Apple Health/Health Connect chỉ đọc; (7) ghi buổi vào Health, mặc định tắt, không kcal.

**Hợp đồng «buổi hôm nay»:** input `setting` (`home`|`gym`|`park`), `equipment[]`, `duration_minutes` (15|30|45), `quiet`, kèm
`plan_id`, `day`, `revision`. Backend lọc an toàn, bỏ bài chưa duyệt `low_noise` khi `quiet` (trường mới trong kho, người duyệt),
co bài/hiệp để thời gian gồm nghỉ ≤ `duration_minutes`, khôi phục mức theo `exercise_id`; trả `exercises`, `estimated_minutes`,
`omitted_patterns`, `change_reasons`. FE xem trước và xác nhận. Không đổi hồ sơ, không tăng `health.revision`, không tạo lộ trình
tuần mới, buổi rút gọn không bị coi là tụt tải.

**Tăng tải khi đổi nơi:** giữ theo `exercise_id`. `pattern` chỉ để chọn bài thay. Không quy đổi kg giữa máy và tạ tay.

**Apple Health / Health Connect:**
- iOS `@kingstinct/react-native-healthkit`; Android `react-native-health-connect` 5.x (6.x cần RN ≥ 0.89). Cần `eas.json` +
  development build. Web chỉ hiện số đã đồng bộ.
- Đọc trước: buổi tập + năng lượng hoạt động (không gồm năng lượng nền). Chưa xin nhịp tim, ngủ, GPS.
- Nguồn calo mặc định là số Nyxara, người dùng chọn ưu tiên Health (02-thi-truong.md §9). Không cộng hai nguồn.
- Tiêu hao ngày chỉ để hiện: nguồn Nyxara giữ BMR × 1,2 + MET; nguồn Health có dữ liệu cả ngày dùng BMR + năng lượng hoạt động
  (không nhân 1,2, không cộng MET hay bước). Thiếu dữ liệu hiện «Chưa có dữ liệu».
- Chống trùng: lưu nguồn, id ngoài, giờ bắt đầu/kết thúc; buổi chồng giờ gộp một dòng, kcal một nguồn; bỏ qua bản ghi do Nyxara
  ghi. Vận động tự do cần thêm giờ bắt đầu/kết thúc.
- Ghi: mặc định tắt, chỉ giờ + loại buổi + id ổn định (`HKMetadataKeySyncIdentifier`, `clientRecordId`), không kcal; đồng hồ đã
  ghi cùng khung giờ thì không xuất.
- Đồng ý riêng, tắt được từng loại, rút quyền thì xoá dữ liệu đã nhập; không gửi dữ liệu Health cho LLM, không log.
- Luật ngân sách ăn giữ nguyên: không cộng calo vận động.

**Không làm:** camera đếm động tác/đo kcal, số đồng hồ đè số Nyxara mặc định, ghi kcal MET vào Health khi đồng hồ đang đo, Google
Fit API, Strava, SDK riêng từng hãng, video chưa có giấy phép, chuỗi ngày phạt, bảng xếp hạng kcal.
