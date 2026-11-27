"""v1 API 라우터 모음. 새 라우터를 만들면 여기 `router`에 등록한다."""

from fastapi import APIRouter

from app.api.v1 import (
    auth,
    chat,
    complexes,
    consult_profile,
    facilities,
    favorites,
    feedback,
    health,
    loan,
    regions,
    search,
    stats,
    wardrobe,
)

router = APIRouter()
router.include_router(health.router)
router.include_router(stats.router)
router.include_router(regions.router)
router.include_router(search.router)
router.include_router(complexes.router)
router.include_router(facilities.router)
router.include_router(loan.router)
router.include_router(chat.router)
router.include_router(auth.router)
router.include_router(favorites.router)
router.include_router(wardrobe.router)
router.include_router(consult_profile.router)
router.include_router(feedback.router)
