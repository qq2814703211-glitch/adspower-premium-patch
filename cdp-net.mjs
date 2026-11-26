const port = '19222';
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page' && (t.url.includes('adspower') || t.url.includes('127.0.0.1:20730')));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1; const pend = new Map(); const events = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method) events.push(m); });
const send = (method, params) => new Promise((res, rej) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 20000); });

await send('Network.enable', {});
await send('Runtime.evaluate', { expression: 'location.reload()' });
await new Promise(r => setTimeout(r, 15000));

const map = new Map();
for (const e of events) {
  if (e.method === 'Network.requestWillBeSent') {
    map.set(e.params.requestId, { m: e.params.request.method, u: e.params.request.url, s: null });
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
const rows = [...map.values()].filter(r => !/\.(js|css|png|gif|svg|woff2?|ttf|json|map)(\?|$)/.test(r.u));
console.log('REQUESTS', rows.length);
for (const r of rows) {
  const u = r.u.replace(/^https?:\/\/[^/]+/, '').slice(0, 80);
  const host = (r.u.match(/^https?:\/\/([^/]+)/) || [])[1] || '';
  console.log(String(r.s).padEnd(12), r.m.padEnd(5), host.padEnd(28), u);
}
ws.close();