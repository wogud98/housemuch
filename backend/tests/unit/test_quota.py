"""질문 수 카운터 묶음(domain/quota.py)."""

from datetime import date

from app.domain.quota import Limits, counters, ip_hash

L = Limits(account=10, device=10, ip=20, total=300)


def test_counters_cover_account_device_ip_and_total() -> None:
    cs = counters(
        date(2026, 11, 25), L, account="user:1", device="dev123", ip="1.2.3.4", secret="s"
    )
    assert [c.kind for c in cs] == ["account", "device", "ip", "all"]
    assert [c.limit for c in cs] == [10, 10, 20, 300]
    assert cs[0].key == "chat:quota:user:1:2026-11-25"
    assert "1.2.3.4" not in cs[2].key and ip_hash("1.2.3.4", "s") in cs[2].key  # IP는 해시로만


def test_hash_depends_on_secret_and_missing_parts_are_skipped() -> None:
    assert ip_hash("1.2.3.4", "a") != ip_hash("1.2.3.4", "b")
    cs = counters(date(2026, 11, 25), L, account="user:1")
    assert [c.kind for c in cs] == ["account", "all"]
