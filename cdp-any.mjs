const port = process.argv[2] || '19222';
const expr = process.argv[3];

async function main() {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && (t.url.includes('adspower') || t.url.includes('127.0.0.1:20730')));
  if (!page) { console.log('NO_PAGE'); return; }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 1;
  const send = (method, params) => new Promise((res, rej) => {
    const myId = id++;
    const onMsg = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id === myId) { ws.removeEventListener('message', onMsg); res(m); }
    };
    ws.addEventListener('message', onMsg);
    ws.send(JSON.stringify({ id: myId, method, params }));
    setTimeout(() => rej(new Error('timeout')), 20000);
  });
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  const res = r.result && r.result.result ? r.result.result : r.result;
  console.log(JSON.stringify(res).slice(0, 8000));
  ws.close();
}
main().catch(e => { console.log('ERR', e.message); process.exit(1); });