const port = '19222';
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page' && (t.url.includes('adspower') || t.url.includes('127.0.0.1:20730')));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1; const pend = new Map(); const events = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method) events.push(m); });
const send = (method, params) => new Promise((res, rej) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 20000); });

await send('Network.enable', { maxTotalBufferSize: 200000000, maxResourceBufferSize: 50000000 });
await send('Runtime.evaluate', { expression: 'location.reload()' });
await new Promise(r => setTimeout(r, 15000));

const responses = events.filter(e => e.method === 'Network.responseReceived');
const seen = new Set();
for (const r of responses) {
  const url = r.params.response.url;
  if (/\.(js|css|png|gif|svg|woff2?|ttf|map)(\?|$)/.test(url)) continue;
  if (seen.has(url)) continue;
  seen.add(url);
  let body = '';
  try {
    const b = await send('Network.getResponseBody', { requestId: r.params.requestId });
    body = (b.result && b.result.body) || '';
  } catch (e) { body = ''; }
  const short = url.replace(/^https?:\/\/[^/]+/, '').slice(0, 60);
  const host = (url.match(/^https?:\/\/([^/]+)/) || [])[1] || '';
  if (body && /"code":\s*-?\d+/.test(body)) {
    const m = body.match(/"code":\s*(-?\d+)/);
    if (m && m[1] !== '0') console.log('CODE', m[1].padEnd(8), host.padEnd(26), short, '|', body.slice(0, 120).replace(/\s+/g, ' '));
  } else if (!body) {
    console.log('NOBODY'.padEnd(13), host.padEnd(26), short);
  }
}
ws.close();