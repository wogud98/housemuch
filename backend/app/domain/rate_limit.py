"""요청 횟수 제한 규칙(순수 함수): 어떤 경로를 분당 몇 번까지 받을지, 진짜 접속 IP가 무엇인지.

운영에서는 브라우저 → CloudFront → Caddy → api 순서로 오고, 각 단계가 X-Forwarded-For 끝에 자기가 본 주소를 붙인다:
"(브라우저가 꾸며 넣었을 수도 있는 값들), 실제 접속 IP(CloudFront가 붙임), CloudFront 주소(Caddy가 붙임)".
그래서 오른쪽에서 hops번째가 믿을 수 있는 접속 IP다(운영 hops=2). 왼쪽 값은 꾸밀 수 있어 쓰지 않는다.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Bucket:
    name: str
    per_minute: int


DEFAULT = Bucket("api", 300)  # 지도는 이동할 때마다 여러 요청(시세·테두리·마커)을 보낸다
# 무겁거나(살 수 있는 곳 첫 계산 수 초) 남용되기 쉬운 경로는 따로 낮게
_RULES: tuple[tuple[str, Bucket], ...] = (
    ("/stats/affordable", Bucket("affordable", 30)),
    ("/chat", Bucket("chat", 20)),  # 하루 질문 수 제한(계정당)과 별개로 짧은 시간 폭주를 막는다
    ("/auth/", Bucket("auth", 30)),  # 로그인 시작(state 생성)·콜백·동의
    ("/search", Bucket("search", 120)),  # 글자를 칠 때마다 요청
    ("/loan/", Bucket("loan", 60)),
    # 의견 보내기: 분당 1번(사용자 결정 2026-11-26). 하루 5번·전체 상한은 services/feedback
    ("/feedback", Bucket("feedback", 1)),
)
EXEMPT = ("/health",)


def bucket_for(path: str) -> Bucket | None:
    """경로 → 제한 묶음. 건강 확인은 제한하지 않는다(None)."""
    if path in EXEMPT:
        return None
    for prefix, bucket in _RULES:
        if path.startswith(prefix):
            return bucket
    return DEFAULT


def client_ip(forwarded_for: str | None, peer: str | None, hops: int) -> str:
    """믿을 수 있는 접속 IP. hops=0이면 바로 앞 연결(로컬 개발), 값이 모자라면 바로 앞 연결."""
    if hops > 0 and forwarded_for:
        parts = [p.strip() for p in forwarded_for.split(",") if p.strip()]
        if len(parts) >= hops:
            return parts[-hops]
    return peer or "unknown"
