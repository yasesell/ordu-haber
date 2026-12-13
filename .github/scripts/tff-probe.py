#!/usr/bin/env python3
"""TFF puan cetveli sayfasının yapısını inceler (salt okunur)."""
import re, sys, urllib.request, html
UA = 'Mozilla/5.0 (compatible; OrduHaberBot/1.0)'
for url in sys.argv[1:]:
    print('=' * 80, url)
    raw = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=30).read()
    body = raw.decode('windows-1254', 'ignore')
    print('BAŞLIK', re.search(r'<title>(.*?)</title>', body, re.S).group(1).strip())
    # grup bağlantıları
    for m in re.finditer(r'<a[^>]*href="([^"]*)"[^>]*>(.*?)</a>', body, re.S):
        txt = re.sub('<[^>]+>', '', m.group(2)).strip()
        if re.search(r'Beyaz|K[ıi]rm[ıi]z[ıi]|Grup', txt) and len(txt) < 40:
            print('GRUP', html.unescape(m.group(1))[:160], '—', txt)
    for m in re.finditer(r'(__doPostBack\([^)]*\))[^>]*>(?:<[^>]+>)*([^<]{2,30})', body):
        if re.search(r'Beyaz|K[ıi]rm[ıi]z[ıi]|Grup', m.group(2)): print('POSTBACK', m.group(1)[:160], '—', m.group(2))
    for m in re.finditer(r'<option[^>]*value="([^"]*)"[^>]*>([^<]*)</option>', body):
        if re.search(r'Lig', m.group(2)): print('SECENEK', m.group(1)[:120], '—', m.group(2).strip())
    n = 0
    for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', body, re.S):
        cells = [html.unescape(re.sub(r'<[^>]+>', ' ', c)).split() for c in re.findall(r'<td[^>]*>(.*?)</td>', tr, re.S)]
        cells = [' '.join(c) for c in cells]
        nums = sum(1 for c in cells if re.fullmatch(r'-?\d+', c))
        if nums >= 6:
            n += 1
            if n <= 40: print('SATIR', ' | '.join(cells)[:200])
    print('PUAN SATIRI', n)
    i = body.find('ORDU')
    print('ORNEK HTML', re.sub(r'\s+', ' ', body[max(0, i - 900):i + 300]))
