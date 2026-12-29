#!/usr/bin/env bash
# Один раз настроить новый сервер (Ubuntu 24.04), под root:
#   DEPLOY_PUBLIC_KEY='ssh-ed25519 …' bash setup-server.sh
# Повторный запуск безопасен. Дальше — по deploy/README.md.
set -euo pipefail
: "${DEPLOY_PUBLIC_KEY:?открытый ключ, которым GitHub Actions заходит на сервер}"
HOME_DIR=/opt/chessberry
REPO=https://github.com/vlasevsky/chess-huess.git

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y docker.io docker-compose-v2 git age rclone ufw unattended-upgrades
systemctl enable --now docker unattended-upgrades

# Запас, если памяти на минуту не хватит.
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443 && ufw --force enable

id deploy > /dev/null 2>&1 || useradd --create-home --shell /bin/bash deploy
usermod -aG docker deploy
install -d -o deploy -g deploy -m 750 "$HOME_DIR"
[ -d "$HOME_DIR/repo" ] || sudo -u deploy git clone -q --branch main-sandbox "$REPO" "$HOME_DIR/repo"

# Ключ умеет только выкладывать коммит: ни консоли, ни проброса портов.
install -d -o deploy -g deploy -m 700 /home/deploy/.ssh
echo "command=\"$HOME_DIR/repo/deploy/deploy.sh\",restrict $DEPLOY_PUBLIC_KEY" > /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys && chmod 600 /home/deploy/.ssh/authorized_keys

# Вход только по ключу. Если ключа root нет, вход по паролю оставляем: иначе на сервер не попасть.
if [ -s /root/.ssh/authorized_keys ]; then
  echo 'PasswordAuthentication no' > /etc/ssh/sshd_config.d/00-chessberry.conf
  sshd -t && systemctl reload ssh
else
  echo 'ВНИМАНИЕ: у root нет SSH-ключа, вход по паролю не отключён.' >&2
fi

cat > /etc/systemd/system/chessberry-backup.service <<UNIT
[Unit]
Description=Копия базы ChessBerry
After=docker.service network-online.target
[Service]
Type=oneshot
User=deploy
ExecStart=$HOME_DIR/repo/deploy/backup.sh
UNIT
cat > /etc/systemd/system/chessberry-backup.timer <<UNIT
[Unit]
Description=Копия базы ChessBerry раз в 6 часов
[Timer]
OnCalendar=*-*-* 00/6:15:00
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
echo "Готово. Дальше: $HOME_DIR/.env по образцу repo/deploy/.env.example, первая выкладка и включение копий — deploy/README.md."
