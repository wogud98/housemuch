provider "aws" {
  region = var.region

  # 모든 리소스에 붙는 태그. 비용 확인과 정리(terraform destroy) 때 하우스머치 리소스를 구분한다.
  default_tags {
    tags = {
      Project = "housemuch"
      Managed = "terraform"
    }
  }
}
