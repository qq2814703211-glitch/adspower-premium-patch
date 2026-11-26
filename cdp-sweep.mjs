const port = '19222';
const routes = ['/company', '/costCenter', '/permission', '/personalSettings', '/audit', '/extension', '/proxyManager', '/recycleBin'];

const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page' && (t.url.includes('adspower') || t.url.includes('127.0.0.1:20730')));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1; const pend = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params) => new Promise((res, rej) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 25000); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };

const check = `(() => {
  const out = [];
  document.querySelectorAll('div').forEach(d => {
    const c = (d.className || '').toString();
    if (c.indexOf('dialog') === -1 && c.indexOf('modal') === -1 && c.indexOf('message') === -1) return;
    const t = (d.innerText || '').replace(/\\s+/g, ' ').trim();
    if (t && t.length < 120 && d.children.length < 30) out.push(t);
  });
  const txt = document.body.innerText || '';
  return JSON.stringify({ dialogs: [...new Set(out)].slice(0, 4), len: txt.length, hasTable: txt.indexOf('总数') > -1 });
})()`;

for (const r of routes) {
  await ev(`location.href='http://127.0.0.1:20730${r}'`);
  await new Promise(x => setTimeout(x, 7000));
  const res = await ev(check);
  const finalUrl = await ev(`location.href.replace('http://127.0.0.1:20730','')`);
  console.log(r.padEnd(16), '→', String(finalUrl).slice(0, 30).padEnd(30), res.slice(0, 300));
}
ws.close();