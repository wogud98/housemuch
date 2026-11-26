"""받은 값 표기(domain/slot_display.py)."""

from app.domain.slot_display import describe


def test_describe_in_fixed_order_with_readable_values() -> None:
    out = describe(
        {
            "first_home": False,
            "savings": 150_000_000,
            "region_name": "경기도 구리시",
            "rate": 0.045,
            "x": 1,
        }
    )
    assert out == [
        {
            "key": "region_name",
            "label": "지역",
            "display": "경기도 구리시",
            "value": "경기도 구리시",
        },
        {"key": "savings", "label": "모은 돈", "display": "1억 5,000만원", "value": 150_000_000},
        {"key": "first_home", "label": "생애최초", "display": "아니요", "value": False},
        {"key": "rate", "label": "금리", "display": "4.50%", "value": 0.045},
    ]
