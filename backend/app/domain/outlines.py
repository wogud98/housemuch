"""선택 테두리용 경계(확대 단계별 세 벌) 규칙.

선택한 지역은 "가장 바깥 선"만 깔끔하게 그린다(사용자 요청, 2026-11-23). 원본 경계를 그대로 그리면
축소 화면에서 잔 굴곡이 겹쳐 뿌옇고, 섬이 많은 지역은 섬마다 선이 그어졌다.

방법(미리 한 번 계산해 regions.outline에 저장, 화면은 읽기만 함 — 자원이 가장 적게 드는 방식):
  먼저 단순화 → 닫기(바깥으로 부풀렸다 같은 거리만큼 줄이기: 섬 사이·좁은 틈을 메움) → 다시 단순화 → 구멍 제거
수치는 그 테두리를 쓰는 구간의 "가장 확대된 끝"에서 어긋남이 몇 픽셀(5~8px) 이내가 되게 골랐다.
  (처음엔 구간의 가장 축소된 끝 기준으로 골랐다가, 같은 테두리를 더 확대해 보면 20px 넘게 틀어지는 것을 발견해 고침)
  미터 기준(EPSG:5179). 약 36°N에서 9단계 ≈ 250m/px, 11.5단계 ≈ 44m/px, 13.5단계 ≈ 11m/px.
화면은 지금 확대 단계에 맞는 한 벌만 그리고, 구간을 넘을 때만 바꿔 끼운다.
10단계(읍·면·동)부터는 원본 경계를 그대로 쓴다("orig").
시세 색칠·동 경계(지도 타일)는 원본 그대로 둔다(타일을 강하게 단순화했다가 경계가 틀어져 되돌린 적 있음).
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class OutlineLod:
    name: str
    min_zoom: float  # 이 단계부터 이 테두리를 쓴다
    pre_simplify_m: float = 0
    close_m: float = 0
    post_simplify_m: float = 0
    original: bool = False  # True면 원본 경계를 그대로 따라 그린다(약 5m 단순화, 섬·구멍 경계 모두)
    # 섬 지역 대신 쓸 벌: 닫기가 섬 사이 바다까지 메워 실제 면적보다 ISLAND_AREA_RATIO배 넘게 커지면 이 벌로 바꾼다
    island_fallback: str | None = None


# 확대(읍·면·동이 보이는 10단계부터)는 처음 방식대로 원본 경계를 따라 그리고,
# 축소(시·도·시·군·구 단계)만 닫기로 정리한 바깥 경계를 쓴다(사용자 결정, 2026-11-23).
OUTLINE_LODS: tuple[OutlineLod, ...] = (
    OutlineLod(
        "z0", 0, pre_simplify_m=200, close_m=2000, post_simplify_m=300, island_fallback="z9"
    ),
    OutlineLod("z9", 9, pre_simplify_m=25, close_m=300, post_simplify_m=40),
    OutlineLod("orig", 10, original=True),
)

# 섬 지역 판정(사용자 요청 2026-11-24): 2km 닫기가 신안군을 실제 651㎢ → 1,464㎢(2.2배)로 바다까지 감싸 "전체를 선택한"
# 것처럼 보였다. 육지 지역은 1.05배 안팎(서울 1.05, 경남 1.11)이라 1.25배를 넘는 곳만 한 단계 세밀한 벌로 바꾼다.
ISLAND_AREA_RATIO = 1.25

# 원본 경계 단순화 허용 오차(도). 약 5m: 처음 방식과 같다.
ORIGINAL_TOLERANCE_DEG = 0.00005
