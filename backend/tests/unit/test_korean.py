"""한국어 조사 처리(domain/korean)."""

from app.domain.korean import has_batchim, join_and, object_particle


def test_object_particle_by_final_consonant() -> None:
    assert object_particle("연소득") == "을"
    assert object_particle("모은 돈") == "을"
    assert object_particle("살 집이 있는 지역") == "을"
    assert (
        object_particle("생애최초 주택 구입 여부(처음 사는 집인지)") == "를"
    )  # 괄호 설명은 보지 않음
    assert object_particle("LTV") == "를"


def test_join_and() -> None:
    assert join_and(["연소득"]) == "연소득"
    assert join_and(["연소득", "생애최초 여부"]) == "연소득과 생애최초 여부"
    assert join_and(["모은 돈", "연소득", "생애최초 여부"]) == "모은 돈, 연소득과 생애최초 여부"
    assert join_and(["지역", "모은 돈"]) == "지역과 모은 돈"
    assert join_and(["생애최초 여부", "지역"]) == "생애최초 여부와 지역"
    assert not has_batchim("여부")
