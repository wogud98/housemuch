---
type: Attested Computation
title: "대출 한도로 살 수 있는 최대 집값(loan_calc)"
description: "LTV·대출 총액 한도·DSR 중 가장 작은 대출액 + 모은 돈. 숫자는 이 계산만 만들고 LLM은 입력값만 채운다."
tags: [loan, computation]
runtime: python
computation: backend/app/domain/loan_calc.py#calculate
entrypoint: backend/app/services/chat_tools.py#loan_calc
rules: knowledge/loan/rules.json
parameters:
  region_name: { type: string, description: "살 집이 있는 지역 이름 → 지도 검색으로 법정동 코드" }
  savings: { type: integer, unit: 원, min: 0 }
  annual_income: { type: integer, unit: 원, min: 0 }
  other_monthly_payment: { type: integer, unit: 원, min: 0, default: 0 }
  first_home: { type: boolean, default: false }
  rate: { type: number, unit: "연 비율", optional: true, default: "한국은행 예금은행 주담대 평균 금리(ECOS)" }
  product: { type: enum, values: [variable, mixed_5y, periodic_5y], optional: true, default: variable }
  years: { type: enum, values: [30, 40], optional: true, default: 30 }
attester: backend/app/services/chat_tools.py#attest_receipt
generated: { by: agent:claude-code, at: 2026-11-23T18:00:00+09:00 }
status: draft
---
# 계약
- LLM은 위 `parameters`의 값만 채운다. 계산식·규정 숫자는 바꿀 수 없다(코드와 규칙 파일에만 있다).
- 실행할 때마다 영수증(도구·입력·결과·규칙 버전의 SHA-256 지문)을 남긴다.
- **확인(attester)**: 답하기 전에 (1) 영수증 결과가 지문과 맞는지, (2) 같은 입력으로 다시 계산해도 같은지 본다. 하나라도 다르면 그 계산은 답변에 쓰지 않는다.
- **답변 숫자 검사**: 최종 답변의 금액(원·만·억)은 영수증 결과나 사용자가 말한 금액이어야 한다(`backend/app/domain/attest.py`). 아니면 답변을 다시 만들거나 숫자를 빼고 안내한다.

# 결과로 돌려주는 값
최대 집값·최대 대출 금액·걸린 한도(ltv·cap·dsr·none)·지역 구분(규제지역·수도권·지방)·LTV·총액 한도·DSR 한도·스트레스 금리·DSR 계산 금리·월 상환액·금리·유형·만기·규정 기준일.

# 범위
무주택·생애최초, 주택 구입 목적 주담대. 다주택·전세대출·정책대출은 계산하지 않는다(질문받으면 범위 밖이라고 안내).
