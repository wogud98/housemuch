# 운영 runbook (AWS 배포)

ADR-0001의 구성을 처음 만들고 운영하는 절차. 코드: `infra/terraform/`, `infra/docker-compose.prod.yml`,
`infra/Caddyfile`, `.github/workflows/deploy.yml`·`backup.yml`, `scripts/deploy/`.

## 구성 한눈에

```
브라우저 ── https://xxxx.cloudfront.net ──┬─ /*      → S3(화면 정적 파일, 지도 타일 /tiles)
                                           └─ /api/* → (비밀 헤더 X-Origin-Verify) → 서버 Caddy(HTTPS) → api
서버(Lightsail $7, 1GB + 스왑 2GB): Caddy · api · worker · PostgreSQL(PostGIS·pgvector) · Redis   ← Docker Compose
GitHub Actions: deploy(손으로 실행) · backup(매일 04시 → S3 30일) — AWS 권한은 OIDC 임시 권한(키 없음)
```

- 화면과 API가 같은 주소라 로그인 쿠키가 같은 사이트 쿠키다(브라우저의 제3자 쿠키 차단과 무관).
- 도메인이 없으면 서버 이름은 고정 IP로 만든 `3-35-1-2.sslip.io` 형식(무료 DNS 서비스)이다.
  Caddy가 그 이름으로 Let's Encrypt 인증서를 받아 CloudFront ↔ 서버 구간도 HTTPS가 된다.
- 서버에 AWS 키를 두지 않는다. 비밀값은 배포 작업이 SSM에서 읽어 서버의 `/opt/housemuch/.env`(권한 600)로 쓴다.

## 처음 한 번

### 0. 준비물(내 컴퓨터)
```sh
brew install awscli hashicorp/tap/terraform
ssh-keygen -t ed25519 -f ~/.ssh/housemuch -C housemuch-deploy   # 서버 접속 키
openssl rand -hex 32                                              # ORIGIN_SECRET 값으로 쓸 무작위 문자열
```
AWS 로그인(2026-11-25 실제 구성): 관리 계정 콘솔을 연 상태에서 `aws login --profile housemuch --region ap-northeast-2`
(콘솔 세션을 이어받는 임시 권한, 액세스 키 없음). 배포 계정은 profile `housemuch-prod`
(`role_arn = arn:aws:iam::709782780128:role/OrganizationAccountAccessRole`, `source_profile = housemuch`).
Terraform은 `eval "$(aws configure export-credentials --profile housemuch-prod --format env)"` 뒤에 실행한다.

비용 확인(ADR-0001): 콘솔 → Billing → Credits에서 크레딧 잔액·만료일을 확인해 ADR-0001에 적는다.

### 1. AWS 자원 만들기(Terraform)
`infra/terraform/terraform.tfvars`(git에 올리지 않음, `.gitignore`의 `*.tfvars`)를 만든다:
```hcl
ssh_public_key = "ssh-ed25519 AAAA... housemuch-deploy"   # ~/.ssh/housemuch.pub 내용
origin_secret  = "0번에서 만든 무작위 문자열"
alert_email    = "비용 알림 받을 이메일"
# bundle_id    = "small_3_0"   # 1GB가 모자라면 2GB($12)
```
```sh
cd infra/terraform
terraform init
terraform plan      # 만들 자원 목록 확인(서버 1·고정 IP·S3 2·CloudFront 1·IAM·Budgets)
terraform apply
terraform output    # 아래 GitHub 설정에 옮겨 적을 값
```
상태 파일(`terraform.tfstate`)은 내 컴퓨터에만 있다(git 제외). 잃어버리지 않게 따로 보관한다.

### 2. 비밀값(SSM Parameter Store, SecureString)
경로 `/housemuch/prod/` 아래, 이름은 환경변수 이름 그대로.
API 키는 `AWS_PROFILE=housemuch-prod scripts/deploy/env-to-ssm.sh`가 `backend/.env`에서 옮긴다(값은 출력하지 않음). 새로 받은 키 하나만이면 `… env-to-ssm.sh KINDERGARTEN_API_KEY`처럼 이름을 준다.
나머지(DB 비밀번호·DATABASE_URL·ORIGIN_SECRET·LLM_TIER)는 직접:
```sh
p() { aws ssm put-parameter --type SecureString --overwrite --name "/housemuch/prod/$1" --value "$2"; }
p POSTGRES_PASSWORD "$(openssl rand -hex 24)"
p DATABASE_URL "postgresql+asyncpg://housemuch:<위 비밀번호>@db:5432/housemuch"
p ORIGIN_SECRET "<terraform.tfvars의 origin_secret과 같은 값>"
p LLM_TIER paid          # 운영은 유료 등급만 시작된다(ADR-0005, config.py 안전장치)
p FORWARDED_CLIENT_HOPS 2   # 진짜 접속 IP는 X-Forwarded-For 오른쪽 2번째(CloudFront·Caddy). 없으면 서버가 시작하지 않음(config.py)
p QUOTA_HASH_SECRET "$(openssl rand -hex 32)"   # IP 해시 비밀값. 없으면 서버가 시작하지 않음(config.py)
p PROFILE_ENC_KEY "$(cd backend && uv run python -c 'from app.core.crypto import new_key; print(new_key())')"   # 상담 설문 자산·소득 암호화 키(Fernet). 없으면 금액 저장만 막힘. 바꾸면 저장된 금액은 버려지고 다시 입력받음
p GEMINI_API_KEY ...     # 결제를 연결한 Google AI Studio 프로젝트의 키
p DATA_GO_KR_SERVICE_KEY ...
p VWORLD_API_KEY ...
p CHILDCARE_API_KEY ...     # 어린이집정보공개포털(생활 시설 어린이집, 수집 기능을 넣은 뒤)
p KINDERGARTEN_API_KEY ...  # 유치원알리미(생활 시설 유치원, 수집 기능을 넣은 뒤)
p SMTP_HOST smtp.gmail.com      # 의견 정리 메일(매일 아침 7시, 비우면 DB에만 쌓임, 설정 뒤 send-feedback-digest로 보냄)
p SMTP_USER ...                 # 보내는 계정
p SMTP_PASSWORD ...             # Gmail 앱 비밀번호 또는 SES SMTP 비밀번호
p FEEDBACK_FROM_EMAIL ...       # 보내는 주소(SMTP 계정이 보낼 수 있는 주소)
p FEEDBACK_TO_EMAIL ...         # 의견을 받을 운영자 주소(저장소에 넣지 않는다)
p ECOS_API_KEY ...
p GOOGLE_OAUTH_CLIENT_ID ...
p GOOGLE_OAUTH_CLIENT_SECRET ...
p KAKAO_REST_API_KEY ...
p KAKAO_CLIENT_SECRET ...
```
값에 줄바꿈·따옴표를 넣지 않는다(배포 작업이 `이름=값` 한 줄로 쓴다).

### 3. GitHub 저장소 설정
- Settings → Environments → `production` 만들기 → Deployment branches: `main`만.
- Settings → Secrets and variables → Actions
  - Variables: `AWS_ROLE_ARN`(deploy_role_arn), `PUBLIC_URL`(public_url), `DISTRIBUTION_ID`, `WEB_BUCKET`,
    `BACKUP_BUCKET`, `SERVER_HOST`(server_ip), `ORIGIN_HOST`(origin_host)
  - Secrets: `SSH_PRIVATE_KEY`(`~/.ssh/housemuch` 내용), `SSH_KNOWN_HOSTS`(`ssh-keyscan <server_ip>` 결과)
    - 서버가 처음 켜진 뒤 몇 분 기다렸다가 `ssh-keyscan`을 돌린다(user_data가 끝나야 함).

### 4. 로그인 제공자에 운영 주소 등록
- Google Cloud 콘솔 → OAuth 클라이언트 → 승인된 리디렉션 URI: `<PUBLIC_URL>/api/auth/google/callback`
- 카카오 개발자 → 앱 → 플랫폼 Web 사이트 도메인: `<PUBLIC_URL>`, Redirect URI: `<PUBLIC_URL>/api/auth/kakao/callback`

### 5. 첫 배포와 데이터 옮기기
1. GitHub → Actions → deploy → Run workflow(main). 이미지 빌드 → 화면 업로드 → 서버 시작 → `/api/health` 확인.
2. 지도 타일: `WEB_BUCKET=… DISTRIBUTION_ID=… scripts/deploy/upload-tiles.sh`
3. DB(실거래·경계·테두리·지식 색인): `SERVER_HOST=… scripts/deploy/db-push.sh` (운영 DB를 덮어씀, 사용자 없을 때만)
4. 브라우저로 `<PUBLIC_URL>` 확인: 지도 색칠, 검색, 로그인(Google·카카오), 상담 1회.

## 상담 품질 보기(상담 개선 5단계)
- `uv run python -m app.workers.cli chat-stats --days 7`: 분류·종류별 답 수·평균 시간, 분류별 👍/👎, 최근 👎(개인정보 지운 글).
  운영: `docker compose -f docker-compose.prod.yml run --rm -T api python -m app.workers.cli chat-stats --days 7`
- 보관: 👍/👎·이용 기록 180일, 의견 1년(매일 새벽 3시 반 `purge_old_records`).

## 비용 알림
AWS에는 한도에 닿으면 자동으로 멈추는 장치가 없다(알림만). 두 가지를 걸어 두었다(2026-11-25):
- 관리 계정 `housemuch-org-monthly`: 조직 전체 월 10달러, 실제 50%·80%·100%와 예상 100%에서 이메일(CLI로 생성, terraform 밖)
- 배포 계정 `housemuch-monthly`: 월 5달러, 60%·100%(terraform `ops.tf`)

## 보안 설정 (2026-11-25 점검)
- SQL: 모든 DB 접근은 매개변수 바인딩(SQLAlchemy), 검색 LIKE는 이스케이프. 비밀번호 없음(OAuth+PKCE), 세션 토큰 256비트·DB엔 SHA-256만.
- 요청 제한: IP별 분당 — 일반 300, 검색 120, 대출 60, 살 수 있는 곳 30, 로그인 30, 상담 20(`domain/rate_limit.py`).
  운영에서만 켜짐. 진짜 IP는 X-Forwarded-For 오른쪽 2번째(SSM `FORWARDED_CLIENT_HOPS=2`, Caddy `trusted_proxies`).
- 상담 질문 수: 한국 시간 3시간 구간마다 계정 10·기기(쿠키 hm_device) 10·IP 20, 서비스 전체 하루 260(최대 월 Gemini 약 1만 6천 원)(`domain/quota.py`, config 기본값 — SSM에 `CHAT_*` 키를 두면 그 값이 우선), 하나라도 차면 거절.
  IP는 SSM `QUOTA_HASH_SECRET`을 섞은 해시로만 Redis에 2일.
- 운영에서 /docs·/openapi.json 숨김. 화면 응답 보안 헤더(CloudFront 관리형), API 보안 헤더(Caddy).
- 서버: SSH 키만·root 로그인 금지·인증 3회, 보안 업데이트 자동, DB·Redis는 외부 포트 없음, 서버 IP 직접 요청 403.
- 의존성: verify가 pip-audit·npm audit(실행 의존성) 검사, Dependabot 주간 PR·취약점 알림 켜짐. git 전체 이력 gitleaks 통과.
- 남은 것(비용·결정 필요): CSP(지도 라이브러리 때문에 시험 필요), WAF(월 $5+), 가동 감시, 브랜치 보호(비공개 저장소는 유료).

## 평소 운영
- 배포: main에 합친 뒤 Actions → deploy → Run workflow. 롤백: 이전 커밋을 골라 다시 실행(이미지 태그 = 커밋).
- 백업: 매일 04시 자동(`backup` 작업), S3 `db/YYYY-MM-DD.dump`, 30일 보관.
- 서버 접속: `ssh -i ~/.ssh/housemuch ubuntu@<server_ip>` → `cd /opt/housemuch && docker compose -f docker-compose.prod.yml ps`
- 메모리 확인: `free -h`, `docker stats --no-stream`. 스왑을 계속 많이 쓰면 `bundle_id = "small_3_0"`으로 바꾸고 `terraform apply`
  (Lightsail은 묶음 변경 시 서버를 새로 만든다 → 먼저 백업, 새 서버에 db-push 또는 백업 복구).

## 과거 실거래 옮기기(로컬에서 받은 것 → 운영)
- 로컬에서 하루 한도로 나눠 받은 과거 거래를 운영에 넣는다. 운영 DB를 덮어쓰지 않는다(`db-push.sh`와 다름): 운영에 이미 받은 달은 건너뛰고, 단지 번호는 이름·지번으로 다시 맞춰 운영 즐겨찾기가 깨지지 않는다(`services/history_transfer.py`).
- 원본 응답 페이지를 옮겨 매일 수집과 같은 코드로 정제한다. 단지 좌표도 함께 옮긴다(운영에 좌표가 없는 단지만). 과거 거래라 '처음 본 때'는 비워 둔다(즐겨찾기 NEW 아님).
- 순서: 백업(Actions → backup → Run workflow) → `SERVER_HOST=… FROM=202006 TO=202505 scripts/deploy/history-push.sh` → 서버 `import/import.log` 확인(끝에 `price_stats …` 줄이 이번 달까지) → 파일 지우기.
- 시세 재계산이 중간에 끊겼으면(로그 끝이 오류) 끊긴 달부터 이어서: `cd /opt/housemuch && nohup docker compose -f docker-compose.prod.yml run --rm -T api python -m app.workers.cli recompute --from YYYYMM > import/recompute.log 2>&1 < /dev/null &`. 이미 넣은 거래는 다시 넣지 않아도 된다.
- 일괄 작업(worker·CLI)은 DB 연결에 준비된 문장을 쌓지 않는다(`get_engine(batch=True)`). 예전에는 한 연결로 여러 달을 계산하면 DB 쪽 메모리가 달마다 70~85MB씩 늘어 DB 컨테이너(450MB)가 메모리 부족으로 끊겼다(2026-11-28).
- 넣은 첫 달부터 이번 달까지 시세를 다시 계산한다(시세는 기준 달마다 최근 3·6·12개월 거래로 계산하므로 운영에 이미 있던 달도 바뀔 수 있음).
- 새벽 4시 매일 재수집·백업과 겹치지 않게 낮에 돌린다. 다시 돌려도 안전하다(넣은 달은 건너뜀).

## 복구(백업 → 서버)
```sh
aws s3 cp s3://<BACKUP_BUCKET>/db/2026-12-01.dump /tmp/restore.dump
scp /tmp/restore.dump ubuntu@<server_ip>:/tmp/
ssh ubuntu@<server_ip> 'cd /opt/housemuch && docker compose -f docker-compose.prod.yml stop api worker \
  && docker compose -f docker-compose.prod.yml exec -T db pg_restore -U housemuch -d housemuch --clean --if-exists --no-owner < /tmp/restore.dump; \
  docker compose -f docker-compose.prod.yml up -d'
```
ADR-0001 후속 항목: 첫 배포 뒤 이 복구를 한 번 연습하고 결과를 여기에 적는다.

## 중단(ADR-0001 "운영 기간")
첫 화면 종료 안내 → 백업 내려받기 → 회원 정보 파기(처리방침) → `terraform destroy` → 콘솔에서 남은 과금 항목(S3·고정 IP·SSM) 확인.

## 도메인을 정하면
- ACM 인증서(us-east-1)를 만들고 CloudFront `aliases`·`viewer_certificate`에 연결, DNS에 CNAME.
- `PUBLIC_URL`을 새 주소로 바꾸고 로그인 제공자 등록 주소도 바꾼다. 서버 쪽(ORIGIN_HOST)은 그대로 둬도 된다.
