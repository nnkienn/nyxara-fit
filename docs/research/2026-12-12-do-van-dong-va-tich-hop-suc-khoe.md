# Rà soát kiến trúc theo dõi vận động — Nyxara Fit

**Thời điểm đánh giá 12/12/2026 · Còn 10 ngày đến hạn P0.**

## Kết luận nhanh

| Tính năng | Khuyến nghị | Thời điểm |
|---|---|---|
| Ghi buổi tập tự do, nhảy theo nhạc, đi bộ | **Nên làm** — chọn hoạt động, bấm giờ, backend tính MET | Có thể trước 22/12 nếu duyệt bổ sung phạm vi |
| Apple Health | **Nên làm** — ưu tiên iPhone, Apple Watch | Sau P0 |
| Health Connect | **Nên làm** — tích hợp chính trên Android | Sau P0, ưu tiên đầu tiên |
| Samsung Health | Qua Health Connect | Cùng đợt Android |
| Fitbit, Garmin | Qua kho sức khỏe của hệ điều hành trước | Sau P0 |
| Camera đếm động tác, nhận diện bài tập | Đáng nghiên cứu | P2 |
| Camera đo calo khi nhảy tự do | **Không nên phát hành như một tính năng đo calo** | Chỉ nghiên cứu khi có bộ kiểm chứng |
| Google Fit API cũ | **Không tích hợp** | API sắp hết hỗ trợ |
| Strava | **Không đưa vào hệ thống tính calo và AI hiện tại** | Vướng điều khoản sử dụng |

**Đề xuất chiến lược:** Nyxara Fit chỉ cần hai tích hợp native chính là HealthKit và Health Connect để tiếp cận phần lớn hệ sinh thái thiết bị. Chưa cần tự tích hợp API của từng hãng.

---

# 1. So sánh các phương án

## A. Dùng camera ước tính calo

### A1. Các công nghệ và repository có thể tham khảo

| Công nghệ | Làm được gì | Chi phí, hạn chế | Expo Go |
|---|---|---|---|
| [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) / BlazePose | 33 điểm cơ thể 3D, theo dõi tư thế, góc khớp | Chạy local trên Android, iOS, web. Cần tích hợp xử lý khung hình | Không với pipeline native |
| [MoveNet](https://blog.tensorflow.org/2021/08/pose-estimation-and-classification-on-edge-devices-with-MoveNet-and-TensorFlow-Lite.html) | 17 điểm cơ thể, tối ưu tốc độ | Lightning INT8 khoảng 2,9 MB, Thunder INT8 khoảng 7,1 MB, chưa gồm runtime | Native cần dev build |
| [TensorFlow.js Pose Detection](https://github.com/tensorflow/tfjs-models/tree/master/pose-detection) | MoveNet, BlazePose, PoseNet trong trình duyệt | Có thể thử trên PWA, tải model và runtime riêng, tốn CPU/GPU | Không nên dựa vào Expo Go cho camera thời gian thực |
| [Google ML Kit – Pose Classification](https://developers.google.com/ml-kit/vision/pose-detection/classifying-poses) | Phân loại tư thế, đếm lần squat, chống đẩy bằng k-NN | Cần dữ liệu mẫu từng động tác | Cần native |
| [AI Fitness Trainer](https://github.com/HimonishGupta/AI_Fitness_Trainer) | Python, OpenCV, MediaPipe, đếm lần và góc khớp | Tham khảo thuật toán, chưa phải SDK mobile | Không trực tiếp |
| [Posture AI Assistant](https://github.com/dev-ops-hub/posture-ai-assistant) | Đếm squat, phát hiện lỗi tư thế, ước tính calo theo cân nặng | Chưa thấy bằng chứng kiểm chứng calo độc lập | Không trực tiếp |
| [E3V-K5](https://github.com/zsxm1998/E3V) | Bộ dữ liệu nghiên cứu dự đoán tiêu hao từ video | Repo hiện chủ yếu cung cấp liên kết dataset, chưa có gói triển khai sẵn | Không |

Repository công khai cần kiểm tra riêng giấy phép code, model và dữ liệu trước khi sử dụng thương mại. Nếu nhập vào dự án phải bổ sung nguồn trong `docs/licenses.md`.

### A2. Camera thực tế chính xác đến đâu?

**Nhận diện chuyển động chính xác vẫn có thể ước tính calo sai đáng kể.** Hai bài toán có tiêu chí đánh giá khác nhau.

Nghiên cứu năm 2025 [Vision-based multimodal energy expenditure estimation for aerobic exercise in adults](https://pmc.ncbi.nlm.nih.gov/articles/PMC12540514/) sử dụng 36 người, 16.526 đoạn video, 6 dạng vận động và thiết bị đo chuyển hóa COSMED K5 làm chuẩn.

| Phương pháp trong nghiên cứu | Sai số tương đối trung bình (MRE) |
|---|---:|
| Chỉ dùng chuyển động khung xương | **28,81%** |
| Chuyển động + nhịp tim + thông tin cơ thể | **15,32%** |
| Đồng hồ thông minh được so sánh | **18,10%** |

Điểm đáng chú ý:

- Người tham gia có tuổi trung bình 23,3, tập trong phòng gym.
- Kết quả 15,32% cần thêm nhịp tim và nhiều đặc điểm cơ thể.
- Chưa thể lấy các tỷ lệ này làm cam kết cho Nyxara Fit, đặc biệt với bác Hoa hoặc người nhảy tự do tại nhà.

Một [nghiên cứu riêng về nhảy tự do trên 48 người từ 18–83 tuổi](https://pmc.ncbi.nlm.nih.gov/articles/PMC11573202/) cũng dùng phép đo chuyển hóa gián tiếp để đánh giá cường độ. Nghiên cứu này hữu ích để xây dựng phương pháp kiểm chứng, nhưng chưa xác nhận độ chính xác của camera điện thoại.

Camera khó biết người dùng đang cầm tạ nặng bao nhiêu, gồng cơ thế nào, thể lực ra sao, hoặc tiêu hao thực tế khi bị che khuất một phần cơ thể.

**Đồng hồ cũng chỉ là nguồn ước tính.** [Tổng quan nghiên cứu về thiết bị đeo năm 2024](https://pubmed.ncbi.nlm.nih.gov/39080098/) cho thấy sai số tiêu hao năng lượng vẫn đáng kể giữa các thiết bị và điều kiện vận động.

### A3. Chạy ở đâu?

| Phương án | Riêng tư | Pin và dung lượng | Đánh giá |
|---|---|---|---|
| Camera → server → pose → calo | Video có thể chứa khuôn mặt, nội thất, người khác | Camera, mạng liên tục, chi phí server | **Loại** |
| Camera → pose trên điện thoại → gửi kết quả | Tốt nhất nếu không lưu ảnh và khung xương | Tốn pin, nóng máy, thêm runtime và model | Hướng nghiên cứu sau P0 |
| Camera → TF.js trên trình duyệt | Có thể xử lý hoàn toàn local | Hao pin, phụ thuộc trình duyệt, model lớn | Phù hợp prototype độc lập |
| Chọn hoạt động → bấm giờ → MET | Không cần camera | Rất nhẹ | **Phù hợp nhất hiện tại** |
| Đồng hồ → HealthKit/Health Connect | Dữ liệu nhạy cảm nhưng có quyền theo từng loại | App chỉ đồng bộ dữ liệu | **Phù hợp nhất sau P0** |

Trong repo, [app.json](../../apps/mobile/app.json) đã có `expo-camera`, tắt ghi âm Android. [package.json](../../apps/mobile/package.json) đang dùng Expo `~58.1.1`, React Native `0.88.1`.

[Expo Camera SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/camera/) hỗ trợ xem trước, chụp và quay video. Muốn xử lý khung hình native liên tục cần thêm giải pháp tương ứng, vượt khả năng native có sẵn của Expo Go. [Tài liệu Expo Development Builds](https://docs.expo.dev/develop/development-builds/introduction/).

**Nếu sau này làm camera**, tôi đề xuất chỉ gửi kết quả như loại hoạt động, thời gian vận động, số lần và độ tin cậy. Không gửi video, ảnh hoặc chuỗi tọa độ cơ thể lên backend. Backend vẫn chịu trách nhiệm tính năng lượng.

---

## B. Tích hợp Apple Health, Google và các hãng

### B1. Khả năng đọc và ghi

**Đ** = đọc, **G** = ghi, **Đ/G** = hỗ trợ hai chiều khi được cấp quyền. Bảng mô tả khả năng nền tảng, chưa phải toàn bộ quyền Nyxara nên xin.

| Hệ thống | Bước | Phút vận động | Buổi tập | Calo hoạt động | Nhịp tim | Cân nặng |
|---|---|---|---|---|---|---|
| Apple HealthKit | Đ/G | Đ, hệ thống tính | Đ/G | Đ/G | Đ/G | Đ/G |
| Android Health Connect | Đ/G | Đ/G¹ | Đ/G | Đ/G | Đ/G | Đ/G |
| Samsung Health Data SDK | Đ | Đ | Đ/G | Đ tổng hợp | Đ/G | Đ/G |
| Fitbit qua Google Health API | Đ | Đ | Đ/G | Đ | Đ | Đ/G |
| Garmin Connect API | Đ | Đ | Đ² | Đ | Đ | Đ |
| Strava API | Không phải tổng bước ngày | Thời gian hoạt động | Đ/G | Đ theo buổi³ | Đ theo buổi | Đ/G hồ sơ |
| Google Fit API cũ | colspan | | Không nên triển khai mới | | | |

1. `ActivityIntensityRecord` phụ thuộc tính năng Health Connect có sẵn trên thiết bị. Phút cường độ, phút theo vùng nhịp tim và thời lượng buổi tập có định nghĩa khác nhau.
2. Garmin có Training API để gửi bài tập có cấu trúc và kế hoạch sang thiết bị. Đây là luồng riêng với nhập lịch sử vận động.
3. Strava có trường `calories`, cần xác minh định nghĩa của nguồn trước khi sử dụng.

Nguồn đối chiếu trực tiếp: [HealthKit data types](https://developer.apple.com/documentation/healthkit/data-types), [Apple Exercise Time](https://developer.apple.com/documentation/healthkit/hkquantitytypeidentifier/appleexercisetime), [Health Connect data types](https://developer.android.com/health-and-fitness/health-connect/data-types), [Samsung Data SDK](https://developer.samsung.com/health/data/overview.html), [Google Health API data types](https://developers.google.com/health/data-types), [Garmin Health API](https://developer.garmin.com/gc-developer-program/enterprise/health-api/), [Strava API](https://developers.strava.com/docs/reference/).

### B2. Điều kiện triển khai, chi phí và rủi ro

| Hệ | Cách tích hợp đề xuất | Điều kiện và chi phí | Web/PWA |
|---|---|---|---|
| **Apple Health** | [@kingstinct/react-native-healthkit](https://github.com/kingstinct/react-native-healthkit) + Nitro Modules | Dev build, HealthKit capability, ký ứng dụng. Apple Developer Program [99 USD/năm](https://developer.apple.com/programs/whats-included) cho phân phối | Không truy cập trực tiếp |
| **Health Connect** | [react-native-health-connect](https://github.com/matinzd/react-native-health-connect) | Dev build Android. SDK miễn phí, Play Console [25 USD một lần](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en), khai báo quyền khi phân phối qua Play | Không truy cập trực tiếp |
| **Samsung Health** | Ưu tiên Health Connect. SDK Samsung riêng khi thực sự thiếu dữ liệu | SDK trực tiếp cần bridge native và [đăng ký đối tác](https://developer.samsung.com/health/data/process.html) trước phân phối | Không trực tiếp |
| **Fitbit** | [Health Connect](https://support.google.com/googlehealth/answer/14506680?hl=en) hoặc Google Health API v4 qua backend OAuth | Cloud cần xác minh OAuth, có thể tốn phí đánh giá bảo mật | Có qua backend |
| **Garmin** | Ưu tiên đồng bộ qua Apple Health/Health Connect. Sau đó mới xem xét Garmin Connect API | [Starter Business](https://developer.garmin.com/gc-developer-program/) giới hạn người dùng, không gồm lịch sử, chỉ push. Enterprise có điều khoản thương mại riêng | Có qua backend |
| **Strava** | REST API + OAuth nếu sau này có tính năng độc lập phù hợp điều khoản | Giới hạn người dùng, xét duyệt, ràng buộc AI và gộp dữ liệu | Có về kỹ thuật |
| **Google Fit** | Không tích hợp | Đã đóng đăng ký API mới | Loại |

**Chi tiết quan trọng cho phiên bản repo hiện tại:** `react-native-health-connect` 6.x yêu cầu React Native ≥ 0.89. Nyxara Fit đang dùng 0.88.1 nên nếu triển khai ngay, cần chọn **5.x** và kiểm tra cấu hình `MainActivity` theo [hướng dẫn tương thích của thư viện](https://github.com/matinzd/react-native-health-connect#installation).

EAS Build là một lựa chọn để build. Có thể build bằng Xcode và Android Studio tại máy phát triển. Việc build local không loại bỏ yêu cầu entitlement, ký ứng dụng và điều kiện phân phối của từng nền tảng.

Các API cloud có thể dùng backend với trình duyệt OAuth. Nếu cần chuyển hướng đăng nhập về app bằng custom scheme, [Expo cũng khuyến nghị development build thay cho Expo Go](https://docs.expo.dev/guides/authentication/).

### B3. Google Fit và Fitbit đang thay đổi thế nào?

Đây là hai lịch ngừng dịch vụ riêng biệt.

| Mốc | Sự kiện |
|---|---|
| 01/05/2024 | Google Fit API ngừng nhận đăng ký mới |
| 30/09/2026 | Fitbit Web API cũ hết hỗ trợ |
| 02/11/2026 | Fitbit Web API và Fitbit OAuth cũ đã tắt, trả HTTP 410 |
| Cuối năm 2026 | Google Fit API, bao gồm REST API, hết thời gian hỗ trợ theo lịch Google công bố |

Nguồn chính thức: [Google Fit Migration FAQ](https://developer.android.com/health-and-fitness/health-connect/migration/fit/faq), [Fit Migration Guide](https://developer.android.com/health-and-fitness/health-connect/migration/fit), [Google Health API — cập nhật 26/11/2026](https://developers.google.com/health/about).

Google hiện có hai hướng:

- **Health Connect** dành cho trao đổi dữ liệu trên thiết bị Android.
- **Google Health API v4** dành cho tích hợp cloud, tiếp nối Fitbit Web API.

Google Health API giới hạn ứng dụng chưa xác minh ở 100 người dùng. Google công bố chi phí đánh giá CASA cho phạm vi quyền hạn chế khoảng **500–4.500 USD**, thời gian khoảng 2–6 tuần tùy cấp đánh giá, có yêu cầu đánh giá hằng năm. [Google Health API App Verification](https://developers.google.com/health/app-verification).

Với ngân sách Nyxara Fit hiện tại, Health Connect nên đi trước.

### B4. Có cần tích hợp riêng Samsung, Garmin không?

**Chưa cần.**

- Samsung Health đã [đồng bộ với Health Connect](https://developer.samsung.com/health/health-connect-faq.html). Tuy nhiên [bảng ánh xạ của Samsung](https://developer.samsung.com/health/blog/en/accessing-samsung-health-data-through-health-connect) cho thấy calo buổi tập có thể được ghi thành `TotalCaloriesBurnedRecord`. Phạm vi đồng bộ phụ thuộc phiên bản.
- Garmin hỗ trợ chia sẻ sang [Apple Health](https://support.garmin.com/en-PH/?faq=lK5FPB9iPF5PXFkIpFlFPA&productID=125677) và [Health Connect trên Android 14 trở lên](https://support.garmin.com/en-US/?faq=JToBEy0jfe6pIygark2Ui5).

Cần thử bằng thiết bị thật trước khi quảng bá hỗ trợ đầy đủ từng hãng.

### B5. Riêng Strava có vấn đề lớn với Nyxara Fit

[Strava API Policy, hiệu lực 01/06/2026](https://www.strava.com/legal/api_policy), đặc biệt §5.3–5.4, hạn chế:

- Sử dụng dữ liệu Strava trong ứng dụng AI, kể cả dữ liệu dẫn xuất, ngữ cảnh LLM, embedding và RAG.
- Gộp dữ liệu Strava với dữ liệu khách hàng khác và xử lý phân tích.
- Lưu trữ, sử dụng lại dữ liệu ngoài các trường hợp được phép.

[API Agreement](https://www.strava.com/legal/api) còn giới hạn việc hiển thị dữ liệu cho chính người cung cấp.

Các điều kiện này xung đột trực tiếp với AI coach, tổng kết tuần, dashboard gia đình và phép gộp tiêu hao đang đề xuất. **Tôi loại Strava khỏi kiến trúc đồng bộ hiện tại**, kể cả khi có thể kết nối OAuth về mặt kỹ thuật.

---

# 2. Kiến trúc đề xuất

## 2.1. Những gì repo đã có

Đã đọc `AGENTS.md`, `CLAUDE.md`, hai đặc tả sản phẩm và lần theo luồng backend đến giao diện.

| Thành phần | Hiện trạng |
|---|---|
| [energy.py](../../apps/backend/app/domain/nutrition/energy.py#L16) | Tính mức nền, vận động theo MET, giới hạn thời lượng |
| [targets.py](../../apps/backend/app/domain/nutrition/targets.py#L14) | Tính BMR, TDEE, mục tiêu theo mức vận động |
| [profile.py](../../apps/backend/app/application/health/profile.py#L63) | Lấy cân nặng gần nhất tính đến ngày đang xét, áp dụng điều chỉnh mục tiêu |
| [workout.py](../../apps/backend/app/domain/training/workout.py#L37) | Có thời điểm bắt đầu, kết thúc, thời lượng từng bài |
| [models.py](../../apps/backend/app/infrastructure/adapters/health/models.py#L119) | `workout_logs` dùng khóa `(plan_id, day)`, phụ thuộc buổi trong kế hoạch |
| [meals.py](../../apps/backend/app/application/nutrition/meals.py#L946) | Tính tiêu hao hôm nay, lượng còn lại và nhắc đạm |
| [logs.py](../../apps/backend/app/application/tracking/logs.py#L260) | Tính tiêu hao và cân bằng dinh dưỡng tuần |
| [authorization.py](../../apps/backend/app/application/auth/authorization.py#L64) | Phân quyền tập trung theo phiên và hồ sơ |

Phát hiện quan trọng nhất là `workout_logs` hiện gắn chặt với lộ trình. Tạo một kế hoạch giả chỉ để lưu 30 phút nhảy tự do sẽ làm sai ngữ nghĩa dữ liệu và ảnh hưởng thống kê hoàn thành bài.

Nên giữ nguyên bảng này.

## 2.2. Luồng dữ liệu

```text
 Apple Watch ──► Apple Health ──► HealthKit ───────┐
                                                  │
 Galaxy Watch ─► Samsung Health ─┐                 │
 Fitbit ───────► Google Health ──┼► Health Connect ┤
 Garmin ───────► Garmin Connect ─┘                 │
                                                  ▼
                                      App Expo trên điện thoại
                                      Xin quyền, đọc, đồng bộ
                                                  │
                                                  ▼
 Ghi tập tự do ──────────────────────────────► FastAPI
 Camera sau này ─► Kết quả chuyển động ───────►    │
 Buổi tập trong kế hoạch ─────────────────────►    │
                                                  ▼
                                      Domain năng lượng
                                      Kiểm tra và chống trùng
                                                  │
                                                  ▼
                                       PostgreSQL + API
                                         ├── App Expo
                                         ├── Web/PWA
                                         └── Báo cáo tuần
```

**Backend là nguồn sự thật của số liệu hiển thị trong Nyxara.** Đồng hồ và các kho sức khỏe cung cấp dữ liệu đầu vào có nguồn gốc, đơn vị và thời gian rõ ràng.

Web không cần quyền HealthKit hoặc Health Connect. Người dùng đồng bộ trên điện thoại, sau đó xem báo cáo trên web bằng cùng tài khoản.

## 2.3. Bảng dữ liệu mới

Đề xuất tối thiểu hai bảng, tận dụng `workout_logs` hiện có.

### `activity_sessions` — buổi vận động ngoài kế hoạch và dữ liệu nhập

| Cột | Ý nghĩa |
|---|---|
| `id`, `profile_id` | Định danh và chủ sở hữu |
| `source` | `manual`, `timer`, `camera`, `healthkit`, `health_connect` |
| `source_app`, `external_id` | Ứng dụng gốc và ID bản ghi ngoài |
| `started_at`, `ended_at`, `timezone` | Khoảng thời gian thực tế, dùng `timestamptz` |
| `activity_code` | Mã loại vận động đã chuẩn hóa |
| `active_seconds` | Thời gian vận động thực |
| `energy_kcal`, `energy_kind` | Giá trị nguồn và loại `active`, `total`, `unknown` |
| `met_code`, `met_value`, `weight_kg_used` | Đầu vào khi backend tính MET |
| `source_updated_at`, `deleted_at` | Đồng bộ sửa, xóa từ nguồn |

Ràng buộc duy nhất trên `(profile_id, source, source_app, external_id)` với dữ liệu nhập. Ghi tay/offline dùng ID ổn định để gửi lại không tạo bản ghi trùng.

### `health_connections` — kết nối và sự đồng ý

| Cột | Ý nghĩa |
|---|---|
| `profile_id`, `provider`, `device_id` | Kết nối gắn đúng hồ sơ và thiết bị |
| `requested_scopes` | Danh sách loại dữ liệu đã xin |
| `consent_version`, `consented_at` | Phiên bản và thời điểm đồng ý đồng bộ |
| `last_synced_at`, `sync_cursor` | Tiến độ đồng bộ từng loại dữ liệu |
| `revoked_at` | Thời điểm ngắt kết nối |

Không lưu nhãn `read_permission_granted=true` cho HealthKit vì Apple không cung cấp khả năng xác định chắc chắn người dùng đã cho đọc hay chưa.

Chưa cần bảng nhịp tim từng giây, video, tọa độ khung xương hoặc bảng tổng calo độc lập. Cân nặng đã có luồng riêng, nếu nhập từ thiết bị thì tái sử dụng luồng hiện có sau khi người dùng xác nhận.

## 2.4. API đề xuất

| API | Chức năng |
|---|---|
| `GET /activities/catalog` | Danh sách hoạt động và nhãn do backend cung cấp |
| `POST /activities` | Ghi một buổi tập tự do |
| `DELETE /activities/{id}` | Xóa buổi của chính chủ |
| `POST /health-connections` | Ghi nhận đồng ý kết nối |
| `POST /health-connections/{id}/sync` | Đồng bộ theo lô, hỗ trợ thêm, sửa, xóa |
| `DELETE /health-connections/{id}` | Ngắt kết nối |
| `GET /meals/today` | Mở rộng response hiện có, thêm chi tiết nguồn tiêu hao |
| `GET /profiles/{profile_id}/weekly-summary` | Dùng chung phép tính với ngày |

Các endpoint ghi lấy danh tính từ phiên, gọi `authorize(...)` và áp dụng xác minh email theo §11.4. Không cho người quản lý tự đồng bộ dữ liệu sức khỏe trên điện thoại của họ vào hồ sơ bác Hoa.

Client TypeScript sinh lại từ OpenAPI. Web và app chỉ hiển thị số được backend trả về.

---

## 2.5. Chống tính trùng calo

Đây là phần cần chốt trước khi triển khai.

### Công thức hiện tại

[energy.py](../../apps/backend/app/domain/nutrition/energy.py#L16) đang tính:

```text
Mức nền ngày = BMR × 1,2

Năng lượng tập thêm =
    Σ (MET − 1) × 3,5 × cân nặng (kg) ÷ 200 × số phút

Tiêu hao ngày = Mức nền ngày + Năng lượng tập thêm
```

Buổi hiện tại phải hoàn thành và có hiệp thực tế. Mỗi bài tính tối đa 20 phút, cả buổi tối đa 120 phút.

**Có hai nguy cơ tính trùng khác nhau.**

1. Một buổi xuất hiện đồng thời trong app, camera, đồng hồ và ghi tay.
2. Calo hoạt động cả ngày từ đồng hồ chứa cả vận động sinh hoạt vốn đã được ước tính một phần trong hệ số `1,2`.

### Calo thiết bị có gồm mức nền không?

| Trường dữ liệu | Gồm mức nghỉ? | Cách xử lý |
|---|---|---|
| [HealthKit `activeEnergyBurned`](https://developer.apple.com/documentation/healthkit/hkquantitytypeidentifier/activeenergyburned) | Không | Dùng trực tiếp nếu thuộc đúng buổi |
| HealthKit `basalEnergyBurned` | Là phần nghỉ | Không cộng vào BMR hiện có |
| [Health Connect `ActiveCaloriesBurnedRecord`](https://developer.android.com/reference/kotlin/androidx/health/connect/client/records/ActiveCaloriesBurnedRecord) | Không | Dùng trực tiếp nếu thuộc đúng buổi |
| [Health Connect `TotalCaloriesBurnedRecord`](https://developer.android.com/reference/kotlin/androidx/health/connect/client/records/TotalCaloriesBurnedRecord) | Có | Không cộng thẳng vào `BMR × 1,2` |
| [Google Health `active-energy-burned`](https://developers.google.com/health/data-types/calories) | Không | Nhận dạng theo loại dữ liệu |
| [Garmin Active Calories](https://support.garmin.com/en-CA/?faq=lkl4cwCLlK7ox362uGQEV7) | Không | Phần vận động |
| Garmin Activity Calories | **Có** | Tổng năng lượng riêng trong buổi |
| MET thông thường | Có 1 MET nghỉ theo quy ước | Trừ 1 MET như công thức hiện tại |

Không thể nhìn tên chung chung `calories` rồi mặc định là calo hoạt động.

### Thứ tự ưu tiên khi trùng

| Ưu tiên | Nguồn |
|---|---|
| 1 | Lựa chọn nguồn được người dùng xác nhận khi có xung đột |
| 2 | Calo hoạt động từ thiết bị được chọn, khớp chính xác buổi và có dữ liệu hợp lệ |
| 3 | Buổi tập trong Nyxara đã hoàn thành, tính MET theo thời lượng thực |
| 4 | Buổi tự do bấm giờ hoặc ghi tay đã xác nhận loại vận động |
| 5 | Camera suy ra hoạt động, chỉ dùng khi người dùng xác nhận và đã kiểm chứng |

Quy tắc xử lý:

- Cùng ID nguồn thì cập nhật bản ghi hiện có.
- Cùng thời gian, cùng hoạt động, nguồn khác nhau thì chọn một nguồn năng lượng.
- Giao nhau một phần thì chỉ tính phần không trùng khi có dữ liệu đủ chi tiết. Nếu chỉ có tổng cả buổi, giữ một nguồn ưu tiên hoặc yêu cầu xác nhận.
- Không lấy số cao nhất, không cộng trung bình hai nguồn.
- Không đổi số bước thành calo rồi cộng tiếp vào calo đồng hồ.
- Không trừ thêm 1 MET khỏi dữ liệu đã là `active`.
- Tổng `total` chỉ được chuyển thành `active` khi có phần nghỉ tương ứng đáng tin cậy. Nếu thiếu, dùng MET hoặc để chưa xác định.
- Phân bổ buổi qua nửa đêm theo múi giờ hồ sơ. Làm tròn một lần ở cuối bằng `round_half_up`.

Health Connect có [cơ chế ưu tiên và loại trùng khi aggregate](https://developer.android.com/health-and-fitness/health-connect/aggregate-data). Cơ chế đó không giải quyết được toàn bộ trùng lặp với nhật ký riêng của Nyxara.

### Ví dụ với anh Nam

Giả sử cùng một buổi nhảy 30 phút, dùng mức ước tính 5 MET để minh họa.

| Nguồn | Kết quả |
|---|---:|
| Backend tính MET với cân nặng 78 kg | 164 kcal |
| Apple Watch ghi active energy | 190 kcal |
| Camera ước tính | 180 kcal |
| Người dùng ghi tay lại hoạt động | 164 kcal |
| **Kết quả được sử dụng** | **190 kcal** |

Nhật ký vẫn giữ thông tin buổi tập và nguồn tương ứng. Tiêu hao chỉ ghi nhận một lần.

### Giữ công thức nào?

**Giai đoạn đầu, giữ nguyên `BMR × 1,2` và chỉ thay thế phần năng lượng từng buổi bằng dữ liệu thiết bị hợp lệ.**

Hiển thị tổng hoạt động cả ngày từ đồng hồ thành chỉ số tham khảo riêng. Chưa đưa tổng này vào phép tính tiêu hao Nyxara.

Nếu sau này muốn chuyển sang mô hình toàn ngày, cần đặc tả và kiểm chứng riêng cho ngày đeo đủ, ngày đeo thiếu, thời gian ngủ, mức nghỉ và các thành phần tiêu hao khác.

Giữ nguyên:

```text
Calo còn lại = Mục tiêu ăn − Năng lượng đã ăn
```

Không cộng lại phần vừa tập vào lượng được phép ăn. Không thay đổi `calc_targets` hay `adjust_calories`. Tổng tuần vẫn chỉ tính cân bằng dinh dưỡng trên ngày có bữa đã xác nhận.

---

# 3. Luồng xin quyền và kế hoạch triển khai

## 3.1. Xin quyền theo ngữ cảnh

Không hỏi kết nối đồng hồ ngay khi đăng ký. Không gộp đồng ý xử lý sức khỏe, đồng ý AI bên thứ ba và quyền đọc dữ liệu thiết bị.

### Luồng Tiêu chuẩn

```text
Cá nhân
  └── Kết nối thiết bị sức khỏe
        ├── Apple Health / Health Connect
        ├── Dữ liệu sẽ sử dụng
        ├── Mục đích và nơi lưu trữ
        └── Người dùng chủ động chọn kết nối
                 ↓
          Màn giải thích quyền
                 ↓
          Hộp thoại hệ thống
                 ↓
          Đồng bộ khi mở app
                 ↓
          Hiển thị nguồn và lần cập nhật gần nhất
```

Ví dụ câu chữ:

> **Đồng bộ buổi tập từ đồng hồ**
>
> Nyxara Fit sẽ đọc thời gian tập và năng lượng vận động để cập nhật nhật ký của bạn. Dữ liệu được đồng bộ về tài khoản Nyxara Fit để bạn xem trên điện thoại và web.
>
> Bạn có thể ngắt kết nối bất cứ lúc nào.

Ở màn lựa chọn tính năng, cho phép **Kết nối** / **Để sau**. Nếu có màn riêng ngay trước hộp thoại quyền iOS, dùng một nút **Tiếp tục** theo [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/privacy).

### Quyền tối thiểu cho phiên bản đầu

| Dữ liệu | Xin ngay? |
|---|---|
| Đọc buổi tập | Có, khi kết nối |
| Đọc năng lượng hoạt động | Có, khi kết nối |
| Đọc bước chân | Khi đã có tính năng thống kê bước |
| Nhịp tim | Chưa |
| Cân nặng | Khi người dùng bật nhập cân tự động |
| Ghi dữ liệu sang hệ thống | Chưa |
| Đọc nền, lịch sử mở rộng | Chưa |
| GPS, microphone, danh bạ | Không |

Cần lập danh sách nguồn được phép nhập. Không dùng dữ liệu nhập từ Strava cho luồng AI hoặc tổng hợp nếu chưa làm rõ quyền sử dụng.

## 3.2. Yêu cầu riêng từng nền tảng

### Apple HealthKit

- Bật HealthKit capability và entitlement.
- `NSHealthShareUsageDescription` cho quyền đọc.
- `NSHealthUpdateUsageDescription` khi yêu cầu ghi.
- Giải thích mục đích bằng tiếng Việt và tiếng Anh.
- Không dùng dữ liệu HealthKit cho quảng cáo, khai thác hành vi hoặc lưu thông tin sức khỏe cá nhân trên iCloud.
- Không ghi dữ liệu sai, suy đoán thiếu căn cứ vào HealthKit.

[Apple HealthKit Privacy](https://developer.apple.com/documentation/healthkit/protecting-user-privacy) · [Configuring HealthKit](https://developer.apple.com/documentation/Xcode/configuring-healthkit-access) · [App Store Review Guidelines §5.1.3](https://developer.apple.com/app-store/review/guidelines/#health-and-health-research).

**Đặc biệt:** ứng dụng không biết chắc người dùng đã từ chối quyền đọc. Khi không có mẫu dữ liệu, giao diện nên ghi “Chưa có dữ liệu để đồng bộ”, tránh kết luận người dùng chưa cấp quyền hoặc hôm nay vận động bằng 0.

### Android Health Connect

- Android 14 trở lên tích hợp trong hệ thống.
- Android 9–13 cần ứng dụng Health Connect và Google Play Services. Kiểm tra khả dụng trước khi hiện kết nối. [Availability](https://developer.android.com/health-and-fitness/health-connect/availability).
- Khai báo quyền manifest đúng dữ liệu sử dụng, ví dụ `READ_EXERCISE`, `READ_ACTIVE_CALORIES_BURNED`.
- Màn giải thích chính sách phải xử lý `ACTION_SHOW_PERMISSIONS_RATIONALE` trên Android cũ và `VIEW_PERMISSION_USAGE` trên Android 14+.
- Hoàn thiện Health Apps declaration, khai báo quyền Health Connect và lý do cho từng loại dữ liệu, Data safety, privacy policy công khai nhất quán với app.

[Tài liệu tích hợp Android](https://developer.android.com/health-and-fitness/health-connect/get-started) · [Yêu cầu phát hành Google Play](https://developer.android.com/health-and-fitness/health-connect/publish).

### Từ chối và thu hồi

| Tình huống | Hành vi |
|---|---|
| Từ chối toàn bộ | Vẫn ghi tập và tính MET bình thường |
| Chỉ cho đọc buổi tập | Dùng thời lượng và hoạt động đã xác nhận để tính MET khi đủ dữ liệu |
| Thu hồi quyền hệ thống | Dừng đọc mới, không hỏi lại liên tục |
| Ngắt kết nối trong Nyxara | Dừng đồng bộ, hủy token nếu có, hướng dẫn thu hồi quyền hệ thống |
| Xóa dữ liệu đã nhập | Xác nhận, xóa dữ liệu nguồn đã lưu, tính lại báo cáo bị ảnh hưởng |
| Đăng xuất, đổi hồ sơ | Không tiếp tục đồng bộ sang hồ sơ mới nếu chưa được đồng ý lại |

Việc ngắt kết nối, thu hồi quyền hệ thống và xóa dữ liệu đã lưu trên server là ba thao tác khác nhau. Giao diện cần giải thích rõ.

### Chế độ Đơn giản

Ví dụ cho bác Hoa:

> **Tự ghi lại lúc bác vận động**
>
> Điện thoại sẽ lấy thời gian tập từ đồng hồ để bác không phải ghi bằng tay.
>
> **Kết nối đồng hồ**  
> **Quay lại**

Giữ chữ ≥20pt, nút ≥56px, tương phản ≥7:1, tối đa hai nút, không menu ẩn, xác nhận trước thay đổi. Chỉ hiện “Hôm nay bác đã vận động 25 phút”. Không đưa calo, MET, nhịp tim hoặc biểu đồ phức tạp vào màn hình chính.

Chị Lan có thể hỗ trợ mở luồng, nhưng việc kết nối phải thực hiện trên máy và phiên của bác Hoa với sự đồng ý phù hợp.

## 3.3. Làm được gì trước 22/12?

Ước lượng dưới đây là ngày công kỹ thuật cho một người đã quen repo, chưa tính thời gian đăng ký và duyệt bên ngoài.

| Hạng mục | Ước lượng | Khả năng trước hạn |
|---|---:|---|
| Chốt đặc tả nguồn năng lượng và chống trùng | 0,5–1 ngày | Cao |
| Ghi hoạt động tự do, bấm giờ, MET, xác nhận | 2–4 ngày | Có thể nếu ưu tiên |
| Đồng bộ báo cáo ngày, tuần, kiểm thử | 1–2 ngày | Có thể |
| Health Connect chỉ đọc | 3–5 ngày + thiết bị, khai báo | Có thể prototype riêng, không đạt luật P0 |
| HealthKit chỉ đọc | 3–5 ngày + tài khoản, thiết bị | Sau P0 |
| Hai nền tảng hoàn chỉnh, đồng bộ sửa/xóa, quyền riêng tư | 2–4 tuần | Sau P0 |
| Camera đếm động tác có kiểm thử | 1–3 tuần | Sau P0 |
| Camera ước tính calo đủ bằng chứng | Nhiều tuần đến nhiều tháng | Không cam kết khi chưa có bộ đo |

**Tôi khuyên không thay đổi mục tiêu P0 hiện tại.** Nếu chủ sản phẩm muốn thêm đúng một tính năng để demo, chọn **Tập tự do**:

```text
Tập luyện → Tập tự do → Nhảy theo nhạc
          → Bắt đầu → Tạm dừng / Kết thúc
          → Xác nhận → Backend tính mức tiêu hao ước tính
```

Dùng mã hoạt động từ [Compendium 2024 – Dancing](https://pacompendium.com/dancing/), cùng nguồn mà repo đã sử dụng trong [docs/licenses.md](../../docs/licenses.md#L112). Cần duyệt cách chọn mức cường độ và giới hạn thời gian riêng cho buổi tự do.

Ngoài ra, 22/12 là hạn hoàn thành MVP nội bộ. Nếu mở tài khoản Google Play cá nhân mới như kế hoạch, quy định [12 người thử liên tục 14 ngày](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en-419) khiến việc phát hành công khai trước 22/12 không khả thi ngay cả khi code đã hoàn thành.

---

# 4. Mâu thuẫn với AGENTS.md và đặc tả hiện tại

| Quy tắc hiện tại | Mâu thuẫn hoặc thiếu sót | Đề xuất |
|---|---|---|
| AGENTS §5 — mọi P0 chạy Expo Go | Hai kho sức khỏe và camera native cần dev build | Giữ nguyên P0. Sau P0 chuyển bản thử chính sang development build |
| Product 01 §2 | Apple Health và Health Connect đã nằm ngoài P0 | Tạo phạm vi P1 riêng |
| Product 01 §10.1 — toàn bộ AI chạy server | Pose local vi phạm quy tắc | Chỉ sau P0 cho phép model thị giác nhỏ xử lý tại máy, không lưu hình |
| Product 01 §10.2 — chỉ xin camera và thông báo | Đọc dữ liệu sức khỏe cần quyền bổ sung | Cho phép danh sách quyền sức khỏe theo tính năng, mặc định tắt |
| AGENTS §2 — calo do domain tính | Thiết bị cung cấp kcal đã ước tính | Bổ sung quy định domain được tiếp nhận số đo ngoài có nguồn, kiểm tra, chuẩn hóa và quyết định sử dụng |
| Product 01 §3.4 — buổi tập theo bài, trần 20 phút/bài | Nhảy tự do có thể kéo dài hơn một bài hiện tại | Đặc tả riêng buổi vận động liên tục, giữ trần hiện tại cho lộ trình |
| Product 01 §11.4 — quyền gia đình | Có nguy cơ nhập nhầm dữ liệu máy người quản lý | Chỉ chính chủ kết nối và đồng bộ, quyền xem tóm tắt xét riêng |
| Product 01 §12 | Thiếu mô tả nguồn, lưu trữ, thu hồi dữ liệu thiết bị | Cập nhật `/privacy`, khai báo store và kiểm kê dữ liệu |
| Product 01 §11.1 và luật Expo Go | Google login trên app đã được ghi nhận cần bản build | Phân biệt tiêu chí chạy luồng lõi trên Expo Go và kiểm thử tích hợp native trên bản build |

### Một điểm pháp lý cần cập nhật ngay

Repo đang lấy NĐ 13/2023/NĐ-CP làm căn cứ chính.

Tại thời điểm 12/12/2026, căn cứ này đã cũ:

- [Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15](https://vanban.chinhphu.vn/?classid=1&docid=214590&pageid=27160&typegroup=) có hiệu lực từ 01/01/2026.
- [Nghị định 356/2025/NĐ-CP](https://vanban.chinhphu.vn/?docid=216387&pageid=27160) có hiệu lực từ 01/01/2026. Khoản 2 Điều 42 quy định NĐ 13/2023 hết hiệu lực.

Nên cập nhật căn cứ trong AGENTS và tài liệu sản phẩm, đồng thời rà soát nghĩa vụ xử lý dữ liệu nhạy cảm, đánh giá tác động, chuyển dữ liệu ra nước ngoài và bằng chứng đồng ý trước khi phát hành thương mại.

Tôi cũng chưa thấy `docs/store/data-inventory.md` trong checkout hiện tại dù §12.4 đã tham chiếu đến file này.

Các giới hạn dung lượng Android ≤40 MB mỗi ABI, iOS ≤60 MB, mở nguội dưới 3 giây và web ≤200 KB gzip vẫn nên giữ nguyên. Mọi SDK mới phải đo chênh lệch trên bản release.

---

# 5. Những quyết định chủ sản phẩm phải chốt

| # | Quyết định | Phương án tôi đề xuất |
|---|---|---|
| 1 | Có mở rộng P0 trong 10 ngày còn lại? | Chỉ thêm Tập tự do nếu các task bắt buộc đã ổn định |
| 2 | Tính năng bắt buộc trước khi ra thị trường? | HealthKit + Health Connect chỉ đọc |
| 3 | Có chấp nhận chuyển sang development build sau P0? | Có |
| 4 | Có ngân sách Apple Developer 99 USD/năm và Play Console 25 USD? | Chuẩn bị ngay |
| 5 | Dữ liệu đồng bộ ban đầu? | Buổi tập và năng lượng hoạt động. Bước chân bổ sung khi có màn hình sử dụng |
| 6 | Có ghi ngược sang Apple Health/Health Connect? | Chưa, tránh vòng lặp và dữ liệu sai |
| 7 | Dùng calo đồng hồ thế nào? | Thay thế MET đúng buổi, không cộng tổng hoạt động ngày vào nền hiện tại |
| 8 | Có cho phép calo vừa tập làm tăng mục tiêu ăn? | Không |
| 9 | Camera nhằm mục đích gì? | Đếm động tác và nhận diện vận động trước. Chưa bán tính năng đo calo |
| 10 | Đồng bộ lịch sử bao lâu, giữ dữ liệu bao lâu, ngắt kết nối xử lý thế nào? | Nhập tối đa 30 ngày ban đầu, cho phép xóa riêng dữ liệu nhập, chốt chính sách lưu giữ trước triển khai |
| 11 | Có cho AI và người quản lý tiếp cận dữ liệu thiết bị? | Mặc định không gửi dữ liệu thiết bị vào LLM. Tóm tắt gia đình chỉ dùng dữ liệu được phép |
| 12 | Có đầu tư API cloud trực tiếp của từng hãng? | Chỉ khi có nhu cầu thực tế mà HealthKit/Health Connect không đáp ứng |

---

**Khuyến nghị cuối cùng:** trước khi thương mại hóa, Nyxara Fit nên đầu tư vào **ghi vận động tự do + đồng bộ đồng hồ + chống tính trùng + quản lý quyền riêng tư**. Bốn phần này tạo giá trị sử dụng hằng ngày rõ hơn camera đo calo và có thể xây trên kiến trúc hiện tại.

**Phạm vi rà soát:** chỉ đọc trên nhánh `main`, worktree hiện tại. Không sửa file, không commit, không đụng dữ liệu riêng tư. Các thay đổi Git có sẵn được giữ nguyên. Đã đối chiếu mã nguồn và tài liệu chính thức, chưa chạy build/test, đo pin, dung lượng hoặc xác minh đồng bộ trên thiết bị thật. Các ước lượng thời gian và thứ tự ưu tiên là đề xuất kỹ thuật, chưa phải đặc tả đã duyệt.