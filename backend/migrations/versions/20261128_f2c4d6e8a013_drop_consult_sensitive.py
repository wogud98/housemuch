"""drop consult sensitive: 상담 설문의 민감정보(장애·다문화)를 저장하지 않는다(사용자 결정 2026-11-28: 별도 동의 칸을 없앰)

저장돼 있던 값(동의한 사람만, 암호화)도 함께 지워진다. 화면은 로그인 중에만 이 값을 들고 계산에 쓴다.

Revision ID: f2c4d6e8a013
Revises: e7a1b3c5d902
Create Date: 2026-11-28 03:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f2c4d6e8a013"
down_revision: str | Sequence[str] | None = "e7a1b3c5d902"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_column("consult_profiles", "sensitive_enc")


def downgrade() -> None:
    op.add_column("consult_profiles", sa.Column("sensitive_enc", sa.Text(), nullable=True))
