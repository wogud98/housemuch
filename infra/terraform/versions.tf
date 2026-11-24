# 하우스머치 AWS 구성(ADR-0001): server.tf(Lightsail) · web.tf(S3+CloudFront) · ops.tf(백업·배포 권한·비용 알림). 절차는 docs/runbook.md
terraform {
  required_version = ">= 1.9"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}
