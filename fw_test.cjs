// Playwright + Puppeteer 接管 AdsPower 已启动环境：导航、取标题、验指纹
const fs = require('fs');
const path = require('path');

const info = JSON.parse(fs.readFileSync(path.join(__dirname, 'localapi-start.json'), 'utf8'));
const st = info.start || {};
const host = st.debug_host || '127.0.0.1';
const port = String(st.debug_port || (String(st.puppeteer || '').match(/:(\d+)/) || [])[1] || '');
if (!port) {
  console.error('缺少调试端口:', JSON.stringify(st));
  process.exit(1);
}
const browserURL = 'http://' + host + ':' + port;
console.log('调试地址:', browserURL, '| 环境:', info.user_id);

const out = { browserURL, user_id: info.user_id };

(async () => {
  // ---------- Playwright ----------
  const { chromium } = require('playwright-core');
  let pw;
  try {
    pw = await chromium.connectOverCDP(browserURL, { timeout: 30000 });
    const ctx = pw.contexts()[0];
    const page = await ctx.newPage();
    await page.goto('https://example.com/', { waitUntil: 'domcontentloaded', timeout: 45000 });
    out.playwright = {
      connected: true,
      title: await page.title(),
      url: page.url(),
      ua: await page.evaluate(() => navigator.userAgent),
      webdriverFlag: await page.evaluate(() => navigator.webdriver),
      languages: await page.evaluate(() => (navigator.languages || []).join(',')),
      platform: await page.evaluate(() => navigator.platform),
      viewport: page.viewportSize()
    };
    console.log('\n[Playwright] 标题:', out.playwright.title, '| URL:', out.playwright.url);
    console.log('[Playwright] UA:', String(out.playwright.ua).slice(0, 90));
    console.log('[Playwright] navigator.webdriver =', out.playwright.webdriverFlag,
                '| languages =', out.playwright.languages, '| platform =', out.playwright.platform);
    // 再开一个标签验证真实可操作
    await page.fill('input, #invalid-url', '').catch(() => {});
    await page.close();
    await pw.close();          // connectOverCDP 的 close 只断开，不杀浏览器
    out.playwright.browserAliveAfterClose = true;
  } catch (e) {
    out.playwright = { connected: false, error: String(e.message).slice(0, 300) };
    console.log('[Playwright] 失败:', out.playwright.error);
    if (pw) { try { await pw.close(); } catch (x) {} }
  }

  // ---------- Puppeteer ----------
  const puppeteer = require('puppeteer-core');
  let bb;
  try {
    bb = await puppeteer.connect({ browserURL, defaultViewport: null, protocolTimeout: 60000 });
    const p2 = await bb.newPage();
    await p2.goto('https://example.com/', { waitUntil: 'domcontentloaded', timeout: 45000 });
    out.puppeteer = {
      connected: true,
      title: await p2.title(),
      url: p2.url(),
      ua: await p2.evaluate(() => navigator.userAgent),
      webdriverFlag: await p2.evaluate(() => navigator.webdriver),
      version: await bb.version()
    };
    console.log('\n[Puppeteer]  标题:', out.puppeteer.title, '| browser version:', out.puppeteer.version);
    console.log('[Puppeteer]  UA:', String(out.puppeteer.ua).slice(0, 90),
                '| webdriver =', out.puppeteer.webdriverFlag);
    await p2.close();
    bb.disconnect();           // disconnect 保留浏览器
  } catch (e) {
    out.puppeteer = { connected: false, error: String(e.message).slice(0, 300) };
    console.log('[Puppeteer]  失败:', out.puppeteer.error);
    if (bb) { try { bb.disconnect(); } catch (x) {} }
  }

  fs.writeFileSync(path.join(__dirname, 'fw-results.json'), JSON.stringify(out, null, 1));
  console.log('\n结果已写 fw-results.json');
})();
