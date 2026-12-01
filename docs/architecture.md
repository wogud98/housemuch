# 하우스머치 아키텍처 개요

결정 근거는 `docs/adr/0001`~`0007`에 있다. 이 문서는 전체 그림과 데이터 모델만 다룬다.

## 구성도
```
브라우저 (Next.js 정적 페이지 + MapLibre)
   │  https://<CloudFront 주소>  (화면과 API가 같은 주소: 세션 쿠키가 같은 사이트 쿠키)
   ▼
CloudFront ─┬─ /*     → S3 (정적 파일·경계 타일 PMTiles)
            └─ /api/* → 서버 1대 (Docker Compose, 비밀 헤더가 있어야 통과)
                                   ├─ proxy  : Caddy (HTTPS)
                                   ├─ api    : FastAPI ── LangGraph/LangChain ── Gemini API (개발: 무료 / 배포: 유료)
                                   ├─ worker : arq (수집·집계·색인 정기 작업) ── data.go.kr API
                                   ├─ redis  : arq 큐 · 질문 수 제한 · 캐시 · 대화 상태(TTL 1시간)
                                   └─ db     : PostgreSQL + PostGIS + pgvector (세션 포함)
                                         └─ 매일 백업 → S3
비밀값: SSM Parameter Store(배포 작업이 읽어 서버 .env로) · 인프라: Terraform · CI/CD: GitHub Actions(OIDC) · 오류: Sentry
운영 절차·보안 설정: docs/runbook.md
```

지도 레이어(아래부터): 배경 지도 OpenFreeMap liberty(건물·도로·지명, 14단계부터 3D 건물) → 시세 색(행정구역 PMTiles, 브이월드 경계; 인디고 7단계, 기본은 보이는 지역 기준 분위수 — ADR-0003 보완)
→ 지하철 노선(subway PMTiles, OpenStreetMap 노선 정보로 호선별 공식 색) → 역·단지 마커·이름.
단지 단계(14~)에서는 지금 화면 안 단지 중 알약 값(평당가)이 가장 큰 하나를 황금 알약으로 그린다(테두리를 따라 빛이 흐름, 움직임 줄이기면 멈춤).
WebGL 알약은 테두리를 움직일 수 없어 그 자리에 HTML 마커(`components/PriciestPill`)를 같은 글·같은 크기(기울인 화면의 원근 배율까지)로 얹고,
아래 지도 알약은 투명하게 하되 자리는 남겨 먼저 놓는다(다른 알약이 밑으로 겹치지 않음). 고르는 규칙·배율은 `lib/complexMarkers`(값이 같으면 거래 많은 단지 → id 작은 단지),
다시 고르는 때는 지도가 멈췄을 때와 단지 데이터가 바뀌었을 때(유형 바꿈 포함). HTML 마커 중 가장 아래(보물상자가 위).
지도 타일(PMTiles) 네 개(행정구역 경계 regions·지역 이름 region-labels·지하철 subway·정비구역 redevelopment)는 `scripts/build-tiles.sh`로 만든다(생성물, git 미추적). 3D는 하이브리드(설정 없음): 13단계 이하 내려다봄 0°, 13~14 점점 기울어짐, 14 이상 비스듬히(50°~60°). 매 카메라 갱신마다 계산(`pitchForZoom`).
3D 단계 미니맵(`components/MiniMap.tsx`, 순수 계산 `lib/miniMap.ts`): 확대 14 이상이고 오른쪽 패널이 닫혀 있으면(열리면 숨김, 사용자 피드백 2026-12-01: 함께 있으면 지도를 너무 가림) 지도 오른쪽 아래에 176px 두 번째 MapLibre 지도(조작 끔, 배경 지도 없이 같은 regions·region-labels PMTiles)를 띄운다(2026-11-28 사용자 요청으로 고른 동 기준 → 보는 지점 기준). 미니맵이 그린 동 경계 타일에서 큰 지도 가운데(보는 지점) 아래 동을 찾아(미니맵을 그릴 때 0.25초에 한 번·큰 지도가 멈출 때) 그 동 경계(`/regions/{code}/outline?lod=z9`, 한 번 받으면 기억)로 동 전체를 맞추고 라임으로 칠하고 그 동 이름은 제자리에서 굵고 진하게만 바꾸며(자리를 옮기면 경계선과 겹쳤다), 위 띠에 "○○구 ○○동"(경계 타일 이름의 뒤 두 낱말, `placeLabel`)을 쓴다(머리말 "지금 보는 곳"은 화면 읽기 프로그램에만). 둘레 동 경계와 이름·큰 지도가 보는 범위(화면 네 귀퉁이를 땅에 내린 다각형, SVG)·보는 지점도 그린다. 미니맵 확대는 큰 지도 - 3 이하(보는 범위가 틀을 다 덮지 않게). 동 밖(강·바다)이면 "강·바다 위". 동 경계를 넘으면 미니맵 카메라는 목표로 미끄러지고(`glide`, 시간 상수 160ms) 라임 강조는 두 벌을 번갈아 써 앞 동이 사라지며 새 동이 나타난다(0.35초, 움직임 줄이기면 바로). 큰 지도 배경 지도(OpenFreeMap `openmaptiles`)의 물 면을 얹어 법정동 경계가 덮은 강도 보이고, 보는 지점이 물 위면 "강 위 · ○○동". 큰 지도에서 고른 지역 테두리(선택 테두리 effect가 받은 데이터)를 큰 지도와 같은 색(파랑·주황, 색 구분 돕기면 검정)으로 그리고, 보는 범위는 먹색 점선. 누르면 큰 지도가 그곳으로 간다. 숨기면 인스턴스를 없앤다(WebGL 맥락 해제). 휴대폰 폭은 그리지 않는다.

## 저장소 구조
```
frontend/   Next.js 앱 (지도, 상세 패널, 챗봇 UI, 처리방침·약관 페이지)
backend/    FastAPI 앱 (ADR-0007)
  app/api/v1/     라우터 (HTTP 요청·응답만)
  app/schemas/    Pydantic 입력·출력 모델
  app/services/   흐름 조합
  app/domain/     순수 로직 (price_stats, loan_calc, pii_scrub) ← 다른 계층 import 금지
  app/repositories/ DB 접근
  app/models/     SQLAlchemy 테이블
  app/ai/         LangGraph 챗봇 흐름, 검색, LangChain 설정 (제공자 패키지는 여기서만 import)
  app/workers/    arq 작업: data.go.kr 수집, 집계, OKF 번들 색인
  app/core/  app/db/
  migrations/     Alembic
  tests/unit/  tests/integration/
knowledge/  OKF 지식 번들 (법령·대출 규정 Markdown)
infra/      Terraform, docker-compose, Caddyfile
```

## 주요 API
| 메서드·경로 | 설명 | 로그인 |
|---|---|---|
| `GET /stats?level=&type=&base_ym=&metric=` | 지역 코드별 대표값·건수·편차 + 색 단계 경계값 (지도 색칠용). `metric`=median_price_krw(거래가)·median_per_m2(㎡당), 비우면 유형별 기본(화면은 거래가가 기본) — 구현됨 | 불필요 |
| `GET /stats/affordable` | 살 수 있는 곳 히트맵: 지역마다 최근 12개월 거래 중 구분별(규제지역·수도권·지방) 최대 집값 이하 비율(`share`, 거래 5건 미만은 null). `min_area_m2`로 작은 평형 거르기. `capped_area_m2`·`capped_max_*`(넷 함께): 면적 상한이 있는 대출(디딤돌 85㎡)은 그 크기 이하 거래만 그 최대 집값까지 더 셈(겹치지 않게). 소득·자산은 받지 않음(최대 집값만). 동별 정렬된 거래 가격을 유형·기준 월·면적마다 Redis에 6시간 두고 예산별로 이분 탐색(예산이 사람마다 달라도 DB를 다시 훑지 않음) — 구현됨 | — |
| `GET /regions/{code}/outline?lod=` | 선택 테두리용 바깥 경계(축소용 z0·z9는 섬·잔 굴곡 정리, 10단계부터 orig는 원본 경계 그대로. 미리 계산해 저장). 단 z0의 닫기가 섬 사이 바다까지 감싸 실제 면적의 1.25배를 넘는 섬 지역(신안·완도·진도·통영 등)은 z0 대신 z9 벌. lod를 주면 그 한 벌만(화면은 지금 단계 것만 받음). 캐시 하루 — 구현됨 | 불필요 |
| `POST /loan/estimate` | 대출 한도로 살 수 있는 최대 집값(LTV(서민·실수요자 단계 포함)·대출 총액 한도·DSR 중 가장 작은 값). 규정 숫자는 `knowledge/loan/rules.json`(기간·출처 포함), 계산은 `domain/loan_calc.py`. 입력한 소득·자산은 저장하지 않고 `Cache-Control: no-store`. 규정 기간이 끝났으면 503 — 구현됨 | 불필요 |
| `POST /loan/options` | 은행 주담대 + 상황(집 보유·세대주·생애최초·신혼·출산·자녀·우대 대상 등)에 맞는 정책대출(디딤돌 계열·보금자리론)을 함께. 상품마다 ok/check(확인할 조건)/no(이유), 최대 집값, 근거, 살 집의 면적 상한(`max_area_m2`). 예산 패널과 지도 색칠이 이 결과의 가장 유리한 대출(`best`, ok만)을 쓴다. 규정은 `rules.json` `policy_loans`, 계산은 `domain/policy_loans.py`(specs/003). 상황은 저장하지 않고 `no-store` — 구현됨 | 불필요 |
| `GET /loan/regulated-areas` | 대출 규제지역 목록(지정 종류·지정일·출처)과 합친 바깥 경계(GeoJSON 선, 약 31KB). 계산기와 같은 규칙 파일, 하루 단위로 서버 메모리에 저장. 캐시 1시간 — 구현됨 | 불필요 |
| `POST /chat` | 부동산 상담(지식 근거 + 계산 도구, LangGraph). 로그인·첫 동의를 마친 사용자만(아니면 401·403), 계정·같은 기기(쿠키)·같은 IP마다 한국 시간 3시간 구간(00·03·06…시)별 10·10·20회, 서비스 전체 하루 260회를 함께 셈(여러 계정 악용·비용 폭주 방지, 응답의 `remaining`·`daily_limit`·`reset_at`, 초과 시 429에 다시 채워지는 시각). 여러 지역(최대 3곳)은 지역마다 계산(`calcs`). 시·도나 구가 있는 시처럼 넓은 지역은 안의 동으로 규제지역 여부를 보고(`services/chat_tools.calc_targets`), 섞여 있으면(경기도·용인시 등) 규제지역과 그 밖 두 기준으로 나눠 계산하고 안내 문구를 붙이며(사용자 결정 2026-11-28), 구가 모두 규제지역인 시(성남시)는 규제지역으로 계산. 90초가 지나면 멈추고 질문 수를 되돌림. 질문 이해는 가벼운 모델(flash-lite)·생각 단계 낮춤(low), 답변 900토큰 상한. 인사·감사 한 낱말과 생애최초 질문 뒤의 정확한 '네/아니요'만 규칙(domain/chat_rules.py), 나머지 값 읽기는 LLM + 코드 검사(지역 이름 원문 대조, 금액 하한). 받은 값은 대화 동안 기억(`slots`), 응답의 `understood`(이렇게 이해했어요)·`missing`(되물을 때 빠진 값). 요청에 `values`(화면 입력 칸·고치기)가 있으면 질문 이해 LLM 없이 그 값으로 계산. 요청의 `profile`(상담 전 입력창)이 질문에서 읽은 값보다 우선하고, 있으면 지역마다 정책대출 비교(`loan_options`, `/loan/options`와 같은 형식)와 영수증의 가장 유리한 정책대출 요약(`policy_*`, 자리 표시 `{{정책집값1}}`)을 함께 냄. 내 정보는 대화 상태에 남기지 않고 답변 LLM에도 넘기지 않음(요약만). 집을 유지한 채 사는 경우는 계산하지 않고 이유만. 답변 금액은 LLM이 자리 표시(`{{집값1}}`)로 쓰고 코드가 채움(domain/money_render.py), 질문 글의 금액은 허용 안 함. 품질 평가: `uv run python -m evals.run`(실제 LLM). 대화 상태 Redis 1시간 — 구현됨 | 선택(질문 수 기준) |
| `POST /chat/stream` | `/chat`과 같고 진행 단계(질문 이해·계산·근거 찾기·답변 쓰기)를 Server-Sent Events로 먼저 보냄. 화면이 쓰는 주소 — 구현됨 | 필요 |
| `GET /auth/{google\|kakao}/login[?popup=true]`, `GET /auth/{provider}/callback` | 소셜 로그인(인가 코드 + PKCE, state 1회용). 성공 시 HttpOnly 세션 쿠키. 결과는 프런트엔드 `/auth/done?login=…[&popup=1]`로: 팝업이면 원래 창에 알리고 닫힘(새로고침 없는 로그인), 아니면 지도 화면으로 — 구현됨 | — |
| `GET /auth/me`, `POST /auth/consent`, `POST /auth/logout`, `DELETE /auth/account` | 로그인 상태·첫 동의(만 14세·처리방침)·로그아웃·탈퇴. 상태 변경은 X-Requested-With 헤더 필요 — 구현됨 | 쿠키 |
| `POST /chat/rating` | 상담 답 👍/👎 `{conversation_id, turn, rating: 1|-1, reason?}`. 질문·답은 서버의 대화 상태(개인정보 지운 글)에서 꺼내 저장, 다시 누르면 바뀜. 로그인·첫 동의·CSRF 필요 — 구현됨 | 쿠키 |
| `GET /me/wardrobe`, `POST /me/wardrobe/chests`, `POST /me/wardrobe/welcome`, `PUT /me/wardrobe/equipped` | 재리 옷장(specs/002): 가진 모자·쓴 모자·오늘 남은 상자·지금 확률·첫 로그인 보상. 상자는 하루(한국 날짜) 3번·10분에 한 번, 무엇이 나올지 서버가 정함(첫 상자 당첨, 이후 꽝 20%, 중복 없음, 다 모은 등급 몫 재분배, `domain/wardrobe`). 첫 로그인 보상은 수박(계정마다 한 번). 로그인·첫 동의·CSRF 필요 — 구현됨 | 쿠키 |
| `GET /me/consult-profile`, `PUT /me/consult-profile`, `DELETE /me/consult-profile` | 상담 전 설문 "내 정보"(specs/003 6-1). 저장에 동의한 항목만(아니면 아무것도 남기지 않음), 자산·소득은 `PROFILE_ENC_KEY`로 암호화(키가 없으면 저장 거절, 409), 민감정보(장애·다문화)는 받지도 저장하지도 않음(2026-11-28, 계산에만 상담·비교 요청에 함께), 90일마다 재확인(`needs_recheck`), 30일 미접속 시 삭제(`services/retention`, 접속 = `/auth/me`). 로그인·첫 동의 필요 — 구현됨 | 쿠키 |
| `GET /me/favorites`, `POST /me/favorites`, `DELETE /me/favorites/{id}` | 즐겨찾기(단지 `complex_id` 또는 지역 `region_code`, 1인 100개). 넣기·빼기는 새 목록 전체를 돌려줌. 항목마다 `new_trades`(최근 하루 안에 올라온 거래 수, NEW)·`new_high`(최근 5주 안 거래끼리 비교: 같은 단지·같은 전용면적에서 5주 안 앞 거래보다 비싼 거래가 있음, `domain/favorite_news`)·`news`(그 거래들, 신고가와 NEW를 번갈아 최대 5건: 단지 이름·면적·층·가격, 화면에서 누르면 그 단지를 연다). 로그인·첫 동의 필요(`api/v1/deps.require_member`) — 구현됨 | 쿠키 |
| `GET /regions/{code}?type=` | 동네 상세: 대표 시세, 최고·최저, 월별 추이, 최근 거래 10건 — 구현됨 | 불필요 |
| `GET /complexes?bbox=&type=` | 화면 범위 안의 단지 마커(최근 12개월 거래 수·㎡당 중위가·거래가 중위값, 알약 글자는 범례의 거래가·평당가 선택을 따름) — 구현됨 | 불필요 |
| `GET /complexes/{id}` | 단지 상세(주소·준공 연도·거래 전체, 같은 면적·층의 2년 안 앞 거래 가격 포함) — 구현됨 | 불필요 |
| `GET /facilities?bbox=&kinds=` | 화면 범위 안의 생활 시설(학교·유치원·병원·약국·마트·공원) 마커. kinds는 여러 번(school·kindergarten·hospital·pharmacy·store·park) — 구현됨 | 불필요 |
| `GET /search?q=` | 동네·단지 이름 검색(공백 무시, pg_trgm), 이동 범위(bbox) 포함 — 구현됨 | 불필요 |
| `POST /feedback` | 의견 보내기 `{message, page?}`(답장은 하지 않아 연락처를 받지 않음)(비회원 가능, IP당 분당 1·하루 5번). 저장만 하고 매일 7시 원문 메일 한 통 — 구현됨 | 선택 |
| `GET /health` | 상태 확인(요청 제한 제외) — 구현됨 | 불필요 |

## 데이터 모델
| 테이블 | 주요 컬럼 | 비고 |
|---|---|---|
| `regions` | code(PK), level(sido/sigungu/dong/ri), name, full_name, parent_code?, geom(MultiPolygon)?, outline(JSONB: 선택 테두리 네 벌)? | 행정안전부 법정동코드 API로 채움(20,560행). 경계는 브이월드(5,339개, ST_MakeValid 처리) |
| `complexes` | id, housing_type, region_code, name, jibun, build_year?, location(Point)?, geocode_status?, geocoded_at? | 단지명이 공개되는 유형만. 좌표는 브이월드 지오코더 |
| `facilities` | id, kind(school/kindergarten/hospital/pharmacy/store/park), category, name, address?, region_code?, location(Point)?, source, source_id, source_date?, updated_at | 생활 시설(T-010). (source, source_id) 유일. 출처: 학교 위치 표준데이터, 심평원 병원정보(병원급 이상), 행안부 대규모점포(영업 중, 대형마트·백화점·쇼핑센터·복합쇼핑몰; 좌표 EPSG:5174 → PostGIS가 WGS84로 변환). `import-facilities --source …`로 출처별 전체 갱신 |
| `raw_trades` | id, source_api, sigungu_code, deal_ym, page, payload(jsonb), fetched_at | 원본 보관. 구현됨(T-004) |
| `wardrobes`·`wardrobe_items` | 사용자마다 쓴 모자·연 상자 수·오늘 연 횟수(한국 날짜)·마지막으로 연 때·첫 로그인 보상 받은 때 / 가진 모자(얻은 때). 탈퇴 시 함께 삭제 | 구현됨(specs/002) |
| `trades` | id, dedup_key(unique), housing_type, region_code(리까지 10자리), complex_id?, deal_date, price_krw(bigint), area_m2?(전용), plot_area_m2?·total_floor_area_m2?(단독·다가구), floor?, deal_kind, canceled, canceled_on?, raw_trade_id?, first_seen_at?(우리 사이트에 처음 올라온 때: 매일 재수집만 채우고 달을 교체해도 이어 줌, 과거 일괄 수집·기존 행은 NULL) | 금액은 원 단위 정수. 한 달치 통째 교체. 구현됨(T-004) |
| `price_stats` | PK(region_code, housing_type, base_ym), level, period_months, n, median_price_krw?, median_per_m2?(단독·다가구는 NULL), cv?, min_price_krw?, max_price_krw?, computed_at | 미리 계산. 구현됨(T-004) |
| `knowledge_chunks` | id, doc_path, okf_type, source_url, effective_date, checked_at, content, embedding(vector), embedding_model | OKF 번들 색인 |
| `users` | id, nickname, age_confirmed_at, policy_version, created_at | |
| `auth_identities` | user_id, provider, provider_user_id (unique) | |
| `sessions` | token_hash(PK), user_id, expires_at | 만료된 세션은 매일 새벽 삭제(`services/retention`) |
| `chat_ratings` | user_id, conversation_id, turn(unique 셋), rating ±1, category, kind, question·answer(개인정보 지운 글), reason. 180일 뒤 삭제 | |
| `chat_events` | 답마다 category, kind(answer·ask·refuse·error·failed), ms, calc. 글·계정 없음, 180일 뒤 삭제 | |
| `favorites` | user_id, complex_id 또는 region_code(둘 중 하나, CHECK), created_at. (user_id, 대상) unique, 사용자·단지·지역 삭제 시 함께 삭제 | |
| `feedback` | user_id?(회원이면), message, page?, emailed_at?(아침 메일 보낸 시각). 1년 뒤 삭제, 탈퇴 시 함께 삭제 | |

## 불변조건 (AGENTS.md에도 적음)
- 금액은 원 단위 정수(bigint), 면적은 ㎡로 저장한다.
- 화면과 챗봇에 나오는 시세·대출 수치는 DB 값이나 `loan_calc` 결과만 쓴다. LLM이 숫자를 만들지 않는다.
- 소득·자산 입력값은 저장하지 않는다. LLM으로 보내기 전에 `pii_scrub`을 거친다.
