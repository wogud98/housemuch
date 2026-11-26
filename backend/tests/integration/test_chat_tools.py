"""상담 도구 loan_calc: 지역 이름 → 코드, 계산 영수증, 다시 계산해 확인(조작하면 실패)."""

import dataclasses

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.attest import make_receipt
from app.domain.housing import RegionLevel
from app.models import Region
from app.schemas.chat import LoanCalcArgs
from app.services.chat_tools import RegionNotResolvedError, attest_receipt, loan_calc


async def seed(session: AsyncSession) -> None:
    session.add(
        Region(code="1100000000", level=RegionLevel.SIDO, name="서울특별시", full_name="서울특별시")
    )
    await session.flush()
    session.add(
        Region(
            code="1117000000",
            level=RegionLevel.SIGUNGU,
            name="용산구",
            full_name="서울특별시 용산구",
            parent_code="1100000000",
        )
    )
    await session.flush()


async def test_loan_calc_receipt_and_attestation(session: AsyncSession) -> None:
    await seed(session)
    receipt = await loan_calc(
        session, LoanCalcArgs(region_name="용산구", savings=150_000_000, annual_income=70_000_000)
    )
    assert receipt.inputs["region_code"] == "1117000000"
    assert receipt.outputs["area"] == "regulated"
    assert receipt.outputs["max_price"] == 250_000_000 and receipt.outputs["loan"] == 100_000_000
    assert await attest_receipt(receipt)  # 같은 입력으로 다시 계산하면 지문이 같다

    forged = dataclasses.replace(receipt, outputs={**receipt.outputs, "max_price": 900_000_000})
    assert not await attest_receipt(forged)  # 결과를 바꿔 쓰면 확인 실패
    # 결과와 지문을 함께 맞춰 위조해도, 다시 계산한 결과와 달라 실패
    reforged = make_receipt(receipt.tool, receipt.inputs, forged.outputs, receipt.rules_version)
    assert not await attest_receipt(reforged)


async def test_short_parent_name(session: AsyncSession) -> None:
    await seed(session)
    receipt = await loan_calc(
        session,
        LoanCalcArgs(region_name="서울 용산구", savings=150_000_000, annual_income=70_000_000),
    )
    assert receipt.inputs["region_code"] == "1117000000"  # "서울특별시 용산구"로 찾음


async def test_unknown_region(session: AsyncSession) -> None:
    await seed(session)
    with pytest.raises(RegionNotResolvedError):
        await loan_calc(session, LoanCalcArgs(region_name="없는동네", savings=1, annual_income=1))


async def test_province_with_short_city_name_picks_city_not_dong(session: AsyncSession) -> None:
    """ "경기도 구리" → 구리시(전체 이름에 '경기도 구리'가 들어간 갈매동이 아니라)."""
    session.add(
        Region(code="4100000000", level=RegionLevel.SIDO, name="경기도", full_name="경기도")
    )
    await session.flush()
    session.add(
        Region(
            code="4131000000",
            level=RegionLevel.SIGUNGU,
            name="구리시",
            full_name="경기도 구리시",
            parent_code="4100000000",
        )
    )
    await session.flush()
    session.add(
        Region(
            code="4131010100",
            level=RegionLevel.DONG,
            name="갈매동",
            full_name="경기도 구리시 갈매동",
            parent_code="4131000000",
        )
    )
    await session.flush()
    receipt = await loan_calc(
        session,
        LoanCalcArgs(region_name="경기도 구리", savings=150_000_000, annual_income=80_000_000),
    )
    assert receipt.inputs["region_code"] == "4131000000"


async def test_misspelled_parent_name_still_finds_unique_region(session: AsyncSession) -> None:
    """상위 지역 이름에 글자가 틀려도('서욿 용산구') 마지막 낱말과 이름이 같은 지역이 하나뿐이면 찾는다."""
    await seed(session)
    receipt = await loan_calc(
        session,
        LoanCalcArgs(region_name="서욿 용산구", savings=150_000_000, annual_income=70_000_000),
    )
    assert receipt.inputs["region_code"] == "1117000000"
