---
# ── OKF 규격 필드 ──
type: Statute                      # 필수. 법령 조문
title: <법령명 제N조(조문 제목)>
description: <한 문장 요약>
tags: [lease]
sources:
  - id: law                        # 본문 각주 [^law]와 연결되는 키
    resource: <국가법령정보센터 조문 URL>
    title: <법령명>
    author: org:법제처
    last_modified: <YYYY-MM-DDT00:00:00+09:00>
generated: { by: human:<작성자>, at: <YYYY-MM-DDTHH:MM:SS+09:00> }
verified: { by: human:<확인자>, at: <YYYY-MM-DDTHH:MM:SS+09:00> }   # 원문과 대조한 뒤에만 적는다
status: draft                      # draft → 확인 후 stable
stale_after: <YYYY-MM-DDT00:00:00+09:00>   # 이 시각이 지나면 다시 확인한다
# ── 하우스머치 확장 필드 ──
effective_from: <시행일 YYYY-MM-DD>
effective_to: null                 # 개정·폐지되면 날짜를 적는다
---
# 요지
<사용자에게 설명할 핵심 내용>[^law]

# 원문
<조문 원문>

# 챗봇 답변에서의 쓰임
<어떤 질문에 이 조문을 근거로 쓰는지>

[^law]: <법령명>
