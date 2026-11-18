"""domain 계층: 순수 계산 로직만 둔다. (예정: loan_calc, price_stats, pii_scrub)

규칙: DB·LLM·네트워크·다른 계층을 import하지 않는다. 입력을 받아 결과를 돌려주는 함수만 둔다.
그래서 DB나 Gemini 없이 단위 테스트로 정확성을 검증할 수 있다. (import-linter가 CI에서 검사)
"""
