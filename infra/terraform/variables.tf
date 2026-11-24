variable "region" {
  description = "AWS 리전. 개인정보를 국내에 두기 위해 서울 리전을 쓴다."
  type        = string
  default     = "ap-northeast-2"
}

variable "bundle_id" {
  description = <<-EOT
    Lightsail 묶음. micro_3_0 = 월 $7(1GB RAM·2 vCPU·40GB), small_3_0 = 월 $12(2GB).
    1GB로 시작하고 모자라면 small_3_0으로 바꾼다(사용자 결정 2026-11-24). 실제 목록·가격 확인:
    aws lightsail get-bundles --region ap-northeast-2
  EOT
  type        = string
  default     = "micro_3_0"
}

variable "blueprint_id" {
  description = "서버 운영체제(aws lightsail get-blueprints로 확인)."
  type        = string
  default     = "ubuntu_24_04"
}

variable "ssh_public_key" {
  description = "서버 접속용 SSH 공개 키(ssh-keygen -t ed25519로 만든 .pub 내용). 개인 키는 GitHub 비밀값 SSH_PRIVATE_KEY에."
  type        = string
}

variable "origin_secret" {
  description = "CloudFront → 서버 요청에 붙이는 비밀 헤더 값(openssl rand -hex 32). SSM /housemuch/prod/ORIGIN_SECRET과 같게."
  type        = string
  sensitive   = true
}

variable "github_repo" {
  description = "배포 작업을 실행할 GitHub 저장소(owner/name). 이 저장소의 main 브랜치만 AWS 권한을 받는다."
  type        = string
  default     = "wogud98/housemuch"
}

variable "alert_email" {
  description = "AWS 비용 알림(월 3달러·5달러)을 받을 이메일."
  type        = string
}

variable "monthly_budget_usd" {
  description = "월 비용 상한(ADR-0001). 60%(3달러)와 100%(5달러)에서 알림."
  type        = number
  default     = 5
}
