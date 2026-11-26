"""질문 수 카운터 묶음(domain/quota.py): 1인 한도는 3시간 구간, 서비스 전체는 하루."""

from datetime import datetime

from app.domain.quota import Limits, counters, ip_hash, window_reset, window_start

L = Limits(account=10, device=10, ip=20, total=300)
NOW = datetime(2026, 11, 25, 14, 37)


def test_counters_cover_account_device_ip_and_total() -> None:
    cs = counters(NOW, L, account="user:1", device="dev123", ip="1.2.3.4", secret="s")
    assert [c.kind for c in cs] == ["account", "device", "ip", "all"]
    assert [c.limit for c in cs] == [10, 10, 20, 300]
    assert cs[0].key == "chat:quota:user:1:2026-11-25T12"  # 14:37은 12~15시 구간
    assert cs[3].key == "chat:quota:all:2026-11-25"  # 서비스 전체는 하루 단위
    assert "1.2.3.4" not in cs[2].key and ip_hash("1.2.3.4", "s") in cs[2].key  # IP는 해시로만


def test_new_window_every_three_hours() -> None:
    a = counters(datetime(2026, 11, 25, 14, 59), L, account="u")[0].key
    b = counters(datetime(2026, 11, 25, 15, 0), L, account="u")[0].key
    assert a != b  # 15시가 되면 새로 센다
    assert window_start(NOW, 3) == datetime(2026, 11, 25, 12)
    assert window_reset(NOW, 3) == datetime(2026, 11, 25, 15)
    assert window_reset(datetime(2026, 11, 25, 22, 10), 3) == datetime(2026, 11, 26, 0)  # 날을 넘김


def test_hash_depends_on_secret_and_missing_parts_are_skipped() -> None:
    assert ip_hash("1.2.3.4", "a") != ip_hash("1.2.3.4", "b")
    cs = counters(NOW, L, account="user:1")
    assert [c.kind for c in cs] == ["account", "all"]
