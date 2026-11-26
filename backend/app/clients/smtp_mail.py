"""메일 보내기(표준 SMTP + STARTTLS, 파이썬 기본 라이브러리만). Gmail 앱 비밀번호·AWS SES SMTP 모두 같은 방식.

보안: 비밀번호는 로그·예외 메시지에 넣지 않는다. 실패하면 원래 예외를 끊고 종류만 담은 MailError로 바꾼다.
"""

import asyncio
import smtplib
import ssl
from email.message import EmailMessage

TIMEOUT_S = 20


class MailError(RuntimeError):
    pass


def _send(host: str, port: int, user: str, password: str, msg: EmailMessage) -> None:
    with smtplib.SMTP(host, port, timeout=TIMEOUT_S) as smtp:
        smtp.starttls(context=ssl.create_default_context())
        smtp.login(user, password)
        smtp.send_message(msg)


async def send_mail(host: str, port: int, user: str, password: str, msg: EmailMessage) -> None:
    """메일 한 통(블로킹 SMTP는 다른 스레드에서)."""
    try:
        await asyncio.to_thread(_send, host, port, user, password, msg)
    except (OSError, smtplib.SMTPException) as e:
        raise MailError(f"메일 보내기 실패: {type(e).__name__}") from None
