import re
import unicodedata


# nnkienn: nhận cụm từ tiếng Việt có dấu và không dấu một cách thống nhất
def terms(text: str) -> list[str]:
    base = unicodedata.normalize("NFKD", text.casefold().replace("đ", "d"))
    return re.findall(r"[a-z0-9]+", "".join(c for c in base if not unicodedata.combining(c)))
