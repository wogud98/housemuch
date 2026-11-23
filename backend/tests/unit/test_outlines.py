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
