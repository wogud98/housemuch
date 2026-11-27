"""의견 보내기 규칙(순수 함수, 사용자 요청 2026-11-26): 받은 글 다듬기·검사와 매일 아침 운영자에게 보낼 정리 메일."""

import re
from dataclasses import dataclass
from datetime import datetime, timezone
from email.message import EmailMessage

from app.core.errors import InvalidRequestError

MIN_CHARS = 5
MAX_CHARS = 2000
MAX_CONTACT = 200
MAX_PAGE = 200
# 스팸 방지(사용자 결정 2026-11-26): 한 사람(접속 IP)당 하루 5번. 분당 1번은 미들웨어(domain/rate_limit)
DAILY_PER_IP = 5


class FeedbackInvalidError(InvalidRequestError):
    pass


@dataclass(frozen=True)
class FeedbackDraft:
    message: str
    contact: str | None  # 답장 받을 연락처(선택)
    page: str | None  # 보내던 화면(예: "지역: 서초구 잠원동")


def _one_line(text: str | None, limit: int) -> str | None:
    if text is None:
        return None
    cleaned = re.sub(r"\s+", " ", text).strip()[:limit]
    return cleaned or None


def clean(message: str, contact: str | None, page: str | None) -> FeedbackDraft:
    """앞뒤 공백·제어문자를 없애고 길이를 검사한다. 줄바꿈은 3줄 이상 연속이면 2줄로."""
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", message).strip()
    text = re.sub(r"\n{3,}", "\n\n", text)
    if len(text) < MIN_CHARS:
        raise FeedbackInvalidError(f"의견은 {MIN_CHARS}자 이상 적어 주세요.")
    if len(text) > MAX_CHARS:
        raise FeedbackInvalidError(f"의견은 {MAX_CHARS}자까지 보낼 수 있어요.")
    return FeedbackDraft(text, _one_line(contact, MAX_CONTACT), _one_line(page, MAX_PAGE))


@dataclass(frozen=True)
class DigestItem:
    feedback_id: int
    received_at: datetime  # UTC
    nickname: str | None  # None = 비회원
    draft: FeedbackDraft


def build_digest(
    items: list[DigestItem], *, day: datetime, to_addr: str, from_addr: str, tz: timezone
) -> EmailMessage:
    """하루치 의견을 한 통으로(사용자 결정 2026-11-26: 매일 아침 7시, 분류·요약 없이 원문 그대로).
    건마다 번호·받은 시각·보낸 사람·연락처·보던 화면을 붙이고 받은 순서대로 둔다."""
    msg = EmailMessage()
    msg["Subject"] = f"[하우스머치 의견] {day.astimezone(tz):%m월 %d일} · {len(items)}건"
    msg["From"] = from_addr
    msg["To"] = to_addr
    lines: list[str] = []
    for i in items:
        d = i.draft
        lines += [
            f"#{i.feedback_id} · {i.received_at.astimezone(tz):%m/%d %H:%M} · {i.nickname or '비회원'}"
            + (f" · 연락처 {d.contact}" if d.contact else ""),
            f"화면: {d.page or '(알 수 없음)'}",
            d.message,
            "",
        ]
    msg.set_content("\n".join(lines))
    return msg
