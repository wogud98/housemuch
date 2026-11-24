"""로그인 응답 형식(ADR-0006)."""

from typing import Literal

from pydantic import BaseModel, Field


class MeResponse(BaseModel):
    logged_in: bool
    nickname: str | None = None
    provider: str | None = None
    needs_consent: bool = False
    policy_version: str = Field(description="지금 처리방침 버전(동의가 필요한 버전)")


class ConsentRequest(BaseModel):
    age14: Literal[True] = Field(description="만 14세 이상 확인")
    agree_policy: Literal[True] = Field(description="개인정보 처리방침 동의")
