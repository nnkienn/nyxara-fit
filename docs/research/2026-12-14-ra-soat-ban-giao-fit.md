# Rà soát bàn giao Nyxara Fit · 14/12/2026

Trạng thái được ghi tại thời điểm rà soát, trước đợt cập nhật dev cùng ngày.

**Chưa đủ điều kiện đóng toàn bộ bàn giao hoặc duyệt bản beta đầy đủ.** Các đợt F–R đã có mã nguồn, báo cáo hoặc dữ liệu tương ứng. Đợt S còn chờ triển khai. Bộ đo AI đã chạy với Ollama nhưng chưa có cấu hình đạt cổng duyệt. Ba đợt P, Q, R và phần bổ sung của O hiện ở workspace. [Bản giao việc](../giao-codex.md) · [Tiêu chí beta](../product/04-ky-thuat-ai.md#7-bộ-đo-và-ngưỡng-duyệt--o)

## 1. Đã làm và tình trạng từng đợt

| Đợt | Trạng thái | Kết quả rà soát |
|---|---|---|
| D/E | Đã lên main | Có chính sách và điều khoản, chỉ số quản trị, đồng hồ vận động, Free/Pro, dùng thử và thưởng mời bạn. Kiểm thử lại chỉ số, hạn mức và thưởng mời đạt. Nội dung pháp lý còn chờ chủ sản phẩm duyệt. Commit `4943f66`, `80c4a74`, bản sửa `00b5616`. |
| F | Đã gộp | 40 món nháp ban đầu, CLI duyệt và ảnh cân trên web. Kiểm thử CLI đạt. Độ chính xác ảnh cân E3 và thử trên thiết bị thật còn thiếu. Merge `2a5f3d0`. |
| G | Đã gộp | Món nhà mình có quản lý công thức, ghi theo số phần và xem trước trên web/Expo. Bốn ca công thức cá nhân đạt. Merge `65dd1ca`, migration `0028`. |
| H | Đã gộp | Bài tính theo giây, kỷ lục/biểu đồ và hàng đợi ghi hiệp khi mất mạng. Ca bài tính giây, kỷ lục và kiểm tra giao diện tập đạt. Thử mất mạng rồi đồng bộ trên Expo Go còn thiếu. Merge `f23a2d7`, migration `0029`. |
| Nghiên cứu món | Có báo cáo | Danh sách 200 món, thứ tự biên tập và nguồn tham chiếu. Tình trạng kho thực tế là 10 món phát hành và 90 nháp. [Báo cáo nghiên cứu](../../.worktrees/dish-research.result.md) |
| I/J | Đã lên main | Có bài rà độc lập, bảng đối chiếu và bản chốt tiêu chí chất lượng, cách dùng AI và phân đợt. Commit `67220cd`. [Bản chốt kỹ thuật](../product/04-ky-thuat-ai.md) · [Báo cáo nghiên cứu](2026-12-13-ky-thuat-ai.md) |
| K | Mã nguồn đạt kiểm tra kỹ thuật | Có hợp đồng công cụ, xác nhận/hoàn tác, giữ ngữ cảnh phiên, kiểm số và 50 câu đời thường mới. Bộ định tuyến bằng code đạt 50/50; web và Expo nhận dần câu trả lời đã kiểm. Chưa đủ mẫu chấm giọng trên cấu hình chạy thật. Commit `360b109`. |
| L | Mã nguồn đạt kiểm tra kỹ thuật | Có nhận diện hai bước, sáu hệ số, khoanh khoảng kcal, câu hỏi lại và ước tính từ nguyên liệu quan sát trong ảnh. Kiểm thử ảnh, kích thước, quyền và ước tính từ gram quan sát đạt. Cấu hình triển khai và chất lượng ảnh còn vướng các mục dưới đây. Commit `d3795af`. |
| M | Đã lên main, còn thiếu xác nhận chất lượng | Có CRAG cho hướng dẫn và ghi chữ, một lần truy xuất lại, lựa chọn ứng viên khi khớp yếu, trích nguồn và bộ đo context precision/recall, faithfulness. Các ca CRAG đạt. Hai cấu hình có reranker đạt recall 15/15 trên tập thử, nhưng chỉ 2/13 câu mỗi cấu hình được model chấm là đúng trọng tâm. Các nhận định trả về trong lần đo đều trích nguyên văn, nên chưa có mẫu để xác nhận chất lượng diễn giải. Commit `39c1d75`, `80c93b2`. [Kết quả RAG](2026-12-14-do-ai.md#rag-có-reranker) |
| N | Mã nguồn đạt, dev còn thiếu schema | Có bảng `ai_calls`, thống kê quản trị, cảnh báo theo ngưỡng trên bảng quản trị, 👍/👎 và đồng ý riêng khi chia sẻ câu hỏi/bản chỉnh ảnh. Các ca quyền, xuất/xóa và rút đồng ý giữa lúc xử lý đạt. Dev chưa có bảng `ai_calls`. Giá theo model vẫn cần chốt. Commit `510e73e`, migration `0030`. |
| O | Có CLI và kết quả đo, chưa đạt cổng beta | Commit `d95b2a3` có `eval_ai`, bộ nhập E6/Nutrition5k và báo cáo trên hai cấu hình Ollama. Workspace có phần bổ sung cho đường chạy API và kiểm tra hạn mức bằng mô phỏng. Chưa có kết quả so hai API thật, E6 còn trống, E3/E5 chưa có kết quả duyệt trong báo cáo. [Báo cáo đo AI](2026-12-14-do-ai.md) |
| P | Đạt lõi kỹ thuật trên workspace | Có lưu mức cay, món quen và thời điểm tập khi người dùng xác nhận. Có Cài đặt web/Expo, dùng lại trong coach và ưu tiên món quen trong gợi ý bữa, xuất và xoá khi rút đồng ý. Ca vòng đời đạt. Chưa có mục lưu chỗ đau do người dùng tự khai như ví dụ ở bản chốt. Migration `0031`. [Các mục hỗ trợ](../../apps/backend/app/domain/health/memory.py) |
| Q | Đạt kiểm tra kỹ thuật trên workspace | Có hai lựa chọn sau khi hoàn tất hồ sơ. Ghi calo vào màn nhập bữa; bắt đầu tập vào sàng lọc trước khi xin lộ trình. Đổi được trong Cài đặt; hồ sơ cũ có thể chọn tại đó. Ba ca backend đạt. Đợt Q đã kiểm hai nhánh và đổi lựa chọn qua Chromium. Chưa thử Expo Go trên máy thật hoặc xác nhận KPI 60 giây với người dùng. Migration `0032`. [Cách đo](../backend.md#mục-tiêu-bắt-đầu-và-thời-gian-ghi-bữa-đầu) |
| R | Xong lô nháp trên workspace | Thêm 50 nháp ưu tiên, nâng tổng lên 90. Các nháp mới qua `review_dishes` với 31 mã USDA đã đối chiếu. Đổi thứ tự để tránh món đã có và nguyên liệu chưa có bản ghi tương đương. Mốc phát hành 50 món vẫn cần duyệt và đưa thêm 40 món vào kho. [Tệp nháp](../../data/fixtures/dish_drafts.json) |
| S | Còn chờ triển khai | Có kiểm tra sức sống nội bộ trong Compose. Chưa thấy tích hợp Sentry cho FastAPI, Next.js, Expo hoặc hướng dẫn giám sát bên ngoài trong tài liệu deploy. [Cấu hình production](../../compose.prod.yml) · [Hướng dẫn triển khai](../deploy.md) |

## 2. Lệch đặc tả và điểm chặn beta

1. **Dev đang lệch phiên bản và thiếu schema N–Q.** Local và remote `main` đều ở `d95b2a3`; CI của SHA này đã đạt. Database dev ở `0029_timed_sets`, thiếu cả `ai_calls`, `user_memory` và cột `health_profiles.starting_goal`. CLI trong container API dev báo head `0023_habit_waterings`. OpenAPI tại cổng `18096` có `/admin/ai-usage` nhưng thiếu hai endpoint P/Q; đường thống kê AI cần bảng đang thiếu. Cần dùng cùng một bản build cho API, migration và web khi cập nhật dev. [CI của main](https://github.com/nnkienn/nyxara-fit/actions/runs/49208728787) · [Endpoint thống kê AI](../../apps/backend/app/presentation/api/routes/admin.py#L33)
2. **Hướng dẫn deploy có xung đột với tính năng đọc ảnh.** Runbook hiện bảo để trống `LLM_LOCAL_*` và dùng API dự phòng, trong khi backend chỉ khởi tạo vision nếu có model nội bộ được cấu hình. Cả ảnh món và ảnh cân dùng `local_vision()`, trả 503 khi thiếu cấu hình đó. Cấu hình beta cần có vision nội bộ hoặc công bố phạm vi beta chỉ gồm ghi tay/ghi chữ cho các chức năng này. Tương tự, muốn dùng nhánh RAG có reranker cần cấp cấu hình riêng; lệnh `make prod-up` mặc định ghép hai tệp Compose và chưa ghép tệp reranker. [Runbook](../deploy.md#1-chuẩn-bị) · [Khởi tạo vision](../../apps/backend/app/presentation/api/main.py#L205) · [Kiểm model ảnh](../../apps/backend/app/presentation/api/photo_upload.py#L38) · [Compose reranker](../../compose.rerank.yml)
3. **Chưa đủ bằng chứng duyệt AI.** E2 ghi chữ đạt F1 0,974 và MdAPE kcal 0% trên 27/30 bữa có đủ dữ liệu chấm. E7 chỉ đạt 1/10 ca hợp lệ mỗi cấu hình, dưới ngưỡng 90%; MdAPE của đúng một ca hợp lệ lần lượt 94,66% và 97,57%, vượt ngưỡng 20%. Nutrition5k chỉ có 2/12 và 3/12 ảnh trả đủ gram/kcal, cùng dùng một VLM. Thư mục E6 không có manifest. Coach còn thiếu lượt chấm giọng; RAG còn thiếu bằng chứng về diễn giải. Các bảng này là kết quả đo đã lưu của đợt O, cần chạy lại trên cấu hình beta cuối cùng. [Bảng kết quả và mẫu số](2026-12-14-do-ai.md#kết-quả) · [Các ngưỡng duyệt](../product/04-ky-thuat-ai.md#7-bộ-đo-và-ngưỡng-duyệt--o)
4. **Kho phát hành chưa đạt mốc 50.** 90 bản nháp đều ở trạng thái `draft`. R dùng bốn món kế tiếp thay cho bún đậu mắm tôm, matcha latte, bánh canh cua và bánh mì heo quay vì ánh xạ nguyên liệu còn thiếu; gỏi cuốn tôm thịt đã có trong kho thực phẩm. Gram của các công thức mới là ước tính cần cân và duyệt. [Quy trình duyệt món](../backend.md#kho-món)

## 3. Cách thử và bằng chứng

| Kiểm tra lần này | Kết quả |
|---|---|
| Git và CI | Xác nhận SHA remote bằng `git ls-remote`. GitHub CI của `d95b2a3` đạt. CI đó chỉ bao phủ commit đã push. |
| Backend | 58 ca pytest được chọn trực tiếp theo tính năng trên Postgres/Redis Podman riêng, tất cả đạt. Gồm billing/chỉ số, kho món, công thức cá nhân, tập tính giờ/kỷ lục, coach, nhận diện ảnh, CRAG, AI feedback, xuất/xoá dữ liệu, eval, P và Q. |
| Migration | Nâng từ database mới và nâng lại từ `0029_timed_sets` đều đạt trên database kiểm thử riêng. `alembic heads` và `alembic current` đều trả một head `0032_starting_goal`. |
| Lint và API | Ruff đạt trên các file Python đổi từ mốc bàn giao. Sinh lại OpenAPI vào thư mục tạm và so byte với `generated.ts`, kết quả khớp. |
| Web và Expo | Web typecheck và `tsc --noEmit` của Expo đạt. Ba tệp kiểm thử web được chọn về coach stream, nhận diện ảnh món và tập luyện đều đạt. |
| Dữ liệu và bộ đo | `review_dishes` đọc đủ 90 nháp và không có cảnh báo. `eval_coach --routing-only` đạt 50/50. |

Lần rà này kiểm thử theo phạm vi bàn giao trên workspace. Các phép đo AI thật dùng báo cáo đợt O đã lưu. Chưa có kết quả mới trên Safari iOS, Chrome Android, Expo Go máy thật hoặc production.

## 4. Câu hỏi treo và thứ tự đóng bàn giao

1. Chốt cấu hình beta phục vụ ảnh, reranker và coach. Nếu chạy đầy đủ tính năng ảnh, cần vision nội bộ, bộ E6 đã cân, cấu hình API đã được phép và phép đo lặp lại theo các ngưỡng ở tài liệu 04. Chốt giá model và ngưỡng cảnh báo trong cùng lượt cấu hình.
2. Chốt các phần còn thiếu của P và S. P cần quyết định giữ phạm vi ba mục sở thích hay thêm chỗ đau người dùng tự khai. S cần triển khai SDK, cấu hình DSN và giám sát bên ngoài theo mục bàn giao.
3. Gom phần bổ sung O, P, Q và R vào các commit riêng sau khi duyệt. Sau đó đồng bộ build và migration trên dev, thử thao tác chụp/sửa/lưu/hoàn tác, ghi hiệp offline và onboarding trên thiết bị thật. Đo thời gian từ chọn ghi bữa tới lần xác nhận đầu tiên.
4. Chủ sản phẩm duyệt ít nhất 40 nháp cho mốc 50 món, duyệt Chính sách và Điều khoản, xác nhận môi trường production và cấp quyền cho nhóm beta.
