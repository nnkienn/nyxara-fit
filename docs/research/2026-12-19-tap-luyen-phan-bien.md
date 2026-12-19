# Phản biện Tập luyện: bốn AI (19/12/2026)

Kết luận đã chốt: [docs/product/03-vuon-va-tap-luyen.md §7](../product/03-vuon-va-tap-luyen.md#7-phản-biện-bốn-ai-1912). File này giữ đề bài, bài gốc và vòng 2 của từng AI.

Câu hỏi của chủ sản phẩm: phần tập luyện phải dễ dùng, cuốn hút, tập được cả phòng gym lẫn tại nhà tùy người dùng, liên kết được calo của Apple Health hoặc Google (Health Connect). Cần cải tiến gì, cả chức năng lẫn giao diện?

**Cách làm.** Claude (Opus 5.5), Codex (gpt-6.3-astra, high), Antigravity (Gemini) và Grok (app desktop) nhận cùng một đề, đọc code trên `main` ở chế độ chỉ đọc, có tra web. Vòng 2: cả bốn đọc bài của nhau và chốt sáu điểm còn lệch (Grok nhận bản đề rút gọn kèm tóm tắt vòng 2 của Codex, Antigravity). Claude tự kiểm lại mọi lỗi P0 trong code. Codex và Antigravity không sửa file (đối chiếu `git status` trước và sau). Bản trực quan: https://claude.ai/artifact/XVHa3zu48pbPSWRhmJxpTk Đề gửi đi ghi beta 22/12; repo đã dời sang 29/12 và cả bốn đã tính theo 29/12 ở vòng 2.

## Kết luận đã chốt

Nền an toàn đang tốt và hiếm (sàng lọc, «Bị đau», 115, lọc tải khớp, tăng tải có lý do và đã đối chiếu kg thực tế, kết thúc sớm, vườn không phạt, không cộng calo vận động vào ngân sách ăn). Thua thị trường ở ba chỗ: buổi hôm nay khoá theo hồ sơ (đổi nơi tập = sửa hồ sơ = lộ trình tuần mới), màn đang tập giống biểu mẫu (nghỉ đếm lên, không giữ màn, không video duyệt), và chưa có Apple Health/Health Connect. Kèm bốn lỗi thật phải sửa trước beta.

### Trước beta 29/12: chỉ sửa lỗi (không thay 5 việc chat ở 05-chat-ai.md §5)

| # | Việc | Ai tìm ra | Xong khi |
|---|---|---|---|
| 1 | `add_exercise` giữa buổi dùng chung bộ lọc an toàn với thêm bài vào lịch tuần (nơi tập, dụng cụ, level, khớp đau, `caution`, `pain_exercise_ids`) + trần 8 bài | Codex, Antigravity | Hồ sơ `caution`/đau gối thêm bài trái bộ lọc → 409; bài thứ 9 → 409 |
| 2 | `record_set` lúc đang nghỉ không cộng lại thời gian hiệp trước + nghỉ; sửa/xoá hiệp tính lại `elapsed_seconds` | Codex | 30 s tập + 60 s nghỉ + 30 s tập, ghi hiệp 2 không `resume` → khoảng 60 s, không ~120–150 s |
| 3 | Đơn giản ≤2 điều khiển mỗi màn (bỏ Switch/checkbox «Kết thúc sớm» khỏi màn tập); mở lại buổi phải xác nhận | Codex, Antigravity, Grok | Đếm điều khiển màn tập/nghỉ Đơn giản = 2; bấm mở lại chưa gọi `/workouts/today/reopen` trước khi xác nhận, cả web và Expo |
| 4 | Web: «Bị đau» cùng hàng nút chính lúc tập và nghỉ | Codex | Thấy và bấm được không cần cuộn |
| 5 | Web: thanh tiến độ đánh dấu «xong» theo hiệp thật, không theo vị trí | Codex | Từ bài 1 nhảy bài 3, hai ô đầu không «xong» |

### Tháng 1, theo thứ tự

| # | Việc | Xong khi |
|---|---|---|
| 1 | Ghi hiệp nhanh: điền sẵn số lần/tạ từ hiệp trước hoặc `previous_sets`, nút ±, nối `update_set`/`delete_set` vào UI | Ghi hiệp 2 không gõ lại; sửa/xoá hiệp nhầm trên web và Expo, `elapsed_seconds` đổi theo |
| 2 | Nghỉ đếm ngược theo mốc backend trả, ±15 s, rung/âm báo hết giờ, giữ màn sáng (`expo-keep-awake`, Wake Lock API), xem nhanh các bước + lỗi thường gặp tại chỗ | Hết mốc có báo; màn không tắt khi đang tập/nghỉ; không phải rời màn tập |
| 3 | «Hôm nay tập ở đâu · mấy phút · cần yên tĩnh»: tuỳ chỉnh chỉ cho buổi hôm nay (hợp đồng ở dưới) | Hồ sơ gym, chọn nhà + 15 phút → buổi mới; lộ trình tuần và hồ sơ không đổi; vẫn tưới được vườn |
| 4 | «Máy bận»/đổi bài theo dụng cụ buổi này; bài thay đã từng tập thì khôi phục mức cũ | Gym → nhà → gym khôi phục đúng mức; không điền kg máy sang bài tạ tay |
| 5 | Duyệt ≥12–15 video ngắn có giấy phép cho bài hay dùng, phát ngay trên màn tập; duyệt kho nháp, bổ sung bài kéo không dụng cụ | `GET` hướng dẫn trả `video_url` khác `null` cho ≥12 bài; buổi «nhà, yên tĩnh, 15 phút» luôn đủ bài |
| 6 | `eas.json` + development build; Apple Health/Health Connect **chỉ đọc**: buổi tập + năng lượng hoạt động | Hai máy thật, đồng bộ lại ba lần vẫn một buổi; không cộng trùng kcal; bỏ qua bản ghi do Nyxara ghi |
| 7 | Ghi buổi Nyxara vào Health: mặc định tắt, không kèm kcal | Gửi lại cùng id không tạo buổi thứ hai; không xuất khi đồng hồ đã ghi cùng khung giờ |

**Hợp đồng «buổi hôm nay» (việc 3).** Input theo buổi: `setting` (`home`|`gym`|`park`), `equipment[]`, `duration_minutes` (15|30|45), `quiet`, kèm `plan_id`, `day`, `revision`. Backend lọc an toàn bằng `select_exercises`, bỏ bài chưa duyệt `low_noise` khi `quiet` (trường mới trong kho, người duyệt), co số bài/hiệp để thời gian gồm nghỉ ≤ `duration_minutes`, giữ `pattern` của buổi lịch nếu còn bài hợp lệ, khôi phục mức theo `exercise_id`. Trả `exercises`, `estimated_minutes`, `omitted_patterns`, `change_reasons`. FE chỉ hiện bản xem trước và xác nhận. Không tăng `health.revision`, không tạo lộ trình tuần mới, buổi rút gọn không bị coi là tụt tải.

### Apple Health / Health Connect

- **Thư viện:** iOS `@kingstinct/react-native-healthkit` + `react-native-nitro-modules` (có config plugin). Android `react-native-health-connect` **5.x** (6.x cần RN ≥ 0.89, repo đang 0.88.1; plugin đã kèm, không cần gói riêng). Không chạy Expo Go. Web chỉ hiện số đã đồng bộ qua backend.
- **Đọc trước, ghi sau.** Đọc: buổi tập (`HKWorkout`/`ExerciseSessionRecord`), năng lượng hoạt động (`activeEnergyBurned`/`ActiveCaloriesBurnedRecord`, không gồm năng lượng nền). Bước chân sau. Chưa xin nhịp tim, ngủ, GPS.
- **Nguồn calo:** mặc định số Nyxara (đã chốt ở 02-thi-truong.md §9), người dùng tự chọn ưu tiên Health. Không cộng hai nguồn.
- **Công thức tiêu hao ngày (chỉ để hiện):** nguồn Nyxara: BMR × 1,2 + MET (như hiện tại). Nguồn Health có dữ liệu cả ngày: BMR + năng lượng hoạt động; không nhân 1,2 rồi cộng, không cộng MET hay bước. Thiếu dữ liệu: hiện «Chưa có dữ liệu», không hiện 0.
- **Chống trùng:** lưu nguồn, id ngoài, giờ bắt đầu/kết thúc. Buổi đồng hồ chồng giờ buổi Nyxara thì gộp một dòng, kcal một nguồn. Bỏ qua bản ghi Nyxara tự ghi. Vận động tự do cần thêm giờ bắt đầu/kết thúc (`routes/tracking.py:42-51` hiện chưa có).
- **Ghi:** mặc định tắt, chỉ giờ + loại buổi + id ổn định (iOS `HKMetadataKeySyncIdentifier` + `SyncVersion`, Android `metadata.clientRecordId`), không kcal.
- **Quyền:** đồng ý riêng, giải thích trước hộp thoại hệ thống, tắt được từng loại, rút quyền thì xoá dữ liệu đã nhập. Không gửi dữ liệu Health cho LLM, không log. Play bắt khai Health apps declaration và từng loại dữ liệu Health Connect.
- **Luật ngân sách ăn giữ nguyên:** không cộng calo vận động. Hệ số vận động đã nằm trong mục tiêu (`targets.py:90-94`), đồng hồ vẫn sai số lớn.

### Không làm

Camera đếm động tác/đo kcal; cộng calo vận động vào ngân sách ăn; lấy số đồng hồ đè số Nyxara mặc định; ghi kcal MET vào Health khi đồng hồ đang đo; Google Fit API, Strava, SDK riêng Samsung/Garmin; `react-native-health-connect` 6.x trên RN 0.88.1; video chưa có giấy phép; chuỗi ngày phạt, bảng xếp hạng kcal, mạng xã hội; quy đổi kg giữa máy và tạ tay.

## Claude kiểm chứng

- `application/training/today_workout.py:348-364` (`add_exercise`): chỉ kiểm bài tồn tại và chưa có trong buổi, gắn nhãn «đã lọc» sai. Web/Expo chưa gọi (rg = 0), nhưng route đã mở. Đúng P0.
- `domain/training/workout.py:576-581`: `record_set` cộng `now − exercise_started_at`; mốc chỉ đặt lại ở `resume`/`next`. Web để form ghi hiệp trong nghỉ inline (`workout-page.tsx:513` chỉ có nút nhỏ «Bỏ qua nghỉ»). Đúng.
- `workout-session.tsx:107-110`: Switch «Kết thúc sớm» trong Đơn giản. Đúng.
- `reopenWorkout` web `workout-page.tsx:247-257` và Expo `use-workout.ts:225-235` POST ngay, không xác nhận. Đúng (Codex, Grok).
- `exercise_swaps.py:42-43`: đổi bài gán `choice.prescription`, không khôi phục mức cũ của bài thay thế. Đúng (Codex, Grok).
- `npm view react-native-health-connect`: 6.0.0 peer `react-native >=0.89.0`, 5.2.0 peer `*`. Đúng (Grok, Antigravity).
- Quan sát vòng 1 của Claude sai hai chỗ: (1) đề xuất «có đồng hồ thì dùng số đồng hồ» trái quyết định đã chốt ở 02-thi-truong.md §9, đã rút; (2) đề xuất giữ tăng tải theo nhóm động tác, đã rút vì quy đổi giữa máy và tạ tay dễ quá tải.

## Chỗ lệch và cách chốt

| Điểm | Các bên | Chốt |
|---|---|---|
| Trước beta làm gì | Grok: chọn nơi + phút; Antigravity: prefill + đếm ngược; Codex, Claude: chỉ sửa lỗi | Chỉ sửa lỗi, vì AGENTS.md: trước beta làm đúng 5 việc chat. Grok và Antigravity rút ở vòng 2 |
| Health đọc hay ghi trước | Grok: ghi trước; ba bên kia: đọc trước | Đọc trước: chưa đọc thì không đối chiếu được trùng. Grok đồng ý ở vòng 2 |
| Nguồn calo mặc định | Claude: đồng hồ; Grok, Antigravity: Nyxara; Codex vòng 1: Health | Nyxara mặc định, người dùng chọn Health (02-thi-truong.md §9). Claude, Codex rút |
| Ghi kcal vào Health | Grok: kèm kcal; Claude: khi không có đồng hồ; Codex: không; Antigravity: mặc định tắt | Mặc định tắt, không kèm kcal. Cả bốn đồng ý ở vòng 2 |
| Tăng tải khi đổi nơi | Claude, Grok: theo nhóm động tác; Codex: theo bài; Antigravity: gợi ý tham chiếu | Theo `exercise_id`; nhóm động tác chỉ để chọn bài thay; chỉ hiện mức tham chiếu, không quy đổi kg |
| Thứ tự tháng 1 | Codex: đổi hoàn cảnh buổi trước; Antigravity, Grok: ghi hiệp + nghỉ trước | Ghi hiệp + nghỉ trước (mọi buổi đều dùng, công nhỏ), Claude đồng ý; Codex lệch một vị trí |

---

## Đề bài

#### Phản biện độc lập: chức năng Tập luyện (chức năng + giao diện) của Nyxara Fit

Bạn là 1 trong 4 AI (Claude, Codex, Antigravity/Gemini, Grok) được mời phản biện ĐỘC LẬP cùng một câu hỏi.
Chủ sản phẩm hỏi: "Thị trường app fitness 2026 quá khắc nghiệt. Phần tập luyện phải dễ dùng, cuốn hút, tập được cả ở
phòng gym lẫn tại nhà tùy người dùng, và phải liên kết được với calo của Apple Health hoặc Google Health (Health Connect).
Cần cải tiến gì, cả chức năng lẫn giao diện?"

**CHỈ ĐỌC. Không sửa, không tạo file trong repo, không chạy git ghi (commit/checkout/stash...).** Được đọc code và tra web.
Trả lời bằng tiếng Việt. Hôm nay: 19/12/2026. Beta kín: 22/12/2026 (còn 3 ngày).

### Bối cảnh sản phẩm (đọc để kiểm chứng, đừng tin mù)
- Repo: thư mục hiện tại (`nyxara-fit`). Luật: `AGENTS.md`, `CLAUDE.md`. Đặc tả tập luyện + vườn: `docs/product/03-vuon-va-tap-luyen.md`.
  Thị trường: `docs/product/02-thi-truong.md`. Nghiên cứu cũ: `docs/research/2026-12-12-tap-luyen-linh-hoat.md`,
  `docs/research/2026-12-12-do-van-dong-va-tich-hop-suc-khoe.md` (một số điểm trong đó đã được làm, kiểm lại trong code).
- Người dùng VN, cả người trẻ lẫn người lớn tuổi (chế độ "Đơn giản": chữ to, ≤2 nút mỗi màn, xác nhận trước mỗi thay đổi).
- Giọng: dễ thương, trợ lý "Fit"/cây xưng "mình", gọi "bạn". Vườn nhỏ: đủ ba việc (nước, ghi bữa, vận động) thì được tưới.
  Không phạt, không thưởng theo calo/kg/số hiệp dư.
- Nguyên tắc cứng: code tính mọi con số (MET, kcal, tăng tải), AI chỉ nhận diện/chọn. Sàng lọc sức khoẻ + nút "Bị đau" + dừng
  khẩn cấp (115) đã có. Dữ liệu sức khoẻ theo luật BVDLCN VN (91/2025/QH15): xin quyền tối thiểu, đồng ý riêng, không log nội dung.
- Có web (Next.js, cũng chạy trên điện thoại) và app Expo cho iPhone + Android.

### Hiện trạng Claude đã thấy (tự kiểm chứng, phản biện nếu sai)
- Backend: `apps/backend/app/domain/training/` (`workout.py`, `exercises.py`, `progression.py`, `catalog.py`),
  `apps/backend/app/application/training/` (`today_workout.py`, `training_plan.py`, `exercise_swaps.py`),
  route `presentation/api/routes/{workouts,plans,exercise_guides,tracking}.py`. Vận động tự do: `/activity-logs` (MET, kcal ước tính).
- Web: `apps/web/src/modules/workout/**` (`pages/workout-page.tsx` ~52KB, `free-activity.tsx`, `week-plan.tsx`).
  Expo: `apps/mobile/src/modules/workout/**`, `apps/mobile/app/workout.tsx`. Thiết lập: `apps/web/src/modules/health/components/training-setup.tsx`.
- Nơi tập là trường của hồ sơ (`domain/health/profile.py` `setting` → `catalog_setting` gym|home), chọn một lần khi lên lộ trình.
  Chưa thấy cách đổi nơi tập/dụng cụ theo từng buổi ("hôm nay ở nhà, mai lên phòng") hay chọn buổi theo thời gian rảnh (10/20/45 phút).
- Kho 60 bài (`data/fixtures/exercises.json`: nhóm gym 25, home 20, gentle 15; 41 bài tập được cả hai nơi; 18 bài không cần dụng cụ).
  Hướng dẫn = ảnh tĩnh + các bước; 3 bài có link video, 0 video đã duyệt. Có bản nháp mở rộng `exercises_expansion_draft.json`.
- Luồng: sàng lọc → lộ trình tuần → "Xem buổi hôm nay" → ghi từng hiệp (`record_set`, nghỉ, `next`, `end_early`, `finish`)
  → tổng kết + thay đổi vườn. Có tăng tải (`initial_load`, `load_reason`, "lần trước").
- Calo vận động: ước tính MET. Luật hiện tại (AGENTS.md): KHÔNG cộng calo vận động vào ngân sách ăn.
- Chưa có Apple Health (HealthKit) / Health Connect. Expo 58 đang chạy Expo Go, chưa có `eas.json`/dev build; AGENTS.md để
  HealthKit/Health Connect sau P0. Google Fit API cũ đã ngừng; web không đọc được dữ liệu sức khoẻ của máy.

### Việc bạn cần làm
1. Tra web đối thủ/chuẩn thị trường 2026 (vd. Apple Fitness+, Nike Training Club, Hevy, Strong, Fitbod, Freeletics, Ladder,
   Peloton, Google/Fitbit, Samsung Health, app Việt Nam...) về: chọn buổi theo nơi/dụng cụ/thời gian, trải nghiệm trong lúc tập,
   động lực/giữ chân, đồng bộ Apple Health/Health Connect (đọc/ghi gì, xử lý trùng với đồng hồ). Ghi nguồn (link). Chỉ lấy điều kiểm chứng được.
2. Phản biện thẳng: phần tập luyện hiện tại thua thị trường ở đâu (chức năng VÀ giao diện), cái gì đang tốt nên giữ.
   Phản biện cả hiện trạng Claude ghi ở trên nếu sai.
3. Đề xuất cải tiến theo 3 trục:
   (a) dễ dùng + cuốn hút: từ mở app đến xong buổi ít bước nhất; màn đang tập (đồng hồ, nghỉ, hướng dẫn, video, âm thanh/rung,
       màn khoá); động lực không gây áp lực; chế độ Đơn giản cho người lớn tuổi.
   (b) gym ↔ tại nhà linh hoạt: đổi nơi/dụng cụ theo từng buổi, buổi theo thời lượng, thay bài khi thiếu máy, giữ tiến độ tăng tải
       khi đổi nơi tập.
   (c) Apple Health / Health Connect: đọc gì (năng lượng hoạt động, buổi tập, bước, nhịp tim?), ghi gì (buổi Nyxara vào Health),
       chống đếm trùng (buổi Nyxara + đồng hồ cùng ghi một buổi), hiển thị calo thế nào cho trung thực, luật "không cộng calo vận động
       vào ngân sách ăn" có nên giữ không, quyền riêng tư/đồng ý, cần dev build/EAS, web làm gì. Nêu rõ thư viện Expo cụ thể nếu đề xuất.
4. Nói rõ cái KHÔNG nên làm (bẫy thị trường, rủi ro chấn thương/pháp lý, tốn chi phí, sai số calo).

### Định dạng trả lời (bắt buộc, để ghép 4 bản)
#### A. Kết luận 5 dòng
#### B. Đối thủ/chuẩn thị trường (bảng: tính năng · ai làm · nguồn)
#### C. Điểm yếu hiện tại (bảng: vấn đề · bằng chứng file:dòng · mức P0/P1/P2) — tách rõ Chức năng và Giao diện
#### D. Đề xuất xếp hạng (bảng 8–12 dòng: ý tưởng · lợi ích người dùng · công sức S/M/L · trước beta 22/12 / tháng 1 / sau · file chính)
#### E. Apple Health / Health Connect: kế hoạch cụ thể (đọc/ghi loại dữ liệu nào, chống trùng, hiển thị calo, quyền, thư viện, thứ tự làm)
#### F. Không nên làm
#### G. Một ý tưởng "khác biệt" mà đối thủ chưa làm tốt, hợp người Việt
Ngắn gọn, không văn mẫu. Tối đa ~1400 từ.

---

## Bài độc lập: Claude

#### A. Kết luận 5 dòng
1. Nền đang tốt và hiếm: sàng lọc, nút Bị đau, lọc tải khớp, tăng tải có lý do, kết thúc sớm, vườn không phạt. Giữ nguyên.
2. Thua ở chỗ "muốn tập ngay": nơi tập gắn chặt vào hồ sơ, đổi nơi = sửa hồ sơ = lộ trình mới cả tuần; không chọn buổi theo số phút rảnh.
3. Màn đang tập giống biểu mẫu hơn huấn luyện viên: nghỉ đếm lên không báo hết giờ, không giữ màn sáng, không tiếng/rung, hướng dẫn chỉ ảnh tĩnh.
4. Apple Health/Health Connect nên làm tháng 1 (cần dev build), theo luật "một nguồn mỗi ngày": có số đồng hồ thì dùng số đồng hồ, không thì MET của Nyxara. Không cộng dồn.
5. Không đua camera chấm tư thế, không biến calo đốt thành phần thưởng, giữ luật không cộng calo vận động vào ngân sách ăn.

#### B. Đối thủ/chuẩn thị trường
| Tính năng | Ai làm | Nguồn |
|---|---|---|
| Nhiều "Location" (Nhà, phòng gym, đi công tác) mỗi nơi một bộ dụng cụ, đổi nơi ngay trước buổi; sửa dụng cụ chỉ cho buổi kế tiếp | Fitbod | help.fitbod.me/hc/en-us/articles/16254175592215, fitbod.me/blog/your-gym-profile |
| Kế hoạch tự chọn ngày, thời lượng mỗi ngày, loại bài; buổi 5–45 phút, có/không dụng cụ | Apple Fitness+ | support.apple.com/guide/fitness-plus/apdf222051d8, apple.com/apple-fitness-plus |
| Xuất buổi tập vào Apple Health, Live Activity màn khoá + Dynamic Island, đồng bộ Apple Watch | Hevy | apps.apple.com/app/id1458862350 |
| Buổi tập là bản ghi trung tâm; `clientRecordId` chống trùng khi đồng bộ lại; `ActiveCaloriesBurnedRecord` không gồm BMR | Health Connect | developer.android.com/health-and-fitness/health-connect/experiences/workouts |
| Apple Watch tự ghi năng lượng trong phiên; app thứ ba chạy song song dễ làm tổng calo cao hơn (người dùng báo tới ~30%) | HealthKit | developer.apple.com/documentation/healthkit/workouts-and-activity-rings, discussions.apple.com/thread/255868159 |
| Fitbit Web API đã thay bằng Google Health API (REST, OAuth, scope Restricted cần thẩm định) | Google | developers.google.com/health/about |
| Play bắt khai Health apps declaration + giải thích từng loại dữ liệu Health Connect, kể cả bản thử kín | Google Play | developer.android.com/health-and-fitness/health-connect/publish |

Rút ra: đổi nơi tập theo buổi và buổi theo thời lượng đã là mặc định. Đồng bộ Health ai cũng có, chỗ còn trống là xử lý trùng cho trung thực.

#### C. Điểm yếu hiện tại
**Chức năng**
| Vấn đề | Bằng chứng | Mức |
|---|---|---|
| Nơi tập là của hồ sơ, không của buổi; park/other bị gộp về `home` | `domain/health/profile.py:110-111`, `application/training/training_plan.py:245-252` | P1 |
| Đổi nơi = sửa hồ sơ → revision mới → lộ trình mới cả tuần | `training_plan.py:236,317` (plan theo `week, revision`) | P1 |
| Tăng tải theo `exercise_id`: đổi gym→nhà thì bài khác, mất mạch tiến bộ | `application/training/exercise_swaps.py:128-140` | P1 |
| Không có buổi theo thời lượng (10/20/30 phút) hay buổi trống tự thêm bài | `today_workout.py:466` (`no_plan`) | P1 |
| Kho 60 bài, 0 video đã duyệt; tại nhà mới 18 bài không dụng cụ | `data/fixtures/exercises.json` | P1 |
| Tiêu hao ngày = BMR×1,2 + MET; chưa có chỗ nhận số từ đồng hồ | `domain/nutrition/energy.py:62-66,150-157` | P2 (thành P1 khi làm Health) |
| Chưa có HealthKit/Health Connect, chưa có `eas.json`/dev client | `AGENTS.md:131`, `apps/mobile/package.json` | P1 tháng 1 |

**Giao diện**
| Vấn đề | Bằng chứng | Mức |
|---|---|---|
| Nghỉ giữa hiệp đếm lên từ `rest_started_at`, không có mốc nghỉ gợi ý, không báo hết giờ | `packages/shared/src/workout-clock.ts:7-11` | P1 |
| Không giữ màn sáng khi tập, không rung/tiếng ở web; màn khoá không thấy gì | không có wakeLock/keep-awake trong `modules/workout` web + Expo | P1 |
| Hướng dẫn chỉ ảnh tĩnh + bước; bài giữ thời gian có đồng hồ riêng nhưng không đếm ngược có tiếng | `workout-session.tsx:66-78,200`, `workout-page.tsx:497` | P2 |
| `workout-page.tsx` 52KB gánh mọi trạng thái, web/Expo khác nhau dễ lệch | `apps/web/src/modules/workout/pages/workout-page.tsx` | P2 |

#### D. Đề xuất xếp hạng
| # | Ý tưởng | Lợi ích | Công | Khi | File chính |
|---|---|---|---|---|---|
| 1 | Màn nghỉ đếm ngược theo mốc backend trả (`rest_seconds` theo loại bài), rung + âm báo khi hết, giữ màn sáng khi đang tập | Không phải nhìn đồng hồ, tập mượt | S | Trước beta | `workout.py`, `workout-clock.ts`, 2 màn session (expo-keep-awake, Wake Lock API) |
| 2 | "Hôm nay tập ở đâu?" trước buổi: Nhà · Phòng gym · Ngoài trời (nhớ lựa chọn gần nhất), backend thay bài cùng `pattern` theo dụng cụ nơi đó, không đổi hồ sơ | Gym ↔ nhà trong 1 chạm | M | Tháng 1 | `profile.py`, `today_workout.py`, `exercise_swaps.py`, màn buổi |
| 3 | Nhiều "nơi tập" có dụng cụ riêng (như Fitbod Location) lưu ở hồ sơ, buổi chỉ chọn nơi | Không khai lại dụng cụ | M | Tháng 1 | `profile.py`, `health-forms.tsx` |
| 4 | Buổi theo thời lượng: "Có 10 · 20 · 30 phút", backend cắt bớt bài/hiệp theo ưu tiên ô | Bận vẫn tập, vẫn tưới cây | M | Tháng 1 | `today_workout.py`, `training_plan.py` |
| 5 | Tăng tải theo nhóm động tác giữa bài tương đương (vd. goblet squat ↔ squat tạ đòn) bằng bảng quy đổi do người duyệt | Đổi nơi không mất tiến bộ | M | Sau | `progression.py`, `exercise_graph.py` |
| 6 | Kho tại nhà: đủ 40 bài không dụng cụ/ghế/dây kháng lực, video ngắn tự quay hoặc có giấy phép, duyệt qua `/admin/videos` | Tập nhà không nhàm | L | Tháng 1–2 | `exercises.json`, admin video review |
| 7 | Apple Health + Health Connect theo §E | Số tiêu hao đúng hơn, hợp đồng hồ | L | Tháng 1 | mobile mới + `energy.py` + route nhập |
| 8 | Live Activity/thông báo màn khoá khi nghỉ (Expo) | Khoá máy vẫn biết còn bao lâu | M | Sau | mobile |
| 9 | Đơn giản: một nút lớn "Tập 10 phút nhẹ nhàng" ở Hôm nay, đọc to tên bài (TTS hệ thống) | Bác lớn tuổi không cần đọc | S–M | Tháng 1 | `today/**`, copy simple |
| 10 | Thẻ "Fit tập cùng bạn": Fit đếm nhịp/nhắc thở trong màn tập, nhỏ gọn, tắt được | Cuốn hút mà không áp lực | S | Tháng 1 | 2 màn session, copy |

#### E. Apple Health / Health Connect
- **Thư viện:** iOS `@kingstinct/react-native-healthkit` (có config plugin Expo, không chạy Expo Go); Android `react-native-health-connect` + `expo-health-connect`. Cần `eas.json` + development build. Web: không đọc được, chỉ hiện số đã đồng bộ từ điện thoại.
- **Đọc (tối thiểu):** buổi tập (loại, giờ bắt đầu/kết thúc, nguồn), năng lượng hoạt động, bước chân. Chưa xin nhịp tim, ngủ, cân nặng: không dùng thì không xin (BVDLCN, Play bắt giải thích từng loại).
- **Ghi:** buổi Nyxara hoàn tất → một workout (loại "Traditional Strength"/"Functional"), kèm `clientRecordId`/`metadata` = id buổi để gửi lại không trùng. **Chỉ ghi kcal khi không có đồng hồ cùng đo** trong khoảng đó; có đồng hồ thì chỉ ghi phút, tránh nhân đôi vòng Hoạt động.
- **Chống trùng ở Nyxara:** mỗi ngày một nguồn tiêu hao. Có năng lượng hoạt động từ Health → tiêu hao = BMR + số đồng hồ, bỏ MET buổi tập/vận động tự do chồng giờ. Không có → công thức hiện tại. Buổi đồng hồ trùng giờ buổi Nyxara thì gộp làm một, buổi đồng hồ không trùng thì vào "vận động tự do" (tính tưới cây).
- **Hiển thị:** "Khoảng 320 kcal · từ Apple Watch" hoặc "· Nyxara ước tính", luôn có chữ "khoảng" và nguồn. Không đặt calo đốt làm số to nhất; số chính vẫn là phút và số buổi.
- **Luật ngân sách ăn:** giữ không cộng. Số đồng hồ vẫn sai 15–30%; cộng vào sẽ khuyến khích "tập để được ăn".
- **Quyền:** màn đồng ý riêng nêu đúng loại dữ liệu, tắt được, rút quyền thì xoá dữ liệu đã nhập; backend chỉ lưu tổng theo buổi/ngày, không lưu chuỗi mẫu thô.
- **Thứ tự:** (1) eas.json + dev build, (2) đọc buổi tập + năng lượng hoạt động, ghép một nguồn mỗi ngày, (3) ghi buổi Nyxara, (4) bước chân cho vườn.

#### F. Không nên làm
- Camera chấm tư thế/đếm calo qua camera: sai là chấn thương, không có bộ kiểm chứng.
- Bảng xếp hạng calo, huy hiệu theo kcal hay chuỗi ngày bị đứt: trái luật vườn, gây áp lực với người lớn tuổi.
- Cộng calo vận động vào ngân sách ăn; ghi kcal vào Health khi đồng hồ đang đo.
- Xin trọn gói quyền Health "cho sau này dùng".
- Video từ YouTube chưa có giấy phép; AI tự sinh buổi tập không qua bộ lọc khớp.
- Gói dữ liệu Google Health API (web) trước beta: scope Restricted, thẩm định lâu.

#### G. Khác biệt cho người Việt
**"Tập theo chỗ mình đang đứng."** Người Việt tập ở phòng khách chật, sân chung cư, công viên buổi sáng, phòng gym quận. Trước buổi Fit hỏi một câu: "Hôm nay bạn ở đâu?" kèm ảnh nhỏ (phòng khách · công viên · phòng gym). Ở phòng khách thì Fit chỉ chọn bài không nhảy, không gây ồn cho nhà dưới, cần ≤2 m²; công viên thì dùng ghế đá, bậc thềm. Backend lọc bằng thẻ `space`/`noise` có người duyệt, tiến độ giữ theo nhóm động tác. Đối thủ lọc theo dụng cụ, chưa ai lọc theo "nhà ống, tối, ở chung".

---

## Bài độc lập: Codex

#### A. Kết luận 5 dòng

1. **Nyxara Fit có nền tảng tập luyện khá tốt, nhưng còn thiếu khả năng thích nghi với cuộc sống thực tế.**
2. Khoảng cách lớn nhất với Fitbod và Freeletics là đổi hoàn cảnh tập ngay hôm nay, giữ nguyên tiến độ dài hạn.
3. Trải nghiệm trong buổi cần tiến gần Hevy hơn, đặc biệt ở thao tác ghi hiệp, nghỉ và hướng dẫn động tác.
4. Apple Health và Health Connect nên là ưu tiên tháng 1. Giữ nguyên nguyên tắc không cộng calo vận động vào ngân sách ăn.
5. Trước 22/12, ưu tiên hai lỗi tính đúng và an toàn. Repo đã dời beta sang 29/12 (`AGENTS.md:114`), nhưng tôi vẫn xếp việc theo hạn 22/12 được giao.

#### B. Đối thủ/chuẩn thị trường

| Tính năng | Ai làm | Nguồn |
|---|---|---|
| Lưu nhiều nơi tập, dụng cụ riêng, chọn thời lượng 15–90 phút hoặc tùy chỉnh | Fitbod | [My Plan](https://help.fitbod.me/hc/en-us/articles/34336407191191-My-Plan) |
| Rút ngắn buổi, bỏ dụng cụ, tập yên tĩnh, không gian hẹp | Freeletics | [Adapt session](https://help.freeletics.com/hc/en-us/articles/360003933780-Adapt-your-Bodyweight-training-session) |
| Lớp tập theo HLV, 5–50 phút, có hoặc không dụng cụ | Nike Training Club | [NTC](https://www.nike.com/au/NTC-APP) |
| Màn khóa hiện bài hiện tại, hiệp kế, tạ, số lần và đồng hồ nghỉ | Hevy | [Live Activity](https://www.hevyapp.com/features/live-activity/) |
| Hẹn giờ nghỉ từng bài, tùy chỉnh âm báo | Hevy | [Rest Timer](https://help.hevyapp.com/hc/en-us/articles/35385404949143-Rest-Timer-Default-Rest-Timer-How-to-Add-Adjust-Volume-and-Sound) |
| Lịch theo sở thích, thời lượng, ngày rảnh và nhắc tập | Apple Fitness+ | [Custom Plans](https://support.apple.com/guide/fitness-plus/use-custom-plans-apdf222051d8/ios) |
| Tạm nghỉ đến 90 ngày vẫn giữ chuỗi thành tích | Apple Watch | [Activity rings](https://support.apple.com/guide/watch/adjust-your-activity-ring-goals-apd29b30023c/27/watchos/27) |
| Đọc và ghi buổi tập, cho chọn đồng bộ từng buổi | Fitbod | [Apple Health](https://help.fitbod.me/hc/en-us/articles/360047357794-Apple-Health) · [Health Connect](https://help.fitbod.me/hc/en-us/articles/22109292991895-Health-Connect-on-Android) |
| Hạn chế nguồn nhập, kiểm tra hoạt động trùng ngày giờ | Strava | [Apple Health](https://support.strava.com/en-us/articles/15402024-apple-health-and-strava) |

#### C. Điểm yếu hiện tại

**Chức năng**

| Vấn đề | Bằng chứng file:dòng | Mức |
|---|---|---|
| Ghi hiệp khi đang nghỉ có thể cộng lại thời gian hiệp trước và cả thời gian nghỉ, làm sai kcal | `workout.py:569–591`, `energy.py:128–143` | P0 |
| API thêm bài trực tiếp chỉ kiểm tra bài tồn tại, chưa áp bộ lọc khớp đau, trình độ, dụng cụ như đổi bài | `today_workout.py:342–364`, `exercises.py:64–82` | P0 |
| Nơi tập và dụng cụ gắn với hồ sơ, chưa chọn riêng từng buổi hoặc theo phút rảnh | `training_plan.py:245–259`, `exercise_swaps.py:28–32` | P1 |
| Đổi bài chưa khôi phục mức tập cũ của bài thay thế | `exercise_swaps.py:33–48`, `exercises.py:52–53` | P1 |
| Nhật ký tự do thiếu giờ bắt đầu/kết thúc nên chưa thể chống trùng theo thời gian như tài liệu mô tả | `routes/tracking.py:42–51`, `logs.py:147–167` | P1 |
| Chưa có cầu nối native đến dữ liệu Health | `apps/mobile/package.json:10–35` | P1 |

**Giao diện**

| Vấn đề | Bằng chứng file:dòng | Mức |
|---|---|---|
| Web đặt “Bị đau” cuối biểu mẫu, chữ màu phụ. Expo đã ghim nút | `workout-page.tsx:352,570–580`, `workout-session.tsx:253–265` | P0 |
| Đơn giản vẫn có công tắc kết thúc sớm ngoài hai nút, mở lại buổi không xác nhận | `workout-session.tsx:107–110,338`, `workout-page.tsx:705` | P0 |
| Nghỉ chỉ đếm lên, chưa hẹn giờ và báo hết giờ | `workout-clock.ts:8–11`, `use-workout.ts:116–122` | P1 |
| Thanh tiến độ web coi mọi bài trước vị trí hiện tại là đã xong, dù được phép nhảy bài | `workout-page.tsx:442,956–957` | P1 |
| Tổng kết lấy “Tập tiếp buổi hôm nay” làm nút chính, dễ tạo áp lực tập thêm | `workout-page.tsx:695–706` | P1 |

**Đính chính sau kiểm chứng**

- Đã có xem trước, nhảy bài, mở lại buổi, lịch sử bài, rung Expo, hàng đợi hiệp mất mạng và API sửa/xóa hiệp.
- `progression.py:53–58,85–92` đã kiểm kg thực tế, khắc phục rủi ro ghi trong đặc tả 03.
- Kho đúng 60 bài, 41 dùng cả hai nơi, 18 không dụng cụ, 0 video duyệt. Đáng chú ý, **không bài kéo nào trong 18 bài không dụng cụ**.
- Tôi tái hiện bằng dữ liệu giả hai hiệp 30 giây, nghỉ 60 giây. Ghi trực tiếp hiệp sau cho kết quả **150 giây, 6 kcal** thay vì **60 giây, 2 kcal** khi gửi `resume`.

**Nên giữ** sàng lọc, 115, tăng tải bằng code, kết thúc sớm, ghi vận động độc lập và vườn công nhận ngày nghỉ an toàn.

#### D. Đề xuất xếp hạng

| # | Ý tưởng | Lợi ích | Công | Khi nào | File chính |
|---|---|---|---|---|---|
| 1 | Sửa cách tính thời gian từng hiệp, kể cả sửa/xóa | Phút và kcal đáng tin | M | Trước 22/12 | `workout.py`, `energy.py` |
| 2 | Dùng chung bộ lọc an toàn cho thêm và đổi bài | Tránh bài không phù hợp | S | Trước 22/12 | `today_workout.py` |
| 3 | Ghim “Bị đau”, sửa tiến độ theo dữ liệu thật | Dễ thao tác khi mệt | S | Trước 22/12 | `workout-page.tsx` |
| 4 | Đơn giản đúng hai lựa chọn, xác nhận thay đổi | Người lớn tuổi ít bấm nhầm | M | Trước 22/12 | `workout-session.tsx`, `workout-page.tsx` |
| 5 | Hôm nay có “Tập ngay” và “Chỉnh buổi” | Một chạm bắt đầu nếu đã sàng lọc | M | Tháng 1 | `dashboard.tsx`, `today-action.ts` |
| 6 | Chọn Nhà/Gym, dụng cụ, 10/20/45 phút | Không phải tạo lại lịch | L | Tháng 1 | `training_plan.py`, `today_workout.py` |
| 7 | “Máy đang bận” → đổi thứ tự hoặc bài tương đương | Không đứng chờ máy | M | Tháng 1 | `exercise_swaps.py`, `change-options.tsx` |
| 8 | Ghi lại thông số hiệp trước, sửa nhanh ±, đồng hồ nghỉ có rung/âm báo tùy chọn | Ít nhập liệu | M | Tháng 1 | `workout-clock.ts`, `workout-session.tsx` |
| 9 | Duyệt video ngắn cho 15 bài phổ biến, hiện một lỗi thường gặp ngay tại bài | Người mới dễ tập theo | M | Tháng 1 | `exercises.json`, `exercise_guides.py` |
| 10 | HealthKit và Health Connect chỉ đọc | Giảm ghi tay | L | Tháng 1 | `apps/mobile/app.json`, `tracking.py` |
| 11 | Ghi buổi về Health, hỗ trợ màn khóa | Trải nghiệm liền mạch | L | Sau | Native mobile, `workouts.py` |

**Luồng mong muốn:** Hôm nay → Tập ngay → Ghi hiệp → Nghỉ tự động → Lưu → Xem vườn.

- Màn tập ưu tiên hình minh họa, mức hôm nay, lần trước, nút ghi và báo đau. Thu gọn điều hướng phụ.
- Backend rút số bài theo thời lượng, tính cả chuyển bài và nghỉ. Không ép giảm thời gian nghỉ để vừa lịch.
- Giữ lịch sử theo `exercise_id` và biến thể dụng cụ. Không chuyển kg máy sang tạ tay. Buổi rút gọn có chủ đích không bị coi là thất bại tăng tải.
- Đơn giản giữ chữ ≥20pt, nút ≥56px, tương phản 7:1. Kết thúc sớm đặt trong bước chuyển tiếp, không giấu trong menu.

#### E. Apple Health / Health Connect: kế hoạch cụ thể

**1. Làm bản chỉ đọc trước**

| Dữ liệu | iOS | Android | Quyết định |
|---|---|---|---|
| Năng lượng hoạt động | `activeEnergyBurned` | `ActiveCaloriesBurnedRecord` | Đọc trước |
| Buổi tập | `HKWorkout` | `ExerciseSessionRecord` | Đọc trước |
| Bước chân | `stepCount` | `StepsRecord` | Tùy chọn sau |
| Nhịp tim, GPS, giấc ngủ | — | — | Chưa xin quyền |

Dùng [HealthKit Statistics](https://developer.apple.com/documentation/healthkit/hkstatisticsquery) và [Health Connect Aggregate](https://developer.android.com/health-and-fitness/health-connect/aggregate-data). Không coi tổng năng lượng gồm chuyển hóa nền là năng lượng hoạt động.

**2. Chống đếm trùng**

- Tổng ngày lấy một nguồn Health được chọn. Không cộng thêm MET, kcal từng buổi hay bước chân vào tổng đó.
- Backend lưu nguồn, ID ngoài, giờ bắt đầu/kết thúc, múi giờ và phiên bản. Bổ sung giờ thực tế cho nhật ký tự do.
- Buổi cùng loại, thời gian chồng đáng kể thì đề nghị ghép. Giữ hiệp/tạ Nyxara và năng lượng thiết bị. Thiếu giờ thì hỏi người dùng.
- Đồng hồ đã ghi thì mặc định không xuất thêm buổi. Bỏ qua dữ liệu do chính Nyxara ghi khi nhập lại.
- Ghi ngược sau bằng ID ổn định và phiên bản, kể cả khi mở lại buổi. Dùng [Apple Sync Identifier](https://developer.apple.com/documentation/healthkit/hkmetadatakeysyncidentifier) và [Android clientRecordId](https://developer.android.com/health-and-fitness/health-connect/write-data). Ban đầu chỉ ghi buổi, chưa ghi kcal MET.

**3. Hiển thị trung thực**

> **32 phút vận động**  
> 186 kcal ước tính · Apple Health  
> Đồng bộ lúc 18:42 · Không thay đổi mục tiêu ăn.

Thiếu dữ liệu hiện “Chưa có dữ liệu”, tránh hiển thị 0. HealthKit không tiết lộ người dùng đã từ chối quyền đọc hay chưa. [Apple](https://developer.apple.com/documentation/healthkit/hkauthorizationstatus)

**Giữ luật không ăn bù.** `targets.py:90–94` đã tính hệ số vận động trong TDEE. Cộng thêm dễ tính hai lần. [Tổng quan 158 nghiên cứu](https://pubmed.ncbi.nlm.nih.gov/32897239/) cũng ghi nhận sai số tiêu hao năng lượng của thiết bị đeo.

**4. Triển khai**

- Expo 58 cần [development build](https://docs.expo.dev/develop/development-builds/introduction/), EAS hoặc build local. Expo Go hiện tại không đủ.
- iOS thử [`@kingstinct/react-native-healthkit`](https://github.com/Kingstinct/react-native-healthkit) cùng Nitro Modules. Android thử [`react-native-health-connect` v4](https://github.com/matinzd/react-native-health-connect), plugin đã tích hợp.
- Kiểm tra máy thật, thu hồi quyền, đồng hồ đồng bộ muộn, qua nửa đêm và sửa/xóa buổi trước khi phát hành.
- Xin đồng ý riêng theo mục đích, tách đọc/ghi/đưa lên server, cho ngắt kết nối và xóa dữ liệu nhập. Không gửi dữ liệu Health sang AI, quảng cáo hoặc log. [Luật 91/2025, Điều 9](https://congbao.chinhphu.vn/tai-ve-van-ban-so-91-2025-qh15-45578-57730?format=pdf#page=6) · [Google Play](https://support.google.com/googleplay/android-developer/answer/16558241)
- Web hiển thị tổng đã đồng bộ qua backend nếu được đồng ý. Google Fit API vẫn được công bố hỗ trợ đến cuối 2026. [Google Health API và Health Connect là hai hướng khác nhau](https://developer.android.com/health-and-fitness/health-connect/migration/fit).

#### F. Không nên làm

- Không chạy đua kho nghìn bài, mạng xã hội, bảng xếp hạng kcal hay chuỗi ngày gây áp lực.
- Không dùng camera đếm động tác, chấm kỹ thuật hoặc ước tính kcal trước khi đủ dữ liệu kiểm chứng.
- Không để AI tự tăng tạ, tự tính thời lượng hay vượt bộ lọc đau.
- Không tích hợp SDK riêng từng hãng ngay. [Samsung Health đã hỗ trợ Health Connect](https://developer.samsung.com/health/health-connect-faq.html).
- Không quảng bá đồng hồ đo calo chính xác tuyệt đối.

#### G. Một ý tưởng "khác biệt" mà đối thủ chưa làm tốt, hợp người Việt

**“Hôm nay mình tập kiểu khác nhé?”**

Anh Nam có lịch gym 45 phút nhưng tan làm muộn, trời mưa, về phòng trọ lúc 21h.

Fit đề nghị **“Ở phòng trọ · 12 phút · Không nhảy · Không dụng cụ”**. Backend giữ những nhóm động tác phù hợp, báo rõ phần chưa thay được, bảo toàn tiến độ gym và không bắt tập bù.

Sau buổi, cây nói *“Hôm nay bạn vẫn dành được chút thời gian cho mình. Mình vui lắm.”*

Freeletics đã có tập yên tĩnh. Điểm đáng thử của Nyxara là kết hợp hoàn cảnh sống Việt Nam, tiến độ xuyên nơi tập và vườn không phán xét. Đo bằng tỷ lệ quay lại buổi kế tiếp.

*Phạm vi kiểm chứng: đã đọc code, đối chiếu nguồn và chạy mô phỏng domain bằng dữ liệu giả. Chưa thử giao diện trên thiết bị thật hoặc xác nhận tương thích thư viện native với Expo 58. Không sửa repo.*
---

## Bài độc lập: Antigravity

#### A. Kết luận 5 dòng
1. Phần tập luyện của Nyxara Fit có nền tảng an toàn và kiến trúc tốt (báo đau/115, lọc khớp, xếp hạng bài thuần code, hàng đợi offline, vườn không phạt), nhưng trải nghiệm thực chiến thua thị trường ở **độ mượt lúc đang tập** và **tính linh hoạt theo buổi**.
2. Kiểm tra code phát hiện **lỗi an toàn P0 ngay trong luồng đang tập**: `add_exercise` không lọc sàng lọc/khớp đau/dụng cụ; ngoài ra có 4 hành động sửa/xóa hiệp và thêm/bỏ bài đã làm ở backend nhưng **chưa nối UI**, kèm dead code nghỉ giữa hiệp trên cả web lẫn Expo.
3. Mô hình hiện khóa cứng nơi tập + dụng cụ ở cấp hồ sơ (sửa là mất luôn lộ trình tuần), khung buổi cố định 2–3 bài không theo thời gian rảnh, nhập mỗi hiệp bị xóa trắng reps/tạ, đồng hồ nghỉ chỉ đếm tiến và 0/60 bài có video duyệt.
4. **Trước beta** (22/12, hoặc 29/12 theo `docs/product/05-chat-ai.md`): vá lỗ hổng lọc `add_exercise`, prefill hiệp trước + nối sửa/xóa hiệp, đếm ngược nghỉ có rung/âm + giữ sáng màn hình, mở hướng dẫn ngay trong màn tập và gỡ lỗi 3 nút ở chế độ Đơn giản.
5. **Apple Health / Health Connect** bắt buộc dùng dev build (không chạy Expo Go), triển khai ngay sau beta theo thứ tự **đọc buổi + active kcal trước, ghi có điều kiện sau**, giữ vững luật **không cộng calo vận động vào ngân sách ăn**.

---

#### B. Đối thủ/chuẩn thị trường

| Tính năng | Ai làm | Nguồn |
|---|---|---|
| Đổi bối cảnh/dụng cụ theo từng buổi (Gym Profiles, Adapt Session theo thời gian/không gian/đau cơ) | Fitbod, Freeletics | [Fitbod](https://help.fitbod.me/hc/en-us/articles/9093233634711-Recommend-More-Less-or-Exclude-Exercises), [Freeletics](https://help.freeletics.com/hc/en-us/articles/360003933780-Adapt-your-Bodyweight-training-session) |
| Lọc buổi theo thời lượng (5–50 phút) & dụng cụ (không/ít/đầy đủ), video HLV chuẩn | Nike Training Club, Ladder | [Nike Training Club](https://www.nike.com/ntc-app), [Ladder](https://www.joinladder.com) |
| Ghi hiệp 1 chạm (prefill lần trước, sửa/xóa hiệp), buổi trống, đếm ngược nghỉ tự chạy + Live Activities màn khoá | Hevy, Strong | [Hevy](https://www.hevyapp.com/features/start-empty-workout/), [Strong](https://help.strongapp.io/article/229-my-first-workout) |
| Giữ động lực không phạt khi nghỉ/ốm (Pause Rings) | Apple Fitness | [Apple Support](https://support.apple.com/en-ie/guide/iphone/iph9a08e004e/27/ios/27) |
| Không bắt cộng calo tập vào ngân sách ăn (tránh ăn bù sai lệch) | Lose It!, MacroFactor | [Lose It!](https://loseit.zendesk.com/hc/en-us/articles/47648836406420-How-to-Log-Exercise-Without-Adding-Calorie-Burn-to-Your-Budget) |
| Đồng bộ HealthKit / Health Connect chuẩn phân biệt active vs total kcal, chống trùng bằng ID nguồn | Apple HealthKit, Health Connect, Samsung Health, Wao | [Apple HealthKit](https://developer.apple.com/documentation/healthkit/hkquantitytypeidentifier/activeenergyburned), [Health Connect](https://developer.android.com/health-and-fitness/health-connect/aggregate-data), [Wao](https://apps.apple.com/vn/app/wao-calorie-counter-tracker/id6737834587) |

---

#### C. Điểm yếu hiện tại

**Kiểm chứng & phản biện hiện trạng Claude nêu:** Phần lớn đúng (kho 60 bài, 3 link video, 0 video duyệt, 90 bài nháp, Expo `~58.1.1` / RN `0.88.1`, chưa có `eas.json`). **Bổ sung/sửa 2 điểm:** (1) `workouts.py` thực tế đã có thêm `select_exercise`, `delete_set`, `update_set`, `add_exercise`, `remove_exercise`, `reopen`, `clear-stop`, nhưng 4 hành động giữa chưa nối UI và `add_exercise` thiếu kiểm an toàn; (2) rủi ro cũ ở `03-vuon-va-tap-luyen.md` nói `next_load` chưa đối chiếu kg thực tế thực chất **đã được sửa** tại [`progression.py:55-60`](../../apps/backend/app/domain/training/progression.py#L55-L60).

**Nên giữ:** lọc tải khớp, nút «Bị đau»/115 + `clear-stop`, hàng đợi offline idempotent (`client_id`), vườn không phạt khi nghỉ/đau, mở lại buổi (`reopen`), tách calo vận động khỏi ngân sách ăn.

#### 1. Chức năng

| Vấn đề | Bằng chứng `file:dòng` | Mức |
|---|---|---|
| `add_exercise` giữa buổi **bỏ qua toàn bộ lọc an toàn** (`caution`, khớp đau, `pain_exercise_ids`, dụng cụ, trần 8 bài) nhưng vẫn gắn nhãn «đã lọc» | [`today_workout.py:298-315`](../../apps/backend/app/application/training/today_workout.py#L298-L315) | P0 |
| Nơi tập/dụng cụ khóa ở hồ sơ; đổi `setting`/`equipment` làm tăng `health_revision` và **làm mất luôn lộ trình tuần hiện tại** | [`profile.py:105-107`](../../apps/backend/app/domain/health/profile.py#L105-L107), [`training_plan.py:194,249-256`](../../apps/backend/app/application/training/training_plan.py#L194-L256) | P1 |
| Khung buổi cứng 2–3 bài/buổi, không chọn được thời lượng (15/30/45 phút) hay lịch split; tập 5–6 buổi/tuần bị lặp 3 mẫu cũ | [`planning.py:5-29`](../../apps/backend/app/domain/training/planning.py#L5-L29) | P1 |
| `training_progress` khóa theo `exercise_id`; đổi bài gym ↔ nhà mất mạch tăng tải, phải tự đặt `initial_load` lại từ đầu | [`exercise_swaps.py:130-154`](../../apps/backend/app/application/training/exercise_swaps.py#L130-L154) | P1 |
| Tab Tập luyện bị chặn bởi `TrainingSetup` (sàng lọc + tạo lộ trình) nên người chỉ muốn ghi vận động tự do / tập buổi trống không vào thẳng được | [`training-setup.tsx:45-58`](../../apps/web/src/modules/health/components/training-setup.tsx#L45-L58), [`workout.tsx:6`](../../apps/mobile/app/workout.tsx#L6) | P1 |
| 0/60 bài có `video_verified: true` (API lọc về `null`); 90 bài ở `exercises_expansion_draft.json` chưa duyệt nhập kho | [`exercise_guides.py:42`](../../apps/backend/app/presentation/api/routes/exercise_guides.py#L42), [`exercises.json`](../../data/fixtures/exercises.json) | P1 |
| Chưa có đồng bộ Apple Health / Health Connect & chưa cấu hình dev build (`eas.json`) | [`apps/mobile/package.json:11-31`](../../apps/mobile/package.json#L11-L31), [`apps/mobile/app.json`](../../apps/mobile/app.json) | P1 |
| Đồng hồ nghỉ không bù lệch đồng hồ thiết bị dù API đã trả `server_now` | [`workout-clock.ts:8-12`](../../packages/shared/src/workout-clock.ts#L8-L12), [`today_workout.py:136`](../../apps/backend/app/application/training/today_workout.py#L136) | P2 |

#### 2. Giao diện

| Vấn đề | Bằng chứng `file:dòng` | Mức |
|---|---|---|
| Mỗi hiệp xong xóa trắng `reps` và reset `weight` về `target` (mất mức tạ vừa nhập ở hiệp 1); không có stepper ± hay nút tick nhanh «như hiệp trước» | [`workout-page.tsx:530-548`](../../apps/web/src/modules/workout/pages/workout-page.tsx#L530-L548), [`workout-screen.tsx:9`](../../apps/mobile/src/modules/workout/screens/workout-screen.tsx#L9), [`workout-session.tsx:35-48,236-245`](../../apps/mobile/src/modules/workout/components/workout-session.tsx#L236-L245) | P0 |
| Không thể sửa/xóa hiệp ghi nhầm hay thêm/bỏ bài trong lúc tập dù API đã sẵn sàng | [`workouts.py:93-128`](../../apps/backend/app/presentation/api/routes/workouts.py#L93-L128), `rg` web/mobile = 0 chỗ gọi | P0 |
| Chế độ Đơn giản có 3 điều khiển trên màn đang tập/nghỉ (checkbox/Switch «Kết thúc sớm» + 2 nút chính); dùng Switch để mở hộp thoại dễ gây nhầm cho người lớn tuổi | [`workout-page.tsx:321-323,480-488`](../../apps/web/src/modules/workout/pages/workout-page.tsx#L321-L323), [`workout-session.tsx:167-169,254-262`](../../apps/mobile/src/modules/workout/components/workout-session.tsx#L167-L169) | P0 |
| Đồng hồ nghỉ chỉ đếm tăng (không đặt mốc 60/90/120s đếm ngược, không âm thanh/rung hết giờ), không giữ sáng màn hình, không có thông báo màn khóa | [`workout-clock.ts:8-12`](../../packages/shared/src/workout-clock.ts#L8-L12), [`workout-page.tsx:507-513`](../../apps/web/src/modules/workout/pages/workout-page.tsx#L507-L513), [`use-session-tools.ts:34-58`](../../apps/mobile/src/modules/workout/hooks/use-session-tools.ts#L34-L58) | P1 |
| Chế độ Tiêu chuẩn ẩn `steps` & `common_mistake` (đã có trong payload), bắt bấm icon sách rời sang trang khác giữa lúc tập | [`workout-page.tsx:489-515`](../../apps/web/src/modules/workout/pages/workout-page.tsx#L489-L515), [`workout-session.tsx:194-210`](../../apps/mobile/src/modules/workout/components/workout-session.tsx#L194-L210) | P1 |
| Dead code màn nghỉ toàn trang (`restView = false` / `restScreen = false`, nhánh Standard nằm trong `if (simple)`) làm `workout-page.tsx` phình 967 dòng (53 KB) | [`workout-page.tsx:582-630,760`](../../apps/web/src/modules/workout/pages/workout-page.tsx#L582-L630), [`workout-session.tsx:267-288,348`](../../apps/mobile/src/modules/workout/components/workout-session.tsx#L267-L288) | P2 |

---

#### D. Đề xuất xếp hạng

| # | Ý tưởng | Lợi ích người dùng | Công sức | Thời điểm | File chính |
|---:|---|---|---|---|---|
| 1 | Vá lọc an toàn cho `add_exercise` giữa buổi (dùng chung bộ lọc với `add_planned_exercise` + trần 8 bài) | Chặn tuyệt đối việc người bị đau/caution thêm nhầm bài nguy hiểm | S | Trước beta 22/12 | `today_workout.py`, `exercise_swaps.py` |
| 2 | Prefill `reps`/`weight` từ hiệp trước hoặc `previous_sets` + stepper `±` + nối UI `update_set`/`delete_set` | Ghi 1 hiệp còn 1 chạm thay vì gõ lại 2 ô; sửa nhầm ngay tại chỗ | S | Trước beta 22/12 | `workout-page.tsx`, `workout-session.tsx`, `workout-clock.ts` |
| 3 | Đưa «Kết thúc sớm» ở chế độ Đơn giản ra khỏi màn đang tập (chỉ còn 2 nút «Xong một lượt» / «Bị đau», kết thúc sớm nằm trong bước nghỉ hoặc xác nhận 2 nút) | Đúng chuẩn ≤2 nút, bác Hoa không bị rối bởi Switch | S | Trước beta 22/12 | `workout-page.tsx`, `workout-session.tsx` |
| 4 | Đếm ngược nghỉ 60/90/120s (`±15s`), rung/bíp hết giờ, giữ sáng màn hình (`expo-keep-awake` / Wake Lock API) & mở drawer xem nhanh `steps` + `common_mistake` tại chỗ | Không phải rời màn tập để xem kỹ thuật; không quên vào hiệp mới | M | Trước beta 22/12 (nhóm 1) / Tháng 1 (Wake Lock) | `workout-clock.ts`, `workout-page.tsx`, `workout-session.tsx` |
| 5 | Đổi bối cảnh/dụng cụ **theo từng buổi** (Gym ↔ Tại nhà ↔ Không dụng cụ) & lọc `swap_exercise` khi thiếu máy, **không** làm hỏng lộ trình tuần | «Hôm nay mưa ở nhà, mai ra gym» đổi 1 chạm, vẫn giữ lịch tuần | M | Tháng 1 | `today_workout.py`, `exercise_swaps.py`, `workout-overview.tsx` |
| 6 | Chọn thời lượng buổi (15 / 30 / 45 phút) & mở rộng khung 4–6 bài cho gym + lối tắt «Ghi vận động tự do / Buổi trống» không bị chặn bởi `TrainingSetup` | Bận vẫn tập 15 phút được; người tập gym không thấy buổi quá ngắn | M | Tháng 1 | `planning.py`, `training_plan.py`, `training-setup.tsx` |
| 7 | Video lặp ngắn 6–10 giây (MP4/WebM nhẹ hoặc GIF/WebP động không tiếng, link duyệt sẵn) cho 30 bài hay gặp nhất + duyệt nhập 90 bài nháp | Người mới hiểu ngay động tác không cần đọc chữ dài | M | Tháng 1 | `exercises.json`, `exercises_expansion_draft.json`, `exercise_guides.py` |
| 8 | Gợi ý mức tạ tham chiếu khi đổi bài cùng nhóm động tác (chuyển gym ↔ nhà) & lưu sở thích «Ít gợi ý / Ưu tiên bài này» | Không mất cảm giác tiến bộ khi đổi máy/đổi nơi tập | M | Tháng 1 | `exercise_swaps.py`, `progression.py`, `training_plan.py` |
| 9 | Tích hợp **Apple Health & Health Connect (đọc trước)** qua dev build + chống trùng buổi/kcal ở backend | Tự động đồng bộ chạy bộ/đồng hồ vào nhật ký & vườn nhỏ | L | Tháng 1–2 (sau P0) | `apps/mobile/app.json`, `eas.json`, `domain/nutrition/energy.py`, `application/tracking/` |
| 10 | Thông báo đếm ngược nghỉ trên màn hình khoá (iOS Live Activities / Android ongoing notification) + dọn dead code & tách `workout-page.tsx` | Tập xong khoá máy bỏ túi vẫn thấy giờ nghỉ; giảm lỗi bảo trì | M | Sau | `apps/mobile/src/modules/workout/`, `workout-page.tsx` |

---

#### E. Apple Health / Health Connect: kế hoạch cụ thể

1. **Dữ liệu đọc & ghi (tối thiểu theo Luật 91/2025/QH15 & NĐ 356/2025):**
   - **Giai đoạn 1 (chỉ đọc):** `HKWorkout` / `ExerciseSession` (thời gian, loại môn), `activeEnergyBurned` / `ActiveCaloriesBurnedRecord` (loại trừ BMR — **không** lấy `TotalCaloriesBurnedRecord` cộng thẳng vào `BMR×1.2`). **Chưa đọc** nhịp tim chi tiết, ngủ, GPS. Bước chân chỉ xin khi đã có màn hiển thị bước.
   - **Giai đoạn 2 (ghi tùy chọn, mặc định TẮT):** chỉ ghi buổi tập Nyxara đã hoàn thành (`completed_sets > 0`) kèm `HKMetadataKeyExternalUUID` (iOS) / `Metadata.clientRecordId` (Android) để nhận diện chính mình khi đồng bộ ngược.
2. **Chống đếm trùng (buổi Nyxara + đồng hồ cùng ghi):**
   - Mọi bản ghi ngoài lưu `(profile_id, source, source_app, external_id, started_at, ended_at, energy_kind)` trong bảng mới `activity_sessions` (giữ nguyên `workout_logs`).
   - Bỏ qua bản ghi có `source_app == com.nyxara.fit`. Nếu buổi từ đồng hồ trùng khung giờ (overlap ≥50% hoặc lệch ≤5 phút) với buổi Nyxara/ghi tay: **chỉ tính năng lượng 1 lần**, giữ cả hai mốc lịch sử; mặc định ưu tiên số Nyxara hoặc cho người dùng chọn «Ưu tiên đồng hồ» trong Cài đặt (`02-thi-truong.md §9`). Không bao giờ cộng `activeEnergy` lẻ nằm trong khung giờ của một `HKWorkout` đã tính.
3. **Hiển thị calo & luật ngân sách ăn:**
   - **Giữ cứng luật KHÔNG cộng calo vận động vào ngân sách ăn.** Sai số đồng hồ thực tế ~18% (tổng quan 2024), cộng ngược tạo tâm lý «ăn bù» làm lệch mục tiêu và tính trùng với hệ số hoạt động đã nằm trong `calc_targets`.
   - Hiển thị trung thực theo 2 số tách biệt: *«Đã ăn / Mục tiêu»* và *«Vận động hôm nay: 35 phút · ~210 kcal (từ Apple Watch / ước tính MET)»*. Chế độ Đơn giản **chỉ hiện số phút**, ẩn hoàn toàn kcal.
4. **Quyền riêng tư & đồng ý:**
   - Đồng ý riêng (tách khỏi đồng ý sức khỏe chung & đồng ý AI bên thứ ba), chỉ bật khi người dùng tự vào *Cài đặt → Kết nối thiết bị*. Không gửi dữ liệu đồng hồ vào LLM. Chỉ chính chủ được kết nối (cấm người quản lý đồng bộ điện thoại của mình vào hồ sơ bố mẹ).
   - Xử lý riêng iOS (HealthKit ẩn trạng thái từ chối đọc → chỉ báo «Chưa có dữ liệu mới»), Android 14+ (`VIEW_PERMISSION_USAGE` + Health Apps Declaration trên Play Console). Cho phép ngắt kết nối và xóa riêng dữ liệu đã nhập.
5. **Thư viện Expo, Dev Build & Web:**
   - **iOS:** `@kingstinct/react-native-healthkit` (Nitro Modules + Expo config plugin).
   - **Android:** `react-native-health-connect` — **lưu ý kỹ thuật:** repo đang ở React Native `0.88.1` (`apps/mobile/package.json:25`), trong khi `6.x` đòi RN ≥ `0.89`, nên ghim **bản `5.x`** hoặc nâng RN trước.
   - Bắt buộc tạo `eas.json` + **Expo Development Build** (không chạy trên Expo Go), Apple Developer ($99/năm) + Play Console ($25).
   - **Web/PWA:** không truy cập được HealthKit/Health Connect; web chỉ đọc số đã đồng bộ từ mobile qua cùng tài khoản backend và hiển thị huy hiệu nguồn.
6. **Thứ tự làm:** (1) Bảng `activity_sessions` + `health_connections` + luật chống trùng thuần domain → (2) `eas.json` + Dev Build nội bộ → (3) Android Health Connect đọc → (4) iOS HealthKit đọc → (5) Ghi ngược có `clientRecordId`/`ExternalUUID` sau khi ổn định.

---

#### F. Không nên làm
- **Không cộng calo vận động vào ngân sách ăn** và không thưởng cây lớn nhanh hơn theo kcal/số hiệp dư (kích thích tập quá sức/ăn bù, đi ngược tinh thần vườn nhỏ).
- **Không làm camera AI đo calo hay chấm form trực tiếp bằng điện thoại ở giai đoạn này** (sai số khung xương ~29%, tốn pin, tăng dung lượng app vượt trần 40/60 MB, cần dev build phức tạp).
- **Không tích hợp Google Fit API** (đã ngừng hỗ trợ cuối 2026) và **không tích hợp Strava API** (điều khoản 06/2026 cấm đưa dữ liệu vào AI và cấm gộp phân tích).
- **Không làm mạng xã hội, bảng xếp hạng hay phạt mất chuỗi (streak freeze trả phí)** — dễ tạo áp lực và rủi ro lộ dữ liệu sức khỏe theo Luật 91/2025/QH15.
- **Không tự tạo API kết nối riêng lẻ từng hãng (Garmin/Fitbit/Samsung SDK)** trước khi khai thác xong 2 cửa chung HealthKit + Health Connect (tránh tốn phí kiểm định CASA $500–4.500).
- **Không mở tự do thêm bài ngoài bộ lọc an toàn** hoặc để LLM tự bịa số hiệp/tạ/MET.

---

#### G. Một ý tưởng "khác biệt" hợp người Việt
**«Hôm nay đổi kèo» — 1 chạm chuyển buổi theo đúng bối cảnh sinh hoạt Việt Nam:**
Lý do bỏ tập phổ biến nhất của dân văn phòng/sinh viên VN là biến cố đột xuất: **18h phòng gym đông nghẹt mất hết rack/máy**, **ở phòng trọ/chung cư tầng trên sợ ồn** (không nhảy được), **trời mưa kẹt ở nhà**, hoặc **chỉ rảnh 15 phút sau tăng ca**. Ngay đầu màn «Xem buổi hôm nay», đặt 1 hàng chip chuyển nhanh cho **duy nhất hôm nay** (không sửa hồ sơ, không mất lịch tuần):
- *Đủ máy* · *Gym đông (chỉ tạ đơn/dây)* · *Phòng trọ không ồn (không nhảy, thảm 2m²)* · *Rảnh 15 phút*.

Backend giữ nguyên nhóm chuyển động của buổi, lọc lại bài bằng `select_exercises` (thêm thuộc tính `low_noise: bool` trong `exercises.json`), tự co số bài/hiệp nếu chọn 15 phút và vẫn tính trọn vẹn ngày tưới vườn. Chưa đối thủ quốc tế nào đóng gói sẵn ngữ cảnh «phòng trọ không ồn / gym giờ cao điểm» thành đúng 1 chạm mà vẫn giữ mạch tiến bộ và kết nối ăn uống như Nyxara Fit.

---

## Bài độc lập: Grok

#### A. Kết luận 5 dòng

1. Nyxara đang thắng ở an toàn, tăng tải và nối ăn–tập; thua thị trường ở **buổi hôm nay cứng theo hồ sơ**, hướng dẫn không có video đã duyệt, và trải nghiệm lúc tập (nghỉ đếm lên, không giữ màn, không màn khoá).
2. Hiện trạng Claude phần lớn đúng: nơi tập là trường hồ sơ, kho 60 bài, 3 link video / 0 đã duyệt, chưa HealthKit/Health Connect, Expo Go, không `eas.json`.
3. Trước beta 29/12 (đã dời từ 22/12): nút «Hôm nay tập ở đâu / còn bao nhiêu phút», giữ màn + đếm ngược nghỉ + rung/chuông, duyệt vài video bài hay dùng.
4. HealthKit/Health Connect làm sau EAS: **ghi buổi Nyxara**, đọc buổi/năng lượng/bước để hiện, **không cộng calo vận động vào ngân sách ăn**.
5. Khác biệt hợp người Việt: một chạm «ở nhà / gym / công viên + 15/30/45 phút», giữ tiến độ theo nhóm động tác, vườn không phạt.

#### B. Đối thủ/chuẩn thị trường

| Tính năng | Ai làm | Nguồn |
|---|---|---|
| Nhiều nơi tập, mỗi nơi một bộ dụng cụ; đổi hôm nay không sửa kế hoạch | Fitbod | [My Plan](https://help.fitbod.me/hc/en-us/articles/34336407191191-My-Plan) · [Session mods](https://help.fitbod.me/hc/en-us/articles/38318585683991-Customizing-Today-s-Workout) |
| Thời lượng 15–90 phút, co số bài | Fitbod | [Duration](https://help.fitbod.me/hc/en-us/articles/43488199311767-How-long-are-Fitbod-workouts-and-can-I-make-them-shorter) |
| «Adapt session»: ít giờ, không dụng cụ, tập yên | Freeletics | [Adapt bodyweight](https://help.freeletics.com/hc/en-us/articles/360003933780-Adapt-your-Bodyweight-training-session) |
| Buổi 5–50 phút, nhà/gym/ngoài trời, video HLV | Nike Training Club | [NTC UK](https://www.nike.com/gb/ntc-app) |
| Lọc thời lượng + dụng cụ, lớp 5–90 phút | Peloton | [Filter classes](https://support.onepeloton.com/s/article/360000679443-Bookmark-Filter-Sort-and-Search-Peloton-Classes?language=en_US) |
| Buổi 5–45 phút; người lớn tuổi 10–12 phút, ghế hỗ trợ | Apple Fitness+ | [Fitness+](https://www.apple.com/apple-fitness-plus/) · [Older adults](https://fitness.apple.com/us/program/workouts-for-older-adults/1562415709) |
| Team theo nhà/gym, 30–60 phút | Ladder | [Teams](https://www.joinladder.com/help-center/teams) |
| Nghỉ đếm ngược, Live Activity màn khoá, ghi hiệp không mở máy | Hevy | [Live Activity](https://help.hevyapp.com/hc/en-us/articles/35649846517399-How-to-Use-Hevy-s-Live-Activity-on-iOS-and-Android) · [Rest timer](https://www.hevyapp.com/features/workout-rest-timer/) |
| Ghi buổi lên Apple Health / Health Connect | Hevy, Fitbod | [Hevy Health](https://help.hevyapp.com/hc/en-us/articles/45666678112663-How-to-Use-Hevy-Limiting-the-Health-Data-I-Share) · [Fitbod Apple Health](https://help.fitbod.me/hc/en-us/articles/360047357794-Apple-Health) |
| Đọc bước, buổi, kcal đốt, cân | Wao (VN) | [wao.vn](https://wao.vn/) · [Privacy](https://wao.vn/privacy) |
| Cộng calo tập vào ngân sách ăn (mặc định) | MyFitnessPal | [Exercise calories](https://support.myfitnesspal.com/hc/en-us/articles/360032623851-Why-your-daily-nutrient-values-and-calorie-goal-change-when-you-log-exercise) |
| Google Fit API hết hỗ trợ cuối 2026 | Google | [Fit migration](https://developer.android.com/health-and-fitness/health-connect/migration/fit) |
| Samsung Health → Health Connect | Samsung | [Mapping](https://developer.samsung.com/health/blog/en/accessing-samsung-health-data-through-health-connect) |

#### C. Điểm yếu hiện tại

Hiện trạng Claude **đúng** các điểm chính. Bổ sung: `setting` còn `park`/`other`, catalog chỉ `gym|home`; tiến độ tăng tải theo `exercise_id` nên đổi bài là mất chuỗi; nghỉ là đồng hồ **đếm lên**.

**Chức năng**

| Vấn đề | Bằng chứng | Mức |
|---|---|---|
| Nơi tập + dụng cụ khoá lúc tạo lộ trình | `profile.py:91,110-111`; `training_plan.py:246-247` | P0 |
| Không chọn 10/20/45 phút; khung bài cố định | `planning.py:5-29` | P0 |
| Đổi bài vẫn lọc dụng cụ hồ sơ, không «máy đang bận» | `exercise_swaps.py:28-31` | P1 |
| Tăng tải theo `exercise_id`, đổi nơi tập dễ đứt chuỗi | `exercise_swaps.py:128-138` | P1 |
| 0/60 video hiện cho người dùng (API ẩn chưa duyệt) | `exercises.json` 3 URL, 60 `video_verified: false`; `exercise_guides.py:43` | P0 |
| Kho 60 bài; bản nháp 90 chưa vào sản phẩm | đếm `exercises.json` / `exercises_expansion_draft.json` | P1 |
| Chưa HealthKit / Health Connect; Expo Go; không `eas.json` | `package.json:13`; glob `eas.json` = 0; `AGENTS.md:131` | P1 (sau beta) |
| Buổi 0 hiệp đã sửa: `complete` chỉ khi có hiệp | `workout.py:103-104` | giữ |

**Giao diện**

| Vấn đề | Bằng chứng | Mức |
|---|---|---|
| Màn tập web ~52KB, nhiều lớp list/bài/nghỉ | `workout-page.tsx` 53458 byte; list `:421-478` | P1 |
| Nghỉ đếm lên, không mốc nghỉ, không chuông | `workout-clock.ts:8-12`; `workout-page.tsx:510-515` | P1 |
| Không giữ màn hình khi tập | không có `keep-awake` / Wake Lock | P1 |
| Expo có rung khi ghi hiệp; web không | `workout-session.tsx:121-123` | P2 |
| Trong buổi chỉ ảnh tĩnh; video (nếu có) nằm trang hướng dẫn | `workout-page.tsx:497`; `exercise-screen.tsx:154-155` | P1 |
| Đơn giản: mỗi lượt phải xác nhận; nghỉ thêm radio | `workout-session.tsx:77-79`; `workout-page.tsx:595-599` | P1 |
| Checklist % + nhiều nút phụ, lệch «ít bước» | `workout-page.tsx:426-477` | P2 |

**Nên giữ:** sàng lọc + «Bị đau» + 115; code tính MET/tăng tải; `initial_load` / lần trước / `load_reason`; kết thúc sớm; tổng kết + vườn; vận động tự do `/activity-logs`; không cộng calo tập vào calo còn lại (`meals.py:1746`); chế độ Đơn giản chữ lớn.

#### D. Đề xuất xếp hạng

| Ý tưởng | Lợi ích | Công | Khi nào | File chính |
|---|---|---|---|---|
| 3 nút trước buổi: Ở nhà / Gym / Công viên + 15/30/45 phút | Tập được đúng hoàn cảnh hôm nay | M | trước 29/12 | `training_plan.py`, `today_workout.py`, web/Expo workout |
| Đổi bài «thiếu máy / máy bận» theo dụng cụ buổi này | Không kẹt giữa phòng gym | S | trước 29/12 | `exercise_swaps.py` |
| Giữ màn + nghỉ đếm ngược + rung/chuông hết giờ | Dùng được khi để máy xuống | S | trước 29/12 | `workout-clock.ts`, session web/Expo; `expo-keep-awake` |
| Duyệt 8–12 video bài hay dùng, phát ngay trong buổi | Người mới làm theo được | M | trước 29/12 nếu kịp duyệt | admin guides, session UI |
| Đơn giản: «Xong một lượt» một chạm, xác nhận chỉ khi kết thúc/đau | Bớt bước cho người lớn tuổi | S | trước 29/12 | `workout-session.tsx`, `workout-page.tsx` |
| Hồ sơ nơi tập lưu sẵn (Nhà / Gym A) | Đổi chỗ một chạm như Fitbod | M | tháng 1 | profile + plan |
| Tăng tải theo `pattern` khi đổi biến thể nhà↔gym | Không mất tiến độ | M | tháng 1 | `exercise_swaps.py`, `progression.py` |
| EAS dev build + ghi buổi lên Health | Có mặt trên đồng hồ/Health | L | tháng 1 | `apps/mobile`, store buổi |
| Đọc bước/buổi Health, hiện phút; kcal ghi nguồn | Khỏi ghi tay đi bộ | M | tháng 1–2 | activity + daily meals |
| Live Activity / thông báo nghỉ màn khoá | Ngang Hevy/Strong | L | sau | native iOS/Android |
| Duyệt nốt kho nháp, thêm bài nhà không dụng cụ | Đủ bài khi «ở nhà 15 phút» | M | tháng 1 | fixtures + admin |

#### E. Apple Health / Health Connect

**Thứ tự:** EAS + dev build → xin quyền từng loại → **ghi** buổi Nyxara → **đọc** buổi/năng lượng/bước để hiện → sau đó mới cân nhắc nhịp tim.

**Ghi:** `HKWorkout` / `ExerciseSessionRecord` (sức mạnh hoặc vận động tự do), thời gian bắt đầu–kết thúc, năng lượng **ước tính** Nyxara. Id ổn định = `workout_id`. iOS: `HKMetadataKeySyncIdentifier` + `SyncVersion` ([Apple](https://developer.apple.com/documentation/healthkit/hkmetadatakeysyncidentifier)). Android: `metadata.clientRecordId` ([Google](https://developer.android.com/health-and-fitness/health-connect/experiences/workouts)).

**Đọc (tối thiểu):** buổi tập, năng lượng hoạt động, bước. Cân chỉ khi người dùng muốn đồng bộ hồ sơ. **Chưa đọc nhịp tim** ở bản đầu (Wao cũng không đọc nhịp, [privacy](https://wao.vn/privacy)). Không GPS, không đường chạy.

**Chống trùng:** nền tảng **không** gộp hai `HKWorkout`/`ExerciseSessionRecord` trùng giờ ([HealthKit statistics chỉ quantity](https://developer.apple.com/documentation/healthkit/hkstatisticsquery); [Health Connect aggregate chỉ Activity/Sleep](https://developer.android.com/health-and-fitness/health-connect/aggregate-data)). Luật Nyxara: nếu Health đã có buổi chồng giờ với buổi Nyxara → một dòng nhật ký, kcal hiện **một nguồn** (mặc định số Nyxara, người dùng chọn đồng hồ), không cộng. Không nhập lại buổi Nyxara vừa ghi. Không ghi đè dữ liệu đồng hồ.

**Hiển thị calo:** «Calo còn lại = mục tiêu − đã ăn». Cạnh đó: «Vận động ước tính ~X kcal (Nyxara)» hoặc «theo đồng hồ». **Giữ luật không cộng vào ngân sách ăn** — MET và đồng hồ đều sai số lớn; MFP cộng vào dễ ăn bù quá tay.

**Quyền:** đồng ý riêng, giải thích trước hộp thoại hệ thống, tắt được từng loại, không gửi Health sang LLM, không log nội dung. Web/PWA không đọc Health máy; xem số đã đồng bộ từ điện thoại.

**Thư viện:** `@kingstinct/react-native-healthkit` + `react-native-nitro-modules`; `react-native-health-connect` **5.x** (repo đang RN 0.88.1; 6.x cần RN ≥ 0.89, [npm](https://www.npmjs.com/package/react-native-health-connect)). Cần `eas.json` + development build. Không dùng Google Fit API.

#### F. Không nên làm

- Camera đếm reps / đo kcal; sai số lớn, tốn pin, rủi ro riêng tư.
- Mặc định «tập xong được ăn thêm».
- Streak phạt, bảng xếp hạng, feed xã hội.
- App Apple Watch / Wear OS trước khi điện thoại ghi buổi mượt.
- Tích hợp Strava, Garmin API, Samsung SDK riêng khi Health Connect đã chuyển buổi.
- Hứa «calo chính xác» từ ảnh hoặc đồng hồ.
- Video YouTube chưa duyệt giấy phép.
- Nhồi HealthKit vào Expo Go.

#### G. Ý tưởng khác biệt

**«Hôm nay mình tập ở đâu, còn mấy phút?»** — một màn, tối đa hai lựa chọn, backend xếp lại buổi theo dụng cụ chỗ đó, giữ tiến độ theo nhóm động tác (squat nhà vẫn nối squat gym), xong thì vườn được tưới dù buổi 15 phút. Fitbod/Freeletics làm được phần đổi chỗ; họ không gắn bữa Việt + cây không phạt + chế độ Đơn giản cho cả nhà. Đó là chỗ Nyxara thắng được người tập lai nhà–gym–công viên ở Việt Nam.

---

## Vòng 2: Codex

#### 1. Chốt sáu điểm tranh luận

**a. Trước beta — đồng ý Claude.** Chỉ sửa lỗi an toàn, tính đúng và vi phạm chế độ Đơn giản. Chọn nơi, thời lượng, prefill, đếm ngược và video đều sang tháng 1. `05-chat-ai.md:7` còn quy định bốn việc chat đầu là điều kiện mở beta.

**b. Health — đọc trước, phản đối Grok.** Người dùng cần thấy vận động từ đồng hồ trong Nyxara trước. Ghi trước khi có khả năng đọc và đối chiếu sẽ tạo nguy cơ trùng buổi ngay từ phiên bản đầu.

**c. Nguồn năng lượng — điều chỉnh quan điểm vòng 1.** Giữ Nyxara mặc định theo quyết định đã chốt tại `02-thi-truong.md:213`. Khi kết nối, cho người dùng chọn ưu tiên Health.

| Nguồn ngày | Công thức tiêu hao ước tính |
|---|---|
| Nyxara | BMR × 1,2 + MET thuần |
| Health có dữ liệu hoạt động cả ngày | BMR + active kcal |
| Health thiếu dữ liệu | Báo thiếu, dùng Nyxara cho cả ngày nếu cần |

Hai nền tảng đều định nghĩa active kcal loại trừ năng lượng nghỉ ([Apple](https://developer.apple.com/documentation/healthkit/hkquantitytypeidentifier/activeenergyburned), [Android](https://developer.android.com/reference/kotlin/androidx/health/connect/client/records/ActiveCaloriesBurnedRecord)). **Không nhân 1,2 rồi cộng active kcal**, không cộng thêm MET, không thay đổi ngân sách ăn. Chỉ có dữ liệu một buổi chưa đủ để đại diện cả ngày.

**d. Ghi Health — mặc định tắt, ban đầu không kèm kcal.** Nếu đồng hồ đã ghi cùng buổi thì bỏ qua cả việc xuất workout để tránh nhân đôi thời lượng. Đồng hồ có thể đồng bộ muộn nên chưa thấy bản ghi không chứng minh người dùng không đeo đồng hồ.

**e. Tiến độ — giữ theo bài và biến thể.** Dùng `pattern` để chọn bài thay thế và thống kê tính đều đặn. Chỉ chạy `next_load` trên lịch sử cùng `exercise_id` và biến thể tải tương thích. Bài mới tự đặt mức, tuyệt đối không quy đổi kg giữa máy và tạ tay.

**f. API tối thiểu — bốn trường tùy chỉnh theo buổi.**

- Input gồm `setting`, `equipment[]`, `duration_minutes`, `quiet`, kèm `plan_id`, `day`, `revision` hiện có.
- Backend lọc an toàn và thẻ `low_noise` đã duyệt, xếp bài theo thời gian gồm cả nghỉ, khôi phục mức từng bài. Trả `exercises`, `estimated_minutes`, `omitted_patterns`, `change_reasons`.
- FE hiển thị bản xem trước và xác nhận. Chỉ lưu vào buổi hôm nay, giữ nguyên hồ sơ và lịch tuần.

#### 2. Danh sách chốt

##### Trước beta 29/12 — chỉ sửa lỗi

| Việc | Tiêu chí xong |
|---|---|
| 1. Vá `add_exercise` | 100% ca vi phạm bộ lọc bị chặn, tối đa 8 bài như lịch tuần |
| 2. Sửa thời gian hiệp | Hai hiệp 30 giây, nghỉ 60 giây chỉ tính 60 giây tập khi có đủ mốc |
| 3. Sửa Đơn giản | Mỗi bước ≤2 lựa chọn, xác nhận thay đổi trên cả hai nền tảng |
| 4. Ghim Bị đau trên web | Thấy và bấm được không cần cuộn khi tập/nghỉ |

##### Tháng 1 — theo thứ tự

| Việc | Tiêu chí xong |
|---|---|
| 1. Đổi hoàn cảnh buổi | Nhà/Gym × 10/20/45 phút, lọc không ồn, không đổi lịch tuần |
| 2. Đổi bài và giữ tiến độ | Gym → Nhà → Gym khôi phục đúng mức cũ |
| 3. Ghi hiệp nhanh | Một chạm ghi như hiệp trước, sửa/xóa được |
| 4. Nghỉ thông minh | Đếm ngược, rung/âm tùy chọn, quay lại app vẫn đúng giờ |
| 5. Hướng dẫn tại chỗ | 15 bài có video duyệt và lỗi thường gặp |
| 6. Health chỉ đọc | Hai máy thật, đồng bộ lại ba lần vẫn một buổi, không cộng trùng kcal |

**Đính chính:** Android dùng `react-native-health-connect` 5.x với RN 0.88.1, không cần plugin `expo-health-connect` riêng. [Tài liệu chính thức](https://matinzd.github.io/react-native-health-connect/docs/get-started) xác nhận.

Chưa kiểm thử native trên máy thật. Repo giữ nguyên, không sửa file.
---

## Vòng 2: Antigravity

##### Trả lời tranh luận chéo (a–f)

**a. Trước beta 29/12:** **Đồng ý với Claude** — rút đề xuất prefill và đếm ngược của tôi sang tháng 1. Luật `AGENTS.md:114` đã khóa 5 việc chat AI trước 29/12, nên phần tập luyện trước beta chỉ sửa 4 lỗi đúng/an toàn (P0) để không chệch tiến độ.

**b. Apple Health / Health Connect:** **Đồng ý đọc trước** (Codex, Claude, Antigravity), không đồng ý ghi trước (Grok). Đọc trước giải quyết ngay nỗi đau lớn nhất (tự gom chạy bộ/đi bộ/pickleball vào nhật ký và vườn), còn ghi trước dễ nhân đôi vòng Hoạt động khi người dùng đeo đồng hồ song song.

**c. Nguồn mặc định & công thức chống tính hai lần hệ số hoạt động:** **Đồng ý giữ ngân sách ăn tách biệt (`calc_targets`), không cộng calo vận động.** Với tiêu hao quan sát (`energy.py:62-66`), có 2 mô hình sạch tránh nhân đôi hệ số `1,2`:
- *Đọc theo từng buổi (nên làm đợt đầu):* giữ `BMR × 1,2 + Σ buổi` (chồng giờ thì giữ 1 nguồn: mặc định Nyxara, cho chọn «Ưu tiên đồng hồ» như `02-thi-truong.md §9`). Không bị sai khi người dùng tháo đồng hồ nửa ngày.
- *Nếu sau này dùng tổng `activeEnergy` cả ngày từ đồng hồ:* phải bỏ `1,2`, tính `BMR + activeEnergy` (chỉ áp dụng khi ngày đó có dữ liệu đồng hồ; bỏ MET chồng giờ).

**d. Ghi buổi Nyxara vào Health có kèm kcal không?** **Đồng ý Codex + Antigravity:** tính năng ghi ngược **mặc định TẮT**; khi bật, đợt đầu **chỉ ghi buổi tập (thời gian + loại môn)** kèm `clientRecordId` / `HKMetadataKeySyncIdentifier`, **chưa ghi kcal MET** để tránh đổ sai số ước tính vào Health và tránh nhân đôi với đồng hồ.

**e. Tiến độ khi đổi nơi tập:** **Đồng ý Codex + giữ phần gợi ý nhẹ của tôi**; không quy đổi tạ tự động theo nhóm động tác (Claude, Grok) vì khác cơ học/đòn bẩy, dễ quá tải. Giữ `next_load` theo từng `exercise_id`, tự khôi phục `prescription` cũ nếu bài thay đã từng tập; nếu chưa từng tập chỉ nhắc tham chiếu để người tập tự chốt, và đánh dấu buổi rút gọn không bị tính tụt tải.

**f. Bản đầu tối thiểu «Hôm nay tập ở đâu · mấy phút · không ồn»:**
- **API đầu vào** (chỉ áp dụng cho buổi hôm nay, không sửa `HealthProfile`): `setting` (`gym|home|park`), `duration_min` (`15|30|45`), `quiet_only: bool`, `equipment_override: list[str] | None`.
- **Backend tính:** lọc bài bằng `select_exercises` (thêm cờ `low_noise` trong `exercises.json`, giữ chặt lọc `caution`/khớp đau), co số bài/hiệp theo `duration_min` tính cả nghỉ, khôi phục mức tập cũ theo `exercise_id`, gắn cờ `adapted` (không phạt `next_load`), trả `TodayWorkout` trọn vẹn.
- **FE chỉ hiển thị:** dải lựa chọn nhận từ backend trước nút «Bắt đầu tập» và danh sách bài đã xếp — không tự lọc bài hay tính phút.

---

##### Danh sách chốt

#### 1. Trước beta 29/12 (chỉ sửa lỗi)
1. **Vá lọc an toàn `add_exercise` (`today_workout.py:348-364`):** dùng chung bộ lọc sàng lọc/khớp đau/dụng cụ và trần 8 bài; *xong khi* test tích hợp chặn được bài trái `caution`/đau khớp/vượt 8 bài.
2. **Sửa cộng dồn thời gian hiệp khi ghi lúc nghỉ (`workout.py:576-581`):** cập nhật lại mốc thời gian khi `record_set` từ pha `rest`; *xong khi* test 2 hiệp 30s + nghỉ 60s trả đúng 60s (không phải 150s).
3. **Đưa chế độ Đơn giản về đúng ≤2 nút & xác nhận mở lại (`workout-session.tsx`, `workout-page.tsx`):** bỏ Switch/checkbox «Kết thúc sớm» trên màn đang tập, thêm xác nhận khi bấm `reopen`; *xong khi* mọi bước Đơn giản có ≤2 điều khiển chính, nút ≥56px.
4. **Ghim rõ nút «Bị đau» & sửa thanh tiến độ web (`workout-page.tsx`):** đưa «Bị đau» luôn trong tầm chạm và vẽ tiến độ theo `sets_completed > 0`; *xong khi* nhảy sang bài 3 không đánh dấu bài 1–2 đã xong.

#### 2. Tháng 1 (theo thứ tự)
1. **Ghi hiệp 1 chạm + sửa/xóa hiệp (`workout-page.tsx`, `workout-session.tsx`, `workout-clock.ts`):** prefill reps/tạ hiệp trước, stepper ±, nối `update_set`/`delete_set`; *xong khi* ghi hiệp 2 mất ≤1 chạm và sửa/xóa đồng bộ đúng trên web + Expo.
2. **Nghỉ đếm ngược + giữ sáng màn hình + hướng dẫn tại chỗ:** mốc nghỉ từ backend, rung/âm hết giờ, `expo-keep-awake`/Wake Lock, mở nhanh `steps` + `common_mistake`; *xong khi* hết giờ báo rung/âm đúng ±1s và không rời màn tập.
3. **«Hôm nay đổi kèo» (nơi tập · 15/30/45 phút · không ồn · đổi bài thiếu máy):** override theo buổi không phá lịch tuần, khôi phục mức cũ theo `exercise_id`; *xong khi* đổi gym↔nhà 1 chạm vẫn giữ `plan.id` tuần và tưới được vườn.
4. **Mở rộng kho + video ngắn duyệt sẵn:** bổ sung bài kéo không dụng cụ, duyệt nhập kho nháp và 15–30 video ngắn có giấy phép; *xong khi* 100% buổi «nhà không ồn 15 phút» đủ bài và phát được video trong buổi.
5. **Apple Health & Health Connect (chỉ đọc) qua Dev Build:** `eas.json`, `@kingstinct/react-native-healthkit`, `react-native-health-connect` 5.x, bảng `activity_sessions` chống trùng theo khung giờ + đồng ý riêng; *xong khi* nhập được buổi + `activeEnergy` trên máy thật iOS/Android, 0 tính trùng với buổi Nyxara và không đổi ngân sách ăn.
6. **Ghi buổi Nyxara lên Health (mặc định tắt, chỉ ghi buổi không ghi kcal) + màn khoá:** đồng bộ 2 chiều bằng ID ổn định; *xong khi* mở lại/sửa buổi không tạo bản ghi trùng trên Apple Health/Health Connect.

---

## Vòng 2: Grok

### Báo cáo chốt: Tập luyện Nyxara Fit (vòng 2)

Ngày kiểm: 19/12/2026. Phạm vi: chỉ đọc code + đối chiếu 4 bản phản biện. Beta kín: **29/12/2026**. `AGENTS.md:114-116` khóa trước beta **đúng 5 việc chat** ở `docs/product/05-chat-ai.md` §5. Việc tập luyện trước 29/12 chỉ được là **sửa lỗi đúng/an toàn**.

---

#### 1. Kết luận

Nyxara giữ được sàng lọc, «Bị đau», 115, tăng tải bằng code, vườn không phạt, và **không cộng calo vận động vào calo còn lại** (`meals.py:1746`: `goal - calories`). Phần thua thị trường nằm ở ba chỗ đo được: buổi hôm nay khóa theo hồ sơ, API thêm bài giữa buổi bỏ lọc an toàn, và số phút/kcal bị cộng dồn khi ghi hiệp lúc nghỉ.

Trước 29/12: sửa 5 lỗi ở mục 4. Tháng 1: ghi hiệp nhanh → nghỉ đếm ngược → đổi hoàn cảnh buổi → giữ mức khi đổi bài → video → Health đọc → Health ghi.

---

#### 2. Hiện trạng đã kiểm trong code

| Hạng mục | Kết quả kiểm | Bằng chứng |
|---|---|---|
| Nơi tập | Trường hồ sơ `setting` ∈ {gym, home, park, other}; catalog chỉ `gym` hoặc `home` | `profile.py:91,110-111` |
| Lập lộ trình | Dùng `health.catalog_setting` + `health.equipment` lúc tạo tuần | `training_plan.py:245-252` |
| Khung buổi | 2–3 ô/`pattern`, không có phút | `planning.py:5-29` |
| Đổi bài | Lọc lại theo hồ sơ, không theo buổi hôm nay | `exercise_swaps.py:28-31` |
| Thêm bài vào lịch tuần | Có lọc + trần 8 | `training_plan.py:547-557` |
| Thêm bài giữa buổi (`add_exercise`) | Chỉ kiểm tồn tại + chưa trùng; **không** lọc, **không** trần 8 | `today_workout.py:348-364`; `today_workout.py` không có `MAX_SESSION_ITEMS` |
| UI gọi `add_exercise` / `update_set` / `delete_set` | 0 chỗ trên web và Expo | `rg` `apps/web`, `apps/mobile` |
| Kho bài | 60 bài: gym 25, home 20, gentle 15; 41 bài cả hai nơi; 18 bài `equipment: []` | đếm `data/fixtures/exercises.json` |
| Video | 3 URL, 60/60 `video_verified: false`; API trả `null` nếu chưa duyệt | `exercise_guides.py:43` |
| Bản nháp kho | 90 bài, chưa vào sản phẩm | `exercises_expansion_draft.json` |
| Thời gian hiệp | `record_set` lúc `rest` cộng `now − exercise_started_at`; mốc chỉ reset ở `resume` | `workout.py:569-581,590-591` |
| Trần MET | 20 phút/bài, 120 phút/buổi | `energy.py:20-21,100` |
| Tiêu hao ngày | `BMR × 1,2 + MET ròng` + kcal vận động tự do | `energy.py:62-66,150-157` |
| Mục tiêu ăn | TDEE = BMR × hệ số vận động hồ sơ | `targets.py:90-94` |
| Calo còn lại | Mục tiêu − đã ăn; vận động không cộng vào | `meals.py:1746` |
| Nghỉ trên UI | Đếm lên `mm:ss` từ `rest_started_at` | `workout-clock.ts:8-12` |
| Giữ màn / Health native | Không có keep-awake; không `eas.json`; RN `0.88.1` | glob `eas.json` = 0; `package.json:31` |
| Tăng tải | Đã đối chiếu kg thực tế với kg giao | `progression.py:54-58` |

Luồng đang chạy: sàng lọc → lộ trình tuần → xem buổi → ghi hiệp → nghỉ → tổng kết + vườn. Vận động tự do: `POST /activity-logs` (`tracking.py:64-69`), payload không có giờ bắt đầu/kết thúc (`tracking.py:42-51`).

---

#### 3. Lỗi cụ thể (không phải “UX chưa mượt”)

##### 3.1 P0 — `add_exercise` bỏ lọc an toàn

`today_workout.py:348-364` nhận mọi `exercise_id` có trong kho. Không gọi `select_exercises` (`exercises.py:70-81`: nơi tập, dụng cụ, level, khớp, `caution`). Không loại `pain_exercise_ids`. Không chặn buổi đã 8 bài. Câu giải thích vẫn là `ADDED_EXPLANATION` = «Bài bạn tự thêm, đã lọc theo hồ sơ, sàng lọc và dụng cụ.» (`training_plan.py:43`) — nhãn sai.

Web/Expo chưa gọi action này, nhưng route `workouts.py` đã mở `action: "add_exercise"`. Client khác hoặc bản sau nối UI sẽ thêm được bài chống chỉ định.

**Sửa:** dùng cùng `_addable_exercises` / `select_exercises` như `add_planned_exercise`, cộng trần 8.
**Xong khi:** hồ sơ `caution` hoặc đang đau gối, POST thêm bài level 3 hoặc tải gối cao → 409; buổi 8 bài → 409 với đúng câu trần.

##### 3.2 P0 — ghi hiệp lúc nghỉ cộng dồn thời gian

Web chế độ Chuẩn vẫn hiện form ghi hiệp khi `status === "rest"` (`workout-page.tsx:479`). Nút `resume` chỉ là nút nhỏ «Bỏ qua nghỉ» (`:513`). Nếu người dùng bấm «Ghi hiệp» mà không `resume`:

- Hiệp 1 lúc T0, `exercise_started_at = T0`, giả sử tập 30s → `elapsed = 30`.
- Nghỉ 60s, không `resume`, ghi hiệp 2 lúc T0+90s.
- Code cộng thêm `90s` vì mốc vẫn là T0 → `elapsed = 120s` thay vì ~60s.

`energy.py:100` lấy `elapsed_seconds` (cắt trần 20 phút) để tính MET. Thời gian phình thì kcal buổi phình.

**Sửa:** mỗi lần `record_set` chỉ cộng khoảng từ mốc hiệp hiện tại; vào `rest` thì đóng khoảng; `resume` mở khoảng mới. Sửa/xóa hiệp phải tính lại `elapsed_seconds`.
**Xong khi:** kịch bản 30s + nghỉ 60s + 30s, ghi hiệp 2 không `resume` → `elapsed_seconds` trong khoảng 55–70, không ~120.

##### 3.3 P0 — Đơn giản vượt 2 nút; mở lại buổi không hỏi

Đặc tả `docs/product/03` §4.2: Đang tập chỉ «Xong một lượt · Bị đau». Code thêm Switch/checkbox «Kết thúc sớm»:

- Expo: `workout-session.tsx:107-110`
- Web: `workout-page.tsx:314-316`, và Đơn giản lúc tập vẫn render `endEarly` (`:489`)

Mở lại buổi: `reopenWorkout()` POST ngay, không `askConfirmation` / `requestConfirmation`:

- Web `workout-page.tsx:247-256`, nút `:697` (Chuẩn) và `:705` (Đơn giản)
- Expo `use-workout.ts:225-234`, nút `workout-session.tsx:331,338`

Backend `reopen_workout` (`today_workout.py:417-447`) xóa `finished_at`, đưa buổi về `exercise`. Chạm nhầm là đổi trạng thái đã lưu.

**Sửa:** Đơn giản lúc tập/nghỉ chỉ 2 nút; kết thúc sớm nằm bước xác nhận riêng. Mở lại: hộp «Đồng ý / Quay lại» trên cả hai nền, cả hai chế độ.
**Xong khi:** đếm control trên màn Đơn giản đang tập và đang nghỉ = 2; bấm mở lại chưa gọi `/workouts/today/reopen` cho đến khi xác nhận.

##### 3.4 P0/P1 — «Bị đau» web khó thấy; thanh tiến độ nói dối

Chế độ Chuẩn: `reportPain` dùng class `fit-session-ghost` (`workout-page.tsx:352`), đặt cuối form (`:580`). Expo đã ghim `painAction` cạnh nút chính (`workout-session.tsx:264`).

Thanh trên cùng web (`workout-page.tsx:956-957`) đánh dấu `done` theo vị trí bài (`index + 1 < exercise_number`), không theo hiệp. Nhảy sang bài 3 khi bài 1–2 chưa có hiệp thì 1–2 vẫn `done`. Checklist cùng file đã đọc `sets_completed` (`:450-454`).

**Sửa:** «Bị đau» cùng hàng nút chính, không ghost. `data-state="done"` chỉ khi `session_exercises[i].sets_completed > 0`.
**Xong khi:** từ bài 1 nhảy bài 3, hai ô đầu không `done`.

---

#### 4. Việc trước beta 29/12 (chỉ sửa lỗi)

Làm sau hoặc song song 5 việc chat, không thay 5 việc đó.

| # | Việc | File | Tiêu chí PASS |
|---|---|---|---|
| 1 | Lọc `add_exercise` + trần 8 | `today_workout.py` | Test API: bài ngoài bộ lọc → 409; bài thứ 9 → 409 |
| 2 | Sửa cộng `elapsed_seconds` lúc nghỉ; sửa/xóa hiệp tính lại | `workout.py`, test domain | Kịch bản 30+60+30 không `resume` → elapsed ≈ 60s |
| 3 | Đơn giản ≤2 nút; mở lại có xác nhận | `workout-page.tsx`, `workout-session.tsx`, `use-workout.ts` | Đếm nút = 2; mở lại không POST trước xác nhận |
| 4 | Ghim «Bị đau» web | `workout-page.tsx` | Nút đau hiện cùng nút chính lúc tập và lúc nghỉ Chuẩn |
| 5 | Thanh tiến độ theo hiệp thật | `workout-page.tsx:956-957` | Nhảy bài chưa tập → ô trước không `done` |

Không làm trước 29/12: chọn nơi/phút, prefill, đếm ngược nghỉ, video, HealthKit.

---

#### 5. Chốt tranh luận a–f

**a. Phạm vi trước beta.** Đồng ý Claude/Codex/Antigravity. Rút đề xuất vòng 1 của tôi (chọn nơi + phút trước beta): trái `AGENTS.md:114`.

**b. Health đọc trước.** Chưa đọc thì không biết đồng hồ đã ghi buổi trùng giờ. Ghi trước dễ nhân vòng Hoạt động.

**c. Nguồn calo vận động.** Giữ chốt `02-thi-truong.md:213`: mặc định số Nyxara, người dùng chọn ưu tiên Health, không cộng hai nguồn.

Công thức tiêu hao ngày (chỉ để hiện, không đổi mục tiêu ăn):

- Chưa nối Health, hoặc người dùng giữ nguồn Nyxara: giữ `BMR×1,2 + MET` (`energy.py:65`).
- Người dùng chọn Health **và** có active kcal cả ngày: `BMR + activeEnergyBurned` / `ActiveCaloriesBurnedRecord`. Không nhân 1,2. Không cộng MET. Không cộng bước. Không dùng `TotalCaloriesBurned` (gồm nền).
- Thiếu mẫu Health: hiện «Chưa có dữ liệu», không hiện 0. HealthKit không báo đã từ chối quyền đọc.

Calo còn lại vẫn `mục tiêu − đã ăn`.

**d. Ghi buổi vào Health.** Mặc định tắt. Bản đầu chỉ giờ bắt đầu/kết thúc + loại buổi + id ổn định. Không ghi kcal. Nếu Health đã có buổi chồng giờ với buổi Nyxara: không xuất. Id: iOS `HKMetadataKeySyncIdentifier` + `SyncVersion`; Android `metadata.clientRecordId` = id buổi Nyxara.

**e. Tiến độ khi đổi nơi.** Tăng tải theo `exercise_id`. Không quy đổi kg máy ↔ tạ tay. `pattern` chỉ để chọn bài thay. Được hiện «mức tham chiếu» (số lần / cảm giác), không đưa kg máy vào `next_load` của bài tạ tay. Hiện `swap_current_exercise` gán `choice.prescription` (`exercise_swaps.py:42-43`) — thường là mức khởi tạo, không phải mức cũ của bài thay thế.

**f. API «Hôm nay đổi kèo» (tháng 1).**

Request (theo buổi, không PATCH hồ sơ): `setting` (`home` | `gym` | `park`), `equipment` (mảng id dụng cụ chỗ đó), `duration_minutes` (15 | 30 | 45), `quiet` (bool).

Backend: `select_exercises` với setting/equipment buổi này + lọc `caution`/khớp/`pain_exercise_ids`; nếu `quiet` thì bỏ bài chưa duyệt `low_noise` (kho **chưa có** trường này — phải thêm và duyệt); co số bài/hiệp để `estimated_minutes` gồm nghỉ ≤ `duration_minutes`; giữ các `pattern` của buổi lịch nếu còn bài hợp lệ.

Response: `exercises[]`, `estimated_minutes`, `omitted_patterns[]`, `change_reasons[]`. FE xem trước + xác nhận. Không tăng `health.revision`, không tạo lộ trình tuần mới.

Thư viện Health khi làm: `@kingstinct/react-native-healthkit`; `react-native-health-connect` **5.x** (6.x cần RN ≥ 0.89; repo đang 0.88.1). Bắt buộc dev build. Web chỉ hiện số đã đồng bộ.

---

#### 6. Tháng 1, đúng thứ tự

Ưu tiên Antigravity: mọi buổi đều ghi hiệp và nghỉ; đổi hoàn cảnh đứng sau hai việc đó.

| # | Việc | Xong khi |
|---|---|---|
| 1 | Prefill reps/tạ từ hiệp liền trước hoặc `previous_sets`; nối UI `update_set`/`delete_set` | Ghi hiệp 2 không gõ lại 2 ô; sửa/xóa hiệp nhầm được trên web và Expo; `elapsed_seconds` đổi theo |
| 2 | Nghỉ đếm ngược theo `rest_seconds` backend; ±15s; rung/chuông hết giờ; giữ màn (`expo-keep-awake` / Wake Lock) | Hết mốc có báo; màn không tắt khi `exercise`/`rest` |
| 3 | API đổi hoàn cảnh buổi như mục 5f | Hồ sơ gym, chọn nhà + 15 phút → buổi mới; `GET` lộ trình tuần không đổi ngày/bài các buổi khác |
| 4 | «Máy bận»: swap theo `equipment` buổi này; nếu `exercise_id` đã có lịch sử thì khôi phục prescription cũ | Swap không trả bài cần máy đã bỏ; quay lại bài từng tập không bắt `initial_load`; không điền kg máy sang bài tạ tay |
| 5 | Duyệt ≥12 video bài hay dùng, phát trên màn tập | `GET` guide trả `video_url` khác `null` cho ≥12 id; `video_verified: true` |
| 6 | EAS dev build + đọc Health: buổi, active kcal | Tổng ngày một nguồn; hai buổi chồng giờ không cộng hai lần kcal; bỏ qua bản ghi `com.nyxara.fit` |
| 7 | Ghi buổi Nyxara vào Health, mặc định tắt, không kcal | Gửi lại cùng id không tạo buổi thứ hai; không xuất nếu đồng hồ đã ghi cùng khung giờ |

---

#### 7. Không làm

- Camera đếm reps / đo kcal.
- Cộng calo vận động vào ngân sách ăn.
- Mặc định lấy số đồng hồ đè số Nyxara (trái `02:213`).
- Ghi kcal MET vào Health khi đồng hồ đang đo.
- Google Fit API, Strava, SDK Samsung/Garmin riêng trước khi xong HealthKit + Health Connect.
- `react-native-health-connect` 6.x trên RN 0.88.1.
- HealthKit trong Expo Go.
- Video YouTube chưa duyệt giấy phép.
- Streak phạt, bảng xếp hạng kcal.

---

#### 8. Việc Claude giao vòng 2 — đối chiếu

| # | Việc Claude nêu | Kết quả kiểm lại |
|---|---|---|
| 1 | `add_exercise` không lọc | Đúng, `today_workout.py:348-364` |
| 2 | Cộng dồn thời gian lúc nghỉ | Đúng, `workout.py:576-581` + form web lúc `rest` `:479` |
| 3 | Đơn giản >2 nút | Đúng, Switch `:107-110`, checkbox web `:314-316` |
| 4 | Health Connect 5.x | Đúng, RN `0.88.1` |
| 5 | Luật 5 việc chat | Đúng, `AGENTS.md:114-116` |

Bổ sung đã kiểm: mở lại không xác nhận; thanh tiến độ web theo vị trí chứ không theo hiệp; `add_exercise` không có trần 8.
