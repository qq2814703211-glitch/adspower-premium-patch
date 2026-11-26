const { chromium } = require('playwright-core');

(async () => {
  const endpoint = process.argv[2] || 'http://127.0.0.1:50384';
  const browser = await chromium.connectOverCDP(endpoint);
  const ctx = browser.contexts()[0];
  const pages = ctx.pages();
  console.log('CONTEXTS', browser.contexts().length, 'PAGES', pages.length);
  for (const p of pages) {
    console.log('  page:', p.url().slice(0, 90), '|', (await p.title()).slice(0, 40));
  }
  const page = pages[0] || await ctx.newPage();
  if (!page.url().startsWith('http')) await page.goto('https://example.com', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(e => console.log('goto err', e.message));
  const info = await page.evaluate(() => ({
    ua: navigator.userAgent,
    webdriver: navigator.webdriver,
    platform: navigator.platform,
    languages: navigator.languages,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone
  }));
  console.log('FINGERPRINT', JSON.stringify(info));
  await page.screenshot({ path: 'pw-shot.png' });
  console.log('SCREENSHOT_OK', page.url().slice(0, 80));
  process.exit(0); // do NOT browser.close(): that can take the browser down
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
