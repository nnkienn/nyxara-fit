# Giao việc Nyxara Fit cho Codex (bàn giao 13/12/2026)

Claude hết hạn mức tuần. File này để chủ sản phẩm tự giao từng phần cho Codex. Làm theo thứ tự ở §3. Mỗi đợt có prompt dán thẳng
được (kèm khối **Luật chung** ở §2). Phân tích kỹ thuật AI đầy đủ ở [CLAUDE.md](../CLAUDE.md), mục «Rà soát kỹ thuật AI».

## 0. Tình trạng lúc bàn giao

- `main` local ở `41fcc81`, đi trước `origin/main` 3 commit (billing, ops, merge). **Chưa push.**
- Chưa commit: `CLAUDE.md` (phân tích AI, triển khai, theo dõi) và file này. **Commit hai file này trước khi giao đợt K trở đi**,
  vì worktree mới của Codex chỉ thấy file đã commit:
  `git add CLAUDE.md docs/giao-codex.md && git commit -m "docs: record AI technique review and Codex handoff"` (kèm trailer).
- Dev stack: API `127.0.0.1:18096`, web `127.0.0.1:3105`, DB đã lên `0027_product_events`.
- **Đang tự chạy** (runner trong `.worktrees/`, hết lượt thì tự chờ rồi resume; xem `.worktrees/queue.status`):

| Việc | Worktree / nhánh | Kết quả ghi ở |
|---|---|---|
| F: 40 món nháp + lệnh `review_dishes` + ảnh cân web | `.worktrees/dishes-f` · `codex/dishes-f` | `.worktrees/dishes-f.result.md` |
| G: món nhà mình (công thức cá nhân), migration `0028_personal_recipes` | `.worktrees/recipes-g` · `codex/recipes-g` | `recipes-g.result.md` |
| H: bài tính bằng giây, kỷ lục + biểu đồ, ghi hiệp offline, migration `0029_timed_sets` | `.worktrees/workout-h` · `codex/workout-h` | `workout-h.result.md` |
| Nghiên cứu ~200 món (chỉ đọc, tra web) | repo gốc | `.worktrees/dish-research.result.md` |
| Rà soát kỹ thuật AI (chỉ đọc, tra web) | `.worktrees/photo-eval-i` | `.worktrees/photo-ai-review.result.md` |

  **Từ 13/12 tối, chủ sản phẩm cho Codex làm trực tiếp trên `main`** (không tạo worktree mới, được commit sau khi test PASS,
  không push). Runner `.worktrees/codex-main-queue.sh` chờ 5 việc trên xong rồi chạy **tuần tự trên main**:
  bước 1 (commit docs, duyệt + sửa lỗi + gộp F, G, H, rà lỗi còn sót trên main) → J → K → L → M → N → O → P → Q → R.
  S (Sentry) chưa chạy vì cần chủ sản phẩm cho thêm thư viện. Mỗi bước ghi kết quả vào **§5 «Kết quả duyệt»** cuối file này;
  bước nào để lại thay đổi chưa commit thì chuỗi tự dừng (xem `.worktrees/queue.status`). Prompt từng bước:
  `.worktrees/main-common.txt` + `.worktrees/main-<bước>.prompt.md`. Giao tay một bước:
  `cat main-common.txt main-K.prompt.md | codex exec -C .. -s workspace-write -o main-K.result.md -` (chạy trong `.worktrees/`).
  Đừng chạy lại các việc này. Muốn dừng hết: `pkill -f "codex-.*\.sh"`. Mã phiên để resume: dòng `session id` đầu file `.log`.
- Máy đang bị giữ không ngủ: `pkill -f "systemd-inhibit --what=sleep"` để tắt.
- Tài khoản Codex đang đăng nhập: kiểm bằng `codex login status`.

## 1. Cách giao, rà và gộp (tự làm thay Claude)

**Giao một đợt mới** (từ repo gốc, ví dụ đợt `coach-k`):
```bash
cd ~/My-project/nyxara-fit
git worktree add .worktrees/coach-k -b codex/coach-k main
codex exec -C .worktrees/coach-k -s workspace-write -o .worktrees/coach-k.result.md - < .worktrees/coach-k.prompt.md
# cần mạng (tải ảnh, tra web): thêm -c sandbox_workspace_write.network_access=true -c tools.web_search=true
# hết lượt / sửa tiếp: codex exec resume <session id> "<nhận xét cụ thể>"
```
Hai đợt chạy song song chỉ khi danh sách file được sửa không chồng nhau.

**Rà PASS/FAIL** (không tin câu «đã xong»):
1. Đọc `.result.md`, rồi `git -C .worktrees/<task> status` và `git -C .worktrees/<task> diff`. Kiểm: chỉ sửa file trong phạm vi,
   có dấu `nnkienn`, không log nội dung nhạy cảm, backend tính số còn frontend chỉ hiển thị, có test cho logic mới.
2. Tự chạy test backend trong Podman riêng (không đụng dev stack):
```bash
T=<task>; cd ~/My-project/nyxara-fit/.worktrees/$T
printf 'services:\n  api:\n    image: nyxara-fit-backend:%s\n  worker:\n    image: nyxara-fit-backend:%s\n  beat:\n    image: nyxara-fit-backend:%s\n' $T $T $T > /tmp/ov-$T.yml
printf 'AUTH_SIGNING_KEY=%s\nAUTH_TOTP_KEY=%s\n' "$(python3 -c 'import secrets;print(secrets.token_urlsafe(48))')" "$(python3 -c 'import base64,os;print(base64.urlsafe_b64encode(os.urandom(32)).decode())')" > /tmp/env-$T
C="podman-compose -p fit-$T --env-file /tmp/env-$T -f compose.yml -f /tmp/ov-$T.yml"
$C build api && $C up -d postgres redis && sleep 8 && $C run --rm api alembic upgrade head
$C run --rm -e LLM_LOCAL_BASE_URL= -e LLM_CHAT_MODEL= -e LLM_VISION_MODEL= api sh -c "pytest -q <các file test của đợt> && ruff check --no-cache app tests"
$C down -v
```
3. Frontend: `pnpm --filter @nyxara-fit/web typecheck`, `cd apps/mobile && npx tsc --noEmit`, `make web-test`.
4. FAIL thì `codex exec resume <session id> "<lỗi + lệnh kiểm>"`, tối đa 3 vòng.giao

**Gộp vào main** (sau khi PASS):
```bash
git -C .worktrees/<task> add -A && git -C .worktrees/<task> commit -m "feat(<phạm vi>): <việc>" \
  -m "Co-Authored-By: nnkienn <nnkienn@gmail.com>"
git merge --no-edit codex/<task>
```
- Message tiếng Anh, Conventional Commits. Xung đột thường ở `packages/shared/src/copy/*.ts`, `generated.ts`, `docs/backend.md`:
  giữ cả hai phía; `generated.ts` thì sinh lại bằng `make openapi`.
- Migration phải thành một chuỗi: sau khi gộp chạy `alembic heads` (trong container), nhiều head thì sửa `down_revision`
  của migration gộp sau trỏ vào migration gộp trước. Chuỗi hiện tại: `0027_product_events` → G `0028` → H `0029` → các đợt dưới
  dùng số ở bảng §3.
- Cập nhật dev stack sau khi gộp: chạy migration (lệnh `podman run … alembic upgrade head` trong `docs/deploy.md`/README) rồi
  `podman restart nyxara-fit-api-1`.
- Push: chỉ khi muốn deploy. `git push origin main` rồi xem CI.

## 2. Luật chung (dán vào đầu mọi prompt)

```text
Đọc AGENTS.md (§1–§2, §6, §8), CLAUDE.md mục «Rà soát kỹ thuật AI» và «Triển khai và theo dõi», docs/product/02-thi-truong.md.
Báo cáo theo 4 mục của AGENTS.md. KHÔNG commit, merge, push. Không thêm dependency, không native module (Expo Go only), trừ khi
đề bài cho phép rõ. Không đọc data/private/. Đánh dấu hàm/component mới hoặc sửa logic bằng comment nnkienn (# nnkienn: … /
// nnkienn: … / {/* nnkienn: … */}). Sửa nguyên nhân gốc, xoá code bị thay thế, không giữ hai luồng. Backend là nguồn sự thật,
frontend chỉ hiển thị. Copy mới ở packages/shared/src/copy/{standard,simple,english}.ts, giọng dễ thương, gần gũi, xưng "mình"
gọi "bạn". Chế độ Đơn giản: chữ ≥20pt, nút ≥56px, ≤2 nút mỗi màn, có xác nhận. Không log nội dung bữa ăn, cân nặng, chat, ảnh.
Model nhận diện và chọn, code tính mọi con số calo/gram. Chỉ sửa file trong phạm vi; ngoài phạm vi chỉ đọc.
Kiểm tra: pytest đúng các file test đã sửa/thêm + ruff check --no-cache app tests trong container Podman (project compose riêng,
image tag riêng, không đụng stack dev nyxara-fit), pnpm --filter @nyxara-fit/web typecheck, cd apps/mobile && npx tsc --noEmit,
make web-test. Sinh lại packages/shared/src/api/generated.ts khi OpenAPI đổi. Không chạy cả bộ test.
```

## 3. Danh sách việc theo thứ tự

| # | Đợt | Phụ thuộc | Migration | Song song được với |
|---:|---|---|---|---|
| 1 | Rà và gộp F, G, H (đang chạy) | — | 0028, 0029 | — |
| 2 | **J** chốt kỹ thuật AI thành docs/product/04 | bài rà soát AI xong | — | 1 |
| 3 | **K** coach thân thiện, linh hoạt, trí nhớ, streaming | J | — | L |
| 4 | **L** ảnh món: nhận diện có truy xuất, độ tin cậy, ước tính từ ảnh | J | — | K |
| 5 | **M** CRAG cho tra hướng dẫn + ghi bữa bằng chữ | K gộp xong (cùng coach.py) | — | N |
| 6 | **N** theo dõi AI `ai_calls` + 👍/👎 + lưu lần sửa | — | `0030_ai_calls` | M |
| 7 | **O** bộ đo AI (coach, RAG, ảnh, so model) | K, L, M | — | P |
| 8 | **P** cá nhân hoá gọn (ghi nhớ sở thích) | K | `0031_user_memory` | O |
| 9 | **Q** màn chọn «Ghi calo / Bắt đầu tập» khi mới vào | — | — | bất kỳ (chỉ onboarding) |
| 10 | **R** soạn thêm món theo nghiên cứu 200 món | F gộp + bạn duyệt món | — | bất kỳ |
| 11 | **S** Sentry + theo dõi còn sống | bạn đồng ý thêm thư viện | — | bất kỳ |
| — | Sau beta: EAS Build, thu tiền + mã sinh viên, AI chủ động, fine-tune, chọn model theo độ khó, bước chân/GPS, HealthKit, superset, ba mẹ xem calo | | | |

### Đợt J — chốt bản kỹ thuật AI (chỉ viết docs)

```text
<Luật chung>
Đọc .worktrees/photo-ai-review.result.md (bài rà độc lập của bạn) và CLAUDE.md mục «Rà soát kỹ thuật AI» (phân tích của Claude).
Đối chiếu từng điểm: chỗ hai bên giống, chỗ lệch, và chốt bằng lý lẽ + nguồn. Viết:
- docs/product/04-ky-thuat-ai.md: bản chốt (hiện trạng, lỗi xếp theo ảnh hưởng, kỹ thuật cho từng luồng, phần cho app thiên AI,
  bộ đo + ngưỡng đạt, việc trước/sau beta 22/12, chia đợt K–P khớp docs/giao-codex.md, rủi ro).
- docs/research/2026-12-13-ky-thuat-ai.md: chép nguyên bài rà của bạn + bảng «hai bên lệch ở đâu, chốt thế nào».
- Thêm 1 dòng vào AGENTS.md §8 trỏ tới docs/product/04.
Chỉ sửa ba file đó.
```
Bạn đọc docs/product/04, duyệt, rồi commit trước khi giao K.

### Đợt K — coach thân thiện và linh hoạt

```text
<Luật chung>
Theo docs/product/04 phần coach. Phạm vi:
1. Giọng: viết lại toàn bộ câu mẫu backend trong app/application/coach.py (run_coach_call, weight_answer, water_answer,
   meal_answer, combine, GUIDE_FOUND/GUIDE_MISSING…) theo giọng dễ thương, có 2–3 biến thể theo ngữ cảnh (vừa ghi bữa, còn
   nhiều/ít calo, vừa cân, uống nước, buổi tập hôm nay, ngày nghỉ). Code vẫn điền số. Khi có model: model viết 1 câu mở/kết quanh
   phần số (không đổi số). Câu ngoài phạm vi vẫn đáp thân thiện và gợi ý việc làm được.
2. reply_problems: chỉ chặn số đo (kcal, g, kg, ml, phút, hiệp, lần) không có trong nguồn; không loại câu chỉ vì số nhỏ khác.
3. Công cụ mới, dùng lại service sẵn có: ghi vận động tự do, tra calo món không ghi (từ kho/USDA), sửa/xoá bữa hoặc nước vừa ghi
   (hỏi xác nhận trước khi xoá), xem bữa/tổng của ngày khác, dời/bỏ buổi hôm nay và đánh dấu ngày nghỉ (đúng luật vườn
   docs/product/03), buổi kế tiếp, vườn/lần tưới, lượt AI còn lại.
4. Trí nhớ: N lượt cuối + tóm tắt cuộn khi dài + trạng thái thực thể (bữa/nước/cân vừa ghi) để hiểu «cái lúc nãy», «thêm 1 ly nữa».
5. Streaming: endpoint coach trả chữ dần (SSE hoặc cơ chế hợp với FastAPI và client hiện có), web và Expo hiện dần; Đơn giản giữ
   nguyên trả một lần nếu khó đọc.
6. Cập nhật prompts/coach.py (tăng phiên bản), bộ đo coach (data/fixtures/coach_golden_*.json, eval_coach.py): thêm ≥40 câu đời
   thường (teencode, không dấu, nhiều việc một tin, câu nối tiếp) và tiêu chí giọng.
File: apps/backend/app/application/coach.py, prompts/coach.py, routes/coach.py, các service được gọi (chỉ thêm hàm cần cho công
cụ), eval_coach.py, data/fixtures/coach_golden_*.json, test liên quan, UI chat coach web + Expo, copy, generated.ts, docs/backend.md.
KHÔNG sửa phần ảnh món (đợt L song song).
```

### Đợt L — ảnh món ra calo đáng tin

```text
<Luật chung>
Theo docs/product/04 phần ảnh. Phạm vi:
1. Nhận diện có truy xuất 2 bước: VLM mô tả món + thành phần + dấu hiệu khẩu phần (structured) → lấy top-k món ứng viên trong kho
   bằng tìm kiếm lai hiện có → VLM chọn món, tuỳ chọn món (options), hệ số khẩu phần (0,5/0,75/1/1,25/1,5/2) kèm độ tin cậy.
2. Món ngoài kho: ước tính nguyên liệu + gram NHÌN TỪ ẢNH (không chỉ từ tên), khớp USDA bằng truy xuất, code tính.
3. Kết quả trả khoảng kcal (thấp–cao) theo độ tin cậy; độ tin cậy thấp trả 1 câu hỏi ngắn (thêm trứng? mấy phần đường?) để UI hỏi.
4. Xem trước web + Expo: hiện khoảng kcal, nút chỉnh cỡ/tuỳ chọn một chạm, câu hỏi lại; Đơn giản: một câu + xác nhận.
5. Kiểm ảnh: EXIF xoay, giới hạn kích thước, ảnh không phải đồ ăn, chữ trong ảnh không được đổi lệnh (prompt injection), cache
   cô lập theo hồ sơ. Test với LLM giả cho từng trường hợp.
File: application/nutrition/meals.py (phần ảnh), estimates.py, domain/nutrition/estimates.py, prompts/food_tracking.py,
prompts/dish_estimates.py, adapters/llm/**, photo_upload.py, routes/meals.py (phần ảnh), test liên quan, UI nhận diện ảnh web
(meal-recognition.tsx…) + Expo (meal-entry-sheet.tsx…), copy, generated.ts, docs/backend.md. KHÔNG sửa coach (đợt K song song).
```

### Đợt M — CRAG cho tra hướng dẫn và ghi bữa bằng chữ

```text
<Luật chung>
Theo docs/product/04 phần RAG/CRAG.
1. Tra hướng dẫn bài tập (exercise_retrieval.py, exercise_guidance.py, guide_answer trong coach.py): chấm độ liên quan bằng điểm
   reranker → đúng: model viết câu trả lời bám đoạn, trích nguồn (tên bài + mục), không dán nguyên đoạn; mơ hồ: viết lại hoặc tách
   câu hỏi rồi truy xuất lại một lần; sai: nói thân thiện là hướng dẫn chưa có. Không dùng web. Ngưỡng đặt một chỗ, có test.
2. Ghi bữa bằng chữ (food_search.py, meals.py phần text): truy xuất kém mới cho LLM viết lại truy vấn (không dấu, teencode, tên
   gọi khác); điểm thấp trả 3 lựa chọn để người dùng chọn.
3. Bộ đo: thêm chỉ số context precision/recall và faithfulness cho tra hướng dẫn (eval_exercise_retrieval.py hoặc CLI mới).
File: các file trên + test + docs/backend.md. Gộp sau K vì cùng coach.py.
```

### Đợt N — theo dõi AI và vòng phản hồi

```text
<Luật chung>
Migration "0030_ai_calls" (down_revision = head hiện tại trên main, kiểm bằng alembic heads).
1. Bảng ai_calls: id, profile_id (FK CASCADE, null được với việc hệ thống), flow (coach|photo|estimate|text_meal|guide|…),
   prompt_version, model, provider (local|backup), started_at, latency_ms, input_tokens, output_tokens, cost_usd (bảng giá theo
   model đặt trong config/env), tools (danh sách tên), outcome (ok|fallback_template|invalid_json|timeout|quota|error),
   feedback (up|down|null). KHÔNG lưu nội dung chat, bữa ăn, ảnh. Thay bộ đếm trong bộ nhớ adapters/llm/metrics.py bằng bảng này
   (xoá code cũ, cập nhật trang admin đang đọc prometheus_text).
2. 👍/👎 dưới mỗi câu coach (web + Expo) → POST feedback theo id lần gọi. 👎 cho phép người dùng tick «gửi kèm câu hỏi để cải thiện»
   (đồng ý riêng, lưu bảng riêng, xoá theo rút đồng ý).
3. Lưu lần người dùng sửa món/khẩu phần sau khi chụp ảnh (món AI đoán → món người dùng chọn, hệ số khẩu phần), chỉ khi đã đồng ý.
4. Admin: chi phí AI theo ngày/flow/model, độ trễ p50/p95, tỷ lệ outcome, tỷ lệ 👎, và cảnh báo khi chi phí ngày hoặc tỷ lệ lỗi
   vượt ngưỡng (ngưỡng trong env).
5. Xuất dữ liệu của tôi gồm các bảng mới; rút đồng ý xoá theo CASCADE (test).
File: migration, adapters/llm/**, nơi gọi model (coach, meals, estimates, tracking), routes mới + admin, UI admin web, nút 👍/👎
web + Expo, copy, generated.ts, docs/backend.md, test.
```

### Đợt O — bộ đo AI

```text
<Luật chung> (được bật mạng: -c sandbox_workspace_write.network_access=true)
1. Một lệnh chạy toàn bộ bộ đo: coach (đúng công cụ, đúng số, giọng, linh hoạt — LLM-as-judge có rubric), tra hướng dẫn
   (RAGAS-style), ảnh món, ghi bữa bằng chữ; xuất bảng so sánh giữa các model cấu hình qua env (local Ollama, LLM_BACKUP_*).
   Không in API key.
2. Ảnh: tải tập con Nutrition5k (kiểm giấy phép, ghi vào báo cáo) vào /home/nnkienn/nyxara-fit-eval/ (ngoài git) để đo sai số
   gram/kcal; công cụ nhập bộ E6 (ảnh tự chụp + gram cân) cùng định dạng manifest.
3. Ngưỡng đạt theo docs/product/04; kết quả ghi docs/research/<ngày>-do-ai.md.
File: apps/backend/app/presentation/cli/eval_*.py, data/fixtures/*golden*, test, docs/research/, docs/backend.md.
```

### Đợt P — cá nhân hoá gọn

```text
<Luật chung>
Migration "0031_user_memory". Ghi nhớ sở thích/thói quen theo hồ sơ (vd. không ăn cay, sáng hay ăn bánh mì ốp la, tập buổi tối,
gối hay đau): coach đề xuất lưu khi người dùng nói, người dùng xác nhận mới lưu; xem, sửa, xoá ở Cài đặt; coach và gợi ý ghi bữa
dùng lại. Không suy luận bệnh. Xuất dữ liệu + xoá theo rút đồng ý. Web + Expo.
```

### Đợt Q — chọn mục tiêu khi mới vào

```text
<Luật chung>
Theo docs/product/02 §8 việc 1: lần đầu vào app hỏi «Bạn muốn bắt đầu bằng gì?» → «Ghi calo» (vào ghi bữa ngay, đo được ≤60 giây
tới bữa đầu) hoặc «Bắt đầu tập» (vào luồng xin lộ trình, sàng lọc ngắn ở đó). Lưu lựa chọn ở backend, đổi được ở Cài đặt. Web + Expo,
Đơn giản ≤2 nút. Chỉ sửa onboarding/today/settings + copy + backend hồ sơ.
```

### Đợt R — thêm món

```text
<Luật chung>
Đọc .worktrees/dish-research.result.md. Soạn thêm món nháp vào data/fixtures/dish_drafts.json theo thứ tự ưu tiên trong báo cáo
(không trùng món đã có/đã nháp), chạy review_dishes để kiểm, status "draft". Không promote.
```
Duyệt món: `python -m app.presentation.cli.review_dishes`, sửa trong file nháp, đặt `"status": "approved"`, rồi `--promote`
và chạy lệnh nạp kho. Mục tiêu 50 món trước 22/12.

### Đợt S — Sentry và theo dõi còn sống (cần bạn cho thêm thư viện)

```text
<Luật chung> Được phép thêm sentry-sdk (backend), @sentry/nextjs (web), @sentry/react-native bản chạy được trên Expo Go (kiểm).
DSN qua env, tắt send_default_pii, lọc body request/response, không gửi ảnh hay nội dung. Thêm hướng dẫn UptimeRobot/Cloudflare
health check gọi /api/health vào docs/deploy.md.
```

## 4. Việc của chủ sản phẩm (không giao Codex được)

- Duyệt món nháp (15–30 phút/món), mục tiêu 50 món trước 22/12.
- Chọn model AI chạy thật, đặt key vào `.env.production` và env máy để đo (không commit, không in).
- Thử trên máy thật: Safari iOS, Chrome Android, Expo Go; chụp bộ E6 (bữa tự cân).
- Đọc lại trang Chính sách và Điều khoản.
- Dựng server theo `docs/deploy.md`, push, mời 50–100 người beta (`grant_pro`).

## 5. Kết quả duyệt

### Bước 1 · 13/12/2026 · D/E và F → G → H

| Đợt | Kết quả sau sửa | Lỗi đã sửa |
|---|---|---|
| F | PASS · 8 test | Mở lại luồng ảnh cân từ Hôm nay ở chế độ Đơn giản, bỏ khung và điều hướng lồng nhau. CLI kiểm được 40 bản nháp, chưa đưa món nào vào kho chính. |
| G | PASS · 4 test | Bộ tách khẩu phần bỏ sót “phan”, “suat” khiến món nhà mình bị gửi sang LLM. Dùng chung bảng đơn vị và thêm test không dấu. |
| H | PASS cùng G · 42 test | Thêm 0029, đọc cờ tính giờ từ DB thay vì quét fixture. Bỏ nhánh loại kỷ lục giây khỏi chi tiết bài và báo cáo tuần. Giữ màn tập khi Expo mất mạng, dọn hiệp chờ và đồng hồ theo hồ sơ. |
| D/E | PASS · 18 test | Giữ đồng hồ khi xoá mốc giờ thất bại, ghi sự kiện chia sẻ lời mời trên mobile, bổ sung dữ liệu gói và lời mời vào chính sách. |
| Commit và gộp | FAIL | Main vẫn ở `41fcc81` (D `4943f66`, E `80c4a74`). Không có commit mới. Sandbox chỉ cho đọc `.git`, hệ thống duyệt từ chối ghi index và commit với lỗi `approval request failed`. |

**Kiểm tra.** Dùng pod PostgreSQL/Redis và tag riêng từng đợt, gắn mã nguồn chỉ đọc do Compose không kết nối được socket. Bản tích hợp tạm giữ cả hai mục trong `docs/backend.md`. Chưa gộp vào main, chưa cập nhật dev.

- `pytest -q -p no:cacheprovider` trên `tests/integration/test_{review_dishes,personal_recipes,plan_edits,billing,food_tracking,product_metrics,profile_data}.py` và `tests/hand_coded/test_{next_load,select_exercises}.py` đạt 72/72 khi chạy chung. `ruff check --no-cache app tests` và Ruff trên 0028/0029 đều đạt.
- `python -m app.presentation.cli.review_dishes` không có cảnh báo. Sau `python -m app.presentation.cli.seed_exercises`, chạy `alembic downgrade 0027_product_events`, `alembic upgrade head`, `alembic current`, `alembic heads`. Chuỗi 0027 → 0028 → 0029 chỉ có một head `0029_timed_sets`, đúng 7/60 bài tính giờ.
- Chạy hai bước của `make openapi` bằng `python -m app.presentation.cli.export_openapi` và `pnpm --filter @nyxara-fit/shared exec openapi-typescript`. Kiểu sinh riêng khớp G và H. Bản tạm dùng kiểu sinh chung.
- `pnpm --filter @nyxara-fit/web typecheck`, `cd apps/mobile && npx tsc --noEmit`, `make web-test` (3/3), `node --test apps/web/src/modules/workout/set-queue.test.mjs` (1/1) và `git diff --check` đều đạt.

**Còn lại.** Cần phiên có quyền ghi Git để commit tài liệu ban đầu, commit và gộp F → G → H, sinh lại OpenAPI, kiểm tra trên main và commit các sửa đổi D/E cùng báo cáo theo từng phần. Hiệp chờ phải đồng bộ trước khi tập tiếp. Chưa thử Safari iOS, Chrome Android, Expo Go trên máy thật. Chủ sản phẩm cần duyệt chính sách và điều khoản.

#### Nghiên cứu món · `.worktrees/dish-research.result.md`

- 200 mã món gồm 10 đang dùng, 40 nháp F và 150 đề xuất chưa cân kiểm. Thứ tự ưu tiên biên tập không phản ánh doanh số.
- Bổ sung cho phương án nhân hệ số khẩu phần ở CLAUDE.md, cần tách lượng nước dùng thực uống, dầu, da, đường và topping trước khi tính.
- Chủ sản phẩm duyệt 40 nháp, chốt ánh xạ USDA cho chả cá, chả lụa, ba chỉ, mắm tôm, trân châu chín và bột kem béo. Ưu tiên trà sữa và cà phê sữa đặc.
- Mục tiêu 50 món trước 22/12, 100 cuối tháng 12, 200 giữa tháng 1.

#### Rà soát AI · `.worktrees/photo-ai-review.result.md`

- Đồng thuận với CLAUDE.md về model nhận diện, code tính số, giữ thông tin ảnh cho món ngoài kho và đo trên E6 cân thật.
- Báo cáo ưu tiên sửa ghi nước sai, ghi trùng, hoàn tác mất cân cũ và lọt nội dung nhạy cảm qua lịch sử hoặc API dự phòng trước khi mở rộng coach. Chưa nên nới kiểm số nhỏ.
- Độ phân tán ba lượt gọi model chưa đo được sai số thật. Đã có thử nghiệm LoRA nhỏ cho định tuyến, chưa đủ căn cứ triển khai.
- Chủ sản phẩm chốt model sau E6, điều kiện đồng ý gửi bên thứ ba, cơ chế xem trước bữa và xác nhận ghi đè cân, quyền dùng riêng ảnh và bản chỉnh tự nguyện. Chưa công bố độ chính xác.

### Đợt J · 13/12/2026 · PASS tài liệu

- **Commit.** Main lúc bắt đầu là `f23a2d7`, cây làm việc sạch. Commit `docs(ai): define the beta AI rollout and quality gates` chờ runner nhận `.worktrees/main-J.msg`.
- **Đã làm.** Chốt hiện trạng, lỗi ưu tiên, kỹ thuật, tiêu chí beta và phạm vi K–P. Giữ nguyên bài rà độc lập, thêm bảng đối chiếu và thêm một dòng trỏ tới tài liệu 04 ở AGENTS.md §8. [Tài liệu 04](product/04-ky-thuat-ai.md) · [Báo cáo nghiên cứu](research/2026-12-13-ky-thuat-ai.md)
- **Kiểm tra.** `git diff --check` và kiểm bằng `python3` đều PASS. Bài rà gốc khớp 142.019 byte, liên kết nội bộ và bảng Markdown hợp lệ, trình tự K–P và hai mã migration khớp §3. Kiểm nguồn CRAG, Nutrition5k, USDA, Ragas và nghiên cứu ước tính từ ảnh. Đợt J chỉ sửa và kiểm tra tài liệu.
- **Còn lại.** K xử lý lỗi coach ghi sai/trùng, hoàn tác cân và lọt lịch sử khẩn cấp. L giữ quan sát của ảnh cho món ngoài kho và thay nhãn `±X%`. O còn phải đo E6/benchmark model, số đo chưa công bố.
- **Chủ sản phẩm quyết.** Chọn cấu hình model sau phép đo, chuẩn bị ảnh tự cân cho E6 và duyệt riêng nếu thay cách gửi sang API ngoài hoặc dùng ảnh/câu hỏi/bản chỉnh để cải thiện AI.

### Đợt K · 13/12/2026 · PASS kiểm tra kỹ thuật

- **Commit.** Làm trực tiếp trên `main`, bắt đầu ở `67220cd` (đợt J, `docs(ai): define the beta AI rollout and quality gates`).
  Commit đợt K giao runner với tiêu đề `feat(coach): add safer conversations and journal actions` qua `.worktrees/main-K.msg`.
- **Đã làm.** Sửa lỗi nhận đồ uống có calo thành nước, ghi trùng khi gửi lại, xoá nhầm mốc cân khi hoàn tác và lọt nội dung
  khẩn cấp qua lịch sử. Bỏ cách xoá cân theo ngày ở client và cách khớp số đo chỉ theo chữ số. Coach V3 có câu mẫu theo tình
  huống, công cụ nhật ký, lịch, vườn, lượt AI, xem trước và xác nhận, trí nhớ ngắn hạn và phát dần câu đã kiểm trên web, Expo.
  Backend giữ một đề xuất chờ xác nhận trong mỗi phiên. Bữa thiếu thông tin khẩu phần đi qua Nhật ký để bổ sung.
- **Kiểm tra.** `pytest -q -p no:cacheprovider` chọn đúng ca coach và hồi quy hạn mức, bữa chữ, cân, vận động, dời buổi trong
  `test_adaptive_coach.py`, `test_billing.py`, `test_food_tracking.py`, `test_tracking.py`, `test_plan_edits.py` đạt 12/12.
  `ruff check --no-cache app tests` PASS. `python -m app.presentation.cli.eval_coach --routing-only` đạt 50/50.
  Container Podman riêng dùng mã nguồn gắn chỉ đọc vì Compose không kết nối được socket. `alembic upgrade head` PASS,
  `alembic heads` chỉ có `0029_timed_sets`. Sinh OpenAPI bằng `export_openapi` và `openapi-typescript`.
  `pnpm --filter @nyxara-fit/web typecheck`, `cd apps/mobile && npx tsc --noEmit`, `make web-test` (4/4) và
  `git diff --check` đều PASS.
- **Còn lại.** Chưa đo chất lượng chọn công cụ, tham số và giọng trên model chạy thật. Chưa thử hiển thị stream trên Safari iOS,
  Chrome Android và Expo Go máy thật. Bộ đo có rubric để chạy cùng đợt O.
- **Chủ sản phẩm quyết.** Chọn cấu hình model để đo beta và duyệt giọng với người dùng thử sau khi có kết quả trên model đó.

### Đợt L · 13/12/2026 · PASS kiểm tra kỹ thuật

- **Commit.** Làm trực tiếp trên `main`, bắt đầu ở `360b109` (đợt K). Commit đợt L giao runner với tiêu đề
  `feat(meals): ground photo previews in catalog and USDA data` qua `.worktrees/main-L.msg`.
- **Đã làm.** Thay nhận diện một bước bằng quan sát ảnh, truy xuất ứng viên và chọn món/cỡ/tuỳ chọn. Món ngoài kho dùng
  nguyên liệu và gram của đúng ảnh để tra USDA. Bỏ luồng gửi tên món ảnh sang bộ đoán công thức và nhãn `±X%`.
  Web và Expo hiển thị khoảng, hỏi lại, cho chỉnh hoặc bỏ riêng món trước khi xác nhận. Cache ảnh cô lập theo hồ sơ.
- **Kiểm tra.** `pytest -q -p no:cacheprovider` chọn ca `photo or estimate or text_meal_log or trial_and_quotas or export_and_withdraw or meal_confirmation_and_daily_total or offline_dish_catalog_and_meal_retry`
  trong `test_food_tracking.py`, `test_dish_estimates.py`, `test_estimate_math.py`, `test_billing.py`, `test_profile_data.py`
  và `test_meals.py` đạt 16/16. `ruff check --no-cache app tests`, `alembic upgrade head` và `alembic heads` PASS
  trong pod PostgreSQL/Redis riêng, image `main-l`. Compose báo thiếu socket. Alembic có một head `0029_timed_sets`.
  Sinh lại kiểu từ `export_openapi` và `openapi-typescript`. Web typecheck, `npx tsc --noEmit` ở Expo, `make web-test`
  (4/4 tệp) và `git diff --check` đều PASS.
- **Còn lại.** Chưa đo độ bao phủ khoảng kcal, sai số và độ trễ với model thật qua E6. Chưa thử camera và xác nhận trên Safari iOS,
  Chrome Android và Expo Go máy thật. Luồng ảnh dùng model nội bộ vì thông tin nhận dạng vẫn có thể nằm trong pixel.
- **Chủ sản phẩm quyết.** Chọn cấu hình model nội bộ cho beta sau E6. Duyệt riêng nếu muốn thay chính sách gửi ảnh sang API ngoài.

### Đợt N · 13/12/2026 · PASS kiểm tra kỹ thuật

- **Commit.** Làm trực tiếp trên `main` từ `d3795af`. Runner nhận `feat(ai): track model usage and collect consented feedback` qua `.worktrees/main-N.msg`.
- **Đã làm.** Thay bộ đếm RAM bằng `ai_calls` và bỏ khoá Redis chỉ lưu món đầu. Thêm báo cáo quản trị, đánh giá coach trên web và Expo, đồng ý riêng cho câu hỏi và lần sửa món. Đã kiểm tra xuất, xoá CASCADE và rút đồng ý trong lúc model đang trả lời.
- **Backend.** `pytest -q` trong `tests/integration/` với các tệp `test_ai_calls.py`, `test_profile_data.py`, `test_food_tracking.py`, `test_dish_estimates.py`, `test_billing.py`, `test_adaptive_coach.py`, `test_admin_video.py` và `-k "ai_usage or export_and_withdraw or photo or text_meal_log or trial_and_quotas or test_coach or ai_backup or admin_video_review or test_plan_carries or food_search or estimate_cache_and_admin_review or model_meal_log or backup_daily_limit" --tb=short` đạt 26/26, bỏ chọn 14 ca. `ruff check --no-cache app tests` và `ruff check --no-cache alembic/env.py alembic/versions/0030_ai_calls.py` PASS. Đã chạy `alembic upgrade head`, `alembic downgrade 0029_timed_sets` rồi nâng lại. `alembic heads` và `alembic current` cùng một head `0030_ai_calls`. Compose thiếu socket nên dùng pod `fit-main-n` với Postgres, Redis và image `main-n` riêng.
- **Giao diện.** Sinh lại OpenAPI và `generated.ts`. `pnpm --filter @nyxara-fit/web typecheck`, `cd apps/mobile && npx tsc --noEmit`, `make web-test` (4/4 tệp) và `git diff --check` PASS.
- **Còn lại.** Chưa đo với model thật, chưa thử Safari iOS, Chrome Android và Expo Go trên thiết bị thật. Chi phí chưa gồm lượt thiếu giá hoặc số token.
- **Chủ sản phẩm quyết.** Chốt giá theo model và ngưỡng cảnh báo cho beta. Mặc định bảng giá trống, ngân sách 5 USD/ngày và ngưỡng lỗi 10%.
