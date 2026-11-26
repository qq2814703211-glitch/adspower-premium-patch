const port = '19222';
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page' && t.url.includes('adspower'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1; const pend = new Map(); const events = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method) events.push(m); });
const send = (method, params) => new Promise((res, rej) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 15000); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
const wait = (ms) => new Promise(r => setTimeout(r, ms));

await send('Network.enable', {});
await ev(`(() => { location.reload(); return 1; })()`);
await wait(12000);
const reqs = events.filter(e => e.method === 'Network.requestWillBeSent');
const api = reqs.filter(e => /fbcc\/user|sys\/user\/profile/.test(e.params.request.url));
console.log('API REQS', api.length);
for (const r of api.slice(0, 6)) {
  console.log('---', r.params.request.method, r.params.request.url.replace(/^https?:\/\/[^/]+/, '').slice(0, 90));
  console.log('    headers:', JSON.stringify(r.params.request.headers).slice(0, 500));
}
ws.close();
