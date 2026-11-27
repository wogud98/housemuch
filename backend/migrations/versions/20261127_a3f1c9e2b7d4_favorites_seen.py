"""favorites seen marker (새 거래·신고가 표시)

즐겨찾기마다 "마지막으로 본 때"를 둔다(사용자 승인 2026-11-27):
- seen_trade_id: 그때 거래 표의 가장 큰 id. 이보다 큰 id = 그 뒤 들어온 거래
- seen_at: 그 시각. 과거 거래를 한꺼번에 넣어도(5년치 채우기) 거래일이 이보다 31일 넘게 앞서면 새 거래로 세지 않는다

기존 즐겨찾기는 지금을 "본 때"로 채운다(올리자마자 모든 거래가 새 거래로 보이지 않게).

Revision ID: a3f1c9e2b7d4
Revises: 5e00fab1596b
Create Date: 2026-11-27 18:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "a3f1c9e2b7d4"
down_revision: str | Sequence[str] | None = "5e00fab1596b"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column("favorites", sa.Column("seen_trade_id", sa.BigInteger(), nullable=True))
    op.add_column(
        "favorites",
        sa.Column(
            "seen_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
    )
    op.execute("UPDATE favorites SET seen_trade_id = (SELECT max(id) FROM trades)")


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column("favorites", "seen_at")
    op.drop_column("favorites", "seen_trade_id")
