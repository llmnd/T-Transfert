from decimal import Decimal, ROUND_HALF_UP

MONEY_QUANTUM = Decimal("0.01")


def calculate_transfer_amounts(
    amount_sent: Decimal,
    fee_rate: Decimal,
    exchange_rate: Decimal,
) -> tuple[Decimal, Decimal]:
    fee_amount = (amount_sent * fee_rate).quantize(
        MONEY_QUANTUM,
        rounding=ROUND_HALF_UP,
    )
    amount_after_fee = amount_sent - fee_amount
    amount_to_receive = (amount_after_fee * exchange_rate).quantize(
        MONEY_QUANTUM,
        rounding=ROUND_HALF_UP,
    )
    if amount_after_fee <= 0 or amount_to_receive <= 0:
        raise ValueError("Le montant doit rester positif après frais et conversion.")
    return fee_amount, amount_to_receive
