#!/bin/sh
set -eu
repo=https://github.com/Wuerike/mirai
tag=${1:-}
if [ -z "$tag" ]; then
  url=$(curl -fsSL -o /dev/null -w '%{url_effective}' "$repo/releases/latest")
  tag=${url##*/}
fi
if ! printf '%s\n' "$tag" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$'; then
  echo "Use uma versão publicada, por exemplo v0.1.0." >&2
  exit 1
fi
[ "$(uname -s):$(uname -m)" = Linux:x86_64 ] || { echo "Plataforma sem instalador publicado." >&2; exit 1; }
command -v apt-get >/dev/null || { echo "O instalador requer apt-get." >&2; exit 1; }
asset=Mirai-${tag#v}-linux-x64.deb
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
base=$repo/releases/download/$tag
curl -fL --retry 3 -o "$work/$asset" "$base/$asset"
curl -fsSL --retry 3 -o "$work/SHA256SUMS" "$base/SHA256SUMS"
expected=$(awk -v file="$asset" '$2 == file {print $1}' "$work/SHA256SUMS")
actual=$(sha256sum "$work/$asset")
[ "${actual%% *}" = "$expected" ] || { echo "Falha na verificação SHA-256." >&2; exit 1; }
account=${MIRAI_SERVICE_USER:-${SUDO_USER:-$(id -un)}}
if [ "$account" = root ]; then
  printf 'Conta que executará o Mirai: ' >&2
  read -r account </dev/tty
fi
if [ "$(id -u)" = 0 ]; then
  MIRAI_SERVICE_USER="$account" apt-get install "$work/$asset"
else
  sudo env MIRAI_SERVICE_USER="$account" MIRAI_WORKSPACE_ROOT="${MIRAI_WORKSPACE_ROOT:-}" apt-get install "$work/$asset"
fi
