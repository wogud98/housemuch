"""단지 마커·단지 상세 (use case)."""

from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.housing import HousingType
from app.repositories import trades as repo
from app.schemas.complexes import ComplexDetailResponse, ComplexMarker, ComplexMarkersResponse
from app.schemas.regions import TradeRow

MAX_MARKERS = 300  # 한 화면에 이보다 많으면 거래가 많은 순으로 자른다(지도가 마커로 덮이지 않게)
MAX_BBOX_DEGREES = (
    0.25  # 화면 범위 상한(경도·위도 각각 약 20~28km). 더 넓으면 단지 마커를 보여 주지 않는다
)


class ComplexNotFoundError(LookupError):
    pass


class BBoxTooLargeError(ValueError):
    pass


def _today() -> date:
    return datetime.now(ZoneInfo("Asia/Seoul")).date()


async def get_markers(
    session: AsyncSession,
    *,
    bbox: tuple[float, float, float, float],
    housing_type: HousingType,
    today: date | None = None,
) -> ComplexMarkersResponse:
    west, south, east, north = bbox
    if not (west < east and south < north):
        raise BBoxTooLargeError("범위가 올바르지 않습니다(서 < 동, 남 < 북).")
    if east - west > MAX_BBOX_DEGREES or north - south > MAX_BBOX_DEGREES:
        raise BBoxTooLargeError("범위가 너무 넓습니다. 지도를 더 확대해 주세요.")
    rows = await repo.complex_markers(
        session, bbox=bbox, housing_type=housing_type, today=today or _today(), limit=MAX_MARKERS
    )
    per_m2 = housing_type is not HousingType.DETACHED
    items = [
        ComplexMarker(
            id=cid,
            name=name,
            lng=round(lng, 6),
            lat=round(lat, 6),
            n=n,
            median_per_m2=round(med) if per_m2 and med is not None else None,
            last_deal_date=last,
        )  # fmt: skip
        for cid, name, lng, lat, n, med, last in rows[:MAX_MARKERS]
    ]
    return ComplexMarkersResponse(
        housing_type=housing_type, items=items, truncated=len(rows) > MAX_MARKERS
    )


async def get_complex(
    session: AsyncSession, complex_id: int, *, today: date | None = None
) -> ComplexDetailResponse:
    found = await repo.complex_detail(session, complex_id)
    if found is None:
        raise ComplexNotFoundError(complex_id)
    complex_, full_name, lng, lat = found
    trades = await repo.complex_trades(session, complex_id)
    prev = await repo.previous_same_unit(session, trades)  # 같은 면적·층 앞 거래(오르내림 표시)
    # 마커와 같은 기준(최근 12개월 전체 거래)으로 요약한다. 목록(최근 30건)으로 계산하면 마커와 숫자가 달라진다.
    n, median = await repo.complex_summary(session, complex_id, today=today or _today())
    per_m2 = complex_.housing_type is not HousingType.DETACHED
    dong_name = full_name.split(" ")[-1]
    return ComplexDetailResponse(
        id=complex_.id,
        name=complex_.name,
        housing_type=complex_.housing_type,
        address=f"{full_name} {complex_.jibun}".strip(),
        region_code=complex_.region_code[:8] + "00",
        build_year=complex_.build_year,
        lng=lng,
        lat=lat,
        n=n,
        median_per_m2=round(median) if per_m2 and median is not None else None,
        trades=[
            TradeRow(
                deal_date=t.deal_date,
                price_krw=t.price_krw,
                area_m2=float(t.area_m2) if t.area_m2 is not None else None,
                floor=t.floor,
                complex_name=complex_.name,
                dong_name=dong_name,
                prev_price_krw=prev[t.id][0] if t.id in prev else None,
                prev_deal_date=prev[t.id][1] if t.id in prev else None,
            )  # fmt: skip
            for t in trades
        ],
    )
