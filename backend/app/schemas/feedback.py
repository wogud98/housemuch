"""의견 보내기 API 형식(POST /feedback)."""

from pydantic import BaseModel, Field


class FeedbackRequest(BaseModel):
    # 길이는 넉넉히 받고 정확한 검사·다듬기는 domain/feedback.clean이 한다(안내 문구를 한 곳에서)
    message: str = Field(max_length=4000)
    contact: str | None = Field(default=None, max_length=400)
    page: str | None = Field(default=None, max_length=400)


class FeedbackResponse(BaseModel):
    received: bool
