const port = '19222';
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page' && t.url.includes('adspower'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1; const pend = new Map(); const events = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method) events.push(m); });
const send = (method, params) => new Promise((res, rej) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 30000); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
const wait = ms => new Promise(r => setTimeout(r, ms));

await send('Network.enable', { maxTotalBufferSize: 300000000, maxResourceBufferSize: 100000000 });

// first 打开 button belongs to the first row (the new local profile)
const click = await ev(`(() => {
  const btns=[...document.querySelectorAll('button')].filter(b=>b.innerText.trim()==='打开');
  if(!btns.length) return 'none';
  btns[0].click();
  return 'clicked:'+btns.length;
})()`);
console.log('CLICK', click);
await wait(28000);

const resp = events.filter(e => e.method === 'Network.responseReceived' && /openBrowser|checkOpen|get-profile-detail/.test(e.params.response.url));
for (const r of resp) {
  let body = '';
  try { const b = await send('Network.getResponseBody', { requestId: r.params.requestId }); body = (b.result.body || '').slice(0, 400); } catch (e) { body = 'ERR'; }
  console.log('---', r.params.response.status, r.params.response.url.replace(/^https?:\/\/[^/]+/, '').slice(0, 70));
  console.log('   ', body.replace(/\s+/g, ' '));
}
const shot = await send('Page.captureScreenshot', { format: 'png' });
if (shot.result && shot.result.data) { const fs = await import('node:fs'); fs.writeFileSync('shot31_open.png', Buffer.from(shot.result.data, 'base64')); console.log('SAVED'); }
ws.close();
