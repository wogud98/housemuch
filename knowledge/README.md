# knowledge/ — 챗봇 지식 번들 (OKF v0.2)

챗봇이 답변 근거로 쓰는 법령·대출 규정을 [Open Knowledge Format](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md) v0.2로 정리한다. 결정 근거는 `docs/adr/0004-chatbot-okf-rag-tools.md`에 있다.

## 규칙
- 파일 1개 = concept 1개. 맨 위에 YAML frontmatter를 두고, 그 아래에 Markdown 본문을 쓴다.
- 원문은 공식 출처(국가법령정보센터, 금융위원회 등)에서만 가져온다. 주장마다 `[^출처id]` 각주를 단다.
- 사람이 원문과 대조해 확인하면 `verified`에 `human:<id>`를 적는다. 챗봇은 확인된 `stable` concept만 근거로 쓴다.
- 바꿀 때는 `generated.at`을 갱신하고 `log.md`에 한 줄 남긴다.
- `_templates/`는 색인 대상에서 제외한다.

## 폴더
- `lease/`: 임대차 (주택임대차보호법 등)
- `loan/`: 대출 규정 (LTV·DSR 등)
- `computations/`: 대출 한도 계산의 계약 (`type: Attested Computation`, 계산은 `backend/app/domain/loan_calc`)

## 대출 규칙(loan/rules.json) 근거
값마다 공식 원문 문장을 `loan/rules.evidence.json`에 붙인다(2026-11-28 도입: 은행 DSR 40%가 그 값이 없는 문서를 출처로 달고 있던 문제 재발 방지).
- 근거: JSON 포인터 → `{source, quote}`(원문 그대로). 원문 숫자로 계산한 값은 `derived`에 식, 규정이 아닌 우리 결정은 `{decision}`.
- `backend/tests/unit/test_rule_evidence.py`: 값마다 근거가 있는지, 인용에 그 숫자가 쓰여 있는지, `rules.json`의 출처 표시(source·*_source·*_faq)와 근거 출처가 같은지 검사한다(CI).
- `scripts/check_rule_sources.py`: 원문을 내려받아 인용이 실제로 있는지 대조한다(네트워크가 필요해 CI 밖). **`rules.json`이나 근거를 바꾸면 반드시 돌려 통과시킨다.**
  `cd backend && uv run --with pypdf python ../scripts/check_rule_sources.py`
- 기계로 못 읽는 원문(이미지 등)은 `documents`에 `{"manual": "누가 언제 어떻게 확인"}`으로 남긴다.
- 숫자는 같아도 다른 항목을 말하는 문장은 기계가 못 잡는다. 근거를 새로 붙이면 의미 대조 검토를 한 번 더 받는다.
