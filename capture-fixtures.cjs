const fs = require('fs');
const port = '19222';
const out = process.argv[2] || '/Users/dearglory/Global-session/adspower-re-20261107/fixtures.json';

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && (t.url.includes('adspower') || t.url.includes('127.0.0.1:20730')));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 1; const pend = new Map(); const events = [];
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method) events.push(m); });
  const send = (method, params) => new Promise((res, rej) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 20000); });
  const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };

  await send('Network.enable', { maxTotalBufferSize: 300000000, maxResourceBufferSize: 100000000 });

  // make sure we are on the list page and force a refresh
  await ev(`location.href='https://app-global.adspower.net/browserList'`);
  await new Promise(r => setTimeout(r, 12000));

  const fixtures = {};
  const responses = events.filter(e => e.method === 'Network.responseReceived');
  for (const r of responses) {
    const url = r.params.response.url;
    if (url.indexOf('api-global.adspower.net') === -1) continue;
    const key = url.replace('https://api-global.adspower.net', '').split('?')[0];
    if (fixtures[key]) continue;
    try {
      const b = await send('Network.getResponseBody', { requestId: r.params.requestId });
      const body = b.result && b.result.body;
      if (body && body.length < 400000) fixtures[key] = body;
    } catch (e) {}
  }
  fs.writeFileSync(out, JSON.stringify(fixtures, null, 1));
  console.log('FIXTURES', Object.keys(fixtures).length, 'bytes', fs.statSync(out).size);
  console.log(Object.keys(fixtures).slice(0, 40).join('\n'));
  ws.close();
})().catch(e => { console.log('ERR', e.message); process.exit(1); });