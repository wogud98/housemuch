"""사용자에게 보여 줄 오류의 공통 바탕(2026-11-27 정리).

서비스·도메인 오류가 HTTP 상태와 안내 문구를 함께 가진다. 앱에 등록한 처리기 하나(app/main.py)가 {"detail": 문구}로
바꿔 보내므로, 라우트마다 try/except로 HTTPException을 만들 필요가 없다(예전엔 12곳 이상에서 제각각 했다).
"""

from typing import ClassVar


class AppError(Exception):
    status: ClassVar[int] = 400
    default_detail: ClassVar[str] = "잘못된 요청입니다."

    def __init__(self, detail: str | None = None) -> None:
        self.detail = detail or self.default_detail
        super().__init__(self.detail)


class InvalidRequestError(AppError):
    status = 422


class NotFoundError(AppError):
    status = 404
    default_detail = "찾을 수 없습니다."


class ConflictError(AppError):
    status = 409


class TooManyError(AppError):
    status = 429
