#!/usr/bin/env python3
"""Aday haber sitelerinin RSS beslemelerini bulur ve dener (yalnızca okuma)."""
import re, sys, json, urllib.request, urllib.parse
from email.utils import parsedate_to_datetime
from datetime import datetime, timezone
import xml.etree.ElementTree as ET

UA = 'Mozilla/5.0 (compatible; OrduHaberBot/1.0; +https://orduhaber-99edd.web.app)'
PATHS = ['/rss', '/rss.xml', '/feed', '/feed/', '/rss/news', '/export/rss', '/rss/anasayfa', '/rss/son-dakika', '/index.rss']


def get(url, n=600_000):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': '*/*'})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.status, r.headers.get('content-type', ''), r.geturl(), r.read(n)


def parse(body):
    try:
        root = ET.fromstring(body)
    except ET.ParseError:
        return None
    items = root.findall('.//item') or root.findall('.//{http://www.w3.org/2005/Atom}entry')
    if not items:
        return None
    out = []
    for it in items:
        t = it.findtext('title') or it.findtext('{http://www.w3.org/2005/Atom}title') or ''
        d = it.findtext('pubDate') or it.findtext('{http://www.w3.org/2005/Atom}updated') or ''
        img = bool(it.find('enclosure') is not None or it.find('{http://search.yahoo.com/mrss/}content') is not None
                   or it.find('{http://search.yahoo.com/mrss/}thumbnail') is not None or 'img' in (it.findtext('description') or ''))
        try:
            dt = parsedate_to_datetime(d) if d and not d[:4].isdigit() else datetime.fromisoformat(d.replace('Z', '+00:00'))
        except Exception:
            dt = None
        out.append((t.strip(), dt, img))
    return out


def probe(site):
    found = []
    try:
        st, ct, final, body = get(site)
        html = body.decode('utf-8', 'ignore')
        for m in re.finditer(r'<link[^>]+type=["\']application/(?:rss|atom)\+xml["\'][^>]*>', html, re.I):
            h = re.search(r'href=["\']([^"\']+)', m.group(0))
            if h:
                found.append(urllib.parse.urljoin(final, h.group(1)))
        base = f'{urllib.parse.urlsplit(final).scheme}://{urllib.parse.urlsplit(final).netloc}'
    except Exception as e:
        print(json.dumps({'site': site, 'error': f'ana sayfa: {e}'[:160]}, ensure_ascii=False))
        base = site.rstrip('/')
    for p in PATHS:
        found.append(base + p)
    seen = set()
    for url in found:
        if url in seen:
            continue
        seen.add(url)
        try:
            st, ct, final, body = get(url)
        except Exception:
            continue
        items = parse(body)
        if not items:
            continue
        dates = [d for _, d, _ in items if d]
        now = datetime.now(timezone.utc)
        newest = max(dates) if dates else None
        day = sum(1 for d in dates if (now - d).total_seconds() < 86400)
        print(json.dumps({
            'site': site, 'feed': final, 'items': len(items), 'last24h': day,
            'newest': newest.isoformat() if newest else None,
            'withImage': sum(1 for *_, i in items if i),
            'titles': [t for t, _, _ in items[:4]],
        }, ensure_ascii=False))
        return
    print(json.dumps({'site': site, 'error': 'RSS bulunamadı'}, ensure_ascii=False))


for s in sys.argv[1:]:
    probe(s)
