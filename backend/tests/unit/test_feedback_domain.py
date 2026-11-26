"""의견 보내기 규칙(app/domain/feedback.py)."""

from datetime import UTC, datetime

import pytest

from app.domain.feedback import MAX_CHARS, FeedbackInvalidError, build_email, clean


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


def test_email_has_sender_page_and_reply_to() -> None:
    d = clean("거래 내역이 더 보였으면 좋겠어요", "user@example.com", "지역: 서초구 잠원동")
    msg = build_email(
        d,
        feedback_id=7,
        nickname="재리",
        received_at=datetime(2026, 11, 26, 13, 0, tzinfo=UTC),
        to_addr="owner@example.com",
        from_addr="bot@example.com",
    )
    assert msg["Subject"].startswith("[하우스머치 의견 #7] 거래 내역이")
    assert msg["Reply-To"] == "user@example.com"
    body = msg.get_content()
    assert "보낸 사람: 재리" in body and "보던 화면: 지역: 서초구 잠원동" in body


def test_reply_to_only_for_email_like_contact() -> None:
    d = clean("전화로 연락 주세요 부탁해요", "010-0000-0000", None)
    msg = build_email(
        d,
        feedback_id=1,
        nickname=None,
        received_at=datetime.now(UTC),
        to_addr="o@x.kr",
        from_addr="b@x.kr",
    )
    assert msg["Reply-To"] is None and "보낸 사람: 비회원" in msg.get_content()
