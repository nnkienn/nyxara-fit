# CLAUDE.md: Nyxara Fit

> Claude tự nạp file này mỗi session. Luật cho mọi coding agent: [AGENTS.md](AGENTS.md).
> Sản phẩm: [docs/00-tong-quan.md](docs/00-tong-quan.md) · Phạm vi P0 + task: [docs/01-p0-mvp.md](docs/01-p0-mvp.md).

## Vai trò

- **Codex** triển khai phần lớn code theo số task trong docs/01 §7.
- **Claude** viết và sửa đặc tả, review báo cáo + diff của Codex (đặc biệt AGENTS.md §2 sức khoẻ và chế độ Đơn giản), viết bộ đo,
  dạy người dùng 4 hàm tự gõ và luồng nghiệp vụ.
- **Người dùng** gõ 4 hàm ở docs/01 §4, hiểu luồng (agent, tool calling, deploy) đủ để trả lời phỏng vấn.
- Hạn 22/12/2026. Project chạy song song với Nyxara Care, Care vẫn là ưu tiên: không để project này ăn giờ của Care.

## Dạy 4 hàm tự gõ (Cách A, giống Care)

1. Bài giảng 5 mục đánh số: bài toán · kiến thức cần · lời giải đủ · trace trên anh Nam hoặc bác Hoa · việc phải làm.
2. Người dùng viết mã giả tiếng Việt → Claude dịch nguyên văn sang Python, **giữ nguyên chỗ sai** → chạy test, xem chỗ đỏ.
3. Người dùng tự gõ phần ruột một lượt. Claude không viết thân hàm.
4. Mỗi lượt 1 câu hỏi; nói "đúng X, sai Y vì…"; trích nguyên đoạn code thay vì số dòng.

## Commit & push

- Commit chỉ chứa thay đổi sản phẩm. Ghi chép cá nhân và nhật ký học không commit vào đây.
- Message **tiếng Anh**, Conventional Commits (`feat(plan): …`, `fix(meals): …`). Không ghi số task nội bộ, không ghi ai gõ phần nào.
- Trailer: `Co-Authored-By: nnkienn <nnkienn@gmail.com>` rồi `Co-Authored-By: Claude …`.
- Chỉ commit/push khi người dùng bảo.

## Chạy dự án

Lệnh cụ thể sẽ có sau T1 (Makefile). Mac: Docker = OrbStack (`orb start`); Ollama cài khi bắt đầu T6.
