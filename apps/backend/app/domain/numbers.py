from decimal import ROUND_HALF_UP, Decimal, localcontext


# nnkienn: làm tròn thập phân nửa đơn vị ra xa 0
def round_half_up(x: int | float | Decimal, ndigits: int = 0) -> int | float:
    value = Decimal(str(x))
    with localcontext() as context:
        context.prec = max(context.prec, value.adjusted() + ndigits + 2)
        rounded = value.quantize(Decimal(1).scaleb(-ndigits), rounding=ROUND_HALF_UP)
    return float(rounded) if ndigits > 0 else int(rounded)
