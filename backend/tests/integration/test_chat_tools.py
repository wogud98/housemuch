"""상담 도구 loan_calc: 지역 이름 → 코드, 계산 영수증, 다시 계산해 확인(조작하면 실패)."""

import dataclasses

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.chat_graph import CalcRefusedError
from app.domain.attest import make_receipt
from app.domain.housing import RegionLevel
from app.models import Region
from app.schemas.chat import LoanCalcArgs
from app.schemas.loan import SituationIn
from app.services.chat_tools import RegionNotResolvedError, attest_receipt, loan_calc, options_for
from app.services.loan import OWNER_BANK_NOTE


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


async def test_policy_summary_rides_on_the_receipt(session: AsyncSession) -> None:
    """입력창의 내 상황이 있으면 가장 유리한 정책대출 요약이 영수증에 들어가고, 다시 계산해 확인된다."""
    await seed(session)
    situation = SituationIn(
        home="no_home",
        household_head=True,
        first_home=True,
        net_assets_ok=True,
        under30_single_head=False,
    )
    args = LoanCalcArgs(
        region_name="용산구",
        savings=100_000_000,
        annual_income=50_000_000,
        first_home=True,
        no_home_household_head=True,
        situation=situation,
    )
    receipt = await loan_calc(session, args)
    out = receipt.outputs
    cards = await options_for(receipt)
    assert cards is not None
    # 요약은 화면 비교 카드의 가장 유리한 정책대출과 같다(같은 입력으로 계산)
    best = next((p for p in cards.policy if p.key == cards.best), None)
    assert out["policy_best"] == (best.name if best else None)
    assert out["policy_max_price"] == (best.max_price if best else None)
    assert set(out["policy_check"]) == {p.name for p in cards.policy if p.status == "check"}
    assert await attest_receipt(receipt)
    forged = dataclasses.replace(receipt, outputs={**out, "policy_max_price": 900_000_000})
    assert not await attest_receipt(forged)
    # 내 상황이 없으면 정책대출은 판단하지 않는다(요약도 카드도 없음)
    plain = await loan_calc(
        session, LoanCalcArgs(region_name="용산구", savings=100_000_000, annual_income=50_000_000)
    )
    assert "policy_best" not in plain.outputs and await options_for(plain) is None


async def test_owner_is_not_calculated_as_if_homeless(session: AsyncSession) -> None:
    """집을 유지한 채 사는 경우: 무주택처럼 계산하지 않고 이유만(정책대출이 안 되는 이유도 계산 규칙 그대로)."""
    await seed(session)
    args = LoanCalcArgs(
        region_name="용산구",
        savings=100_000_000,
        annual_income=50_000_000,
        situation=SituationIn(home="one_home", household_head=True),
    )
    with pytest.raises(CalcRefusedError) as e:
        await loan_calc(session, args)
    assert OWNER_BANK_NOTE in str(e.value) and "정책대출:" in str(e.value)
