#!/usr/bin/env bash
# backend/.env의 API 키를 운영 비밀값(SSM /housemuch/prod/, SecureString)으로 옮긴다. 값은 화면에 찍지 않는다.
# 사용(저장소 루트): AWS_PROFILE=housemuch-prod scripts/deploy/env-to-ssm.sh [키 이름 ...]
#   키 이름을 주면 그 키만(예: 새로 받은 키 하나), 없으면 아래 목록 전체.
# 옮기는 키는 아래 목록 안에서만. DB 비밀번호·ORIGIN_SECRET·LLM_TIER는 따로 넣는다(docs/runbook.md).
set -euo pipefail
cd "$(dirname "$0")/../.."
ALLOWED="GEMINI_API_KEY DATA_GO_KR_SERVICE_KEY VWORLD_API_KEY ECOS_API_KEY GOOGLE_OAUTH_CLIENT_ID GOOGLE_OAUTH_CLIENT_SECRET KAKAO_REST_API_KEY KAKAO_CLIENT_SECRET SENTRY_DSN KINDERGARTEN_API_KEY CHILDCARE_API_KEY SMTP_HOST SMTP_USER SMTP_PASSWORD FEEDBACK_FROM_EMAIL FEEDBACK_TO_EMAIL"
KEYS="${*:-$ALLOWED}"
for key in $KEYS; do
  case " $ALLOWED " in *" $key "*) ;; *) echo "목록에 없는 키라 건너뜀: ${key}"; continue ;; esac
  line="$(grep -E "^${key}=" backend/.env | tail -1 || true)"
  value="${line#*=}"
  value="${value%\"}"; value="${value#\"}"; value="${value%\'}"; value="${value#\'}"
  if [ -z "$line" ] || [ -z "$value" ]; then
    echo "건너뜀 ${key} (.env에 없음)"
    continue
  fi
  aws ssm put-parameter --type SecureString --overwrite --name "/housemuch/prod/${key}" \
    --value "$value" --query Version --output text >/dev/null
  echo "넣음 ${key}"
done
