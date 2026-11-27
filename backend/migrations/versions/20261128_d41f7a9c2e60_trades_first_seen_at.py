"""trades first_seen_at: 거래가 우리 사이트에 처음 올라온 때(즐겨찾기 NEW, 사용자 결정 2026-11-27)

기존 행은 NULL로 둔다(배포하는 날 모든 거래가 NEW로 보이지 않게). 이후 매일 재수집이 처음 보는 거래에만 채운다.
NULL이 대부분이라 값이 있는 행만 색인한다(최근 하루 안에 올라온 거래 찾기).
신고가: 같은 단지·같은 전용면적의 그 전 최고가를 색인만으로 구하는 색인(해제 제외, 가격 포함)도 더한다.

Revision ID: d41f7a9c2e60
Revises: b3e8d1c47a52
Create Date: 2026-11-28 00:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d41f7a9c2e60"
down_revision: str | Sequence[str] | None = "b3e8d1c47a52"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("trades", sa.Column("first_seen_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index(
        "ix_trades_first_seen_at",
        "trades",
        ["first_seen_at"],
        postgresql_where=sa.text("first_seen_at IS NOT NULL"),
    )
    op.create_index(
        "ix_trades_complex_area_date",
        "trades",
        ["complex_id", "area_m2", "deal_date"],
        postgresql_include=["price_krw", "id"],
        postgresql_where=sa.text("NOT canceled AND complex_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("ix_trades_complex_area_date", table_name="trades")
    op.drop_index("ix_trades_first_seen_at", table_name="trades")
    op.drop_column("trades", "first_seen_at")
