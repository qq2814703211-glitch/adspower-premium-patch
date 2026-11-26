const port = '19222';
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page' && t.url.includes('adspower'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1; const pend = new Map(); const events = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method) events.push(m); });
const send = (method, params) => new Promise((res, rej) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 25000); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
const wait = ms => new Promise(r => setTimeout(r, ms));

await send('Network.enable', { maxTotalBufferSize: 200000000, maxResourceBufferSize: 50000000 });

// go to the list
await ev(`location.href='https://app-global.adspower.net/browserList'`);
await wait(9000);

// enable request-body capture
await send('Network.setRequestInterception', { patterns: [] }).catch(() => {});

const clicked = await ev(`(() => {
  const rows=[...document.querySelectorAll('.el-table-v2__row')];
  const row = rows.find(r=>r.innerText.includes('k1iot8s7')) || rows.find(r=>r.innerText.trim() && !r.innerText.includes('premium-test'));
  if(!row) return 'no row';
  const btn=[...row.querySelectorAll('button')].find(b=>b.innerText.trim()==='打开');
  if(!btn) return 'no btn:'+row.innerText.slice(0,50);
  btn.click();
  return 'clicked';
})()`);
console.log('CLICK', clicked);
await wait(25000);

const reqs = events.filter(e => e.method === 'Network.requestWillBeSent').map(e => ({
  m: e.params.request.method,
  u: e.params.request.url,
  body: e.params.request.postData ? e.params.request.postData.slice(0, 2000) : ''
}));
const interesting = reqs.filter(r => /api-global|20725|openBrowser|fbcc|sys\//.test(r.u));
console.log('REQS', interesting.length);
for (const r of interesting) {
  console.log('---', r.m, r.u.replace(/^https?:\/\/[^/]+/, '').slice(0, 100));
  if (r.body) console.log('    body:', r.body.slice(0, 700));
}
ws.close();
