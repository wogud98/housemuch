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


def test_digest_summarizes_and_lists_each_feedback() -> None:
    items = [
        _item(
            1, "거래 내역이 더 보였으면 좋겠어요", "재리팬", None, "시세 · apartment · 지역: 잠원동"
        ),
        _item(
            2,
            "예산 입력이 어려워요 설명 부탁",
            None,
            "user@example.com",
            "살 수 있는 곳 · apartment · 지도",
        ),
        _item(3, "지도 색을 더 고르고 싶어요", None, "010-0000-0000", "시세 · officetel · 지도"),
    ]
    msg = build_digest(
        items,
        day=datetime(2026, 11, 26, 22, 0, tzinfo=UTC),
        to_addr="o@x.kr",
        from_addr="b@x.kr",
        tz=KST,
    )
    assert msg["Subject"] == "[하우스머치 의견] 11월 27일 아침 정리 · 3건"  # 한국 시간 날짜
    body = msg.get_content()
    assert "회원 1 · 비회원 2" in body and "시세 2건, 살 수 있는 곳 1건" in body
    assert (
        "#1 · 11/26 22:01 · 재리팬" in body
        and "#2 · 11/26 22:02 · 비회원 · 연락처 user@example.com" in body
    )
    # 답장할 이메일은 이메일 모양인 것만 맨 아래에 모은다
    assert body.rstrip().endswith("답장할 이메일:\n#2 user@example.com")
