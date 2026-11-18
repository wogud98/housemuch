"""시세 재계산 통합 테스트: trades → (집계) → price_stats 가 실제 DB에서 동작하는지 확인한다."""

from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.housing import HousingType, RegionLevel
from app.domain.trade_parsing import DealKind
from app.models import PriceStat, Trade
from app.services.price_stats import recompute_price_stats

BONGMYEONG = "3020011600"  # 대전 유성구 봉명동
GANGNAM_YEOKSAM = "1168010100"  # 서울 강남구 역삼동


def make_trade(n: int, region: str, price_manwon: int, *, canceled: bool = False) -> Trade:
    return Trade(
        dedup_key=f"test-{region}-{n}",
        housing_type=HousingType.APARTMENT,
        region_code=region,
        deal_date=date(2026, 10, 1 + n % 28),  # n은 구분용 번호. 날짜는 10월 안에 둔다
        price_krw=price_manwon * 10_000,
        area_m2=Decimal("84.00"),
        deal_kind=DealKind.BROKERED,
        canceled=canceled,
    )


async def stat_for(session: AsyncSession, region: str) -> PriceStat:
    row = await session.scalar(
        select(PriceStat).where(PriceStat.region_code == region, PriceStat.base_ym == "202610")
    )
    assert row is not None
    return row


async def test_recompute_writes_stats_for_every_level(session: AsyncSession) -> None:
    session.add_all([make_trade(i, BONGMYEONG, 50_000 + i * 1_000) for i in range(6)])
    session.add_all([make_trade(i, GANGNAM_YEOKSAM, 200_000) for i in range(5)])
    session.add(make_trade(99, BONGMYEONG, 900_000, canceled=True))  # 해제 거래: 제외돼야 함
    await session.flush()

    written = await recompute_price_stats(session, "202610")

    # 동 2개 + 구 2개 + 시·도 2개, 모두 아파트
    assert written == 6
    dong = await stat_for(session, BONGMYEONG)
    assert dong.level is RegionLevel.DONG
    assert dong.n == 6
    assert dong.max_price_krw == 55_000 * 10_000  # 해제된 90억 거래는 빠졌다
    assert dong.median_per_m2 == round((52_000 + 53_000) / 2 * 10_000 / 84)
    sido = await stat_for(session, "1100000000")
    assert sido.level is RegionLevel.SIDO
    assert sido.n == 5


async def test_recompute_is_idempotent(session: AsyncSession) -> None:
    session.add_all([make_trade(i, BONGMYEONG, 50_000) for i in range(5)])
    await session.flush()

    first = await recompute_price_stats(session, "202610")
    second = await recompute_price_stats(session, "202610")

    assert first == second  # 같은 키는 덮어쓰므로 행이 늘지 않는다
    rows = (await session.scalars(select(PriceStat))).all()
    assert len(rows) == first


async def test_trade_constraints_reject_non_positive_price(session: AsyncSession) -> None:
    import pytest
    from sqlalchemy.exc import IntegrityError

    bad = make_trade(1, BONGMYEONG, 50_000)
    bad.price_krw = 0
    session.add(bad)
    with pytest.raises(IntegrityError):
        await session.flush()
