# Terraform 뼈대. 실제 리소스(S3, CloudFront, 서버, SSM, Budgets)는 배포 작업에서 추가한다. (ADR-0001)
terraform {
  required_version = ">= 1.9"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}
