#!/usr/bin/env python3
"""Bir web sayfasının yapısını özetler (salt okunur): durum, başlık, tablo satırları, API adresleri."""
import re, sys, urllib.request, html
UA = 'Mozilla/5.0 (compatible; OrduHaberBot/1.0; +https://orduhaber-99edd.web.app)'
for url in sys.argv[1:]:
    print('=' * 100); print(url)
    try:
        req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'text/html,application/json,*/*'})
        with urllib.request.urlopen(req, timeout=25) as r:
            body = r.read(2_000_000).decode('utf-8', 'ignore'); print('DURUM', r.status, r.headers.get('content-type'), len(body))
    except Exception as e:
        print('HATA', e); continue
    t = re.search(r'<title>(.*?)</title>', body, re.S | re.I); print('BAŞLIK', html.unescape(t.group(1).strip()) if t else '-')
    apis = sorted(set(re.findall(r'''["'](/?[\w./-]*(?:api|ajax|json|ashx|asmx|handler|service)[\w./?=&-]*)["']''', body, re.I)))[:30]
    print('API ADAYLARI', apis)
    rows = re.findall(r'<tr[^>]*>(.*?)</tr>', body, re.S | re.I)
    print('TABLO SATIRI', len(rows))
    for r_ in rows[:8]:
        cells = [html.unescape(re.sub(r'<[^>]+>', ' ', c)).split() for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', r_, re.S | re.I)]
        print('  |', ' | '.join(' '.join(c)[:60] for c in cells))
    links = re.findall(r'href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', body, re.S | re.I)
    interesting = [(h, html.unescape(re.sub(r'<[^>]+>', '', x)).strip()) for h, x in links if re.search(r'nobet|nöbet|kesinti|pdf|liste', h + x, re.I)]
    print('İLGİLİ BAĞLANTILAR'); [print('  ', h, '—', x[:70]) for h, x in interesting[:20]]
    text = html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', re.sub(r'<(script|style)[\s\S]*?</\1>', '', body))))
    print('METİN', text[:1500])
