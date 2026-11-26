"""여러 API가 함께 쓰는 확인 단계(2026-11-26 공통화: 상담·즐겨찾기·로그인이 같은 규칙을 쓰게).

- require_csrf_header: 상태를 바꾸는 요청은 X-Requested-With: housemuch 헤더가 있어야 한다(CSRF 방지, ADR-0006)
- require_member: 로그인했고 첫 동의(만 14세·처리방침)를 마친 사용자만. 아니면 401·403
- request_ip: 믿을 수 있는 접속 IP(CloudFront·Caddy 뒤, domain/rate_limit.client_ip)
"""

from typing import Annotated

from fastapi import Cookie, Depends, Header, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.db.session import get_session
from app.domain.rate_limit import client_ip
from app.models.auth import User
from app.services import auth as auth_svc


def require_csrf_header(x_requested_with: Annotated[str | None, Header()] = None) -> None:
    if x_requested_with != "housemuch":
        raise HTTPException(status_code=403, detail="잘못된 요청입니다")


async def require_member(
    session: Annotated[AsyncSession, Depends(get_session)],
    hm_session: Annotated[str | None, Cookie()] = None,
) -> User:
    user = await auth_svc.current_user(session, hm_session)
    if user is None:
        raise HTTPException(status_code=401, detail="로그인한 뒤 이용할 수 있습니다.")
    if auth_svc.needs_consent(user):
        raise HTTPException(status_code=403, detail="첫 로그인 동의를 마친 뒤 이용할 수 있습니다.")
    return user


def request_ip(request: Request) -> str:
    peer = request.client.host if request.client else None
    return client_ip(
        request.headers.get("x-forwarded-for"), peer, get_settings().forwarded_client_hops
    )
