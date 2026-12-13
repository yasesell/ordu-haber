// Web sayfalarının ekran görüntüsünü alır ve konsol hatalarını yazar (salt okunur)
import { chromium } from 'playwright';
const pages = process.argv.slice(2);
const browser = await chromium.launch();
for (const [i, url] of pages.entries()) {
  for (const [name, viewport] of [['masaustu', { width: 1280, height: 900 }], ['telefon', { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 }).catch((e) => errors.push(String(e)));
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `shot-${i + 1}-${name}.png`, fullPage: false });
    const items = await page.locator('.item').count().catch(() => 0);
    console.log(`SONUC ${url} [${name}] haber kartı: ${items}, hata: ${errors.length ? errors.join(' | ').slice(0, 400) : 'yok'}`);
    await page.close();
  }
}
await browser.close();
