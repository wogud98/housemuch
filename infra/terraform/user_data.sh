#!/bin/sh
# Lightsail 서버를 처음 켤 때 한 번 실행된다(root). 앱은 배포 작업(.github/workflows/deploy.yml)이 올린다.
# Lightsail은 자기 초기화 스크립트 뒤에 이 내용을 붙여 sh(dash)로 돌린다: bash 전용 문법(pipefail 등)을 쓰지 않는다.
set -eux

# 1GB 서버라 스왑 2GB를 둔다(메모리가 잠깐 넘쳐도 프로세스가 강제 종료되지 않게). 평소엔 거의 쓰지 않게 swappiness 10
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
echo 'vm.swappiness=10' > /etc/sysctl.d/99-housemuch.conf
sysctl --system

# Docker와 Compose(우분투 저장소 패키지)
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io docker-compose-v2 unattended-upgrades
systemctl enable --now docker
usermod -aG docker ubuntu

# SSH: 키로만, root 로그인 금지, 인증 시도 3회(2026-11-25 보안 점검)
printf 'PermitRootLogin no\nPasswordAuthentication no\nKbdInteractiveAuthentication no\nMaxAuthTries 3\n' > /etc/ssh/sshd_config.d/99-housemuch.conf
systemctl reload ssh || true

# 보안 업데이트 자동 설치
dpkg-reconfigure -f noninteractive unattended-upgrades

# 앱 폴더: 배포 작업이 compose 파일·Caddyfile·.env를 여기에 올린다
mkdir -p /opt/housemuch
chown ubuntu:ubuntu /opt/housemuch
chmod 750 /opt/housemuch
