import re
import unicodedata


# nnkienn: nhận cụm từ tiếng Việt có dấu và không dấu một cách thống nhất
def terms(text: str) -> list[str]:
    base = unicodedata.normalize("NFKD", text.casefold().replace("đ", "d"))
    return re.findall(r"[a-z0-9]+", "".join(c for c in base if not unicodedata.combining(c)))


# nnkienn: tách từ giữ nguyên dấu tiếng Việt (NFC) để phân biệt cặp từ khác nghĩa khi bỏ dấu
def accented_terms(text: str) -> list[str]:
    normalized = unicodedata.normalize("NFC", text.casefold())
    return re.findall(r"[^\W_]+", normalized)


# nnkienn: nhận biết câu có gõ dấu tiếng Việt để không suy đoán nhập nhằng theo dạng không dấu
def has_vietnamese_diacritics(text: str) -> bool:
    normalized = unicodedata.normalize("NFC", text.casefold())
    return any(
        ch == "đ" or any(unicodedata.combining(part) for part in unicodedata.normalize("NFKD", ch))
        for ch in normalized
    )
