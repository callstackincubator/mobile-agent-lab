#!/usr/bin/env bash
set -euo pipefail
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64 ANDROID_HOME=/opt/android-sdk CI=1 NODE_ENV=development
cd wallet/android
# ADC forwards localhost:8081 over the device connection. A stock emulator's
# default 10.0.2.2 points to the provider host, which isn't running Metro.
app=app/src/main/java/com/expoexplore/example/wallet/MainApplication.kt
sed -i '/super.onCreate()/a\    if (BuildConfig.DEBUG) android.preference.PreferenceManager.getDefaultSharedPreferences(this).edit().putString("debug_http_host", "127.0.0.1:8081").apply()' "$app"
./gradlew :app:assembleDebug -PreactNativeArchitectures=arm64-v8a,x86_64 --max-workers=6 --console=plain
./gradlew --stop
