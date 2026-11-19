"""search trigram indexes

Revision ID: 9a39721833e5
Revises: f4df61ee26ad
Create Date: 2026-11-19 10:48:01.081610

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "9a39721833e5"
down_revision: str | Sequence[str] | None = "f4df61ee26ad"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """검색용 trigram 인덱스.

    pg_trgm: 문자열을 세 글자 조각으로 나눠 색인해, 부분 일치(ILIKE '%우미린%')도 인덱스로 찾는다.
    공백을 뺀 이름에 걸어 "도안 우미린"과 "도안우미린"을 같게 찾는다(검색 쿼리도 같은 식을 써야 인덱스를 탄다).
    실측(2026-11-19): 단지 6만 개에서 126ms → 0.06ms. 한글에서도 동작함을 확인했다.
    """
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    op.execute(
        "CREATE INDEX ix_complexes_name_trgm ON complexes "
        "USING gin (replace(name, ' ', '') gin_trgm_ops)"
    )
    op.execute(
        "CREATE INDEX ix_regions_full_name_trgm ON regions "
        "USING gin (replace(full_name, ' ', '') gin_trgm_ops)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_regions_full_name_trgm")
    op.execute("DROP INDEX IF EXISTS ix_complexes_name_trgm")
    # 확장은 다른 곳에서 쓸 수 있어 지우지 않는다.
