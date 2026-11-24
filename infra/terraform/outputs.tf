# terraform apply 뒤 GitHub 저장소 설정(Variables)에 옮겨 적을 값들 (docs/runbook.md)

output "public_url" {
  description = "서비스 주소(화면). GitHub 변수 PUBLIC_URL"
  value       = "https://${aws_cloudfront_distribution.web.domain_name}"
}

output "distribution_id" {
  description = "GitHub 변수 DISTRIBUTION_ID(배포 뒤 캐시 비우기)"
  value       = aws_cloudfront_distribution.web.id
}

output "web_bucket" {
  description = "GitHub 변수 WEB_BUCKET(화면 파일·지도 타일)"
  value       = aws_s3_bucket.web.bucket
}

output "backup_bucket" {
  description = "GitHub 변수 BACKUP_BUCKET(DB 백업)"
  value       = aws_s3_bucket.backup.bucket
}

output "server_ip" {
  description = "GitHub 변수 SERVER_HOST(SSH 접속)"
  value       = aws_lightsail_static_ip.server.ip_address
}

output "origin_host" {
  description = "GitHub 변수 ORIGIN_HOST(Caddy 인증서 이름, CloudFront가 찾아가는 서버 이름)"
  value       = local.origin_host
}

output "deploy_role_arn" {
  description = "GitHub 변수 AWS_ROLE_ARN(배포 작업이 받는 임시 권한)"
  value       = aws_iam_role.deploy.arn
}
