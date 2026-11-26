const port = '19222';
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page' && t.url.includes('adspower'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1; const pend = new Map(); const events = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method) events.push(m); });
const send = (method, params) => new Promise((res, rej) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 40000); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };

await send('Network.enable', { maxTotalBufferSize: 300000000, maxResourceBufferSize: 100000000 });
await ev(`(() => { const b=[...document.querySelectorAll('button')].filter(x=>x.innerText.trim()==='打开'); b[1] && b[3].click(); return 1; })()`);
await new Promise(r => setTimeout(r, 14000));

const map = new Map();
for (const e of events) {
  if (e.method === 'Network.requestWillBeSent') {
    const u = e.params.request.url;
    if (u.indexOf("api-global") > -1 || u.indexOf("127.0.0.1") > -1) map.set(e.params.requestId, { m: e.params.request.method, u: u.replace(/^https?:\/\/[^/]+/, '').slice(0, 70), s: null, body: (e.params.request.postData || '').slice(0, 120) });
  }
  if (e.method === 'Network.responseReceived') {
    const r = map.get(e.params.requestId);
    if (r) r.s = e.params.response.status;
  }
  if (e.method === 'Network.loadingFailed') {
    const r = map.get(e.params.requestId);
    if (r) r.s = 'FAIL:' + e.params.errorText;
  }
}
const rows = [...map.values()].filter(r => r.m !== 'OPTIONS');
console.log('API CALLS', rows.length);
for (const r of rows) console.log(String(r.s).padEnd(6), r.m.padEnd(5), r.u, r.body ? '| ' + r.body : '');
ws.close();
