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
