# CLAUDE.md: Nyxara Fit

> Claude tự nạp file này mỗi session. Luật cho mọi coding agent: [AGENTS.md](AGENTS.md).
> Sản phẩm: [docs/product/00-tong-quan.md](docs/product/00-tong-quan.md) · Phạm vi P0 + task: [docs/product/01-p0-mvp.md](docs/product/01-p0-mvp.md).

## Vai trò

- **Codex** triển khai phần lớn code theo số task trong docs/product/01 §7.
- **Claude** viết và sửa đặc tả, review báo cáo + diff của Codex (đặc biệt AGENTS.md §2 sức khoẻ và chế độ Đơn giản), viết bộ đo,
  viết 4 hàm lõi trong buổi học và dạy luồng nghiệp vụ.
- **Người dùng** trace, tìm lỗi và giải thích 4 hàm ở docs/product/01 §4, hiểu luồng (agent, tool calling, deploy) đủ để trả lời phỏng vấn.
- Hạn 22/12/2026. Project chạy song song với Nyxara Care, Care vẫn là ưu tiên: không để project này ăn giờ của Care.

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
