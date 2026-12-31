#!/bin/sh
set -eu
product=$1
output=$2
version=$3
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/DEBIAN" "$stage/opt/mirai" "$stage/usr/share/applications" "$stage/usr/bin"
cp -a "$product/." "$stage/opt/mirai/"
# mktemp -d is 0700 and cp -a copies the product dir mode; installed dirs must be world-readable
chmod 755 "$stage"
chmod -R go-w,a+rX "$stage/opt/mirai"
chmod 755 "$stage/opt/mirai/resources/app/desktop/linux-update.cjs"
chmod 4755 "$stage/opt/mirai/chrome-sandbox"
ln -s /opt/mirai/Mirai "$stage/usr/bin/mirai"
install -Dm644 "$product/resources/app/desktop/icons/midori-dark/mirai.svg" "$stage/usr/share/icons/hicolor/scalable/apps/dev.mirai.svg"
install -Dm644 "$product/resources/app/desktop/icons/midori-dark/mirai.png" "$stage/usr/share/icons/hicolor/512x512/apps/dev.mirai.png"
cat > "$stage/usr/share/applications/dev.mirai.desktop" <<'DESKTOP'
[Desktop Entry]
Type=Application
Name=Mirai
Comment=Área de trabalho para agentes de código
Exec=/opt/mirai/Mirai
Icon=dev.mirai
Terminal=false
Categories=Development;
DESKTOP
cat > "$stage/DEBIAN/control" <<CONTROL
Package: mirai
Version: $version
Architecture: amd64
Maintainer: Wuerike <Wuerike@users.noreply.github.com>
Section: devel
Priority: optional
Depends: libasound2t64 | libasound2, libatk-bridge2.0-0, libatk1.0-0, libc6, libcairo2, libcups2, libdbus-1-3, libdrm2, libexpat1, libgbm1, libglib2.0-0, libgtk-3-0, libnspr4, libnss3, libpango-1.0-0, libx11-6, libxcb1, libxcomposite1, libxdamage1, libxext6, libxfixes3, libxkbcommon0, libxrandr2, python3-gi, xdg-desktop-portal, zenity, xdg-utils, pkexec | policykit-1
Homepage: https://github.com/Wuerike/mirai
Description: Área de trabalho para agentes de código e repositórios Git
CONTROL
install -m755 "$(dirname "$0")/postinst" "$stage/DEBIAN/postinst"
dpkg-deb --build --root-owner-group -Zgzip -z3 "$stage" "$output/Mirai-$version-linux-x64.deb"
