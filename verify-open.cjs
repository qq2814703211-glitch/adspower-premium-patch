const { chromium } = require('playwright-core');
(async () => {
  const ws = process.argv[2];
  const b = await chromium.connectOverCDP(ws, { timeout: 20000 });
  const ctx = b.contexts()[0];
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto('https://example.com', { waitUntil: 'domcontentloaded', timeout: 30000 });
  const title = await page.title();
  const ua = await page.evaluate(() => navigator.userAgent);
  const fp = await page.evaluate(() => ({
    cores: navigator.hardwareConcurrency,
    mem: navigator.deviceMemory,
    langs: navigator.languages.join(','),
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    vendor: (() => { const c = document.createElement('canvas').getContext('webgl'); const d = c.getExtension('WEBGL_debug_renderer_info'); return c.getParameter(d.UNMASKED_VENDOR_WEBGL); })(),
  }));
  console.log(JSON.stringify({ title, ua: ua.slice(0, 90), fp }, null, 1));
  await b.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
