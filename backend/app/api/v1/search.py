"""동네·단지 검색 API. 글자를 칠 때마다 불리므로 가볍게 유지한다."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.schemas.search import SearchResponse
from app.services.search import search

router = APIRouter(tags=["search"])


@router.get("/search", response_model=SearchResponse)
async def search_places(
    response: Response,
    session: Annotated[AsyncSession, Depends(get_session)],
    q: Annotated[str, Query(max_length=50, description="동네 또는 단지 이름(공백 무시)")],
    limit: Annotated[int, Query(ge=1, le=20)] = 8,
) -> SearchResponse:
    response.headers["Cache-Control"] = (
        "public, max-age=3600"  # 이름 목록은 하루에 거의 바뀌지 않는다
    )
    return await search(session, q, limit=limit)
