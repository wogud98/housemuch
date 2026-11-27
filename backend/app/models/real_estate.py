"""실거래·시세 테이블 (ADR-0002, docs/architecture.md 데이터 모델).

저장은 3단계다: raw_trades(원본) → trades(정제) → price_stats(집계).
"""

from datetime import date, datetime
from decimal import Decimal
from typing import Any

from geoalchemy2 import Geometry
from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.domain.facilities import FacilityKind, FacilitySource
from app.domain.housing import HousingType, RegionLevel
from app.domain.trade_parsing import DealKind


def _enum(cls: type, name: str) -> Enum:
    # native_enum=False: PostgreSQL ENUM 타입 대신 문자열 + CHECK 제약으로 저장한다.
    # 값을 추가할 때 ALTER TYPE 없이 마이그레이션이 단순해진다.
    return Enum(
        cls, name=name, native_enum=False, length=20, values_callable=lambda e: [m.value for m in e]
    )


class Region(Base):
    """행정구역(시·도, 시·군·구, 읍·면·동, 리). 행정안전부 법정동코드 API로 채운다. 경계(geom)는 T-005."""

    __tablename__ = "regions"

    code: Mapped[str] = mapped_column(String(10), primary_key=True)  # 법정동 코드 10자리
    level: Mapped[RegionLevel] = mapped_column(_enum(RegionLevel, "region_level"))
    name: Mapped[str] = mapped_column(String(50))  # 가장 아래 이름. 예: "봉명동"
    full_name: Mapped[str] = mapped_column(
        String(100), default=""
    )  # 예: "대전광역시 유성구 봉명동"
    parent_code: Mapped[str | None] = mapped_column(ForeignKey("regions.code"))
    # SRID 4326 = 위도·경도(WGS84). MapLibre와 같은 좌표계다.
    geom: Mapped[Any | None] = mapped_column(Geometry("MULTIPOLYGON", srid=4326))
    # 선택 테두리용 바깥 경계 세 벌 {"low"|"mid"|"high": GeoJSON 선} (domain/outlines.py, build-outlines가 채움)
    outline: Mapped[dict[str, Any] | None] = mapped_column(JSONB)


class Complex(Base):
    """단지(아파트·오피스텔·연립다세대). 단지명이 공개되지 않는 단독·다가구는 없다(spec 5절)."""

    __tablename__ = "complexes"
    __table_args__ = (UniqueConstraint("housing_type", "region_code", "name", "jibun"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    housing_type: Mapped[HousingType] = mapped_column(_enum(HousingType, "housing_type"))
    region_code: Mapped[str] = mapped_column(String(10), index=True)
    name: Mapped[str] = mapped_column(String(100))
    jibun: Mapped[str] = mapped_column(
        String(30), default=""
    )  # 지번. 같은 동에 같은 이름의 단지가 있을 수 있다
    build_year: Mapped[int | None] = mapped_column(SmallInteger)
    location: Mapped[Any | None] = mapped_column(Geometry("POINT", srid=4326))
    # 지번 → 좌표 변환 결과: ok(저장함) / not_found(주소를 못 찾음) / outside(동 경계 밖이라 버림)
    # 실패한 단지를 매번 다시 요청하지 않기 위해 남긴다. NULL이면 아직 시도하지 않음.
    geocode_status: Mapped[str | None] = mapped_column(String(20))
    geocoded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class RawTrade(Base):
    """API 응답 원본 한 페이지. 정제 규칙이 바뀌면 이 원본으로 다시 처리한다."""

    __tablename__ = "raw_trades"
    __table_args__ = (UniqueConstraint("source_api", "sigungu_code", "deal_ym", "page"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    source_api: Mapped[str] = mapped_column(String(60))  # 예: RTMSDataSvcAptTradeDev
    sigungu_code: Mapped[str] = mapped_column(String(5))  # 요청한 시·군·구 코드(LAWD_CD)
    deal_ym: Mapped[str] = mapped_column(String(6))  # 요청한 계약 연월(DEAL_YMD)
    page: Mapped[int] = mapped_column(Integer)
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Trade(Base):
    """정제된 매매 거래 1건."""

    __tablename__ = "trades"
    __table_args__ = (
        CheckConstraint("price_krw > 0", name="price_positive"),
        # 전용면적은 단독·다가구에 없으므로 NULL을 허용한다. 값이 있으면 0보다 커야 한다.
        CheckConstraint("area_m2 IS NULL OR area_m2 > 0", name="area_positive"),
        # 지도 집계 질의: "이 유형, 이 지역, 이 기간"을 빠르게 찾는다.
        Index("ix_trades_type_region_date", "housing_type", "region_code", "deal_date"),
        # 최근 거래 목록: 큰 지역(시·도)에서 최신 날짜부터 읽다가 10건을 채우면 멈추게 한다.
        # 실측: 경기도 최근 10건 92ms → 1.2ms (2026-11-19)
        Index("ix_trades_type_date", "housing_type", text("deal_date DESC"), text("id DESC")),
        # 즐겨찾기 NEW: 오늘 처음 본 거래만 빠르게 찾는다. 처음 본 때가 없는 행(NULL)이 대부분이라 그 행은 뺀다
        Index(
            "ix_trades_first_seen_at",
            "first_seen_at",
            postgresql_where=text("first_seen_at IS NOT NULL"),
        ),
        # 즐겨찾기 신고가: 같은 단지·같은 전용면적에서 이 거래 전의 최고가를 색인만 읽어 구한다(해제 제외, 가격 포함).
        # 단지 색인으로 단지 거래 전체를 읽으면 서울 전체 즐겨찾기가 5초 걸렸다(로컬 480만 건, 2026-11-28)
        Index(
            "ix_trades_complex_area_date",
            "complex_id",
            "area_m2",
            "deal_date",
            postgresql_include=["price_krw", "id"],
            postgresql_where=text("NOT canceled AND complex_id IS NOT NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    # API에는 거래 고유번호가 없다.
    # 거래를 구분하는 값들을 묶어 해시한 키로 중복 저장을 막는다(upsert 기준).
    dedup_key: Mapped[str] = mapped_column(String(64), unique=True)
    housing_type: Mapped[HousingType] = mapped_column(_enum(HousingType, "housing_type"))
    # 법정동 10자리. regions 외래키는 경계 데이터를 넣는 T-005에서 건다(지금은 regions가 비어 있다).
    region_code: Mapped[str] = mapped_column(String(10))
    # index: 단지별 거래 조회(단지 상세, 거래 수 집계)용. PostgreSQL은 외래키에 인덱스를 자동으로 만들지 않는다.
    complex_id: Mapped[int | None] = mapped_column(ForeignKey("complexes.id"), index=True)
    deal_date: Mapped[date] = mapped_column(Date)
    price_krw: Mapped[int] = mapped_column(BigInteger)  # 원 단위 정수(AGENTS.md 불변조건)
    area_m2: Mapped[Decimal | None] = mapped_column(
        Numeric(8, 2)
    )  # 전용면적 ㎡ (단독·다가구는 NULL)
    plot_area_m2: Mapped[Decimal | None] = mapped_column(
        Numeric(10, 2)
    )  # 대지면적 ㎡ (단독·다가구)
    total_floor_area_m2: Mapped[Decimal | None] = mapped_column(
        Numeric(10, 2)
    )  # 연면적 ㎡ (단독·다가구)
    floor: Mapped[int | None] = mapped_column(SmallInteger)
    deal_kind: Mapped[DealKind] = mapped_column(_enum(DealKind, "deal_kind"))
    canceled: Mapped[bool] = mapped_column(default=False)
    canceled_on: Mapped[date | None] = mapped_column(Date)
    raw_trade_id: Mapped[int | None] = mapped_column(
        ForeignKey("raw_trades.id", ondelete="SET NULL")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    # 이 거래가 우리 사이트에 처음 올라온 때(즐겨찾기 NEW·신고가, 사용자 결정 2026-11-27).
    # 매일 재수집(services/refresh)이 처음 보는 거래에만 채운다. 수집은 달마다 지우고 다시 넣으므로
    # 지우기 전에 읽어 둔 값을 다시 넣을 때 이어 준다(services/ingest, repositories/trades.first_seen_map).
    # NULL = 이 칸을 만들기 전부터 있던 행, 또는 과거 거래 일괄 수집으로 들어온 행 → NEW로 치지 않는다.
    first_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class PriceStat(Base):
    """지역·유형·기준 월별 대표 시세. 지도와 상세 화면은 이 표만 읽는다(ADR-0002)."""

    __tablename__ = "price_stats"
    __table_args__ = (
        # /stats?level=&type=&period= 질의용
        Index("ix_price_stats_level_type_ym", "level", "housing_type", "base_ym"),
    )

    region_code: Mapped[str] = mapped_column(String(10), primary_key=True)
    housing_type: Mapped[HousingType] = mapped_column(
        _enum(HousingType, "housing_type"), primary_key=True
    )
    base_ym: Mapped[str] = mapped_column(String(6), primary_key=True)
    level: Mapped[RegionLevel] = mapped_column(_enum(RegionLevel, "region_level"))
    period_months: Mapped[int] = mapped_column(SmallInteger)
    n: Mapped[int] = mapped_column(Integer)
    median_price_krw: Mapped[int | None] = mapped_column(
        BigInteger
    )  # 거래가 중위값(원). 단독·다가구의 대표값
    median_per_m2: Mapped[int | None] = mapped_column(
        BigInteger
    )  # 원/㎡. 단독·다가구이거나 데이터 부족이면 NULL
    cv: Mapped[Decimal | None] = mapped_column(Numeric(6, 4))
    min_price_krw: Mapped[int | None] = mapped_column(BigInteger)
    max_price_krw: Mapped[int | None] = mapped_column(BigInteger)
    computed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Facility(Base):
    """생활 시설: 학교·병원·마트 (T-010). 지도 칩과 단지 주변 시설 요약에 쓴다."""

    __tablename__ = "facilities"
    __table_args__ = (
        UniqueConstraint("source", "source_id", name="uq_facilities_source_id"),
        Index("ix_facilities_kind_category", "kind", "category"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    kind: Mapped[FacilityKind] = mapped_column(_enum(FacilityKind, "facility_kind"))
    category: Mapped[str] = mapped_column(String(30))  # 예: 초등학교, 종합병원, 대형마트, 전통시장
    name: Mapped[str] = mapped_column(String(150))
    address: Mapped[str | None] = mapped_column(String(300))
    region_code: Mapped[str | None] = mapped_column(String(10), index=True)  # 법정동(좌표로 판정)
    location: Mapped[Any | None] = mapped_column(Geometry("POINT", srid=4326))
    source: Mapped[FacilitySource] = mapped_column(_enum(FacilitySource, "facility_source"))
    # 출처의 고유번호(학교ID·요양기호·관리번호 등). 심평원 요양기호(ykiho)는 80자라 넉넉히 둔다
    source_id: Mapped[str] = mapped_column(String(128))
    source_date: Mapped[date | None] = mapped_column(Date)  # 출처가 밝힌 기준일
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
