#!/usr/bin/env bash
set -euo pipefail
umask 022

app_dir=/opt/knowterra
env_file=/etc/knowterra/knowterra.env
swap_file=/swapfile-knowterra

fail() { printf '%s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || fail 'Run with sudo.'
# shellcheck source=/etc/os-release
. /etc/os-release
[[ $ID == ubuntu && $VERSION_ID == 24.04 ]] || fail 'This installer targets Ubuntu 24.04.'
[[ $# -le 1 && ( $# -eq 0 || $1 == --swap-only ) ]] || fail 'Usage: setup_ubuntu_ecs.sh [--swap-only]'
if [[ $# -eq 0 ]]; then
    [[ -f $app_dir/frontend/dist/index.html && -d $app_dir/frontend/dist/assets ]] ||
        fail 'Transfer the prebuilt frontend/dist from the development machine before running setup.'
    [[ -f $app_dir/backend/requirements.txt && -f $app_dir/requirements.txt ]] ||
        fail 'Transfer the application release into /opt/knowterra.'
    [[ -s $env_file ]] || fail 'Configure /etc/knowterra/knowterra.env before running setup.'
    [[ $(stat -c '%a:%u' "$env_file") == 600:0 ]] || fail 'The environment file must be root-owned and mode 0600.'
    if grep -qE '^KNOWTERRA_(MODEL_[A-Z_]+|FAST_MODEL_NAME|API_KEY|DATABASE_URL|OBS_[A-Z_]+)=.*REPLACE_' "$env_file"; then
        fail 'Replace production environment placeholders before running setup.'
    fi
fi

exec 9>/run/lock/knowterra-setup.lock
flock -n 9 || fail 'Another KnowTerra setup is in progress.'

active_swap=$(swapon --show --bytes --noheadings --output SIZE | awk '{total += $1} END {printf "%.0f", total}')
if (( active_swap < 2147483648 )); then
    [[ ! -L $swap_file ]] || fail 'The KnowTerra swap path must not be a symlink.'
    if [[ ! -e $swap_file ]]; then
        available=$(df -PB1 / | awk 'NR == 2 {print $4}')
        (( available >= 3221225472 )) || fail 'Free at least 3 GiB on / before allocating the 2 GiB swap file.'
        staging=$(mktemp /swapfile-knowterra.XXXXXX)
        trap 'rm -f -- "$staging"' EXIT
        dd if=/dev/zero of="$staging" bs=1M count=2048 status=none
        chmod 600 "$staging"
        mkswap "$staging" >/dev/null
        mv -- "$staging" "$swap_file"
        trap - EXIT
    fi
    [[ -f $swap_file && $(stat -c '%s' "$swap_file") -ge 2147483648 ]] ||
        fail 'Existing /swapfile-knowterra is invalid or smaller than 2 GiB.'
    chmod 600 "$swap_file"
    if ! swapon --show --noheadings --output NAME | grep -Fxq "$swap_file"; then
        swapon "$swap_file"
    fi
fi
if swapon --show --noheadings --output NAME | grep -Fxq "$swap_file" &&
   ! awk -v file="$swap_file" '$1 == file && $3 == "swap" { found = 1 } END { exit !found }' /etc/fstab; then
    printf '%s none swap sw 0 0\n' "$swap_file" >> /etc/fstab
fi

if [[ $# -eq 1 ]]; then
    swapon --show
    exit 0
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends ca-certificates curl python3 python3-venv

if ! getent passwd knowterra >/dev/null; then
    useradd --system --user-group --home-dir "$app_dir" --shell /usr/sbin/nologin knowterra
fi
install -d -m 0750 -o knowterra -g knowterra "$app_dir/.data"
python3 -m venv "$app_dir/.venv"
"$app_dir/.venv/bin/python" -m pip install --no-cache-dir --only-binary=:all: -r "$app_dir/backend/requirements.txt"

cat > /etc/systemd/system/knowterra.service <<'UNIT'
[Unit]
Description=KnowTerra
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=knowterra
Group=knowterra
WorkingDirectory=/opt/knowterra
EnvironmentFile=/etc/knowterra/knowterra.env
Environment=PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
ExecStart=/opt/knowterra/.venv/bin/python -m uvicorn knowterra.main:app --app-dir backend --host 127.0.0.1 --port 8765 --workers 1 --timeout-graceful-shutdown 45
Restart=on-failure
RestartSec=5s
TimeoutStopSec=60s
MemoryAccounting=yes
MemoryHigh=560M
MemoryMax=680M
MemorySwapMax=512M
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=/opt/knowterra/.data

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable knowterra.service
systemctl restart knowterra.service
for ((attempt=1; attempt<=30; attempt++)); do
    if curl --fail --silent --max-time 3 --output /dev/null http://127.0.0.1:8765/api/status; then
        printf '%s\n' 'KnowTerra is responding on 127.0.0.1:8765.'
        exit 0
    fi
    sleep 2
done
fail 'Startup probe failed. Check journalctl -u knowterra.service -n 100 --no-pager.'
