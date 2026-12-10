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
case "$(uname -s):$(uname -m)" in
  Linux:x86_64)
    command -v apt-get >/dev/null || { echo "O instalador Linux requer apt-get." >&2; exit 1; }
    asset=Mirai-${tag#v}-linux-x64.deb ;;
  Darwin:arm64) asset=Mirai-${tag#v}-macos-arm64.pkg ;;
  *) echo "Plataforma sem instalador publicado." >&2; exit 1 ;;
esac
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
base=$repo/releases/download/$tag
curl -fL --retry 3 -o "$work/$asset" "$base/$asset"
curl -fsSL --retry 3 -o "$work/SHA256SUMS" "$base/SHA256SUMS"
expected=$(awk -v file="$asset" '$2 == file {print $1}' "$work/SHA256SUMS")
case "$asset" in
  *.deb) checksum=sha256sum ;;
  *.pkg) checksum=shasum ;;
esac
if [ "$checksum" = shasum ]; then
  actual=$(shasum -a 256 "$work/$asset")
else
  actual=$(sha256sum "$work/$asset")
fi
[ "${actual%% *}" = "$expected" ] || { echo "Falha na verificação SHA-256." >&2; exit 1; }
case "$asset" in
  *.deb) sudo apt-get install "$work/$asset" ;;
  *.pkg) sudo /usr/sbin/installer -pkg "$work/$asset" -target / ;;
esac
