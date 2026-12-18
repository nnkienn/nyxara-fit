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
- Ảnh động thử nghiệm `data/fixtures/exercise-images/bodyweight-squat.webp` (Animated WebP 2 tư thế) được tạo riêng bằng AI theo tạo hình nhân vật hư cấu thống nhất với bộ ảnh Homepage (`nyxara-fit-gym-portrait.webp` / `nyxara-fit-gym-workout.webp`). Nhân vật trong ảnh là hư cấu.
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

## Công thức món Việt

Công thức, khẩu phần và các bước nấu trong `data/fixtures/dishes.json` do Nyxara Fit biên tập. Gram là ước tính của dự án. Bánh phở và hủ tiếu dùng bản ghi sợi gạo chín USDA 168914. Thịt bò, thịt heo và nước dùng dùng bản ghi gần nhất theo phần ăn được. Trứng chiên tính cả lượng dầu trong công thức. Các tuỳ chọn cộng hoặc bớt gram nguyên liệu trước khi tính khẩu phần.

Các nguyên liệu bổ sung lấy kcal (1008), đạm (1003), chất béo (1004) và tinh bột (1005) trên 100 g. Khi API `DEMO_KEY` trả 429, dùng dữ liệu bản ghi trên chính cổng FoodData Central để đối chiếu. [Dữ liệu USDA CC0](https://fdc.nal.usda.gov/api-guide/#licensing)

| Nguyên liệu | Bản ghi USDA |
|---|---|
| Dầu hạt cải | [172336](https://fdc.nal.usda.gov/food-details/172336/nutrients) |
| Nước dùng bò | [171538](https://fdc.nal.usda.gov/food-details/171538/nutrients) |
| Thịt bò hông nướng, phần nạc | [168611](https://fdc.nal.usda.gov/food-details/168611/nutrients) |
| Ức gà bỏ da nấu bằng nhiệt ẩm | [171478](https://fdc.nal.usda.gov/food-details/171478/nutrients) |
| Sườn cốt lết nướng, phần ăn được | [167827](https://fdc.nal.usda.gov/food-details/167827/nutrients) |
| Thịt thăn heo nấu bằng nhiệt ẩm | [167819](https://fdc.nal.usda.gov/food-details/167819/nutrients) |
| Nước dùng gà | [174536](https://fdc.nal.usda.gov/food-details/174536/nutrients) |
| Trứng gà sống | [171287](https://fdc.nal.usda.gov/food-details/171287/nutrients) |

Các bản ghi bổ sung khi điều chỉnh công thức quán được đối chiếu trong bộ SR Legacy CSV chính thức. Mỡ bò bổ sung phần chất béo trong nước phở. Móng giò ninh đại diện cho phần giò heo ăn được. Bologna heo đại diện cho chả lụa. Pa-tê dùng bản ghi pa-tê gan gà đóng hộp. Sa tế, mỡ hành, nước mắm pha, đồ chua và hành phi được tính theo nguyên liệu thành phần. [Bộ SR Legacy của USDA](https://fdc.nal.usda.gov/download-datasets/)

| Nguyên liệu | Bản ghi USDA |
|---|---|
| Mỡ bò đã thắng | [171400](https://fdc.nal.usda.gov/food-details/171400/nutrients) |
| Móng giò heo ninh | [168290](https://fdc.nal.usda.gov/food-details/168290/nutrients) |
| Bologna heo | [173856](https://fdc.nal.usda.gov/food-details/173856/nutrients) |
| Ớt đỏ cay | [170106](https://fdc.nal.usda.gov/food-details/170106/nutrients) |
| Hành lá | [170005](https://fdc.nal.usda.gov/food-details/170005/nutrients) |
| Đường cát | [169655](https://fdc.nal.usda.gov/food-details/169655/nutrients) |
| Cà rốt tươi | [170393](https://fdc.nal.usda.gov/food-details/170393/nutrients) |
| Củ cải trắng tươi | [168451](https://fdc.nal.usda.gov/food-details/168451/nutrients) |
| Giấm chưng cất | [172237](https://fdc.nal.usda.gov/food-details/172237/nutrients) |
| Pa-tê gan gà đóng hộp | [172928](https://fdc.nal.usda.gov/food-details/172928/nutrients) |
| Hành tím | [170499](https://fdc.nal.usda.gov/food-details/170499/nutrients) |

## MET theo bài tập

Các trường `met` và `met_code` trong `exercises.json` lấy giá trị từ bảng người lớn của Compendium 2024. Đây là mã hoạt động gần nhất, đặc biệt với các bài có tay vịn và bài ngồi. Dự án dùng cùng thang 3,5 ml/kg/phút cho phép tính tiêu hao. Compendium cho phép dùng bảng số liệu thương mại. [Điều kiện sử dụng Compendium](https://pacompendium.com/)

- `02022` 3,8 cho kéo xà, `02024` 2,8 cho bài thân giữa nhẹ, `02052` 5,0 cho squat và gập hông có tạ, `02054` 3,5 cho các bài kháng lực khác, `02056` 3,0 cho kháng lực thân người, `02101` 2,3 cho vận động khớp nhẹ, `02140` 2,5 làm đại diện cho bài nhẹ có ghế và thăng bằng, `02340` 2,8 cho đứng lên ngồi xuống ghế. [Compendium 2024, bài điều hoà thể lực](https://pacompendium.com/conditioning-exercise/)
- `17151` 2,3 cho đi rất chậm và `17152` 2,8 làm đại diện cho bước tại chỗ và bước ngang nhẹ. [Compendium 2024, đi bộ](https://pacompendium.com/walking/)

## Kho nguyên liệu USDA cho món ngoài kho

Lệnh `python -m app.presentation.cli.seed_usda` nhập dữ liệu CC0 từ các bản phát hành cố định dưới đây. Mã phần dinh dưỡng là 1008 cho kcal và 1003/1004/1005 cho đạm, chất béo và tinh bột, theo 100 g. Bản ghi thiếu trường vẫn được giữ nhưng chỉ bản ghi đủ số mới vào tập ứng viên tính món. [Giấy phép FoodData Central](https://fdc.nal.usda.gov/api-guide/#licensing)

| Phiên bản | SHA-256 |
|---|---|
| [SR Legacy 2018-04 CSV](https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip) | `b80817294b8850530aaedf2e515c02593b1824f763a0ff356e5c2081643e6fd0` |
| [FNDDS 2021–2023, phát hành 2024-10-31 JSON](https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_survey_food_json_2024-10-31.zip) | `dfb06ae7ddc397ccd570b91c14b75438ab2ba39f64f22d321f61d4a52a77f3eb` |
