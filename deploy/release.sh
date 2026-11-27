#!/usr/bin/env bash
# Restricted SSH entrypoint, owned by root outside the application volume.
set -euo pipefail
umask 077
cd /opt/kenh-studio
exec 9>release.lock
flock -w 30 9
digest=${SSH_ORIGINAL_COMMAND:-}
[[ "$digest" =~ ^sha256:[a-f0-9]{64}$ ]] || exit 64
registry=ghcr.io
image="$registry/tuyentran2k1213/tool@$digest"
export DOCKER_CONFIG
DOCKER_CONFIG=$(mktemp -d)
trap 'rm -f "$DOCKER_CONFIG/config.json"; rmdir "$DOCKER_CONFIG" || true' EXIT
docker login "$registry" -u Tuyentran2k1213 --password-stdin >/dev/null
docker_root=$(docker info --format '{{.DockerRootDir}}')
free_kib=$(df -Pk "$docker_root" | awk 'END{print $4}')
if (( free_kib < 6 * 1024 * 1024 )); then
  echo 'Less than 6 GiB free on the Docker filesystem; release deferred.' >&2
  exit 1
fi
docker pull "$image"
compose=(docker compose --project-name kenh-studio-prod -f /opt/kenh-studio/compose.yaml)
previous=$(cat current-image 2>/dev/null || true)
older=$(cat previous-image 2>/dev/null || true)
activate(){
  STUDIO_IMAGE="$1" "${compose[@]}" up -d --no-build --pull never --wait --wait-timeout 100 studio &&
    curl -fsS --max-time 5 -H 'Host: tool.allinonecr7.com' http://127.0.0.1:14317/health | grep -q '"ok":true'
}
if ! activate "$image"; then
  if [[ "$previous" && "$previous" != "$image" ]]; then
    activate "$previous" || { echo 'Rollback health check failed' >&2; exit 1; }
  fi
  exit 1
fi
if [[ "$previous" && "$previous" != "$image" ]]; then printf '%s\n' "$previous" > previous-image; fi
printf '%s\n' "$image" > current-image.tmp
mv -f current-image.tmp current-image
if [[ "$older" =~ ^ghcr\.io/tuyentran2k1213/tool@sha256:[a-f0-9]{64}$ && "$older" != "$image" && "$older" != "$previous" ]]; then
  docker image rm "$older" >/dev/null || echo 'Older studio image retained by Docker.' >&2
fi
printf 'Healthy: %s\n' "$image"
