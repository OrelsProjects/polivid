#!/usr/bin/env bash
# One-time setup for the PoliVid worker instance (Ubuntu 24.04). Runs as EC2 user data at first boot,
# and is safe to run again. Code arrives later through deploy/worker/release.sh.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

log() { echo "[bootstrap] $*"; }

# 2 GB of swap, so a Remotion render on a small instance slows down instead of being killed.
if ! swapon --show | grep -q /swapfile; then
  log "Adding swap"
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

log "Installing packages"
apt-get update -y
apt-get install -y ca-certificates curl gnupg ffmpeg unzip \
  fonts-noto-core fonts-noto-color-emoji \
  libnss3 libdbus-1-3 libatk1.0-0t64 libatk-bridge2.0-0t64 libasound2t64 libxrandr2 libxkbcommon0 \
  libxfixes3 libxcomposite1 libxdamage1 libgbm1 libcups2t64 libcairo2 libpango-1.0-0

if ! command -v node >/dev/null || [[ "$(node -v)" != v24* ]]; then
  log "Installing Node 24"
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi

# Twin Video's clip check finds and matches faces with OpenCV (YuNet and SFace) in its own Python.
# The models are pinned by hash in lib/twin/clip-check.ts and downloaded here once.
log "Installing the face check"
apt-get install -y python3-venv
if [[ ! -x /opt/polivid/py/bin/python ]]; then
  mkdir -p /opt/polivid
  python3 -m venv /opt/polivid/py
fi
/opt/polivid/py/bin/pip install --quiet --upgrade "opencv-python-headless==4.10.0.84" "numpy<3"
mkdir -p /opt/polivid/models
fetch_model() {
  local file="$1" url="$2" sha="$3"
  if [[ -f "/opt/polivid/models/$file" ]] && echo "$sha  /opt/polivid/models/$file" | sha256sum -c --status; then return; fi
  curl -fsSL -o "/opt/polivid/models/$file.part" "$url"
  echo "$sha  /opt/polivid/models/$file.part" | sha256sum -c --status
  mv "/opt/polivid/models/$file.part" "/opt/polivid/models/$file"
}
fetch_model yunet.onnx https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx 8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4
fetch_model sface.onnx https://github.com/opencv/opencv_zoo/raw/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx 0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79

if ! command -v aws >/dev/null; then
  log "Installing the AWS CLI"
  snap install aws-cli --classic
fi

id polivid >/dev/null 2>&1 || useradd --system --create-home --home-dir /home/polivid --shell /usr/sbin/nologin polivid
mkdir -p /opt/polivid/releases /etc/polivid
chown -R polivid:polivid /opt/polivid
chgrp polivid /etc/polivid
chmod 750 /etc/polivid

cat > /etc/systemd/system/polivid-worker.service <<'UNIT'
[Unit]
Description=PoliVid worker (videos and productions)
After=network-online.target
Wants=network-online.target
ConditionPathExists=/opt/polivid/current/scripts/worker.ts

[Service]
User=polivid
Group=polivid
WorkingDirectory=/opt/polivid/current
EnvironmentFile=/etc/polivid/worker.env
Environment=NODE_ENV=production
Environment=NODE_OPTIONS=--max-old-space-size=1280
ExecStart=/opt/polivid/current/node_modules/.bin/tsx --require ./scripts/server-only-stub.cjs scripts/worker.ts
Restart=always
RestartSec=5
KillSignal=SIGTERM
TimeoutStopSec=30

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable polivid-worker.service
log "Done. Deploy code with scripts/deploy-worker.sh from your machine."
