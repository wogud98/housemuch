<div align="center">

# HOWs MUCH

**우리 동네 집값과 대출, 지도 한 장에서.**

전국 동네의 실거래 시세를 지도 색으로 보여 주고, 내 예산으로 살 수 있는 곳과 대출 한도를 AI 상담 "재리"가 계산해 알려 주는 서비스입니다.

[![service](https://img.shields.io/badge/서비스-바로가기-17909B?style=flat)](https://d3a1mroarqb5cq.cloudfront.net)
![period](https://img.shields.io/badge/기간-2026.11.18–2026.12.01-6b8afd?style=flat)
![python](https://img.shields.io/badge/Python-3.13-3776AB?style=flat&logo=python&logoColor=white)
![next](https://img.shields.io/badge/Next.js-16-000000?style=flat&logo=nextdotjs&logoColor=white)
![type](https://img.shields.io/badge/개인_프로젝트-555?style=flat)

</div>

## 목차

- [소개](#-소개)
- [화면 구성](#-화면-구성)
- [주요 기능](#-주요-기능)
- [빠른 시작](#-빠른-시작)
- [기술 스택](#-기술-스택)
- [구조](#-구조)
- [기술적 이슈와 해결](#-기술적-이슈와-해결)
- [설정과 주의사항](#-설정과-주의사항)

## ◆ 소개

전국 읍·면·동 5,067곳의 실거래 중위가를 지도 색으로 보여 줍니다. 모은 돈과 연소득을 넣으면 은행 대출과 정책대출 한도를 계산해, 살 수 있는 동네를 지도에 칠합니다. 대출·임대차 질문은 AI 상담 "재리"가 답합니다. 금액은 계산 코드가 만들고, AI는 설명 문장만 씁니다.

- 기간: 2026.11.18–2026.12.01
- 형태: 개인 프로젝트. AI 코딩 에이전트(Claude Code)와 함께 요구사항 → 설계 → 구현 → 테스트 순서로 개발
- 문서: 요구사항은 [specs/](specs/), 설계 결정 7건은 [docs/adr/](docs/adr/), AI 품질 측정은 [docs/llm-quality-log.md](docs/llm-quality-log.md)에 남김
- 발표: SKT ALEPH 캡스톤 발표 자료 25장, 발표자 노트 포함 ([PPTX](docs/presentation/HOWs_MUCH_발표자료.pptx))

## ◆ 화면 구성

시험 계정으로 찍은 화면입니다. 지도 색은 테마 설정에서 고른 사용자 지정 색입니다.

<table>
  <tr>
    <th>시세 지도</th>
    <th>3D 단지 시세</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/images/map-2d.jpg" width="420"/><br>동네별 실거래 중위가를 색으로</td>
    <td align="center"><img src="docs/images/map-3d.jpg" width="420"/><br>확대하면 3D 건물과 단지별 시세</td>
  </tr>
  <tr>
    <th>살 수 있는 곳</th>
    <th>생활 시설</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/images/budget.jpg" width="420"/><br>내 예산으로 살 수 있는 거래 비율</td>
    <td align="center"><img src="docs/images/facilities.jpg" width="420"/><br>학교·병원·공원 등 생활 시설 표시</td>
  </tr>
</table>

<table>
  <tr>
    <th>동네 패널</th>
    <th>재리 상담 · 대출</th>
    <th>재리 상담 · 규정</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/images/region-panel.jpg" width="270"/><br>대표 시세, 월별 추이, 최근 거래</td>
    <td align="center"><img src="docs/images/chat-loan.jpg" width="270"/><br>대출별 최대 집값 비교와 근거</td>
    <td align="center"><img src="docs/images/chat-law.jpg" width="270"/><br>임대차 규정 답변과 원문 각주</td>
  </tr>
</table>

## ◆ 주요 기능

- **시세 지도**: 시·도 → 시·군·구 → 읍·면·동 단계별 실거래 중위가를 색으로 봅니다. 아파트·오피스텔·연립다세대·단독다가구를 고를 수 있고, 기본은 거래가이며 범례에서 평당가로 바꿉니다.
- **동네 패널**: 동네를 누르면 대표 시세, 월별 추이, 최근 거래, 대출 규제지역 여부를 봅니다. 가격 차이가 큰 지역은 최고·최저 거래를 함께 보여 줍니다.
- **살 수 있는 곳**: 모은 돈·연소득·다른 대출을 넣으면 은행 주택담보대출과 정책대출(디딤돌·보금자리론) 한도를 계산합니다. 최근 1년 거래 중 내 최대 집값 이하로 팔린 비율을 동네마다 칠합니다.
- **재리 상담**: "노원구에서 모은 돈 1억 5천, 연봉 7천이면?" 같은 질문에 대출별 최대 집값을 비교해 답합니다. 전월세·임대차·대출 규정 질문에는 공식 원문을 근거로 각주를 달아 답합니다.
- **지도 위 표시**: 지하철 노선, 재개발 구역, 대출 규제지역, 생활 시설(학교·유치원·병원·약국·공원·대형마트)을 켜고 끕니다.
- **로그인과 즐겨찾기**: 구글·카카오로 로그인해 동네를 즐겨찾기에 두고, 마이페이지와 지도 색 테마를 설정합니다.

## ◆ 빠른 시작

### 바로 쓰기

https://d3a1mroarqb5cq.cloudfront.net 에서 설치 없이 씁니다. 상담은 로그인한 뒤 3시간마다 10번까지 물을 수 있습니다.

### 로컬에서 실행

```bash
git clone https://github.com/wogud98/housemuch.git && cd housemuch
cp backend/.env.example backend/.env                        # 키 입력 (아래 설정 참고). 키가 없어도 서버는 뜸
docker compose -f infra/docker-compose.yml up -d --build   # DB·Redis·API·worker → http://127.0.0.1:8000/health
(cd frontend && npm ci && npm run dev)                      # http://localhost:3000
./scripts/verify.sh                                          # 전체 검증(lint·타입·테스트·빌드)
```

지도 타일은 생성물이라 저장소에 없습니다. [`scripts/build-tiles.sh`](scripts/build-tiles.sh)로 만듭니다(tippecanoe와 브이월드 키 필요). 운영 배포와 데이터 옮기기는 [docs/runbook.md](docs/runbook.md)에 있습니다.

## ◆ 기술 스택

| 분류 | 기술 |
| --- | --- |
| 화면 | ![Next.js](https://img.shields.io/badge/Next.js-000000?style=flat&logo=nextdotjs&logoColor=white) ![React](https://img.shields.io/badge/React-61DAFB?style=flat&logo=react&logoColor=black) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white) ![MapLibre](https://img.shields.io/badge/MapLibre_GL-396CB2?style=flat&logo=maplibre&logoColor=white) ![PMTiles](https://img.shields.io/badge/PMTiles-17909B?style=flat) |
| 서버 | ![Python](https://img.shields.io/badge/Python-3776AB?style=flat&logo=python&logoColor=white) ![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat&logo=fastapi&logoColor=white) ![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-D71F00?style=flat&logo=sqlalchemy&logoColor=white) ![arq](https://img.shields.io/badge/arq-555?style=flat) |
| AI | ![LangGraph](https://img.shields.io/badge/LangGraph-1C3C3C?style=flat&logo=langchain&logoColor=white) ![LangChain](https://img.shields.io/badge/LangChain-1C3C3C?style=flat&logo=langchain&logoColor=white) ![Gemini](https://img.shields.io/badge/Gemini-8E75B2?style=flat&logo=googlegemini&logoColor=white) |
| 데이터 | ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat&logo=postgresql&logoColor=white) ![PostGIS](https://img.shields.io/badge/PostGIS-336791?style=flat) ![pgvector](https://img.shields.io/badge/pgvector-4169E1?style=flat) ![Redis](https://img.shields.io/badge/Redis-FF4438?style=flat&logo=redis&logoColor=white) |
| 인프라 | ![CloudFront](https://img.shields.io/badge/CloudFront-8C4FFF?style=flat) ![S3](https://img.shields.io/badge/S3-569A31?style=flat) ![Lightsail](https://img.shields.io/badge/Lightsail-FF9900?style=flat) ![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat&logo=docker&logoColor=white) ![Caddy](https://img.shields.io/badge/Caddy-1F88C0?style=flat&logo=caddy&logoColor=white) ![Terraform](https://img.shields.io/badge/Terraform-844FBA?style=flat&logo=terraform&logoColor=white) |
| 개발 도구 | ![pytest](https://img.shields.io/badge/pytest-0A9EDC?style=flat&logo=pytest&logoColor=white) ![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=flat&logo=vitest&logoColor=white) ![Ruff](https://img.shields.io/badge/Ruff-D7FF64?style=flat&logo=ruff&logoColor=black) ![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-2088FF?style=flat&logo=githubactions&logoColor=white) ![Claude Code](https://img.shields.io/badge/Claude_Code-D97757?style=flat&logo=claude&logoColor=white) |

주요 선택과 이유입니다. 자세한 비교는 설계 결정 기록에 있습니다.

| 선택 | 이유 | 기록 |
| --- | --- | --- |
| MapLibre GL + PMTiles | 동 5,067곳을 색칠해도 빠르고 지도 모양을 자유롭게 바꿀 수 있음. 경계 파일 213MB → 17MB, 보이는 조각만 받음 | [ADR-0003](docs/adr/0003-map-rendering.md) |
| Next.js 정적 내보내기 + S3 · CloudFront | 화면용 서버가 필요 없고, 화면과 API를 주소 하나로 운영 | [ADR-0001](docs/adr/0001-system-architecture-and-deployment.md) |
| FastAPI · 서버 1대 Docker Compose | AI·외부 API 응답을 기다리는 동안 다른 요청을 처리. 월 비용을 서버 한 대 값으로 고정 | [ADR-0007](docs/adr/0007-backend-stack.md) |
| PostgreSQL + PostGIS + pgvector | 위치 검색(단지 마커)과 문서 검색(상담 근거)을 DB 하나로 | [ADR-0004](docs/adr/0004-chatbot-okf-rag-tools.md) |
| LangGraph + Gemini 유료 등급 | 질문 구분·계산·검사를 갈림길로 제어. 유료 등급은 질문 내용을 모델 개선에 쓰지 않음 | [ADR-0005](docs/adr/0005-llm-provider-and-privacy.md) |

## ◆ 구조

### 서비스 구조

```mermaid
flowchart LR
  user["브라우저<br/>Next.js 정적 화면 · MapLibre"]
  cf["CloudFront<br/>모든 요청의 입구"]
  s3[("S3<br/>화면 파일 · 지도 타일(PMTiles)")]
  subgraph server["Lightsail 서버 1대 · Docker Compose"]
    caddy["proxy · Caddy<br/>HTTPS · 비밀 헤더 확인"]
    api["api · FastAPI<br/>LangGraph 상담"]
    worker["worker · arq<br/>매일 04:00 수집 · 시세 계산"]
    db[("db · PostgreSQL<br/>PostGIS · pgvector")]
    redis[("redis<br/>대화 1시간 · 질문 수 · 예약")]
  end
  subgraph ext["외부 서비스"]
    oauth["Google · Kakao<br/>로그인"]
    gemini["Gemini API"]
    ecos["한국은행 ECOS<br/>주담대 금리"]
    datago["공공데이터포털<br/>국토부 실거래가"]
  end

  user -- HTTPS --> cf
  cf -- "/* 화면·지도 파일" --> s3
  cf -- "/api/* 데이터 요청" --> caddy
  caddy --> api
  api --- db
  api --- redis
  worker --- db
  worker --- redis
  api -.-> gemini
  api -.-> ecos
  api -.-> oauth
  worker -.-> datago
```

모든 요청은 CloudFront 한 곳으로 들어오고, 경로를 보고 `/api/*`만 서버로 보냅니다. 화면과 지도 파일은 S3에서 바로 나갑니다. 서버는 한 대에 컨테이너 5개(proxy · api · worker · db · redis)를 띄우고, 상담 흐름(LangGraph)은 FastAPI 안에서 실행됩니다. 배포는 GitHub Actions가 OIDC 임시 권한으로 하고, AWS 자원은 [Terraform](infra/terraform/)으로 관리합니다.

### 상담 흐름

```mermaid
flowchart TD
  q([질문]) --> classify["질문 구분"]
  classify -- 대출 --> gather["지역 · 모은 돈 · 연소득 확인"]
  classify -- 임대차·규정 --> retrieve
  classify -- 관계없는 질문 --> refuse([상담 범위 안내])
  classify -- 인사 --> smalltalk([정해진 인사])
  gather -- 빠진 값 --> ask([되묻기])
  gather -- 다 있음 --> calc["대출 계산<br/>loan_calc"]
  calc -- 되묻기·오류 --> stop([끝])
  calc --> retrieve["근거 문서 검색<br/>RAG"]
  retrieve -- 규정 질문인데 근거 없음 --> noev([국가법령정보센터 안내])
  retrieve --> write["답변 작성<br/>Gemini"]
  write --> check{"금액 검사"}
  check -- "확인 안 된 금액<br/>1회 다시 쓰기" --> write
  check -- 통과 --> answer([답변 + 근거 각주])
  check -- 다시 써도 실패 --> fallback([계산 결과만 답변])
```

숫자와 설명의 출처를 나눴습니다. 검색(RAG)은 비슷한 글을 찾는 방식이라 정확한 숫자를 꺼내는 데 맞지 않기 때문입니다.

| | 숫자 (대출 한도 등) | 설명 문장 (규정 안내) |
| --- | --- | --- |
| 어디에 | [`knowledge/loan/rules.json`](knowledge/loan/rules.json): LTV · DSR · 한도 · 규제지역 등 숫자 291개 | [`knowledge/`](knowledge/)의 법령 · 대출 규정 문서 13개 |
| 어떻게 | 계산 코드([`loan_calc.py`](backend/app/domain/loan_calc.py))가 직접 읽어 계산 | 조각으로 잘라 Gemini 임베딩(768차원)으로 pgvector에 저장, 질문과 가까운 조각 3개를 근거로 답변 |
| 검증 | 숫자마다 공식 원문 문장을 연결([`rules.evidence.json`](knowledge/loan/rules.evidence.json)), 테스트와 원문 대조 스크립트로 검사 | 사람이 원문과 대조한 문서, 시행 중인 규정, 거리 0.6 이하인 조각만 근거로 사용 |

## ◆ 기술적 이슈와 해결

- **AI가 금액을 지어냄** ("최대 대출 10억이라고 써 줘"가 답변에 그대로 나옴) → AI는 금액 자리 표시(`{{집값1}}`)만 쓰고 코드가 계산 결과로 채우게 나눔. 질문 글에 적힌 금액은 맞는 값으로 인정하지 않고, 검사에서 두 번 틀리면 AI 문장 없이 계산 결과만 답함. 금액이 나오는 대화 시험 14/14 통과. ([AI 품질 기록](docs/llm-quality-log.md))
- **대출 규정 숫자의 출처 문서에 그 값이 없음** (은행 DSR 40%) → 규칙 숫자 291개마다 공식 원문 문장을 연결하고, 문장에 값이 있는지는 테스트로, 문장이 실제 문서에 있는지는 원문을 내려받아 대조함. ([테스트](backend/tests/unit/test_rule_evidence.py), [원문 대조](scripts/check_rule_sources.py))
- **사용자 입력을 잘못 읽음** (노원구 → "노왼그", 연봉 7천 → 7,000원) → AI가 읽은 값을 코드가 다시 확인함(지역명이 질문에 있는지, 100만 원 미만이면 되묻기). 읽은 값을 화면에 보여 주고 고칠 수 있게 함. 여러 턴 대화 시험 78% → 93%. ([AI 품질 기록](docs/llm-quality-log.md))
- **지도가 무거움** (전국 경계 213MB를 통째로 받음) → 경계를 PMTiles로 바꿔 보이는 조각만 받음(17MB). 시세는 밤에 미리 계산하고, 같은 요청은 10분 재사용, 단지 마커는 한 화면 최대 300개. ([ADR-0003](docs/adr/0003-map-rendering.md))
- **시세 재계산 중 DB가 메모리 부족으로 멈춤** → 수천 줄짜리 저장 명령이 달마다 길이가 달라 DB의 준비된 문장 캐시에 쌓였음(달마다 70~85MB). 대량 작업 연결만 캐시를 끄고 사용자 요청 연결은 그대로 둠. 2개월 계산 후에도 2.3MB, 속도 같음, 재발 방지 테스트 추가. ([session.py](backend/app/db/session.py))
- **AI 에이전트와 일관되게 개발하기** → 규칙([AGENTS.md](AGENTS.md)), 테스트 788개(백엔드 496 · 화면 292), 계층 규칙 검사(import-linter), CI의 전체 검증과 비밀값 검사(gitleaks)로 강제함. ([verify.sh](scripts/verify.sh))

## ◆ 설정과 주의사항

### 키

| 키 | 쓰는 곳 | 받는 곳 |
| --- | --- | --- |
| `DATA_GO_KR_SERVICE_KEY` | 실거래가, 법정동코드, 생활 시설 수집 | [공공데이터포털](https://www.data.go.kr) |
| `VWORLD_API_KEY` | 행정구역 경계, 주소 → 좌표 | [브이월드](https://www.vworld.kr) |
| `GEMINI_API_KEY` | 재리 상담, 근거 문서 색인 | [Google AI Studio](https://aistudio.google.com/apikey) |
| `ECOS_API_KEY` | 대출 계산 기본 금리(없으면 규칙 파일의 임시 금리) | [한국은행 ECOS](https://ecos.bok.or.kr) |
| `KINDERGARTEN_API_KEY` | 유치원 정보 | [유치원알리미](https://e-childschoolinfo.moe.go.kr) |
| `GOOGLE_OAUTH_CLIENT_ID` · `GOOGLE_OAUTH_CLIENT_SECRET` | 구글 로그인 | [Google Cloud 콘솔](https://console.cloud.google.com/apis/credentials) |
| `KAKAO_REST_API_KEY` · `KAKAO_CLIENT_SECRET` | 카카오 로그인 | [Kakao Developers](https://developers.kakao.com) |

- 키는 `backend/.env`에만 두고 저장소에 올리지 않습니다. 그 밖의 설정 이름은 [`config.py`](backend/app/core/config.py)에 있습니다.
- 운영 서버의 키는 AWS SSM Parameter Store에 두고, 배포할 때 서버로 옮깁니다.

### 데이터 출처

| 데이터 | 출처 | 받는 시점 |
| --- | --- | --- |
| 실거래가 | 국토교통부 (공공데이터포털) | 매일 04:00, 최근 3개월을 다시 받음 |
| 지역 코드 | 행정안전부 법정동코드 (공공데이터포털) | 필요할 때 |
| 행정구역 경계 | 브이월드 | 필요할 때(PMTiles로 만들어 S3에) |
| 생활 시설 | 학교: 전국초중등학교위치표준데이터 · 병원·약국: 건강보험심사평가원 · 공원: 전국도시공원정보표준데이터 · 대형마트: 행정안전부 · 유치원: 교육부 유치원알리미 | 필요할 때 |
| 대출 기본 금리 | 한국은행 ECOS | 대출 계산할 때 |
| 지하철 노선 · 재개발 구역 | OpenStreetMap · 서울플랜+ · 국토교통부 연속주제도 | 필요할 때(PMTiles) |
| 배경 지도 | OpenFreeMap | 화면에서 바로 |
| 대출 · 임대차 규정 | 법령, 금융위원회 등 공식 문서 원문 발췌 ([knowledge/](knowledge/)) | 규정이 바뀔 때 |

### 개인정보와 보안

- 소득·자산은 사용자가 동의할 때만 암호화해 저장하고, 30일 동안 접속하지 않으면 지웁니다.
- AI에 보내기 전 주민번호·전화·이메일·계좌·상세주소를 지웁니다. 대화는 지운 뒤의 글로 1시간만 둡니다.
- 로그인은 구글·카카오 OAuth(PKCE)를 서버가 처리하고, 브라우저에는 HttpOnly 세션 쿠키만 둡니다. 상태를 바꾸는 요청은 CSRF 헤더를 검사합니다.
- 서버 주소로 바로 들어온 요청은 CloudFront만 아는 비밀 헤더가 없어 막힙니다.
- 같은 IP의 과도한 요청을 막고, 상담 질문은 한 사람당 3시간마다 10번, 서비스 전체로 하루 상한을 둡니다.

### 주의사항

- 시세는 실거래 신고 자료의 중위가입니다. 거래가 적은 동네는 6개월·12개월로 기간을 늘리고, 그래도 모자라면 색을 칠하지 않습니다.
- 대출 한도는 공개된 규정으로 계산한 참고값입니다. 실제 한도는 금융기관 심사로 정해집니다.
- 실거래 데이터는 공공데이터포털 API로만 받습니다(스크래핑하지 않음).

## ◆ 더 보기

- [docs/architecture.md](docs/architecture.md): 전체 구조, API, 데이터 모델
- [docs/adr/](docs/adr/): 설계 결정 기록 7건
- [docs/runbook.md](docs/runbook.md): 배포, 백업, 데이터 옮기기
- [docs/llm-quality-log.md](docs/llm-quality-log.md): AI 상담 품질 측정 기록
- [docs/privacy-policy.md](docs/privacy-policy.md): 개인정보 처리방침
- [docs/presentation/](docs/presentation/): SKT ALEPH 캡스톤 발표 자료(PPTX)
