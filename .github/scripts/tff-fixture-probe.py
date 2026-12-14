#!/usr/bin/env python3
"""TFF sayfalarında maç/fikstür yapısını inceler (salt okunur). Ordu takımlarının geçtiği satırları ve bağlantıları yazar."""
import re, sys, urllib.request, html
UA = 'Mozilla/5.0 (compatible; OrduHaberBot/1.0)'
PAT = re.compile(r'ORDU|FATSA|ÜNYE|PERŞEMBE|KORGAN', re.I)
def get(url):
    raw = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=30).read()
    return raw.decode('windows-1254', 'ignore')
for url in sys.argv[1:]:
    print('=' * 80, url)
    try: body = get(url)
    except Exception as e: print('HATA', e); continue
    t = re.search(r'<title>(.*?)</title>', body, re.S); print('BAŞLIK', t.group(1).strip() if t else '-')
    links = {}
    for m in re.finditer(r'<a[^>]*href="([^"]*)"[^>]*>(.*?)</a>', body, re.S):
        txt = ' '.join(html.unescape(re.sub('<[^>]+>', ' ', m.group(2))).split())
        href = html.unescape(m.group(1))
        if PAT.search(txt) or re.search(r'macId|kulupId|kulupID|Fikst|hafta', href + txt, re.I):
            links.setdefault(href[:150], txt[:60])
    for h, t in list(links.items())[:60]: print('LINK', h, '—', t)
    n = 0
    for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', body, re.S):
        cells = [' '.join(html.unescape(re.sub(r'<[^>]+>', ' ', c)).split()) for c in re.findall(r'<td[^>]*>(.*?)</td>', tr, re.S)]
        line = ' | '.join(c for c in cells if c)
        if PAT.search(line) and len(cells) <= 12:
            n += 1
            if n <= 40: print('SATIR', line[:220])
    i = body.find('macId'); 
    if i < 0: i = body.find('MacId')
    if i >= 0: print('ORNEK', re.sub(r'\s+', ' ', body[max(0, i - 1200):i + 600]))
