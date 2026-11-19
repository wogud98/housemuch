"""GET /search 응답 형식."""

from typing import Literal

from pydantic import BaseModel, Field

from app.domain.housing import HousingType, RegionLevel


class SearchItem(BaseModel):
    kind: Literal["region", "complex"]
    code: str = Field(description="이동·상세 패널에 쓸 지역 코드(단지는 그 단지가 있는 읍·면·동)")
    level: RegionLevel = Field(description="code의 단계")
    name: str = Field(description="동네 이름 또는 단지명")
    subtitle: str = Field(description="동네는 상위 주소, 단지는 주택 유형과 동네 주소")
    housing_type: HousingType | None = Field(default=None, description="단지일 때 주택 유형")
    bbox: list[float] | None = Field(description="[서, 남, 동, 북] 경도·위도. 경계가 없으면 null")


class SearchResponse(BaseModel):
    query: str
    items: list[SearchItem]
