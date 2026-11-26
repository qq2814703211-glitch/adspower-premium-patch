#!/usr/bin/env node
/**
 * ads-run.cjs <profileId> [--url https://example.com] [--no-open]
 *
 * 一条命令完成「打开环境 + Playwright 接管」：
 *   1) GET http://127.0.0.1:20727/ads/open?id=<id>  → 本机补丁直接拉起环境，返回 CDP ws
 *   2) playwright-core connectOverCDP(ws)            → 接管
 *
 * --no-open  环境已经开着时，只按日志里最后一次的 ws 连
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { chromium } = require('playwright-core');

const profileId = process.argv[2];
const noOpen = process.argv.includes('--no-open');
const urlFlag = process.argv.indexOf('--url');
const targetUrl = urlFlag > -1 ? process.argv[urlFlag + 1] : null;
const API = process.env.ADS_API || 'http://127.0.0.1:20727';

function apiToken() {
  if (process.env.ADS_TOKEN) return process.env.ADS_TOKEN;
  try {
    const p = path.join(os.homedir(), 'Library/Application Support/adspower_global/premium-api.json');
    return JSON.parse(fs.readFileSync(p, 'utf8')).token || '';
  } catch (e) { return ''; }
}

if (!profileId) {
  console.log('usage: node ads-run.cjs <profileId> [--url https://...] [--no-open]');
  process.exit(1);
}

function wsFromLog(id) {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const p = path.join(os.homedir(), 'Library/Application Support/adspower_global/cwd_global/log',
    `log.${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.log`);
  if (!fs.existsSync(p)) return null;
  const re = new RegExp('\\[' + id + '\\]-webSocketDebuggerUrl-\\s*(ws://\\S+)');
  let last = null;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(re);
    if (m) last = m[1];
  }
  return last;
}

(async () => {
  let ws = null;

  if (!noOpen) {
    const r = await fetch(`${API}/ads/open?id=${encodeURIComponent(profileId)}&token=${encodeURIComponent(apiToken())}`)
      .then((x) => x.json())
      .catch((e) => ({ code: -1, msg: e.message }));
    if (r.code === 0 && r.ws) {
      ws = r.ws;
      console.log('OPENED', ws);
    } else {
      console.log('open failed:', r.code, r.msg || '');
    }
  }
  if (!ws) {
    ws = wsFromLog(profileId);
    if (ws) console.log('WS_FROM_LOG', ws);
  }
  if (!ws) {
    console.log('没有可用地址。环境没开？先跑一次不带 --no-open 的。');
    process.exit(2);
  }

  const endpoint = ws.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '');
  const browser = await chromium.connectOverCDP(endpoint);
  const ctx = browser.contexts()[0];
  const pages = ctx.pages();
  console.log('CONNECTED', endpoint, 'PAGES', pages.length);
  for (const p of pages) console.log('  -', (await p.title()).slice(0, 40), '|', p.url().slice(0, 80));

  const page = pages[0];
  if (targetUrl && page) {
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    console.log('NAV', await page.title(), '|', page.url());
  }
  // 不调用 browser.close()：那会把用户的浏览器关掉
  process.exit(0);
})().catch((e) => { console.log('ERR', e.message); process.exit(1); });