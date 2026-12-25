#!/bin/sh
set -eu
repo=https://github.com/Wuerike/mirai
os=$(uname -s)
arch=$(uname -m)
case "$os:$arch" in
  Linux:x86_64)
    if command -v apt-get >/dev/null; then target=linux-x64.deb
    else target=linux-x64.AppImage
    fi ;;
  Darwin:arm64) target=macos-arm64.pkg ;;
  Darwin:x86_64)
    # A terminal running under Rosetta reports x86_64 on Apple silicon.
    if [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || true)" = 1 ]; then
      target=macos-arm64.pkg
    else
      target=macos-x64.pkg
    fi ;;
  MINGW*:x86_64|MSYS*:x86_64|CYGWIN*:x86_64) target=windows-x64.exe ;;
  *) echo "Não há instalador do Mirai para $os ($arch)." >&2; exit 1 ;;
esac
tag=${1:-}
if [ -z "$tag" ]; then
  url=$(curl -fsSL -o /dev/null -w '%{url_effective}' "$repo/releases/latest")
  tag=${url##*/}
fi
if ! printf '%s\n' "$tag" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$'; then
  echo "Use uma versão publicada, por exemplo v0.1.0." >&2
  exit 1
fi
asset=Mirai-${tag#v}-$target
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
base=$repo/releases/download/$tag
curl -fsSL --retry 3 -o "$work/SHA256SUMS" "$base/SHA256SUMS"
expected=$(awk -v file="$asset" '$2 == file {print $1}' "$work/SHA256SUMS")
[ -n "$expected" ] || { echo "A release $tag não inclui $asset." >&2; exit 1; }
curl -fL --retry 3 -o "$work/$asset" "$base/$asset"
case "$target" in
  *.pkg) actual=$(shasum -a 256 "$work/$asset") ;;
  *) actual=$(sha256sum "$work/$asset") ;;
esac
[ "${actual%% *}" = "$expected" ] || { echo "Falha na verificação SHA-256." >&2; exit 1; }
case "$target" in
  *.AppImage)
    destination="$HOME/.local/bin"
    mkdir -p "$destination"
    chmod 755 "$work/$asset"
    mv -T "$work/$asset" "$destination/Mirai.AppImage"
    echo "Para abrir o Mirai, execute ~/.local/bin/Mirai.AppImage"
    exit 0 ;;
  *.exe) "$work/$asset"; exit 0 ;;
  *.pkg)
    if [ "$(id -u)" = 0 ]; then /usr/sbin/installer -pkg "$work/$asset" -target /
    else sudo /usr/sbin/installer -pkg "$work/$asset" -target /; fi
    exit 0 ;;
esac
account=${MIRAI_SERVICE_USER:-${SUDO_USER:-$(id -un)}}
if [ "$account" = root ]; then
  printf 'Conta que executará o Mirai: ' >&2
  read -r account </dev/tty
fi
install_package() {
  if [ "$(id -u)" = 0 ]; then
    MIRAI_SERVICE_USER="$account" apt-get install "$work/$asset"
  else
    sudo env MIRAI_SERVICE_USER="$account" MIRAI_WORKSPACE_ROOT="${MIRAI_WORKSPACE_ROOT:-}" apt-get install "$work/$asset"
  fi
}

# When the script arrives over a pipe, let APT read confirmations from the terminal.
if [ ! -t 0 ] && ( : </dev/tty ) 2>/dev/null; then
  install_package </dev/tty
else
  install_package
fi
