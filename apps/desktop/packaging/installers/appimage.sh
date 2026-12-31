#!/bin/sh
set -eu
product=$1
output=$2
version=$3
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
appdir="$stage/AppDir"
image="$stage/Mirai-$version-linux-x64.AppImage"
curl --fail --location --retry 3 -o "$image" \
  https://github.com/AppImage/type2-runtime/releases/download/20251108/runtime-x86_64
echo "2fca8b443c92510f1483a883f60061ad09b46b978b2631c807cd873a47ec260d  $image" | sha256sum -c -

cp -a "$product" "$appdir"
cd "$appdir"
# Only the portable copy uses manual updates. Keep the deb configuration intact.
node --input-type=module <<'JS'
import { readFileSync, writeFileSync } from 'node:fs'
const file='resources/app/desktop/update.json'
const config=JSON.parse(readFileSync(file))
writeFileSync(file,JSON.stringify({...config,manualInstall:true}))
JS
ln -s Mirai AppRun
cp resources/app/desktop/icons/midori-dark/mirai.png dev.mirai.png
ln -s dev.mirai.png .DirIcon
cat > dev.mirai.desktop <<'DESKTOP'
[Desktop Entry]
Type=Application
Name=Mirai
Exec=Mirai
Icon=dev.mirai
Terminal=false
Categories=Development;
DESKTOP
mksquashfs . "$stage/app.squashfs" -noappend -all-root -comp gzip -no-progress
cat "$stage/app.squashfs" >> "$image"
chmod 755 "$image"
mv "$image" "$output/"
