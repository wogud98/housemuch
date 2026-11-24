"""선택 테두리 벌 규칙과 API 이름 목록이 어긋나지 않는지."""

from app.domain.outlines import OUTLINE_LODS
from app.schemas.regions import OutlineLodName


def test_lod_names_match_schema_enum() -> None:
    assert [lod.name for lod in OUTLINE_LODS] == [n.value for n in OutlineLodName]


def test_lods_get_finer_as_zoom_increases() -> None:
    zooms = [lod.min_zoom for lod in OUTLINE_LODS]
    assert zooms == sorted(zooms) and zooms[0] == 0
    closes = [lod.close_m for lod in OUTLINE_LODS]
    assert closes == sorted(closes, reverse=True)  # 확대할수록 덜 메운다(경계가 틀어지지 않게)
    # 읍·면·동이 보이는 10단계부터는 원본 경계(처음 방식)
    assert OUTLINE_LODS[-1].original and OUTLINE_LODS[-1].min_zoom == 10


def test_island_fallback_points_to_finer_existing_lod() -> None:
    names = [lod.name for lod in OUTLINE_LODS]
    for i, lod in enumerate(OUTLINE_LODS):
        if lod.island_fallback:
            j = names.index(lod.island_fallback)
            assert j > i and not OUTLINE_LODS[j].original  # 한 단계 세밀한, 닫기를 덜 하는 벌
