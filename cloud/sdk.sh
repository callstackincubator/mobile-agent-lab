set -eu
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y --no-install-recommends openjdk-17-jdk-headless zip unzip curl ca-certificates
mkdir -p /opt/android-sdk/{licenses,cmdline-tools}
cp android-sdk-license /opt/android-sdk/licenses/
curl -fsSL --retry 2 https://dl.google.com/android/repository/commandlinetools-linux-17093898_latest.zip -o /tmp/tools.zip
echo '004febf4fc1c08a429c3a8bb9811ce5b48c69652  /tmp/tools.zip'|sha1sum -c -
unzip -qo /tmp/tools.zip -d /tmp/
mv /tmp/cmdline-tools /opt/android-sdk/cmdline-tools/latest
/opt/android-sdk/cmdline-tools/latest/bin/sdkmanager --sdk_root=/opt/android-sdk 'platforms;android-36' 'build-tools;36.0.0' 'ndk;27.1.12297006' 'cmake;3.22.1' 'platform-tools' </dev/null
test -e /opt/android-sdk/ndk/27.1.12297006/source.properties
rm /tmp/tools.zip
chown -R ubuntu:ubuntu /opt/android-sdk
