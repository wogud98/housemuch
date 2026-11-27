"""models 계층: SQLAlchemy 테이블 정의.

Alembic이 모든 테이블을 찾을 수 있도록 여기서 모델을 import해 둔다.
"""

from app.models.auth import AuthIdentity, Session, User
from app.models.chat_log import ChatEvent, ChatRating
from app.models.consult_profile import ConsultProfile
from app.models.favorites import Favorite
from app.models.feedback import Feedback
from app.models.knowledge import KnowledgeChunk
from app.models.real_estate import Complex, Facility, PriceStat, RawTrade, Region, Trade

__all__ = [
    "AuthIdentity",
    "ChatEvent",
    "ChatRating",
    "ConsultProfile",
    "Complex",
    "Favorite",
    "Feedback",
    "Facility",
    "KnowledgeChunk",
    "Session",
    "User",
    "PriceStat",
    "RawTrade",
    "Region",
    "Trade",
]
