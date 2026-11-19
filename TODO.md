# TODO

<!-- 백로그 전체가 아니라 "실행 가능한 작은 항목 + 완료 증거"의 목록이다. 검증까지 끝난 항목만 체크한다. -->

## 지금
- [ ] T-004: 실거래 데이터 수집·정제·집계
  - 완료기준: 한 시·군·구 1개월치를 수집해 `trades`·`price_stats`에 저장하고, 정제·집계 함수 단위 테스트가 통과한다
  - 검증: `./scripts/verify.sh` + 수집 결과 행 수 확인
  - 범위: `backend/app/{models,repositories,workers,domain}/`, `backend/migrations/`
  - 선행: 사용자의 공공데이터포털 인증키
  - 진행: [x] DB 모델·마이그레이션 [x] 집계 규칙·재계산 [x] 실제 응답 확인·매핑(아파트·오피스텔·단독) [x] 법정동 동기화 [x] 수집·한 달 교체 [x] 유성구 3개월 수집 [x] 전국 6개월 수집(246,718건) [ ] 연립·다세대 [ ] 매일 재수집 정기 작업 [ ] 집계 기준값 확정

## 다음
- [ ] T-006: 동네·단지 상세 API와 패널, 주소 검색
- [ ] T-007: OKF 지식 번들 작성·색인 + loan_calc(Attested Computation) + LangGraph 챗봇
- [ ] T-008: 소셜 로그인(Google·카카오), 처리방침·약관 페이지
- [ ] T-009: AWS 배포(Terraform, multi-arch 이미지, Budgets 알림)

## 막힘

## 완료 (최근 5개만 남기고 나머지는 git·이슈 트래커로)
- [x] T-005: 지도 색칠 — 검증: verify.sh pass, headless Chrome 화면 점검 (2026-11-19)
- [x] T-004: 실거래 수집·집계 — 전국 6개월 285k건, PR #2 (2026-11-18)
- [x] T-003: 프로젝트 골격 — 검증: `./scripts/verify.sh` pass, compose `/health` ok (2026-11-18)
- [x] T-002: 아키텍처 설계 — 검증: ADR 0001~0006 accepted (사용자, 2026-11-18), 커밋 없음
- [x] T-001: 제품 요구사항 확정 — 검증: spec.md Approved (사용자, 2026-11-18), 커밋 없음
