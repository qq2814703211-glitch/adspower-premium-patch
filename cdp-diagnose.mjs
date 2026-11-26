const port = '19222';
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page' && (t.url.includes('adspower') || t.url.includes('127.0.0.1:20730')));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1; const pend = new Map(); const events = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method) events.push(m); });
const send = (method, params) => new Promise((res, rej) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 25000); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };

await send('Network.enable', { maxTotalBufferSize: 300000000, maxResourceBufferSize: 100000000 });
await send('Runtime.enable', {});
await send('Runtime.evaluate', { expression: 'location.reload()' });
await new Promise(r => setTimeout(r, 16000));

// 1) dialogs on screen
console.log('DIALOGS', await ev(`(() => {
  const out = [];
  document.querySelectorAll('div').forEach(d => {
    const cls = (d.className || '').toString();
    if (cls.indexOf('dialog') === -1 && cls.indexOf('modal') === -1) return;
    const t = (d.innerText || '').replace(/\\s+/g, ' ').trim();
    if (t && t.length < 160 && d.children.length < 30) out.push(t);
  });
  return JSON.stringify([...new Set(out)].slice(0, 10));
})()`));

// 2) api responses with non-zero code
const responses = events.filter(e => e.method === 'Network.responseReceived');
const seen = new Set();
for (const r of responses) {
  const url = r.params.response.url;
  if (/\.(js|css|png|gif|svg|woff2?|ttf|map)(\?|$)/.test(url)) continue;
  if (url.indexOf('127.0.0.1') === -1) continue;
  const key = url.split('?')[0];
  if (seen.has(key)) continue;
  seen.add(key);
  let body = '';
  try { const b = await send('Network.getResponseBody', { requestId: r.params.requestId }); body = (b.result && b.result.body) || ''; } catch (e) {}
  const m = body.match(/"code"\s*:\s*"?(-?\d+)"?/);
  if (m && m[1] !== '0') {
    console.log('BADCODE', m[1], url.replace(/^https?:\/\/[^/]+/, '').slice(0, 70), '|', body.slice(0, 140).replace(/\s+/g, ' '));
  }
}

// 3) exceptions
const errs = events.filter(e => e.method === 'Runtime.exceptionThrown');
console.log('EXCEPTIONS', errs.length);
for (const e of errs.slice(0, 6)) {
  const d = e.params.exceptionDetails;
  console.log('  *', ((d.exception && (d.exception.description || d.exception.value)) || d.text || '').toString().split('\n')[0].slice(0, 200));
}
ws.close();