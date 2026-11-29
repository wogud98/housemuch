---
okf_version: "0.2"
---
# 하우스머치 지식 번들

# 임대차 (lease/)
주택임대차보호법(시행 2026.1.2.)·시행령(시행 2026.7.1.) 조문. 모두 stable(사용자 위임 확인, 2026-11-24) — 챗봇 근거로 씀
- `lease/lease-03-opposability.md`: 제3조 대항력(인도 + 전입신고 다음 날부터)
- `lease/lease-03-2-priority.md`: 제3조의2 확정일자·우선변제
- `lease/lease-04-term.md`: 제4조 최소 2년
- `lease/lease-06-implied-renewal.md`: 제6조 묵시적 갱신
- `lease/lease-06-3-renewal-right.md`: 제6조의3 계약갱신요구권(1회, 2년, 거절 사유 9가지)
- `lease/lease-07-rent-increase.md`: 제7조 증액 5% 상한·1년 제한
- `lease/lease-07-2-conversion-rate.md`: 제7조의2·시행령 제9조 월세 전환율(연 10%와 기준금리+2% 중 낮은 것)

# 대출 규정 (loan/)
- `loan/loan-regulated-areas.md`·`loan-ltv.md`·`loan-cap.md`·`loan-dsr-stress.md`: 규제지역·LTV·총액 한도·스트레스 DSR 설명(금융위·정책브리핑 원문 발췌, stable — 사용자 위임 확인 2026-11-24)
- `loan/loan-bogeumjari.md`: 보금자리론 대상(6억원 이하·연소득 7천만원 이하·무주택 또는 1주택)·DTI 60%와 DSR 참고지표·한도(한국주택금융공사 업무처리기준·상품소개 원문 발췌, stable — 사용자 위임 확인 2026-11-28)
- `loan/rules.json`: 주택 구입 목적 주담대 규제 수치(규제지역, LTV, 대출 총액 한도, DSR, 스트레스 금리·적용비율). 항목마다 시행 기간과 공식 출처. 기준 2026-11-23

# 계산 (computations/)
- `computations/loan-limit.md`: 대출 한도 계산 계약(Attested Computation) — 입력값, 계산 코드, 확인 방법
