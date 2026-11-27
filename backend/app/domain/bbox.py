"""화면 범위(bbox) 읽기·검사(단지 마커·생활 시설이 함께 쓴다, 2026-11-27: 같은 검사가 두 서비스에 복사돼 있었다)."""

from app.core.errors import InvalidRequestError

MAX_BBOX_DEGREES = 0.25  # 경도·위도 각각 약 20~28km. 더 넓으면 마커를 보여 주지 않는다

BBox = tuple[float, float, float, float]


class BBoxError(InvalidRequestError):
    pass


def parse_bbox(raw: str) -> BBox:
    """'서,남,동,북' → 숫자 4개. 모양이 틀리면 BBoxError."""
    try:
        w, s, e, n = (float(v) for v in raw.split(","))
    except ValueError:
        raise BBoxError("bbox는 '서,남,동,북' 숫자 4개여야 합니다.") from None
    return w, s, e, n


def check_bbox(bbox: BBox, max_degrees: float = MAX_BBOX_DEGREES) -> None:
    west, south, east, north = bbox
    if not (west < east and south < north):
        raise BBoxError("범위가 올바르지 않습니다(서 < 동, 남 < 북).")
    if east - west > max_degrees or north - south > max_degrees:
        raise BBoxError("범위가 너무 넓습니다. 지도를 더 확대해 주세요.")
