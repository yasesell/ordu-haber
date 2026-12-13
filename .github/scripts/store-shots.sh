#!/usr/bin/env bash
# Google Play için 1080x1920 ekran görüntüleri: temiz durum çubuğu, açık ve koyu tema.
set -u
PKG=com.orduhaber.app
mkdir -p out
adb shell wm size 1080x1920
adb shell wm density 420
adb install -r "$(ls dist/*.apk | head -1)"
adb shell pm grant $PKG android.permission.POST_NOTIFICATIONS || true
# Durum çubuğunu sadeleştir (demo modu: 09:41, tam pil, tam sinyal)
adb shell settings put global sysui_demo_allowed 1
dm() { adb shell am broadcast -a com.android.systemui.demo -e command "$@" >/dev/null; }
dm enter; dm clock -e hhmm 0941; dm battery -e level 100 -e plugged false
dm network -e wifi show -e level 4; dm network -e mobile show -e datatype none -e level 4; dm notifications -e visible false

W=1080; H=1920
shot() { adb exec-out screencap -p > "out/$1.png"; }
swipe_up() { adb shell input swipe 540 1500 540 500 500; sleep 2; }
tap_label() {
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml ui.xml >/dev/null 2>&1
  P=$(python3 - "$1" <<'PY'
import re, sys
xml = open('ui.xml', encoding='utf-8').read()
for m in re.finditer(r'<node [^>]*>', xml):
    n = m.group(0)
    if f'content-desc="{sys.argv[1]}"' in n or f'text="{sys.argv[1]}"' in n:
        b = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n)
        if b:
            x1, y1, x2, y2 = map(int, b.groups()); print((x1 + x2) // 2, (y1 + y2) // 2); break
PY
)
  [ -n "$P" ] && adb shell input tap $P; sleep 3
}
run_set() { # $1 = önek
  adb shell am force-stop $PKG
  adb shell monkey -p $PKG -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 35
  shot "$1-1-akis"
  adb shell input tap 540 900; sleep 6; shot "$1-2-haber"
  adb shell input keyevent KEYCODE_BACK; sleep 2
  tap_label "Gündem"; sleep 4; shot "$1-3-kategori"
  tap_label "Kaynaklar"; shot "$1-4-kaynaklar"
  tap_label "Ayarlar"; shot "$1-5-ayarlar"
  adb shell am start -a android.intent.action.VIEW -d "orduhaber://ara" $PKG >/dev/null; sleep 3
  adb shell input text "Fatsa"; sleep 5; adb shell input keyevent KEYCODE_BACK; sleep 1; shot "$1-6-ara"
}
adb shell cmd uimode night no;  run_set acik
adb shell cmd uimode night yes; run_set koyu
ls -la out
