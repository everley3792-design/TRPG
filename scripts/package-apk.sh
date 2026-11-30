#!/usr/bin/env bash
# Build the debug APK and copy it to deliverables/ARCANA-v<version>-debug.apk (run: npm run deliver).
set -euo pipefail
cd "$(dirname "$0")/.."
V=$(node -p "require('./package.json').version")
ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}" npm run -s android:apk
mkdir -p deliverables
cp android/app/build/outputs/apk/debug/app-debug.apk "deliverables/ARCANA-v$V-debug.apk"
echo "deliverables/ARCANA-v$V-debug.apk"
