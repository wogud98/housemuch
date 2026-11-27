"""로그인 API(ADR-0006): Google·카카오 → 서버 세션 쿠키(HttpOnly; SameSite=Lax; 운영은 Secure).

상태를 바꾸는 요청(동의·로그아웃·탈퇴)은 X-Requested-With: housemuch 헤더가 있어야 한다(CSRF 방지).
"""

import logging
from datetime import UTC, datetime
from typing import Annotated, Literal

import httpx
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from fastapi.responses import RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import require_csrf_header
from app.core.config import Environment, get_settings
from app.db.redis import KV, redis_dep
from app.db.session import get_session
from app.schemas.auth import ConsentRequest, MeResponse
from app.services import auth as svc
from app.services import consult_profile as consult_profile_svc

router = APIRouter(tags=["auth"])
logger = logging.getLogger(__name__)
Provider = Literal["google", "kakao"]


def _set_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        svc.SESSION_COOKIE,
        token,
        max_age=svc.SESSION_DAYS * 24 * 3600,
        httponly=True,
        samesite="lax",
        secure=get_settings().env is Environment.PRODUCTION,
        path="/",
    )


def _set_login_cookie(response: Response, state: str) -> None:
    response.set_cookie(
        svc.LOGIN_COOKIE,
        state,
        max_age=svc.STATE_TTL_S,
        httponly=True,
        samesite="lax",  # 제공자에서 돌아오는 주소 이동(GET)에는 실린다
        secure=get_settings().env is Environment.PRODUCTION,
        # 운영에서는 CloudFront 뒤 /api/auth/…로 열려 브라우저가 보는 경로가 달라서 전체 경로로 둔다(HttpOnly·10분)
        path="/",
    )


def _front(query: str, popup: bool = False) -> str:
    """로그인 결과는 프런트엔드의 완료 페이지로 보낸다. 팝업으로 열린 로그인이면 그 페이지가 원래 창에 알리고 닫히고,
    팝업이 아니면(팝업이 막혀 페이지 이동으로 로그인) 지도 화면으로 돌려보낸다(새로고침 없는 로그인, 2026-11-24)."""
    return f"{get_settings().auth_frontend_url.rstrip('/')}/auth/done?{query}{'&popup=1' if popup else ''}"


@router.get("/auth/{provider}/login")
async def login(
    provider: Provider, kv: Annotated[KV, Depends(redis_dep)], popup: bool = False
) -> RedirectResponse:
    try:
        start = await svc.start_login(kv, provider, popup=popup)
    except svc.LoginProviderNotConfiguredError:
        # 브라우저가 직접 여는 주소라 오류 글자 대신 지도 화면으로 돌려보내 안내한다
        return RedirectResponse(_front("login=unavailable", popup), status_code=302)
    res = RedirectResponse(start.url, status_code=302)
    _set_login_cookie(res, start.state)
    return res


@router.get("/auth/{provider}/callback")
async def callback(
    provider: Provider,
    session: Annotated[AsyncSession, Depends(get_session)],
    kv: Annotated[KV, Depends(redis_dep)],
    code: str | None = None,
    state: str | None = None,
    hm_login: Annotated[str | None, Cookie()] = None,
) -> RedirectResponse:
    if not code or not state:  # 사용자가 동의 화면에서 취소한 경우 등
        popup = await svc.abandon_login(kv, state)
        res = RedirectResponse(_front("login=cancelled", popup), status_code=302)
    else:
        try:
            async with httpx.AsyncClient() as http:
                result = await svc.finish_login(session, kv, http, provider, code, state, hm_login)
        except svc.AuthError as e:
            logger.warning(
                "로그인 실패(%s): %s", provider, e
            )  # 제공자 오류 코드만(시크릿·코드 없음)
            res = RedirectResponse(_front("login=failed", e.popup), status_code=302)
        else:
            res = RedirectResponse(
                _front("login=consent" if result.needs_consent else "login=ok", result.popup),
                status_code=302,
            )
            _set_cookie(res, result.token)
    res.delete_cookie(svc.LOGIN_COOKIE, path="/")  # 한 번 쓰면 끝
    return res


@router.get("/auth/me", response_model=MeResponse)
async def me(
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    hm_session: Annotated[str | None, Cookie()] = None,
) -> MeResponse:
    response.headers["Cache-Control"] = "no-store"
    user = await svc.current_user(session, hm_session)
    if user is None:
        return MeResponse(logged_in=False, policy_version=svc.POLICY_VERSION)
    me = MeResponse(
        logged_in=True,
        nickname=user.nickname,
        provider=await svc.provider_of(session, user),
        needs_consent=svc.needs_consent(user),
        policy_version=svc.POLICY_VERSION,
    )
    # 접속 기록: 저장한 상담 설문은 30일 동안 접속하지 않으면 지운다(services/retention).
    # 커밋하면 user가 만료되므로 응답을 다 만든 뒤에
    await consult_profile_svc.touch(session, user.id, datetime.now(UTC))
    return me


@router.post("/auth/consent", status_code=204, dependencies=[Depends(require_csrf_header)])
async def consent(
    _: ConsentRequest,
    session: Annotated[AsyncSession, Depends(get_session)],
    hm_session: Annotated[str | None, Cookie()] = None,
) -> Response:
    user = await svc.current_user(session, hm_session)
    if user is None:
        raise HTTPException(status_code=401, detail="로그인이 필요합니다")
    await svc.give_consent(session, user)
    return Response(status_code=204)


@router.post("/auth/logout", status_code=204, dependencies=[Depends(require_csrf_header)])
async def logout(
    session: Annotated[AsyncSession, Depends(get_session)],
    hm_session: Annotated[str | None, Cookie()] = None,
) -> Response:
    if hm_session:
        await svc.logout(session, hm_session)
    res = Response(status_code=204)
    res.delete_cookie(svc.SESSION_COOKIE, path="/")
    return res


@router.delete("/auth/account", status_code=204, dependencies=[Depends(require_csrf_header)])
async def delete_account(
    session: Annotated[AsyncSession, Depends(get_session)],
    hm_session: Annotated[str | None, Cookie()] = None,
) -> Response:
    user = await svc.current_user(session, hm_session)
    if user is None:
        raise HTTPException(status_code=401, detail="로그인이 필요합니다")
    await svc.delete_account(session, user)
    res = Response(status_code=204)
    res.delete_cookie(svc.SESSION_COOKIE, path="/")
    return res
