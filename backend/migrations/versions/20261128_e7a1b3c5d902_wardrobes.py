"""wardrobes: 재리 옷장(가진 모자·쓴 모자·상자 연 횟수·첫 로그인 보상, specs/002)

Revision ID: e7a1b3c5d902
Revises: d41f7a9c2e60
Create Date: 2026-11-28 01:20:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e7a1b3c5d902"
down_revision: str | Sequence[str] | None = "d41f7a9c2e60"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "wardrobes",
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("equipped", sa.String(length=20), nullable=True),
        sa.Column("chests_opened", sa.Integer(), server_default="0", nullable=False),
        sa.Column("opens_day", sa.Date(), nullable=True),
        sa.Column("opens_today", sa.SmallInteger(), server_default="0", nullable=False),
        sa.Column("last_open_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("welcome_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_table(
        "wardrobe_items",
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("hat", sa.String(length=20), primary_key=True),
        sa.Column(
            "obtained_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )


def downgrade() -> None:
    op.drop_table("wardrobe_items")
    op.drop_table("wardrobes")
