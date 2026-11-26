"""의견 보내기 규칙(순수 함수, 사용자 요청 2026-11-26): 받은 글 다듬기·검사와 운영자에게 보낼 메일 만들기."""

import re
from dataclasses import dataclass
from datetime import datetime
from email.message import EmailMessage

MIN_CHARS = 5
MAX_CHARS = 2000
MAX_CONTACT = 200
MAX_PAGE = 200


class FeedbackInvalidError(ValueError):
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


def build_email(
    draft: FeedbackDraft,
    *,
    feedback_id: int,
    nickname: str | None,
    received_at: datetime,
    to_addr: str,
    from_addr: str,
) -> EmailMessage:
    """운영자에게 보낼 메일. 제목에 번호·앞부분, 본문에 보낸 사람(닉네임 또는 비회원)·연락처·화면·내용."""
    head = draft.message.replace("\n", " ")[:30]
    msg = EmailMessage()
    msg["Subject"] = f"[하우스머치 의견 #{feedback_id}] {head}"
    msg["From"] = from_addr
    msg["To"] = to_addr
    if draft.contact and "@" in draft.contact and "\n" not in draft.contact:
        msg["Reply-To"] = draft.contact  # 이메일을 남겼으면 바로 답장할 수 있게
    msg.set_content(
        "\n".join(
            [
                f"받은 시각: {received_at:%Y-%m-%d %H:%M} (UTC)",
                f"보낸 사람: {nickname or '비회원'}",
                f"연락처: {draft.contact or '(남기지 않음)'}",
                f"보던 화면: {draft.page or '(알 수 없음)'}",
                "",
                draft.message,
            ]
        )
    )
    return msg
