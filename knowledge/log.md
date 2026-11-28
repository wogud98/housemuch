# Directory Update Log

## 2026-11-18
- 번들 뼈대와 템플릿을 만들었다.
- 2026-11-23: lease/ 7개 초안 추가(agent:claude-code). 원문은 국가법령정보센터 본문(lsInfoR.do)에서 그대로 옮김. 요지는 원문 범위 안에서만 씀. 사람 확인(verified) 전이라 status: draft
- 2026-11-24: lease/ 7개 stable. Sonnet 원문 대조 2회 반영 뒤, 사용자 위임으로 claude-opus가 문장 단위 재확인(verified에 delegated_by: human:owner). ADR-0004 보완
- 2026-11-24: loan/ 규정 문서 4개 stable(Sonnet 검토 → 지적 반영 → 사용자 위임 Opus 재확인). 확인되지 않은 '토지거래허가구역 ~2026-12-31'을 rules.json에서 지움, 지방 스트레스 금리는 2025 하반기 값 임시 사용으로 표시

## 2026-11-29
- loan/rules.evidence.json 추가: rules.json 값 291개·규제지역 16곳마다 공식 원문 문장(인용 111개)을 붙이고 테스트(tests/unit/test_rule_evidence.py)·원문 대조 스크립트(scripts/check_rule_sources.py)로 검사. 계기: 은행 DSR 40%의 출처 표시가 그 값이 없는 문서(2025.5.20 스트레스 DSR 보도자료)를 가리킴 → 10.15 대책 FAQ로 바로잡음(값은 그대로). Sonnet 4개가 영역별로 근거를 붙여 기계 대조 통과, Sonnet 의미 대조 검토 지적(지방 스트레스 0.75%의 근거, 규제지역 지정일·토지거래허가 문장, 공제방수 표) 반영. 규제지역 코드 16개는 행정구역 표와 대조
