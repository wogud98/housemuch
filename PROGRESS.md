# Progress

<!-- 짧게 유지한다. 지난 이력은 git log에 있다. 사실(검증된 것)과 계획을 섞지 않는다. -->

## 현재 상태
- 마지막 갱신: 2026-11-18, Claude Code
- 브랜치: `feat/t004-trades` ([PR #2](https://github.com/wogud98/housemuch/pull/2), base `feat/scaffold` [PR #1](https://github.com/wogud98/housemuch/pull/1) → main)
- 목표: T-004 실거래 데이터 수집·정제·집계
- 상태: ready-for-review — 전국 6개월 수집 완료. CI는 테스트 변조 검사의 사람 승인 대기

## 검증된 사실
- 동작함:
  - 법정동코드 API → regions 20,560행 — 근거: `python -m app.workers.cli sync-regions`
  - 유성구 2026-08~10 실수집: 아파트 292/292/450, 오피스텔 31/34/43, 단독·다가구 9/4/3건, 모두 저장, 코드 못 찾음 0 — 근거: cli ingest 출력
  - 10월 기준 시세 52행 계산 — 근거: `cli recompute --ym 202610`, 동별 값 확인(도룡동 평당 4,672만, 원내동 826만)
  - 같은 달을 다시 받으면 통째로 교체됨(해제 반영) — 근거: 통합 테스트
  - httpx 로그로 인증키가 새지 않음 — 근거: 테스트(수정을 빼면 실패하는 것까지 확인)
  - `./scripts/verify.sh` 통과: backend 80개, frontend 3개
- 알려진 위험:
  - 연립·다세대 API(`RTMSDataSvcRHTrade`)는 승인됐다고 했지만 아직 403. 승인된 End Point 확인 필요
  - 전국 6개월 수집: 거래 246,718건, 실패 0, 코드 못 찾음 2건(원천 데이터 시군구 기재 오류로 보임)
  - GitHub 브랜치 보호는 비공개 무료 저장소에서 불가(403)
  - 집계 기준값(MIN_TRADES=5, CV=0.35)은 임시값. 시·군·구 이상은 CV가 모두 0.35를 넘음(ADR-0002)
  - 해제일(`cdealDay`) 형식 "26.11.04"는 확인됨. 등기일(`rgstDate`)은 저장하지 않음
  - frontend 개발 의존성 npm audit high 16건(런타임 0건)
  - 실행 중인 api·worker 컨테이너는 이전 이미지
  - `backend/.env`에 SENTRY_DSN이 있음. 테스트에서는 비워서 실행하도록 막음
- 제약: 통합 테스트와 verify.sh는 DB 컨테이너가 떠 있어야 한다

## 이번 세션 변경 (feat/t004-trades)
- `e1718f7` 테이블·집계·재계산, `64bc19b` 실제 응답 샘플, (이번 커밋) 법정동 동기화·수집 클라이언트·한 달 교체·단독 거래가 중위값·로그 보안

## 검증 결과
| 명령 또는 수동 확인 | 결과 | 근거 / 실패 요약 |
|---|---|---|
| `./scripts/verify.sh` | pass | 2026-11-18, backend 80, frontend 3 + build |
| alembic 2개 리비전 up/down/up + check | pass | 2026-11-18 |
| 실제 API 수집(유성구 3개월) | pass | 2026-11-18, 연립·다세대만 403 |
| CI(GitHub Actions) | 미실행 | 원격 저장소 없음 |

## 다음 한 단계
1. 사용자 승인 후 `[test-change-approved]` 커밋으로 CI 통과 → PR #1, #2 병합
2. 매일 최근 3개월 재수집 arq 정기 작업, 연립·다세대(End Point 확인 후)
3. T-005 지도 색칠

## 막힌 점 / 결정 필요
- 사용자: 연립·다세대 API 승인 상태 재확인
- 사용자: PR CI의 테스트·CI 설정 변경 승인(`[test-change-approved]`)
- 사용자: 연립·다세대 API End Point
