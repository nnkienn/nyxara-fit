# LoRA cho bộ định tuyến công cụ bài tập

Thí nghiệm dạy Qwen trả JSON với đúng một trong bốn tên công cụ mà backend chấp nhận.
Tập `exercise_intents_v1.json` gồm 32 câu train tổng hợp và 12 câu giữ riêng có nhãn. Dữ liệu
không chứa hồ sơ, câu hỏi thật hay số đo của người dùng. Ca khẩn cấp vẫn do luật backend xử lý.

## Chạy lại

Dùng môi trường với PyTorch, Transformers và PEFT. Đặt `MODEL_PATH` vào checkpoint Hugging Face
đã tải local và `MODEL_REVISION` theo revision model. Trọng số Qwen2.5 0.5B là checkpoint phù hợp
để kiểm thử quy trình trên một GPU nhỏ. [Model card Qwen](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct)

~~~sh
HF_HUB_OFFLINE=1 TORCH_DISABLE_NATIVE_JIT=1 python experiments/lora/train_exercise_router.py \
  --model-path "$MODEL_PATH" --base-revision "$MODEL_REVISION" --output "$OUTPUT" --epochs 4
python experiments/lora/release_gate.py "$OUTPUT"
~~~

LoRA giữ trọng số nền cố định và chỉ cập nhật các ma trận hạng thấp. Adapter, báo cáo trước/sau
và checksum được lưu riêng trong thư mục output. Cổng duyệt yêu cầu độ đúng ít nhất 75% và không thấp hơn
checkpoint nền, cùng tỷ lệ bắt đủ các câu ngoài phạm vi trong tập giữ riêng. Bộ đo 12 câu dùng để
kiểm tra tư duy và phát hiện hồi quy sớm. Quyết định đưa model ra phục vụ cần thêm tập đủ lớn.

Model phục vụ mặc định do `LLM_CHAT_MODEL` chỉ định. Sau khi đóng gói ứng viên thành tag Ollama và
duyệt chất lượng, `LLM_ROUTER_MODEL` cho phép thay riêng bộ định tuyến. Xóa giá trị biến này rồi
khởi động lại API để quay về router mặc định. Thư mục output không nằm trong Git.

## Kết quả thử local

Checkpoint Qwen2.5 0.5B Instruct, 4 epoch LoRA trên CUDA. Độ đúng tăng từ 2/12 lên 9/12.
Adapter từ chối đúng 1/3 câu ngoài phạm vi, dưới ngưỡng 3/3. Cổng duyệt đã giữ nguyên tag Qwen 7B phục vụ local.
