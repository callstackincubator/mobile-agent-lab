set -eu
export PATH=/vercel/tools/node_modules/.bin:$PATH
export ANDROID_HOME=/opt/android-sdk
test -e "$ANDROID_HOME/platform-tools/adb"
bash tools.sh
mkdir ios-wallet
tar -xzf ios.tgz -C ios-wallet
cd ios-wallet
git init -q
git add .
git -c user.name='Lab' -c user.email='demo@example.invalid' commit -qm 'Offline Expo fixture'
agent-device plugins list --json |node -e 'console.log(JSON.parse(require("fs").readFileSync(0)).data.plugins.map(p=>[p.name,p.compatible]))'
cd ..
mkdir -p android
cp MainActivity.java AndroidManifest.xml native.sh android/
mv android/native.sh android/build.sh
ANDROID_PLATFORM=36 ANDROID_BUILD_TOOLS=36.0.0 bash android/build.sh
