"""서버가 살아 있는지 확인하는 엔드포인트.

로드밸런서·배포 스크립트·docker compose healthcheck가 이 주소를 호출한다.
DB나 Redis 연결은 확인하지 않는다(그건 T-004에서 /health/ready로 따로 만든다).
"""

from fastapi import APIRouter

from app.schemas.health import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse(status="ok")
