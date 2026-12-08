# Dữ liệu bên ngoài

Bộ chặn mật khẩu phổ biến dùng danh sách 10.000 mật khẩu tổng hợp của SecLists, bản
`2e3e92569043d24297ca6c35070078e5cf41651e`. Repo lưu SHA-256 của từng cụm từ đã
chuẩn hoá chữ hoa/thường. Dữ liệu này không đi kèm tên tài khoản hay email.

- [Danh sách gốc trong SecLists](https://github.com/danielmiessler/SecLists/blob/2e3e92569043d24297ca6c35070078e5cf41651e/Passwords/Common-Credentials/xato-net-10-million-passwords-10000.txt)
- [Giấy phép MIT](https://github.com/danielmiessler/SecLists/blob/2e3e92569043d24297ca6c35070078e5cf41651e/LICENSE)

```text
MIT License

Copyright (c) 2018 Daniel Miessler

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

```

## Kho bài tập T3

- Minh họa wger có nguồn gốc và tác giả ghi trong từng `guide.image_credit` của
  `data/fixtures/exercises.json`. Nguồn ảnh lấy từ [API wger](https://wger.de/api/v2/exerciseimage/).
  Ảnh được thu nhỏ và chuyển thành WebP, tiếp tục phân phối theo giấy phép CC BY-SA ghi
  từng ảnh. Màn hình hướng dẫn hiển thị tác giả, liên kết tới nguồn và giấy phép.
- Minh họa nét cho các bài còn lại được vẽ riêng cho Nyxara Fit. Chúng thể hiện vị trí chính
  của động tác, không dùng ảnh người thật.
- Bước tiếng Việt được biên soạn riêng, tham khảo [kỹ thuật tập sức mạnh của NSCA](https://www.nsca.com/education/articles/kinetic-select/anaerobic-and-muscle-endurance-development/)
  và các loạt bài [tập sức mạnh](https://www.nhs.uk/live-well/exercise/strength-exercises/),
  [thăng bằng](https://www.nhs.uk/live-well/exercise/balance-exercises/),
  [tập khi ngồi](https://www.nhs.uk/live-well/exercise/sitting-exercises/) và
  [vận động nhẹ](https://www.nhs.uk/live-well/exercise/flexibility-exercises/) của NHS.
- Tải khớp là nhãn ước lượng của dự án theo động tác và tư thế, cần duyệt từng bài theo T3.
  Video được lưu dưới dạng liên kết và chỉ mở sau khi đã có người xem, xác nhận.

## Homepage Nyxara Fit

- Ảnh `nyxara-fit-nutrition-bowl.webp`, `nyxara-fit-meal-prep.webp`, `nyxara-fit-gym-workout.webp`, `nyxara-fit-gym-portrait.webp` và `nyxara-fit-together.webp` trong `apps/web/public/images/` được tạo riêng bằng OpenAI ImageGen. Nhân vật trong ảnh là hư cấu.
- Ví dụ 220 và 440 kcal là số minh họa trên [nhãn dinh dưỡng của FDA](https://www.fda.gov/food/nutrition-facts-label/calories-nutrition-facts-label). Đây là ví dụ theo khẩu phần, không phải số đo của món ăn trong ảnh.
- Font [Inter](https://rsms.me/inter/) lấy bản WOFF2 Latin và tiếng Việt cùng bản TTF biến thiên từ [Google Fonts](https://github.com/google/fonts/tree/main/ofl/inter). Giấy phép SIL Open Font License 1.1 nằm tại `apps/web/public/fonts/inter-OFL.txt`.
- Logo đăng nhập Google và Apple tại `packages/shared/assets/sign-in-*.png` dùng nguyên bản cho nút OAuth theo hướng dẫn của [Google Identity](https://developers.google.com/identity/branding-guidelines) và [Sign in with Apple](https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple).
- Ảnh khởi tạo hồ sơ `packages/shared/assets/fit-onboarding.webp` được tạo riêng bằng OpenAI ImageGen, dùng chung cho web và app. Nhân vật trong ảnh là hư cấu.
- Linh vật `packages/shared/assets/fit-mascot.png` được tạo và chuyển sang màu đỏ bằng OpenAI ImageGen. Web và app dùng chung tạo hình, vẽ tay và dụng cụ bằng thành phần giao diện.
- Ảnh Tổng quan `dashboard-training.webp`, `dashboard-run.webp`, `dashboard-stretch.webp` và `dashboard-nutrition.webp` trong `apps/web/public/images/` được tạo riêng bằng OpenAI ImageGen. Bốn cảnh minh họa lần lượt là nghỉ giữa hiệp với tạ tay, chạy trong công viên, giãn cơ ở thanh vịn và bún gà chụp từ trên. Nhân vật trong ảnh là hư cấu.
- Ảnh món ăn `packages/shared/assets/nutrition-overview.jpg` được tạo riêng bằng OpenAI ImageGen để minh họa phần tổng quan Dinh dưỡng trên web và ứng dụng.
- Biểu tượng Fit là monogram F vẽ riêng tại `packages/shared/assets/fit-brand-icon.svg`. Các bản PNG dùng cho web và PWA ở `apps/web/public/`, còn icon ứng dụng và lớp foreground Android ở `apps/mobile/assets/`.
- Mốc theo dõi nước là 8 ly 250 ml. Mốc này dùng cho giao diện ghi chép và tham khảo [hướng dẫn 6–8 ly chất lỏng của NHS](https://www.kch.nhs.uk/patients-and-visitors/patients/hydration-matters/).

## Tra mã vạch thực phẩm

- API dùng dữ liệu sản phẩm từ [Open Food Facts](https://world.openfoodfacts.org/) theo [điều kiện sử dụng dữ liệu ODbL](https://world.openfoodfacts.org/terms-of-use). Kết quả mang liên kết nguồn trên từng sản phẩm.
- Backend chỉ truy vấn mã theo yêu cầu, dùng tên và số liệu khẩu phần để tạo bản ghi riêng của người dùng. Kho mã vạch và hình ảnh sản phẩm không được nhập hàng loạt vào dự án.

## Kho món tham chiếu

`data/fixtures/foods.json` dùng số kcal trên 100 g từ USDA FoodData Central SR Legacy (2018) và FNDDS 2021–2023. Mỗi món lưu `fdc_id` để đối chiếu bản ghi gốc. Tên, biệt danh tiếng Việt và các món gần tương đương do dự án biên tập. Giá trị món chế biến có thể khác tùy công thức. [Giấy phép CC0 1.0](https://fdc.nal.usda.gov/api-guide/#licensing) · [Bộ dữ liệu gốc](https://fdc.nal.usda.gov/download-datasets/)

`data/fixtures/food_portions.json` lấy gram của khẩu phần gia dụng từ trường `foodPortions` của cùng bản ghi USDA (API FoodData Central, CC0), ghi mô tả gốc ở trường `source`. Quy ước đổi đơn vị: `chén` = "1 cup" với món đặc; `ly` = "1 cup" và `ml` = gram của 1 cup chia 236,588 với đồ uống; `quả` = "1 medium" hoặc "1 fruit" (tối đa 400 g), với trứng là "1 large" hoặc "1 egg"; `lát` = "1 slice" (tối đa 60 g); `cuốn` = "1 roll"; `bắp` = "1 ear medium"; `muỗng` = "1 tbsp". USDA không có tô, cái, ổ, miếng nên không suy ra các đơn vị này.

149 mục trong kho được đối chiếu bằng `fdc_id` và Energy (kcal) của từng bản phát hành. Protein, chất béo và carbohydrate lấy từ mã chất 1003, 1004 và 1005 của cùng bản ghi USDA, tính theo 100 g. Tên giữ trạng thái chế biến của nguồn khi sự khác biệt ảnh hưởng đến giá trị tham chiếu. [USDA FoodData Central](https://fdc.nal.usda.gov/download-datasets/)
