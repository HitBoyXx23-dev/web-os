#!/usr/bin/env bash
set -euo pipefail

fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
warn() { printf 'WARNING: %s\n' "$*" >&2; }

command -v docker >/dev/null 2>&1 || fail "Docker is not installed."
docker compose version >/dev/null 2>&1 || fail "Docker Compose v2 is required."
[[ -c /dev/kvm ]] || fail "/dev/kvm is missing. Enable nested virtualization or use a KVM-capable host."
[[ -c /dev/net/tun ]] || fail "/dev/net/tun is missing."
command -v awk >/dev/null 2>&1 || fail "awk is required."
if [[ -f .env ]] && grep -q '^WINDOWS_PASSWORD=REPLACE_WITH_A_LONG_UNIQUE_PASSWORD

mem_kb=$(awk '/MemAvailable:/ {print $2}' /proc/meminfo)
mem_gb=$((mem_kb / 1024 / 1024))
(( mem_gb >= 8 )) || warn "Only ${mem_gb} GiB RAM available. Windows is configured for 6 GiB; 8 GiB+ host RAM is recommended."
disk_gb=$(df -BG . | awk 'NR==2 {gsub(/G/,"",$4); print $4}')
(( disk_gb >= 110 )) || warn "Only ${disk_gb} GiB free. Allow at least 110 GiB for the guest disk and installer/cache."
if command -v kvm-ok >/dev/null 2>&1; then
  kvm-ok || fail "KVM acceleration check failed."
fi
printf 'Host checks passed. Available RAM: %s GiB; free disk: %s GiB.\n' "$mem_gb" "$disk_gb"
printf 'Next: cp .env.example .env, edit .env, then docker compose up -d.\n'
 .env; then
  fail "Change WINDOWS_PASSWORD in .env before starting the VM."
fi

mem_kb=$(awk '/MemAvailable:/ {print $2}' /proc/meminfo)
mem_gb=$((mem_kb / 1024 / 1024))
(( mem_gb >= 8 )) || warn "Only ${mem_gb} GiB RAM available. Windows is configured for 6 GiB; 8 GiB+ host RAM is recommended."
disk_gb=$(df -BG . | awk 'NR==2 {gsub(/G/,"",$4); print $4}')
(( disk_gb >= 110 )) || warn "Only ${disk_gb} GiB free. Allow at least 110 GiB for the guest disk and installer/cache."
if command -v kvm-ok >/dev/null 2>&1; then
  kvm-ok || fail "KVM acceleration check failed."
fi
printf 'Host checks passed. Available RAM: %s GiB; free disk: %s GiB.\n' "$mem_gb" "$disk_gb"
printf 'Next: cp .env.example .env, edit .env, then docker compose up -d.\n'
