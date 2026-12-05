"""add withdrawal fee_pct

출금 금액에 비례하는 수수료(%)를 저장한다. 크라켄 라이트닝 출금(고정 0 BTC + 0.1%)처럼
고정 수수료만으로는 경로 비용이 실제보다 싸게 계산되는 출금을 위해서다.
"""

from alembic import op
import sqlalchemy as sa

revision = 'e4a1f7c92b30'
down_revision = 'c3d8f1a2b4e6'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('withdrawal_fee_snapshots', sa.Column('fee_pct', sa.Float(), nullable=True))


def downgrade() -> None:
    op.drop_column('withdrawal_fee_snapshots', 'fee_pct')
