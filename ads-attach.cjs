#!/usr/bin/env node
/**
 * ads-attach.cjs <profileId> [--url https://example.com]
 *
 * 找到 AdsPower 某个环境当前打开的 CDP 端口并接管。
 * 端口来源：本机服务日志里的 "[<id>]-webSocketDebuggerUrl- ws://127.0.0.1:PORT/devtools/browser/..."
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { chromium } = require('playwright-core');

const profileId = process.argv[2];
const urlFlag = process.argv.indexOf('--url');
const targetUrl = urlFlag > -1 ? process.argv[urlFlag + 1] : null;

if (!profileId) {
  console.log('usage: node ads-attach.cjs <profileId> [--url https://...]');
  process.exit(1);
}

function logPath() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const name = `log.${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.log`;
  return path.join(os.homedir(), 'Library/Application Support/adspower_global/cwd_global/log', name);
}

function findWs(id) {
  const p = logPath();
  if (!fs.existsSync(p)) return null;
  const lines = fs.readFileSync(p, 'utf8').split('\n');
  const re = new RegExp('\\[' + id + '\\]-webSocketDebuggerUrl-\\s*(ws://\\S+)');
  let last = null;
  for (const line of lines) {
    const m = line.match(re);
    if (m) last = m[1];
  }
  return last;
}

(async () => {
  const ws = findWs(profileId);
  if (!ws) {
    console.log('未找到该环境的调试地址。先在界面里点「打开」，再重试。');
    process.exit(2);
  }
  const httpEndpoint = ws.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '');
  console.log('ENDPOINT', httpEndpoint);

  const browser = await chromium.connectOverCDP(httpEndpoint);
  const ctx = browser.contexts()[0];
  const pages = ctx.pages();
  console.log('PAGES', pages.length);
  for (const p of pages) console.log('  -', (await p.title()).slice(0, 40), '|', p.url().slice(0, 90));

  const page = pages[0];
  if (targetUrl) {
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    console.log('NAV', await page.title(), '|', page.url());
  }
  // 不调用 browser.close()：那会关掉用户的浏览器
  process.exit(0);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });
