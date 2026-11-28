# Directory Update Log

## 2026-11-18
- 번들 뼈대와 템플릿을 만들었다.
- 2026-11-23: lease/ 7개 초안 추가(agent:claude-code). 원문은 국가법령정보센터 본문(lsInfoR.do)에서 그대로 옮김. 요지는 원문 범위 안에서만 씀. 사람 확인(verified) 전이라 status: draft
- 2026-11-24: lease/ 7개 stable. Sonnet 원문 대조 2회 반영 뒤, 사용자 위임으로 claude-opus가 문장 단위 재확인(verified에 delegated_by: human:owner). ADR-0004 보완
- 2026-11-24: loan/ 규정 문서 4개 stable(Sonnet 검토 → 지적 반영 → 사용자 위임 Opus 재확인). 확인되지 않은 '토지거래허가구역 ~2026-12-31'을 rules.json에서 지움, 지방 스트레스 금리는 2025 하반기 값 임시 사용으로 표시

## 2026-11-28
- loan/loan-bogeumjari.md 추가(stable, 사용자 위임 확인). 사용자 질문 "소득이 적으면 DSR 대신 DTI를 보는 보금자리론, 6억 이하"에 챗봇이 근거 문서가 없어 답하지 못하던 것을 채움. 원문은 한국주택금융공사 업무처리기준(일부개정 2026.10.1) PDF와 상품소개 페이지를 2026-11-28에 다시 받아 문장 단위 대조. 금리는 매달 바뀌어 넣지 않음
