#!/usr/bin/env bash
# Adapted from callstackincubator/device-router-ci-examples (MIT, see android/LICENSE).
set -euo pipefail

tools="${ANDROID_HOME:?Set ANDROID_HOME to your Android SDK}/build-tools/${ANDROID_BUILD_TOOLS:-35.0.0}"
sdk="$ANDROID_HOME/platforms/android-${ANDROID_PLATFORM:-35}/android.jar"
mkdir -p build
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

javac -proc:none -encoding UTF-8 --release 8 -classpath "$sdk" -d "$work/classes" android/MainActivity.java
jar cf "$work/classes.jar" -C "$work/classes" .
"$tools/d8" --min-api 26 --lib "$sdk" --output "$work" "$work/classes.jar"
"$tools/aapt2" link -I "$sdk" --manifest android/AndroidManifest.xml -o "$work/base.apk"
(cd "$work" && zip -q base.apk classes.dex)
"$tools/zipalign" 4 "$work/base.apk" "$work/aligned.apk"

# Use a fresh signing identity for each isolated build.
keytool -genkeypair -keystore "$work/debug.jks" -alias wallet -storepass android \
  -keypass android -keyalg RSA -validity 30 -dname CN=Wallet
"$tools/apksigner" sign --ks "$work/debug.jks" --ks-pass pass:android \
  --out "$work/Wallet.apk" "$work/aligned.apk"
"$tools/apksigner" verify "$work/Wallet.apk"
cp "$work/Wallet.apk" build/Wallet.apk
