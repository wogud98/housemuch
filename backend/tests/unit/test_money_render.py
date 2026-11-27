"""금액은 코드만 쓴다(domain/money_render.py): 자리 표시 만들기·채우기."""

from app.domain.money_render import fill, mask, money_table, percent, with_percents, won


def test_won_formats() -> None:
    assert won(468_590_000) == "4억 6,859만원"
    assert won(300_000_000) == "3억원"
    assert won(5_000_000) == "500만원"


def test_table_and_fill_per_region() -> None:
    table = money_table(
        [{"max_price": 468_590_000, "loan": 318_590_000, "rate": 0.0498},
         {"max_price": 400_000_000, "loan": 250_000_000}],
        {"savings": 150_000_000, "annual_income": 70_000_000, "first_home": True},
    )  # fmt: skip
    text, unknown = fill(
        "구리 {{집값1}}(대출 {{ 대출1 }}), 남양주 {{집값2}}. 모은 돈 {{모은돈}}", table
    )
    assert text == "구리 4억 6,859만원(대출 3억 1,859만원), 남양주 4억원. 모은 돈 1억 5,000만원"
    assert not unknown


def test_unknown_placeholder_is_reported_not_guessed() -> None:
    text, unknown = fill("최대 {{집값3}}", money_table([{"max_price": 1}], {}))
    assert unknown == {"집값3"} and "{{집값3}}" in text


def test_mask_hides_money_only() -> None:
    masked = mask(
        {"max_price": 468_590_000, "rate": 0.0498, "binding": "dsr"}, {"max_price": "집값"}, "1"
    )
    assert masked == {"max_price": "{{집값1}}", "rate": 0.0498, "binding": "dsr"}


def test_rates_go_to_llm_as_percent_text() -> None:
    # LLM이 소수를 퍼센트로 바꾸는 계산을 하지 않게 글로 넘긴다
    assert percent(0.0498) == "4.98%" and percent(0.7) == "70%" and percent(0.0265) == "2.65%"
    out = with_percents(
        {"rate": 0.0498, "policy_rate": 0.0265, "ltv_rate": 0.7, "max_price": 5, "x": True}
    )
    assert out == {
        "rate": "4.98%",
        "policy_rate": "2.65%",
        "ltv_rate": "70%",
        "max_price": 5,
        "x": True,
    }
    assert with_percents({"policy_rate": None}) == {"policy_rate": None}
