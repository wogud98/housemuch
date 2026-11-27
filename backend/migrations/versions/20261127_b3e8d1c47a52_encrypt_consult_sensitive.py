"""encrypt consult sensitive: 상담 설문의 민감정보(장애·다문화)를 평문 JSONB 대신 암호화 칸에(코드 검토 2026-11-27)

consult_profiles는 아직 운영에 배포되지 않은 표라 옮길 운영 데이터가 없다. 로컬에 평문으로 있던 민감정보는 지운다
(키 없이 SQL로 암호화할 수 없어 옮기지 않음, 필요하면 다시 저장).

Revision ID: b3e8d1c47a52
Revises: cc899b871901
Create Date: 2026-11-27 23:20:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "b3e8d1c47a52"
down_revision: str | Sequence[str] | None = "cc899b871901"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("consult_profiles", sa.Column("sensitive_enc", sa.Text(), nullable=True))
    op.drop_column("consult_profiles", "sensitive")


def downgrade() -> None:
    op.add_column(
        "consult_profiles",
        sa.Column("sensitive", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.drop_column("consult_profiles", "sensitive_enc")
