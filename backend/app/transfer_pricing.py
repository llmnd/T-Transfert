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


def calculate_payout_amounts(
    amount_sent: Decimal,
    fee_rate: Decimal,
    exchange_rate: Decimal,
    sender_pays_fee: bool,
    payout_method: str,
    wave_fee_rate: Decimal = Decimal("0"),
) -> tuple[Decimal, Decimal, Decimal]:
    fee_amount = (amount_sent * fee_rate).quantize(
        MONEY_QUANTUM,
        rounding=ROUND_HALF_UP,
    )
    if sender_pays_fee:
        cash_receive_amount = (amount_sent * exchange_rate).quantize(
            MONEY_QUANTUM,
            rounding=ROUND_HALF_UP,
        )
    else:
        _, cash_receive_amount = calculate_transfer_amounts(
            amount_sent,
            fee_rate,
            exchange_rate,
        )

    payout_fee_amount = Decimal("0")
    if payout_method == "wave":
        payout_fee_amount = (amount_sent * exchange_rate * wave_fee_rate).quantize(
            MONEY_QUANTUM,
            rounding=ROUND_HALF_UP,
        )

    amount_to_receive = cash_receive_amount - payout_fee_amount
    if amount_to_receive <= 0:
        raise ValueError("Le montant à remettre doit rester positif après les frais.")
    return fee_amount, payout_fee_amount, amount_to_receive
