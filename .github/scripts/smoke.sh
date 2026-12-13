#!/usr/bin/env bash
# APK'yı emülatöre kurar, açar; açılış kaydını ve ekran görüntülerini dist/ altına yazar.
set -u
PKG=com.orduhaber.app
APK=$(ls dist/*.apk | head -1)
adb install -r "$APK" || { echo "KURULUM BAŞARISIZ" > dist/launch-result.txt; exit 0; }
adb logcat -c
adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1
sleep 40
adb logcat -d > dist/launch-log.txt
adb exec-out screencap -p > dist/launch-screen.png || true
grep -E "FATAL EXCEPTION|AndroidRuntime|ReactNativeJS|Hermes|$PKG" dist/launch-log.txt > dist/launch-crash.txt || true
if adb shell pidof $PKG >/dev/null 2>&1 && ! grep -q "FATAL EXCEPTION" dist/launch-log.txt; then
  echo "ACILDI" > dist/launch-result.txt
else
  echo "COKTU" > dist/launch-result.txt
fi
cat dist/launch-result.txt
tail -60 dist/launch-crash.txt

# ---- Tasarım kontrolü için ekran görüntüleri ----
if grep -q ACILDI dist/launch-result.txt; then
  read W H < <(adb shell wm size | grep -o '[0-9]*x[0-9]*' | tail -1 | tr 'x' ' ')
  shot() { adb exec-out screencap -p > "dist/shot-$1.png" || true; }
  swipe_up() { adb shell input swipe $((W/2)) $((H*3/4)) $((W/2)) $((H/4)) 400; sleep 2; }
  tap_label() {
    adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
    adb pull /sdcard/ui.xml dist/ui.xml >/dev/null 2>&1
    python3 - "$1" <<'PY' > dist/tap.txt
import re, sys
xml = open('dist/ui.xml', encoding='utf-8').read()
for m in re.finditer(r'<node [^>]*>', xml):
    n = m.group(0)
    if f'content-desc="{sys.argv[1]}"' in n or f'text="{sys.argv[1]}"' in n:
        b = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n)
        if b:
            x1, y1, x2, y2 = map(int, b.groups()); print((x1 + x2) // 2, (y1 + y2) // 2); break
PY
    if [ -s dist/tap.txt ]; then adb shell input tap $(cat dist/tap.txt); sleep 3; fi
  }
  sleep 5; shot 1-akis
  swipe_up; shot 2-akis-kaydir
  swipe_up; swipe_up; shot 3-liste
  adb shell input tap $((W/2)) $((H/2)); sleep 5; shot 4-haber
  swipe_up; shot 5-haber-alt
  adb shell input keyevent KEYCODE_BACK; sleep 2
  tap_label "Kaynaklar"; shot 6-kaynaklar
  tap_label "Ayarlar"; shot 7-ayarlar
  adb shell am start -a android.intent.action.VIEW -d "orduhaber://giris" $PKG >/dev/null; sleep 3; shot 9-giris
  adb shell am start -a android.intent.action.VIEW -d "orduhaber://yonetim" $PKG >/dev/null; sleep 3; shot 10-yonetim-kapali
  adb shell am start -a android.intent.action.VIEW -d "orduhaber://ara" $PKG >/dev/null; sleep 3
  adb shell input text "Fatsa"; sleep 4; shot 8-ara
  rm -f dist/ui.xml dist/tap.txt
fi
