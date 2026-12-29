#!/usr/bin/env bash
# Run only on a fresh amd64 Ubuntu sandbox, after accepting Google's Android SDK terms.
# Tools and archive roots from https://dl.google.com/android/repository/repository2-3.xml.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y --no-install-recommends openjdk-17-jdk-headless zip unzip curl ca-certificates
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
fetch() {
  curl -fsSL --retry 2 --max-time 80 "https://dl.google.com/android/repository/$1" -o "$1"
  echo "$2  $1" | sha256sum --check -
  unzip -q "$1"
}
fetch platform-35_r02.zip 0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0
fetch build-tools_r35_linux.zip bd3a4966912eb8b30ed0d00b0cda6b6543b949d5ffe00bea54c04c81e1561d88
mkdir -p /opt/android-sdk/{platforms,build-tools}
mv android-35 /opt/android-sdk/platforms/android-35
mv android-15 /opt/android-sdk/build-tools/35.0.0
