const port = process.argv[2] || '19222';
const out = process.argv[3] || 'shot.png';

async function main() {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && (t.url.includes('adspower')||t.url.includes('127.0.0.1:20730')));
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
    setTimeout(() => rej(new Error('timeout ' + method)), 20000);
  });
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  if (!r.result || !r.result.data) { console.log('FAIL', JSON.stringify(r).slice(0, 300)); return; }
  const fs = await import('node:fs');
  fs.writeFileSync(out, Buffer.from(r.result.data, 'base64'));
  console.log('SAVED', out, fs.statSync(out).size);
  ws.close();
}
main().catch(e => { console.log('ERR', e.message); process.exit(1); });
