#!/usr/bin/env bash
# App Store için iPhone ekran görüntüleri (6.9", iPhone 16 Pro Max: 1320x2868).
# Simülatöre derlenmiş .app yüklenir; tanıtım ekranı ve reklamlar, uygulamanın kendi kayıt anahtarlarına
# yazılarak atlanır (welcomed, reklamsız). Gezinme derin bağlantılarla yapılır.
set -u
APP_PATH="$1"
BUNDLE=com.orduhaber.app
OUT=out; mkdir -p "$OUT"

DEVICE=$(xcrun simctl list devicetypes | grep -Eo 'iPhone 1[6-9] Pro Max' | tail -1)
RUNTIME=$(xcrun simctl list runtimes | grep -Eo 'com.apple.CoreSimulator.SimRuntime.iOS-[0-9-]+' | tail -1)
echo "Cihaz: $DEVICE, çalışma ortamı: $RUNTIME"
UDID=$(xcrun simctl create shots "$DEVICE" "$RUNTIME")
# Derin bağlantılar "… ile açılsın mı?" sormadan açılsın (simülatörün şema onay listesi)
PREFS="$HOME/Library/Developer/CoreSimulator/Devices/$UDID/data/Library/Preferences"
mkdir -p "$PREFS"
/usr/libexec/PlistBuddy -c "Add :com.apple.CoreSimulator.CoreSimulatorBridge-->orduhaber string $BUNDLE" "$PREFS/com.apple.launchservices.schemeapproval.plist" || true
xcrun simctl boot "$UDID"
xcrun simctl bootstatus "$UDID" -b
xcrun simctl status_bar "$UDID" override --time 9:41 --dataNetwork wifi --wifiMode active --wifiBars 3 \
  --cellularMode active --cellularBars 4 --batteryState charged --batteryLevel 100
xcrun simctl ui "$UDID" appearance light
xcrun simctl install "$UDID" "$APP_PATH"

# Uygulamanın kayıtları (AsyncStorage): tanıtım bitti, bildirimler kapalı, reklamsız (yalnızca bu simülatörde)
DATA=$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data)
DIR="$DATA/Library/Application Support/$BUNDLE/RCTAsyncLocalStorage_V1"
mkdir -p "$DIR"
UNTIL=$(( ($(date +%s) + 86400 * 365) * 1000 ))
python3 - "$DIR/manifest.json" "$UNTIL" <<'PY'
import json, sys
path, until = sys.argv[1], int(sys.argv[2])
state = {"welcomed": True, "notify": False}
json.dump({"ordu-haber:v1": json.dumps(state), "ordu-haber:premium": json.dumps({"until": until})}, open(path, "w"))
PY

shot() { sleep "${2:-6}"; xcrun simctl io "$UDID" screenshot --type=png "$OUT/$1.png"; }
open_url() { xcrun simctl openurl "$UDID" "$1"; }

xcrun simctl launch "$UDID" "$BUNDLE"
shot 1-akis 40
open_url "orduhaber://bugun"; shot 2-bugun 8
open_url "orduhaber://spor"; shot 3-spor 10
open_url "orduhaber://kaynaklar"; shot 4-kaynaklar 6
open_url "orduhaber://ayarlar"; shot 5-ayarlar 5
open_url "orduhaber://kaydedilenler"; shot 6-kaydedilenler 5

# Koyu tema: akış ve haber
xcrun simctl ui "$UDID" appearance dark
open_url "orduhaber://"; shot 7-akis-koyu 8
ls -la "$OUT"
