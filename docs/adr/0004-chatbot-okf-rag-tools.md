# ADR-0004: 챗봇 구조 — OKF 지식 번들 + RAG + 계산 도구

- 상태: accepted
- 날짜: 2026-11-18
- 결정한 사람: 사용자 + Claude
- 관련: spec.md F4·US-3·US-4, ADR-0005

## 배경
- 챗봇은 대출(LTV·DSR) 계산 질문과 임대차 같은 법령 질문을 받는다.
- 대출 규제는 자주 바뀐다. 답변에는 근거 문서와 기준일이 있어야 하고, 금액은 LLM이 지어내면 안 된다.
- OKF(Open Knowledge Format)는 Google이 2026년 6월 공개한 규격이다. 지식을 Markdown 파일과 메타데이터(필수 필드는 `type`)로 정리하고, 0.2 버전에서 신뢰도·최신성 필드가 추가됐다. 번들이 크면 여전히 검색 시스템으로 색인하라고 안내한다.

## 결정
- 지식 원본: `knowledge/` 폴더에 OKF v0.2 번들을 둔다(규격: GoogleCloudPlatform/knowledge-catalog `okf/SPEC.md`, 2026-11-18 확인).
  - 파일 1개 = concept 1개. 예: 주택임대차보호법 제6조(계약의 갱신), 규제지역 LTV 기준.
  - 쓰는 frontmatter (규격 필드):
    - `type`(필수), `title`, `description`, `tags`
    - `sources`: 출처 목록. 항목마다 `id`, `resource`(URL), `title`, `author`, `last_modified`를 둔다. 본문의 각 주장에는 `[^id]` 각주를 달아 출처와 연결한다.
    - `generated`: `{by, at}` — 누가(사람·에이전트) 언제 썼는지
    - `verified`: `[{by, at}]` — 누가 원문과 대조해 확인했는지. `human:` 확인이 있어야 "human-reviewed" 등급이 된다.
    - `status`(draft | stable | deprecated), `stale_after`(이 시각이 지나면 오래된 정보)
  - 하우스머치 확장 필드(규격은 모르는 키를 허용한다): `effective_from`·`effective_to`(법령·규정 시행 기간).
  - 챗봇은 `status: stable`이고 human-reviewed인 concept만 답변 근거로 쓴다. `stale_after`가 지났으면 답변에 "확인이 필요한 정보"라고 표시한다.
  - `index.md`(목차)와 `log.md`(변경 이력)를 번들에 둔다.
  - 원문은 국가법령정보센터, 금융위원회 보도자료 같은 공식 출처에서만 가져온다.
  - 변경은 git 커밋으로 남기고, PR에서 리뷰한다.
- 색인: 수집 배치가 번들을 조각으로 나누고 임베딩을 만들어 pgvector에 넣는다. 메타데이터도 함께 저장해서 검색할 때 기준일로 거를 수 있게 한다.
- 계산: 대출 한도 계산은 `backend/app/domain/loan_calc`(순수 Python)가 한다.
  - OKF의 **Attested Computation** concept(`type: Attested Computation`, `runtime: python`)로 계산의 계약을 적는다.
    - `parameters`: LLM이 채울 수 있는 값의 이름과 타입만 정한다(소득, 주택 가격, 지역 등).
    - `computation`: 계산 코드 경로. LLM은 값만 넣을 수 있고 계산식은 만들거나 바꿀 수 없다.
    - `attester`: 실제로 실행된 것이 승인된 계산인지 확인하는 결정적 검사(LLM 아님).
  - 규정 수치(LTV·DSR 비율 등)는 시행 기간이 붙은 규칙 파일에서 읽는다. 코드에 숫자를 직접 쓰지 않는다.
  - 경계값을 포함해 단위 테스트로 검증한다. 검증에 실패한 계산 결과는 화면에 보여 주지 않는다.
- 대화 흐름:
  1. LLM이 질문을 분류한다: 계산 / 법령·규정 / 범위 밖.
  2. 필요한 정보가 빠졌으면 되묻는다.
  3. 계산이 필요하면 함수 호출로 `loan_calc`를 부른다.
  4. 근거 문서를 검색한다.
  5. 근거를 인용하고, 기준일과 면책 안내를 붙여 답한다.
- 검색된 문서와 사용자 입력은 "데이터"로만 다룬다. 시스템 지시와 섞지 않는다(프롬프트 인젝션 방어).

## 검토한 대안
- RAG만 쓰기 — 계산까지 LLM에 맡기면 숫자가 틀릴 수 있다.
- 미세 조정(fine-tuning) — 규정이 바뀔 때마다 다시 학습해야 하고 비용도 든다.
- 문서를 그냥 잘라서 색인 — 출처와 기준일 관리가 어렵다. OKF처럼 정리된 번들이 품질과 설명력이 낫다.

## 결과
- 좋은 점: 숫자는 테스트된 코드가, 문장은 LLM이 만든다. 지식이 git으로 버전 관리된다. 포트폴리오에서 설계 의도를 설명하기 좋다.
- 비용·위험:
  - 지식 번들을 처음 만들고 계속 최신으로 유지하는 데 손이 간다.
  - OKF는 초기 버전(0.x)이라 규격이 바뀔 수 있다. 번들 읽기 코드를 한곳에 모아 둔다.
  - Attested Computation은 원래 SQL 실행 같은 외부 계산을 검증하려고 만든 개념이다. Python 함수 호출에 맞게 영수증(receipt) 형식을 정해야 한다(T-00x 챗봇 작업에서).

## 검증과 후속
- [ ] 질문·기대답변 평가 세트(예: 30문항)를 만들어 근거 인용률과 계산 정확도를 측정한다
- [ ] `stale_after`가 지났거나 `verified`가 없는 stable concept를 경고하는 검사를 CI에 넣는다

## 보완 (2026-11-24): 사람 확인의 위임
- 사용자(저장소 주인)가 원문 대조를 에이전트에게 맡길 수 있다. 이때 `verified`에 `{ by: agent:<이름>, at, delegated_by: human:<맡긴 사람> }`을 남기고, 근거 사용 조건(human-reviewed)으로 인정한다.
- 누가 맡기고 누가 확인했는지가 기록에 그대로 남으므로, 사람이 직접 확인한 `by: human:`과 구분된다. 모델 검토만 있고 위임 기록이 없으면 여전히 근거로 쓰지 않는다.
- 첫 적용: `knowledge/lease/` 7개(Sonnet 원문 대조 2회 → 사용자 위임으로 Opus 재확인).
