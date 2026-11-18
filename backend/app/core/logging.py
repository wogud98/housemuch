"""JSON 한 줄 로그 설정.

로그 한 건을 JSON 한 줄로 남기면 CloudWatch Logs에서 필드로 검색·집계할 수 있다. (ADR-0007)
주의: 비밀값과 챗봇 입력 원문은 로그에 남기지 않는다.
"""

import json
import logging
from datetime import UTC, datetime


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, object] = {
            "time": datetime.fromtimestamp(record.created, tz=UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if record.exc_info:
            payload["exc_info"] = self.formatException(record.exc_info)
        # ensure_ascii=False: 한글을 \uXXXX로 바꾸지 않고 그대로 남긴다.
        return json.dumps(payload, ensure_ascii=False)


def configure_logging(level: int = logging.INFO) -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level)
    # httpx는 INFO 단계에서 요청 URL 전체를 로그로 남긴다. 공공데이터포털 인증키는 URL 쿼리에
    # 들어가므로, 그대로 두면 키가 로그(CloudWatch)에 쌓인다. 경고 이상만 남긴다.
    for noisy in ("httpx", "httpcore"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
