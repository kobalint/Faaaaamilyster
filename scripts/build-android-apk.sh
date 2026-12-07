#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# Auto-detect JDK 21
if [ -z "${JAVA_HOME:-}" ]; then
  if [ -d "/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home" ]; then
    export JAVA_HOME="/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home"
  elif [ -d "/usr/local/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home" ]; then
    export JAVA_HOME="/usr/local/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home"
  fi
fi

# Auto-detect Android SDK
if [ -z "${ANDROID_HOME:-}" ]; then
  if [ -d "$HOME/Library/Android/sdk" ]; then
    export ANDROID_HOME="$HOME/Library/Android/sdk"
  elif [ -d "$HOME/Android/Sdk" ]; then
    export ANDROID_HOME="$HOME/Android/Sdk"
  fi
fi

if [ -z "${JAVA_HOME:-}" ] || [ ! -d "$JAVA_HOME" ]; then
  echo "Hiba: Nem található a Java 21 (JDK 21). Telepítsd: brew install openjdk@21"
  exit 1
fi

if [ -z "${ANDROID_HOME:-}" ] || [ ! -d "$ANDROID_HOME" ]; then
  echo "Hiba: Nem található az Android SDK ($HOME/Library/Android/sdk)."
  exit 1
fi

export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"

echo "1/4 Webalkalmazás fordítása..."
npm run build

echo "2/4 Capacitor Android szinkronizálás..."
npx cap sync android

echo "sdk.dir=$ANDROID_HOME" > android/local.properties

mkdir -p dist-installers

if [ -f "android/keystore.properties" ]; then
  echo "3/4 Aláírt Release APK készítése..."
  (cd android && ./gradlew assembleRelease)
  APK_SRC="android/app/build/outputs/apk/release/app-release.apk"
else
  echo "3/4 Debug APK készítése..."
  (cd android && ./gradlew assembleDebug)
  APK_SRC="android/app/build/outputs/apk/debug/app-debug.apk"
fi

echo "4/4 Másolás és aláírás ellenőrzése..."
cp "$APK_SRC" "dist-installers/Faaaaamilyster.apk"

APKSIGNER="$(find "$ANDROID_HOME/build-tools" -name apksigner -type f | sort -V | tail -n 1 || true)"
if [ -n "$APKSIGNER" ]; then
  "$APKSIGNER" verify "dist-installers/Faaaaamilyster.apk"
fi

echo "Kész! Telepítőfájl: $ROOT_DIR/dist-installers/Faaaaamilyster.apk"
