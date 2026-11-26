"""요청 횟수 제한 규칙(domain/rate_limit.py)."""

from app.domain.rate_limit import DEFAULT, bucket_for, client_ip


def test_buckets_by_path() -> None:
    assert bucket_for("/health") is None
    assert bucket_for("/stats/affordable").name == "affordable"  # type: ignore[union-attr]
    assert bucket_for("/chat/stream").name == "chat"  # type: ignore[union-attr]
    assert bucket_for("/auth/google/login").name == "auth"  # type: ignore[union-attr]
    assert bucket_for("/stats") == DEFAULT


def test_client_ip_uses_trusted_hop_not_spoofable_left_values() -> None:
    # 브라우저가 꾸민 1.1.1.1, CloudFront가 붙인 실제 IP 9.9.9.9, Caddy가 붙인 CloudFront 주소 3.3.3.3
    xff = "1.1.1.1, 9.9.9.9, 3.3.3.3"
    assert client_ip(xff, "172.18.0.5", hops=2) == "9.9.9.9"
    assert client_ip(None, "172.18.0.5", hops=2) == "172.18.0.5"  # 값이 없으면 바로 앞 연결
    assert client_ip("9.9.9.9", "172.18.0.5", hops=2) == "172.18.0.5"  # 모자라면 바로 앞 연결
    assert client_ip(xff, "127.0.0.1", hops=0) == "127.0.0.1"  # 로컬은 헤더를 믿지 않음


def test_feedback_is_one_per_minute() -> None:
    """의견 보내기는 IP당 분당 1번(사용자 결정 2026-11-26, 하루 5번은 서비스에서)."""
    b = bucket_for("/feedback")
    assert b is not None and b.per_minute == 1
