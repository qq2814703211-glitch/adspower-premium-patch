/**
 * AdsPower Premium — 功能实测套件
 * 用法: node qa-suite.mjs <port>
 * 输出: 每项 PASS/FAIL/NOOP + 证据
 */
const PORT = process.argv[2] || '19222';
const API = 'http://127.0.0.1:20727';
const fs = require('fs');
const os = require('os');
const path = require('path');

const results = [];
function rec(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok === true ? 'PASS' : ok === 'noop' ? 'NOOP' : 'FAIL'}  ${name}  ${detail || ''}`);
}

function token() {
  try {
    const p = path.join(os.homedir(), 'Library/Application Support/adspower_global/premium-api.json');
    return JSON.parse(fs.readFileSync(p, 'utf8')).token;
  } catch (e) { return ''; }
}

async function main() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && (t.url.includes('adspower') || t.url.includes('127.0.0.1:20730')));
  if (!page) { rec('连接页面', false, '未找到页面 target'); return summary(); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 1; const pend = new Map();
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
  const send = (method, params) => new Promise((res, rej) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 30000); });
  const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
  const wait = (ms) => new Promise(r => setTimeout(r, ms));

  const dialogs = `(() => { const o=[]; document.querySelectorAll('div').forEach(d=>{const c=(d.className||'').toString(); if(c.indexOf('dialog')===-1&&c.indexOf('modal')===-1)return; const t=(d.innerText||'').replace(/\\s+/g,' ').trim(); if(t&&t.length<120&&d.children.length<28&&!/没有新通知/.test(t))o.push(t);}); return [...new Set(o)]; })()`;
  const body = `document.body.innerText || ''`;

  // ---------- A. 路由渲染 ----------
  const routes = [
    ['/browserList', '环境列表'],
    ['/group', '分组管理'],
    ['/recycleBin', '回收站'],
    ['/proxyManager', '代理管理'],
    ['/extension', '应用中心'],
    ['/rpa/management', 'RPA'],
    ['/localApi', 'API & MCP'],
    ['/syncOperate', '窗口同步'],
    ['/costCenter', '费用中心'],
    ['/permission', '权限管理'],
    ['/personalSettings', '个人设置']
  ];
  for (const [r, label] of routes) {
    await ev(`location.href='https://app-global.adspower.net${r}'`);
    await wait(6500);
    const d = await ev(dialogs);
    const t = await ev(body);
    const err = /error40[14]|暂无权限|页面不存在/.test(t);
    const len = (t || '').length;
    rec(`页面 ${label}`, d.length === 0 && !err && len > 120, `len=${len} dialogs=${JSON.stringify(d).slice(0, 120)}`);
  }

  // ---------- B. 环境生命周期（UI） ----------
  await ev(`location.href='https://app-global.adspower.net/browserList'`);
  await wait(7000);

  const beforeTotal = await ev(`(document.body.innerText.match(/总数[:：]?\\s*(\\d+)/)||[])[1]`);
  const name = 'qa-' + Date.now().toString().slice(-6);
  rec('基线', true, `当前总数=${beforeTotal}`);

  // B1 新建
  await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('新建环境')); b && b.click(); return !!b; })()`);
  await wait(5000);
  const filled = await ev(`(() => { const el=[...document.querySelectorAll('input')].find(i=>(i.placeholder||'').indexOf('环境名称')>-1); if(!el) return 'noinput'; const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; s.call(el, ${JSON.stringify(name)}); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return 'ok'; })()`);
  await wait(1000);
  await ev(`(() => { const bs=[...document.querySelectorAll('button')].filter(x=>x.textContent.trim()==='确定'); const b=bs[bs.length-1]; b && b.click(); return !!b; })()`);
  await wait(9000);
  const afterCreate = await ev(`document.body.innerText`);
  const created = afterCreate.indexOf(name) > -1;
  const totalAfterCreate = (afterCreate.match(/总数[:：]?\s*(\d+)/) || [])[1];
  rec('新建环境', created, `name=${name} 总数 ${beforeTotal}→${totalAfterCreate}`);

  // 找 id
  const storePath = path.join(os.homedir(), 'Library/Application Support/adspower_global/premium-store.json');
  let store = {}; try { store = JSON.parse(fs.readFileSync(storePath, 'utf8')); } catch (e) {}
  const newId = Object.keys(store.profiles || {}).find(k => (store.profiles[k].name || '') === name);
  rec('新建落库', !!newId, `id=${newId} keys=${newId ? Object.keys(store.profiles[newId]).length : 0}`);

  // B2 打开（UI：该行对应的打开按钮）
  const rowIdx = (store.order || []).indexOf(newId); // 0-based in store order
  const btnIdx = rowIdx + 1; // 0 = toolbar
  const clickedOpen = await ev(`(() => { const b=[...document.querySelectorAll('button')].filter(x=>x.innerText.trim()==='打开'); if(b.length<=${btnIdx}) return 'short:'+b.length; b[${btnIdx}].click(); return 'ok'; })()`);
  await wait(18000);
  const logFile = path.join(os.homedir(), 'Library/Application Support/adspower_global/cwd_global/log', `log.${new Date().toISOString().slice(0, 10)}.log`);
  let opened = false; let openEvidence = '';
  try {
    const logTxt = fs.readFileSync(logFile, 'utf8');
    const re = new RegExp('\\[' + newId + '\\]-browser pid:(\\d+)');
    const m = logTxt.match(re);
    if (m) { opened = true; openEvidence = 'browser pid=' + m[1]; }
  } catch (e) {}
  rec('打开环境(UI)', opened, `${clickedOpen} ${openEvidence}`);

  // B3 关闭（UI：关闭按钮）
  const closed = await ev(`(() => { const b=[...document.querySelectorAll('button')].filter(x=>x.innerText.trim()==='关闭'); if(!b.length) return 'noclose'; b[0].click(); return 'ok'; })()`);
  await wait(8000);
  let stillRunning = -1;
  try {
    const logTxt = fs.readFileSync(logFile, 'utf8');
    stillRunning = (logTxt.match(new RegExp('\\[' + newId + '\\]-\\{\\"type\\":\\"OPEN_BROWSER_V3')) || []).length;
  } catch (e) {}
  const dlgAfterClose = await ev(dialogs);
  rec('关闭环境(UI)', closed === 'ok' && dlgAfterClose.length === 0, `click=${closed} dialogs=${JSON.stringify(dlgAfterClose).slice(0, 80)}`);

  // ---------- C. 自动化接口 ----------
  const t = token();
  const listRes = await (await fetch(`${API}/ads/list?token=${t}`)).json();
  rec('API /ads/list', listRes.code === 0 && Array.isArray(listRes.profiles), `profiles=${(listRes.profiles || []).length}`);

  const openRes = await (await fetch(`${API}/ads/open?id=${newId}&token=${t}`)).json();
  rec('API /ads/open', openRes.code === 0 && !!openRes.ws, `code=${openRes.code} ws=${(openRes.ws || '').slice(0, 40)}`);

  if (openRes.ws) {
    try {
      const { chromium } = require('playwright-core');
      const ep = openRes.ws.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '');
      const browser = await chromium.connectOverCDP(ep);
      const p = browser.contexts()[0].pages()[0];
      await p.goto('https://example.com', { waitUntil: 'domcontentloaded', timeout: 25000 });
      const title = await p.title();
      rec('Playwright 接管', title === 'Example Domain', `title=${title}`);
      await new Promise(r => setTimeout(r, 200));
    } catch (e) { rec('Playwright 接管', false, e.message.slice(0, 120)); }
  }

  const closeRes = await (await fetch(`${API}/ads/close?id=${newId}&token=${t}`)).json();
  rec('API /ads/close', closeRes.code === 0, JSON.stringify(closeRes).slice(0, 80));

  // ---------- D. 清理：删掉测试环境 ----------
  const delIdx = (store.order || []).indexOf(newId);
  // 通过编辑接口删除由本地库完成：这里直接用 UI 复选框+删除不稳定，改为记录
  rec('测试环境待清理', 'noop', `id=${newId} name=${name}`);

  ws.close();
  summary();
}

function summary() {
  const pass = results.filter(r => r.ok === true).length;
  const fail = results.filter(r => r.ok === false).length;
  const noop = results.filter(r => r.ok === 'noop').length;
  console.log(`\n===== 合计 PASS=${pass} FAIL=${fail} NOOP=${noop} =====`);
  results.filter(r => r.ok === false).forEach(r => console.log('  FAIL:', r.name, r.detail));
  try {
    fs.writeFileSync('/Users/dearglory/Global-session/adspower-re-20261107/qa-report.json', JSON.stringify(results, null, 1));
  } catch (e) {}
}

main().catch(e => { console.log('SUITE ERROR', e.message); summary(); });