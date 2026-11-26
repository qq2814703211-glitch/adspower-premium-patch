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
await ev(`(() => { const b=[...document.querySelectorAll('button')].filter(x=>x.innerText.trim()==='打开'); b[3] && b[3].click(); return 1; })()`);
await new Promise(r => setTimeout(r, 12000));

const reqs = events.filter(e => e.method === 'Network.requestWillBeSent');
const local = reqs.filter(r => /127\.0\.0\.1:2072|openBrowser|checkOpen|putIntoOpenQueue/.test(r.params.request.url));
console.log('LOCAL REQS', local.length);
for (const r of local) {
  const body = r.params.request.postData || '';
  console.log('---', r.params.request.method, r.params.request.url.replace(/^http:\/\/127\.0\.0\.1:\d+/, '').slice(0, 60));
  if (body) console.log('    BODY:', decodeURIComponent(body).slice(0, 600));
}
const failed = events.filter(e => e.method === 'Network.loadingFailed');
console.log('FAILED', failed.length, failed.slice(0, 3).map(f => f.params.errorText + ' ' + f.params.requestId));
ws.close();
