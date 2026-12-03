import json

from app.presentation.api.main import app


# nnkienn: xuất hợp đồng API thật để sinh kiểu dùng chung
def main() -> None:
    print(json.dumps(app.openapi(), ensure_ascii=False))


if __name__ == "__main__":
    main()
