"""의견 보내기 규칙(app/domain/feedback.py)."""

from datetime import UTC, datetime, timedelta, timezone

import pytest

from app.domain.feedback import MAX_CHARS, DigestItem, FeedbackInvalidError, build_digest, clean

KST = timezone(timedelta(hours=9))


def test_clean_trims_and_checks_length() -> None:
    d = clean("  지도가 좋아요\n\n\n\n색을 더 고를 수 있으면  ", " a@b.kr \n", None)
    assert d.message == "지도가 좋아요\n\n색을 더 고를 수 있으면"
    assert d.contact == "a@b.kr"  # 한 줄로
    with pytest.raises(FeedbackInvalidError, match="5자"):
        clean("짧음", None, None)
    with pytest.raises(FeedbackInvalidError, match="까지"):
        clean("가" * (MAX_CHARS + 1), None, None)


def test_control_characters_are_removed() -> None:
    assert clean("안녕\x00하세요\x07!!", None, None).message == "안녕하세요!!"


def _item(fid: int, msg: str, nickname: str | None, contact: str | None, page: str) -> DigestItem:
    return DigestItem(
        fid, datetime(2026, 11, 26, 13, fid, tzinfo=UTC), nickname, clean(msg, contact, page)
    )


def test_digest_sends_originals_in_order_without_grouping() -> None:
    items = [
        _item(
            1, "거래 내역이 더 보였으면 좋겠어요", "재리팬", None, "시세 · apartment · 지역: 잠원동"
        ),
        _item(
            2,
            "예산 입력이 어려워요\n설명 부탁",
            None,
            "user@example.com",
            "살 수 있는 곳 · apartment · 지도",
        ),
    ]
    msg = build_digest(
        items,
        day=datetime(2026, 11, 26, 22, 0, tzinfo=UTC),
        to_addr="o@x.kr",
        from_addr="b@x.kr",
        tz=KST,
    )
    assert msg["Subject"] == "[하우스머치 의견] 11월 27일 · 2건"  # 한국 시간 날짜
    body = msg.get_content()
    assert body.startswith(
        "#1 · 11/26 22:01 · 재리팬\n화면: 시세 · apartment · 지역: 잠원동\n거래 내역이 더 보였으면 좋겠어요"
    )
    assert "#2 · 11/26 22:02 · 비회원 · 연락처 user@example.com" in body
    assert "예산 입력이 어려워요\n설명 부탁" in body  # 원문 그대로(줄바꿈 유지)
    assert "건)" not in body and "화면별" not in body  # 분류·요약 없음
