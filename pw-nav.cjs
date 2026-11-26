const { chromium } = require('playwright-core');

(async () => {
  const endpoint = process.argv[2];
  const browser = await chromium.connectOverCDP(endpoint);
  const ctx = browser.contexts()[0];
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto('https://example.com', { waitUntil: 'domcontentloaded', timeout: 30000 });
  console.log('TITLE', await page.title());
  console.log('H1', await page.textContent('h1'));
  console.log('UA', (await page.evaluate(() => navigator.userAgent)).slice(0, 90));
  await page.screenshot({ path: 'pw-nav.png' });
  console.log('SHOT_OK');
  process.exit(0);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
