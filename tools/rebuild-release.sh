#!/usr/bin/env bash
# Download the pinned official x64 inputs, verify them, and build both local patch packages.
set -euo pipefail
root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
version="$(sed -n "s/^const supported = '\([0-9.]*\)';$/\1/p" "$root/tools/build.cjs")"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo '找不到鎖定的上游版本。' >&2; exit 1; }
out="${1:-$root/builds/$version/reproduced}"
seven_zip="${SEVEN_ZIP:-7z}"
for cmd in curl openssl sha256sum tar node npm "$seven_zip"; do command -v "$cmd" >/dev/null; done
mkdir -p -- "$(dirname -- "$out")"
mkdir -- "$out" # Refuse an existing directory, including previous builds.
out="$(cd -- "$out" && pwd)"
temp="$(mktemp -d "$(dirname -- "$out")/.t3zh-input.XXXXXXXX")"
trap 'rm -rf -- "$temp"' EXIT
export TMPDIR="$temp"
base="https://github.com/pingdotgg/t3code/releases/download/v$version"
win="T3-Code-$version-x64.exe"
linux="t3-$version-linux-x64.tar.gz"
for asset in "$win" latest.yml "$linux" SHA256SUMS; do
  curl --proto '=https' --proto-redir '=https' --fail --location --silent --show-error --retry 2 \
    --connect-timeout 20 --max-time 600 --output "$temp/$asset" "$base/$asset"
done
win_sum="$(awk -v asset="$win" '$1=="-" && $2=="url:" {matchfile=($3==asset); next} matchfile && $1=="sha512:" {print $2;exit}' "$temp/latest.yml")"
[[ -n "$win_sum" && "$(openssl dgst -sha512 -binary "$temp/$win" | openssl base64 -A)" == "$win_sum" ]] || { echo 'Windows 官方安裝檔校驗失敗。' >&2; exit 1; }
linux_sum="$(awk -v asset="$linux" '$2==asset {print $1}' "$temp/SHA256SUMS")"
[[ "$linux_sum" =~ ^[0-9a-f]{64}$ ]] || { echo '找不到 Linux 官方雜湊。' >&2; exit 1; }
printf '%s  %s\n' "$linux_sum" "$temp/$linux" | sha256sum --check -
"$seven_zip" x "$temp/$win" "-o$temp/nsis" '*/app-64.7z' -y >/dev/null
"$seven_zip" x "$temp/nsis/\$PLUGINSDIR/app-64.7z" "-o$temp/win" 'resources/app.asar*' 'resources/server.asar*' -y >/dev/null
mkdir "$temp/linux"
tar -xzf "$temp/$linux" -C "$temp/linux" --strip-components=1
npm ci --prefix "$root/tools" --cache "$temp/npm"
node "$root/tools/build.cjs" "$temp/win/resources" "$out/windows-x64"
node "$root/tools/buildLinux.cjs" "$temp/linux" "$temp/win/resources" "$out/windows-x64" "$out/linux-x64"
# Exercise the patched SEA with the release's native dependencies, never an installed environment.
mkdir "$temp/device-runtime" "$temp/test-home"
ln -s "$out/linux-x64/t3" "$temp/device-runtime/t3"
ln -s "$temp/linux/node_modules" "$temp/device-runtime/node_modules"
HOME="$temp/test-home" T3CODE_HOME="$temp/test-home/.t3" \
  T3_ZH_TEST_SERVER_ASAR="$out/windows-x64/server.asar" T3_ZH_DEVICE_CLIENT="$temp/linux/client" \
  T3_ZH_DEVICE_RUNTIME="$temp/device-runtime" npm test --prefix "$root/tools"
printf 'Windows 與 Linux x64 補丁已建置：%s\n' "$out"
