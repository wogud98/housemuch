# 백엔드 서버 1대(Lightsail): Docker Compose로 api·worker·db·redis·Caddy (ADR-0001, infra/docker-compose.prod.yml)

resource "aws_lightsail_key_pair" "deploy" {
  name       = "housemuch-deploy"
  public_key = var.ssh_public_key
}

resource "aws_lightsail_instance" "server" {
  name              = "housemuch"
  availability_zone = "${var.region}a"
  blueprint_id      = var.blueprint_id
  bundle_id         = var.bundle_id
  key_pair_name     = aws_lightsail_key_pair.deploy.name
  # 처음 켤 때 한 번: 스왑 2GB, Docker 설치, /opt/housemuch 준비
  user_data = file("${path.module}/user_data.sh")
  tags = {
    Name = "housemuch"
  }
  # user_data는 처음 켤 때만 쓰인다. 바꿔도 서버를 다시 만들지 않는다(바꾼 내용은 서버에 직접 적용하거나 새 서버에서)
  lifecycle {
    ignore_changes = [user_data]
  }
}

# 고정 IP: 서버를 다시 만들어도 주소(=CloudFront가 찾아가는 이름)가 바뀌지 않게. 인스턴스에 붙어 있으면 무료
resource "aws_lightsail_static_ip" "server" {
  name = "housemuch-ip"
}

resource "aws_lightsail_static_ip_attachment" "server" {
  static_ip_name = aws_lightsail_static_ip.server.name
  instance_name  = aws_lightsail_instance.server.name
}

# 방화벽: SSH(키로만 로그인, 배포 작업이 GitHub에서 접속), HTTP(인증서 발급), HTTPS(CloudFront → Caddy)
resource "aws_lightsail_instance_public_ports" "server" {
  instance_name = aws_lightsail_instance.server.name

  port_info {
    protocol  = "tcp"
    from_port = 22
    to_port   = 22
    # 기본값을 적어 둔다(안 적으면 매번 다시 만들자는 차이가 생김)
    cidrs      = ["0.0.0.0/0"]
    ipv6_cidrs = ["::/0"]
  }
  port_info {
    protocol  = "tcp"
    from_port = 80
    to_port   = 80
    # 기본값을 적어 둔다(안 적으면 매번 다시 만들자는 차이가 생김)
    cidrs      = ["0.0.0.0/0"]
    ipv6_cidrs = ["::/0"]
  }
  port_info {
    protocol  = "tcp"
    from_port = 443
    to_port   = 443
    # 기본값을 적어 둔다(안 적으면 매번 다시 만들자는 차이가 생김)
    cidrs      = ["0.0.0.0/0"]
    ipv6_cidrs = ["::/0"]
  }
}

locals {
  # 도메인이 없을 때 CloudFront가 찾아갈 서버 이름: 고정 IP를 sslip.io 이름으로(3.35.1.2 → 3-35-1-2.sslip.io).
  # Caddy가 이 이름으로 Let's Encrypt 인증서를 받아 CloudFront ↔ 서버 구간도 HTTPS가 된다.
  origin_host = "${replace(aws_lightsail_static_ip.server.ip_address, ".", "-")}.sslip.io"
}
