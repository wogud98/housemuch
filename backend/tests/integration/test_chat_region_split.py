"""상담 계산: 규제지역과 그 밖이 섞인 넓은 지역은 두 값, 모두 규제지역인 시는 규제지역 한 값(사용자 결정 2026-11-28).

예전엔 지역 코드 하나로만 판정해 "경기도"는 비규제 수도권 한 값, 구 셋이 모두 규제지역인 "성남시"는 시 코드가
규제지역 목록에 없어 비규제로 계산됐다(한도가 실제보다 크게 나옴)."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.housing import RegionLevel
from app.models import Region
from app.schemas.chat import LoanCalcArgs
from app.services.chat_tools import attest_receipt, loan_calc_all

ARGS = {"savings": 150_000_000, "annual_income": 80_000_000}


async def seed(session: AsyncSession) -> None:
    rows = [
        ("4100000000", RegionLevel.SIDO, "경기도", "경기도", None),
        ("4129000000", RegionLevel.SIGUNGU, "과천시", "경기도 과천시", "4100000000"),
        ("4182000000", RegionLevel.SIGUNGU, "가평군", "경기도 가평군", "4100000000"),
        ("4113000000", RegionLevel.SIGUNGU, "성남시", "경기도 성남시", "4100000000"),
        ("4113100000", RegionLevel.SIGUNGU, "수정구", "경기도 성남시 수정구", "4100000000"),
        ("4113500000", RegionLevel.SIGUNGU, "분당구", "경기도 성남시 분당구", "4100000000"),
        ("4146000000", RegionLevel.SIGUNGU, "용인시", "경기도 용인시", "4100000000"),
        ("4146100000", RegionLevel.SIGUNGU, "처인구", "경기도 용인시 처인구", "4100000000"),
        ("4146500000", RegionLevel.SIGUNGU, "수지구", "경기도 용인시 수지구", "4100000000"),
    ]
    for code, level, name, full, parent in rows:
        session.add(Region(code=code, level=level, name=name, full_name=full, parent_code=parent))
        await session.flush()
    dongs = [
        ("4129010100", "중앙동", "경기도 과천시 중앙동", "4129000000"),
        ("4182025000", "가평읍", "경기도 가평군 가평읍", "4182000000"),
        ("4113110100", "신흥동", "경기도 성남시 수정구 신흥동", "4113100000"),
        ("4113510300", "정자동", "경기도 성남시 분당구 정자동", "4113500000"),
        ("4146110100", "김량장동", "경기도 용인시 처인구 김량장동", "4146100000"),
        ("4146510100", "풍덕천동", "경기도 용인시 수지구 풍덕천동", "4146500000"),
    ]
    for code, name, full, parent in dongs:
        session.add(
            Region(code=code, level=RegionLevel.DONG, name=name, full_name=full, parent_code=parent)
        )
    await session.flush()


async def test_province_with_some_regulated_cities_gets_two_receipts(session: AsyncSession) -> None:
    await seed(session)
    receipts = await loan_calc_all(session, LoanCalcArgs(region_name="경기도", **ARGS))
    assert [r.inputs.get("region_scope") for r in receipts] == ["regulated", "unregulated"]
    reg, unreg = receipts
    assert reg.outputs["area"] == "regulated" and unreg.outputs["area"] == "capital"
    assert (
        reg.inputs["region_full_name"]
        == "경기도 규제지역(과천시·성남시 수정구·성남시 분당구 등 4곳)"
    )
    assert unreg.inputs["region_full_name"] == "경기도(규제지역 제외)"
    assert unreg.inputs["region_code"] == "4100000000"
    assert reg.outputs["max_price"] < unreg.outputs["max_price"]  # 규제지역은 LTV가 낮아 덜 산다
    for r in receipts:
        assert await attest_receipt(r)  # 나눈 계산도 다시 계산하면 같은 결과


async def test_city_whose_districts_are_all_regulated_is_regulated(session: AsyncSession) -> None:
    await seed(session)
    (receipt,) = await loan_calc_all(session, LoanCalcArgs(region_name="성남시", **ARGS))
    assert receipt.outputs["area"] == "regulated"
    assert receipt.inputs["region_full_name"] == "경기도 성남시"
    assert "region_scope" not in receipt.inputs


async def test_city_with_one_regulated_district_names_it_briefly(session: AsyncSession) -> None:
    await seed(session)
    reg, unreg = await loan_calc_all(session, LoanCalcArgs(region_name="용인시", **ARGS))
    assert reg.inputs["region_full_name"] == "경기도 용인시 규제지역(수지구)"
    assert unreg.inputs["region_full_name"] == "경기도 용인시(규제지역 제외)"
    assert unreg.outputs["area"] == "capital"


async def test_unmixed_regions_stay_single(session: AsyncSession) -> None:
    await seed(session)
    (gwacheon,) = await loan_calc_all(session, LoanCalcArgs(region_name="과천시", **ARGS))
    assert (
        gwacheon.inputs["region_code"] == "4129000000" and gwacheon.outputs["area"] == "regulated"
    )
    (gapyeong,) = await loan_calc_all(session, LoanCalcArgs(region_name="가평군", **ARGS))
    assert gapyeong.inputs["region_code"] == "4182000000" and gapyeong.outputs["area"] == "capital"
