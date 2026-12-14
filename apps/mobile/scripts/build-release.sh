#!/usr/bin/env bash
# A18: builds the signed release APK on the founder's Windows PC (Git Bash), against production.
# Output: apps/mobile/dist/anvaddya-farms-<version>.apk (git-ignored).
# Needs: credentials/keystore.properties + release.keystore (git-ignored), google-services.json,
# and the Android SDK at C:\dev\android-sdk with NDK 27.1 and CMake 3.31.6.
# Windows notes: an SDK path with a space breaks the NDK linker; CMake 3.22's ninja ignores long
# paths (3.31.6's ninja honours LongPathsEnabled); Java needs a short temp folder; never build from
# a subst drive (expo-router then finds no routes).
set -euo pipefail
cd "$(dirname "$0")/.."
SDK=C:/dev/android-sdk
API=${API:-https://anvaddya-api.anvaddya-api.workers.dev}
export APP_VARIANT=production NODE_ENV=production EXPO_PUBLIC_API_BASE_URL="$API" EXPO_PUBLIC_USE_EMULATORS=0 EXPO_PUBLIC_WHATSAPP_LOGIN= EXPO_PUBLIC_DEV_TOOLS=
export ANDROID_HOME=$SDK ANDROID_SDK_ROOT=$SDK
mkdir -p C:/dev/jt && export JAVA_TOOL_OPTIONS="-Djdk.net.unixdomain.tmpdir=C:/dev/jt -Djava.io.tmpdir=C:/dev/jt"
CI=1 npx expo prebuild --platform android --clean --no-install
printf 'sdk.dir=C\\:\\\\dev\\\\android-sdk\ncmake.dir=C\\:\\\\dev\\\\android-sdk\\\\cmake\\\\3.31.6\n' > android/local.properties
(cd android && ./gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64 \
  -Pkotlin.incremental=false -Pkotlin.compiler.execution.strategy=in-process --console=plain)
mkdir -p dist
VERSION=$(sed -n "s/^  version: '\(.*\)',/\1/p" app.config.ts)
cp android/app/build/outputs/apk/release/app-release.apk "dist/anvaddya-farms-$VERSION.apk"
echo "APK: apps/mobile/dist/anvaddya-farms-$VERSION.apk"
