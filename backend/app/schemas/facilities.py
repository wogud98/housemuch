"""생활 시설 마커 응답 형식 (T-010)."""

from pydantic import BaseModel, Field

from app.domain.facilities import FacilityKind


class FacilityMarker(BaseModel):
    id: int
    kind: FacilityKind
    category: str = Field(description="세부 종류. 예: 초등학교, 종합병원, 대형마트, 전통시장")
    name: str
    lng: float
    lat: float


class FacilityMarkersResponse(BaseModel):
    items: list[FacilityMarker]
    truncated: bool = Field(description="범위 안 시설이 너무 많아 잘랐는지")
