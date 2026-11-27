"""화면 범위 검사(domain/bbox)와 공통 오류 → HTTP 응답(core/errors + main 처리기)."""

import pytest
from fastapi import APIRouter
from httpx import ASGITransport, AsyncClient

from app.core.config import Settings
from app.core.errors import ConflictError, NotFoundError
from app.domain.bbox import BBoxError, check_bbox, parse_bbox
from app.main import create_app


def test_parse_and_check_bbox() -> None:
    assert parse_bbox("127.1,37.4,127.2,37.5") == (127.1, 37.4, 127.2, 37.5)
    with pytest.raises(BBoxError, match="숫자 4개"):
        parse_bbox("1,2,3")
    with pytest.raises(BBoxError, match="올바르지"):
        check_bbox((127.2, 37.4, 127.1, 37.5))  # 서 > 동
    with pytest.raises(BBoxError, match="너무 넓"):
        check_bbox((126.0, 37.0, 127.0, 37.5))
    check_bbox((127.1, 37.4, 127.2, 37.5))  # 통과


async def test_app_errors_become_detail_responses() -> None:
    app = create_app(Settings())
    r = APIRouter()

    @r.get("/_t/nf")
    async def nf() -> None:
        raise NotFoundError("그런 것 없음")

    @r.get("/_t/cf")
    async def cf() -> None:
        raise ConflictError

    app.include_router(r)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        a = await c.get("/_t/nf")
        b = await c.get("/_t/cf")
    assert (a.status_code, a.json()) == (404, {"detail": "그런 것 없음"})
    assert b.status_code == 409 and b.json()["detail"] == ConflictError.default_detail
