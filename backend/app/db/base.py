"""모든 SQLAlchemy 모델의 부모 클래스."""

from sqlalchemy import MetaData
from sqlalchemy.orm import DeclarativeBase

# 제약조건 이름 규칙.
# 이름을 정해 두면 Alembic 마이그레이션에서 제약조건을 정확히 찾아 바꾸거나 지울 수 있다.
NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)
