import json
import re
import unicodedata
from collections.abc import Sequence

REDACTED = "[đã ẩn]"
UUID_RE = re.compile(
    r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b",
    re.IGNORECASE,
)
# Giữ ngày tháng và giờ (dd-mm-yyyy, yyyy-mm-dd, dd/mm/yyyy, dd.mm.yyyy, hh:mm) khỏi bộ lọc SĐT.
DATE_TIME_RE = re.compile(
    r"(?<!\d)(?:"
    r"(?:19|20)\d{2}[-/.](?:0?[1-9]|1[0-2])[-/.](?:0?[1-9]|[12]\d|3[01])"
    r"|(?:0?[1-9]|[12]\d|3[01])[-/.](?:0?[1-9]|1[0-2])[-/.](?:19|20)\d{2}"
    r")(?:[T\s]+(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)?(?!\d)"
    r"|(?<!\d)(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?!\d)",
)
PROTECTED_SPAN_RE = re.compile(f"{UUID_RE.pattern}|{DATE_TIME_RE.pattern}", re.IGNORECASE)
# Chấp nhận dấu câu theo sau email (dấu chấm, phẩy, ngoặc...) mà không cắt hụt tên miền.
EMAIL_RE = re.compile(
    r"(?<![A-Za-z0-9._%+-])"
    r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+"
    r"(?![A-Za-z0-9_-])",
)
# Tiền tố SĐT quốc tế / Việt Nam và SĐT 10 số theo nhóm.
VN_INTL_PREFIX_RE = re.compile(r"(?:\(\+84\)|\+84)(?:[ \t.-]?\(0\))?")
INTL_PREFIX_RE = re.compile(r"(?:\(\+(\d{1,3})\)|\+(\d{1,3}))")
VN_LOCAL_AREA_RE = re.compile(r"\(0(\d{1,3})\)")
US_GROUPED_PHONE_RE = re.compile(r"(?:\(\d{3}\)[ \t.-]?|\d{3}[ \t.-])\d{3}[ \t.-]\d{4}(?!\d)")
UNIT_AFTER_RE = re.compile(
    r"^[ \t]*(?:kg|g|mg|ml|l|kcal|calo|cm|mm|m|phút|giờ|hiệp|lần|tuổi|năm|tháng|ngày)(?!\w)",
    re.IGNORECASE,
)
# Chuỗi toàn số 9–15 chữ số trong giá trị JSON không phải khoá mã (vd. {"phone":"912345678"}).
BARE_PHONE_STRING_RE = re.compile(r"^\+?[\d\s().-]{9,18}$")
# Mã slug kỹ thuật viết thường (vd. bun-bo-hue, wall-push-up:steps).
CODE_SLUG_RE = re.compile(r"^[a-z0-9]+(?:[-_:][a-z0-9]+)*$")
CODE_JSON_KEYS = frozenset({"id", "slug", "code"})


# nnkienn: kiểm khoá JSON thuộc nhóm mã định danh (id, *_id, slug, code)
def _is_code_key(key: str) -> bool:
    lowered = key.casefold()
    return lowered in CODE_JSON_KEYS or lowered.endswith(("_id", "_ids", "_slug", "_code"))


# nnkienn: kiểm giá trị chuỗi có đúng dạng mã kỹ thuật (UUID hoặc slug thường, không phải SĐT)
def _is_code_string(value: str) -> bool:
    if UUID_RE.fullmatch(value):
        return True
    if not CODE_SLUG_RE.fullmatch(value):
        return False
    digits = sum(ch.isdigit() for ch in value)
    return not (value.isdigit() and 10 <= digits <= 15)


# nnkienn: kiểm vị trí hoặc đoạn văn bản có chồng lấn danh sách đoạn cần bảo vệ hay không
def _overlaps(start: int, end: int, spans: Sequence[tuple[int, int]]) -> bool:
    return any(start < span_end and end > span_start for span_start, span_end in spans)


# nnkienn: gập dấu từng ký tự tiếng Việt để so tên nhiều từ không dấu mà giữ vị trí gốc
def _fold_char(char: str) -> str:
    if char in ("đ", "Đ"):
        return "d"
    return "".join(
        part
        for part in unicodedata.normalize("NFD", char.casefold())
        if unicodedata.category(part) != "Mn"
    )


# nnkienn: trả chuỗi không dấu cùng ánh xạ vị trí về chuỗi gốc
def _fold_with_spans(text: str) -> tuple[str, list[tuple[int, int]]]:
    folded: list[str] = []
    spans: list[tuple[int, int]] = []
    for index, char in enumerate(text):
        for piece in _fold_char(char):
            folded.append(piece)
            spans.append((index, index + 1))
    return "".join(folded), spans


# nnkienn: thu thập chính xác target chữ số cho SĐT VN, dừng ngay khi đủ để không nuốt số đo/ngày
def _collect_exact_digits(
    text: str,
    start: int,
    target: int,
    protected: Sequence[tuple[int, int]],
    *,
    allow_extra_contiguous: bool = False,
) -> int | None:
    n = len(text)
    pos = start
    digits = 0
    saw_sep = False
    last_digit_end = start
    while pos < n and digits < target:
        if _overlaps(pos, pos + 1, protected):
            break
        ch = text[pos]
        if ch.isdigit():
            digits += 1
            pos += 1
            last_digit_end = pos
            continue
        if ch in " \t.-" and digits > 0:
            # nnkienn: chấp nhận tối đa 3 ký tự phân cách liền nhau ("0912  345 678")
            probe = pos
            while probe < n and probe - pos < 3 and text[probe] in " \t.-":
                probe += 1
            if probe < n and text[probe].isdigit() and not _overlaps(
                probe, probe + 1, protected
            ):
                saw_sep = True
                pos = probe
                continue
        break
    if digits != target:
        return None
    if last_digit_end < n and text[last_digit_end].isdigit():
        if (
            allow_extra_contiguous
            and not saw_sep
            and (last_digit_end + 1 == n or not text[last_digit_end + 1].isdigit())
        ):
            return last_digit_end + 1
        return None
    return last_digit_end


# nnkienn: khớp SĐT quốc tế khác +84 (9–15 chữ số), dừng trước đoạn bảo vệ hoặc đơn vị số đo
def _match_generic_intl(
    text: str, start: int, cc_digits: int, protected: Sequence[tuple[int, int]],
) -> int | None:
    n = len(text)
    pos = start
    total = cc_digits
    last_end = start
    first_group = True
    while pos < n and total < 15:
        probe = pos
        if probe < n and text[probe] in " \t.-":
            probe += 1
        elif not first_group:
            break
        if probe >= n or _overlaps(probe, probe + 1, protected):
            break
        paren = first_group and text[probe] == "("
        if paren:
            probe += 1
        group_start = probe
        while probe < n and text[probe].isdigit() and not _overlaps(probe, probe + 1, protected):
            probe += 1
        group_digits = probe - group_start
        if group_digits == 0:
            break
        if paren:
            if probe >= n or text[probe] != ")":
                break
            probe += 1
        if total + group_digits > 15:
            break
        if not first_group and total >= 9 and UNIT_AFTER_RE.match(text[probe:]):
            break
        total += group_digits
        pos = probe
        last_end = probe
        first_group = False
    if 9 <= total <= 15 and (last_end == n or not text[last_end].isdigit()):
        return last_end
    return None


# nnkienn: tìm điểm kết thúc của một SĐT hợp lệ bắt đầu tại vị trí start, giữ nguyên ngày/số đo
def _match_phone_at(text: str, start: int, protected: Sequence[tuple[int, int]]) -> int | None:
    n = len(text)
    # 1. SĐT Việt Nam có mã +84 hoặc (+84): 9 số di động hoặc 10 số cố định 2x.
    vn_intl = VN_INTL_PREFIX_RE.match(text, start)
    if vn_intl is not None:
        pos = vn_intl.end()
        if pos < n and text[pos] in " \t.-":
            pos += 1
        if pos < n and text[pos].isdigit() and not _overlaps(pos, pos + 1, protected):
            target = 10 if text[pos] == "2" else 9
            matched = _collect_exact_digits(text, pos, target, protected)
            if matched is not None:
                return matched
    # 2. SĐT quốc tế tổng quát bắt đầu bằng +CC hoặc (+CC), 9–15 chữ số.
    intl = INTL_PREFIX_RE.match(text, start)
    if intl is not None:
        cc = intl.group(1) or intl.group(2)
        return _match_generic_intl(text, intl.end(), len(cc), protected)
    # 3. SĐT Việt Nam mã 84 không có dấu + (vd. 84912345678, 84 912 345 678).
    if text.startswith("84", start):
        pos = start + 2
        if pos < n and text[pos] in " \t.-":
            pos += 1
        if pos < n and text[pos] in "235789" and not _overlaps(pos, pos + 1, protected):
            target = 10 if text[pos] == "2" else 9
            matched = _collect_exact_digits(text, pos, target, protected)
            if matched is not None:
                return matched
    # 4. SĐT cố định nội địa có mã vùng ngoặc tròn (02x)...
    local_area = VN_LOCAL_AREA_RE.match(text, start)
    if local_area is not None:
        area_digits = 1 + len(local_area.group(1))
        pos = local_area.end()
        if pos < n and text[pos] in " \t.-":
            pos += 1
        target = (11 if local_area.group(1).startswith("2") else 10) - area_digits
        if target > 0 and pos < n and text[pos].isdigit():
            matched = _collect_exact_digits(text, pos, target, protected)
            if matched is not None:
                return matched
    # 5. SĐT nội địa Việt Nam bắt đầu bằng 0: 10 số di động (hoặc 11 liền) / 11 số cố định 02x.
    if text[start] == "0" and start + 1 < n and text[start + 1].isdigit():
        target = 11 if text[start + 1] == "2" else 10
        matched = _collect_exact_digits(
            text,
            start,
            target,
            protected,
            allow_extra_contiguous=(target == 10),
        )
        if matched is not None:
            return matched
    # 6. SĐT 10 chữ số phân nhóm kiểu (xxx) xxx-xxxx hoặc xxx-xxx-xxxx.
    grouped = US_GROUPED_PHONE_RE.match(text, start)
    if grouped is not None and not _overlaps(grouped.start(), grouped.end(), protected):
        return grouped.end()
    return None


# nnkienn: quét và ẩn mọi SĐT hợp lệ mà không phá UUID, ngày giờ hay số đo kế tiếp
def _redact_phones(text: str) -> str:
    protected = [(m.start(), m.end()) for m in PROTECTED_SPAN_RE.finditer(text)]
    out: list[str] = []
    n = len(text)
    i = 0
    while i < n:
        skip_to = next((end for start, end in protected if start <= i < end), None)
        if skip_to is not None:
            out.append(text[i:skip_to])
            i = skip_to
            continue
        ch = text[i]
        if ch in "+08(" or ch.isdigit():
            if i == 0 or not text[i - 1].isdigit():
                end = _match_phone_at(text, i, protected)
                if end is not None:
                    out.append(REDACTED)
                    i = end
                    continue
        out.append(ch)
        i += 1
    return "".join(out)


# nnkienn: kiểm chuỗi JSON đơn thuần có phải số điện thoại 9–15 chữ số hay không
def _is_bare_phone_string(text: str) -> bool:
    stripped = text.strip()
    if (
        not BARE_PHONE_STRING_RE.fullmatch(stripped)
        or UUID_RE.fullmatch(stripped)
        or DATE_TIME_RE.fullmatch(stripped)
    ):
        return False
    digits = sum(ch.isdigit() for ch in stripped)
    return 9 <= digits <= 15


# nnkienn: tìm các đoạn khớp đầy đủ tên hoặc tên gọi khác từ kho món để bảo vệ khỏi bộ lọc tên
def _protected_phrase_spans(text: str, phrases: Sequence[str]) -> list[tuple[int, int]]:
    cleaned = sorted(
        {
            " ".join(unicodedata.normalize("NFC", phrase).split())
            for phrase in phrases
            if phrase and len(" ".join(phrase.split()).split()) >= 2
        },
        key=len,
        reverse=True,
    )
    if not cleaned:
        return []
    spans: list[tuple[int, int]] = []
    folded_text, char_spans = _fold_with_spans(text)
    for phrase in cleaned:
        parts = phrase.split()
        exact = re.compile(
            r"(?<!\w)" + r"\s+".join(re.escape(part) for part in parts) + r"(?!\w)",
            re.IGNORECASE,
        )
        for match in exact.finditer(text):
            spans.append((match.start(), match.end()))
        folded_phrase = " ".join(_fold_with_spans(part)[0] for part in parts)
        if not folded_phrase:
            continue
        accentless = re.compile(
            r"(?<!\w)"
            + r"\s+".join(re.escape(part) for part in folded_phrase.split())
            + r"(?!\w)",
        )
        for found in accentless.finditer(folded_text):
            start = char_spans[found.start()][0]
            end = char_spans[found.end() - 1][1]
            spans.append((start, end))
    return spans


# Từ gọi tên đứng ngay trước một tên viết thường ("tên là linh", "mẹ hanh", "con là bi").
NAME_CUE_RE = re.compile(
    r"(?:^|[^\w])(?:ten|ten goi|goi la|toi la|minh la|em la|to la|tui la|"
    r"me|bo|ba|ma|cha|con|be|anh|chi|em|ong|chu|di|cau|thim|vo|chong|ban)"
    r"(?:\s+(?:toi|minh|em|tui|to))?(?:\s+(?:la|ten la|ten))?\s+$"
)


# nnkienn: lọc tên một từ: viết hoa (có dấu đúng hoặc gõ không dấu) và viết thường sau từ gọi tên
def _redact_single_name(
    text: str, name: str, protected: Sequence[tuple[int, int]],
) -> str:
    folded_name = _fold_with_spans(name)[0]
    if not folded_name:
        return text
    folded_text, char_spans = _fold_with_spans(text)
    pattern = re.compile(r"(?<![\w-])" + re.escape(folded_name) + r"(?![\w-])")
    result = text
    for found in reversed(list(pattern.finditer(folded_text))):
        start = char_spans[found.start()][0]
        end = char_spans[found.end() - 1][1]
        if _overlaps(start, end, protected):
            continue
        token = text[start:end]
        same_accents = token.casefold() == name.casefold()
        typed_plain = _fold_with_spans(token)[0] == token.casefold()
        if not (same_accents or typed_plain):
            continue
        capitalised = token[:1].isupper()
        after_cue = bool(NAME_CUE_RE.search(folded_text[: found.start()]))
        if capitalised or after_cue:
            result = result[:start] + REDACTED + result[end:]
    return result


# nnkienn: lọc tên nhiều từ (có/không dấu) và tên một từ, giữ nguyên cụm tên món kho
def _redact_names(
    text: str, names: Sequence[str], protected_phrases: Sequence[str] = (),
) -> str:
    cleaned = sorted(
        {
            " ".join(unicodedata.normalize("NFC", name).split())
            for name in names
            if name and len(" ".join(name.split())) >= 2
        },
        key=len,
        reverse=True,
    )
    if not cleaned:
        return text
    result = text
    for name in cleaned:
        protected = _protected_phrase_spans(result, protected_phrases)
        parts = name.split()
        if len(parts) == 1:
            result = _redact_single_name(result, parts[0], protected)
            continue
        exact = re.compile(
            r"(?<!\w)" + r"\s+".join(re.escape(part) for part in parts) + r"(?!\w)",
            re.IGNORECASE,
        )

        # nnkienn: thay tên nhiều từ khi không chồng lấn tên món trong kho
        def _replace_multi(
            match: re.Match[str], spans: Sequence[tuple[int, int]] = protected,
        ) -> str:
            if _overlaps(match.start(), match.end(), spans):
                return match.group(0)
            return REDACTED

        result = exact.sub(_replace_multi, result)
        folded_name = " ".join(_fold_with_spans(part)[0] for part in parts)
        if not folded_name:
            continue
        protected_after = _protected_phrase_spans(result, protected_phrases)
        folded_text, char_spans = _fold_with_spans(result)
        accentless = re.compile(
            r"(?<!\w)"
            + r"\s+".join(re.escape(part) for part in folded_name.split())
            + r"(?!\w)",
        )
        matches = list(accentless.finditer(folded_text))
        for found in reversed(matches):
            start = char_spans[found.start()][0]
            end = char_spans[found.end() - 1][1]
            if _overlaps(start, end, protected_after):
                continue
            result = result[:start] + REDACTED + result[end:]
    return result


# nnkienn: lọc định danh trong chuỗi thường: email, số điện thoại, tên hồ sơ và tên người nhà
def _redact_plain_text(
    text: str, names: Sequence[str], protected_phrases: Sequence[str] = (),
) -> str:
    normalized = unicodedata.normalize("NFC", text)
    scrubbed = EMAIL_RE.sub(REDACTED, normalized)
    scrubbed = _redact_phones(scrubbed)
    return _redact_names(scrubbed, names, protected_phrases)


# nnkienn: lọc cả khoá lẫn giá trị JSON, chỉ miễn khoá mã khi giá trị đúng dạng slug/UUID/số ngắn
def _redact_json_value(
    value: object,
    names: Sequence[str],
    protected_phrases: Sequence[str] = (),
    *,
    code_value: bool = False,
) -> object:
    if isinstance(value, str):
        normalized = unicodedata.normalize("NFC", value)
        if code_value and _is_code_string(normalized):
            return normalized
        if _is_bare_phone_string(normalized):
            return REDACTED
        return _redact_plain_text(normalized, names, protected_phrases)
    if type(value) is int:
        digits = len(str(abs(value)))
        if code_value:
            return REDACTED if 10 <= digits <= 15 else value
        return REDACTED if 9 <= digits <= 15 else value
    if isinstance(value, list):
        return [
            _redact_json_value(item, names, protected_phrases, code_value=code_value)
            for item in value
        ]
    if isinstance(value, dict):
        return {
            (
                _redact_plain_text(key, names, protected_phrases)
                if isinstance(key, str) else key
            ): _redact_json_value(
                val,
                names,
                protected_phrases,
                code_value=isinstance(key, str) and _is_code_key(key),
            )
            for key, val in value.items()
        }
    return value


# nnkienn: một hàm lọc định danh dùng chung cho mọi payload gửi ra API ngoài
def redact_identifiers(
    text: str, names: Sequence[str] = (), *, protected_phrases: Sequence[str] = (),
) -> str:
    if not text:
        return text
    stripped = text.lstrip()
    if stripped.startswith(("{", "[")):
        try:
            parsed = json.loads(text)
        except ValueError:
            pass
        else:
            if isinstance(parsed, (dict, list)):
                return json.dumps(
                    _redact_json_value(parsed, names, protected_phrases),
                    ensure_ascii=False,
                    separators=(",", ":"),
                )
    return _redact_plain_text(text, names, protected_phrases)


# nnkienn: lọc định danh cho danh sách tin nhắn chat/tool mà không sửa đối tượng đầu vào
def redact_messages(
    messages: Sequence[dict],
    names: Sequence[str] = (),
    *,
    protected_phrases: Sequence[str] = (),
) -> list[dict]:
    cleaned: list[dict] = []
    for item in messages:
        copied = dict(item)
        content = copied.get("content")
        if isinstance(content, str):
            copied["content"] = redact_identifiers(
                content, names, protected_phrases=protected_phrases,
            )
        elif isinstance(content, list):
            parts = []
            for part in content:
                if isinstance(part, dict) and isinstance(part.get("text"), str):
                    parts.append({
                        **part,
                        "text": redact_identifiers(
                            part["text"], names, protected_phrases=protected_phrases,
                        ),
                    })
                else:
                    parts.append(part)
            copied["content"] = parts
        tool_calls = copied.get("tool_calls")
        if isinstance(tool_calls, list):
            sanitized_calls = []
            for call in tool_calls:
                if isinstance(call, dict) and isinstance(call.get("function"), dict):
                    fn = dict(call["function"])
                    if isinstance(fn.get("arguments"), str):
                        fn["arguments"] = redact_identifiers(
                            fn["arguments"], names, protected_phrases=protected_phrases,
                        )
                    sanitized_calls.append({**call, "function": fn})
                else:
                    sanitized_calls.append(call)
            copied["tool_calls"] = sanitized_calls
        cleaned.append(copied)
    return cleaned
