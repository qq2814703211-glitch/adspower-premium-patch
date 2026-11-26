const port = '19222';
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page' && t.url.includes('adspower'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1; const pend = new Map(); const events = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method) events.push(m); });
const send = (method, params) => new Promise((res, rej) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 25000); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
const wait = ms => new Promise(r => setTimeout(r, ms));

await send('Network.enable', { maxTotalBufferSize: 300000000, maxResourceBufferSize: 100000000 });

const btnInfo = await ev(`(() => {
  const btns=[...document.querySelectorAll('button')].filter(b=>b.innerText.trim()==='打开');
  if(btns.length<2) return 'only '+btns.length;
  const b=btns[1];
  const r=b.getBoundingClientRect();
  return JSON.stringify({x:Math.round(r.x),y:Math.round(r.y),n:btns.length});
})()`);
console.log('BTN', btnInfo);

const clicked = await ev(`(() => {
  const btns=[...document.querySelectorAll('button')].filter(b=>b.innerText.trim()==='打开');
  if(btns.length<2) return 'only '+btns.length;
  btns[1].click();
  return 'clicked';
})()`);
console.log('CLICK', clicked);
await wait(30000);

const reqs = events.filter(e => e.method === 'Network.requestWillBeSent');
const open = reqs.filter(r => /openBrowser|get-user-list\?e=1|user-detail|get-user-info/.test(r.params.request.url));
console.log('MATCH', open.length);
for (const r of open) {
  console.log('---', r.params.request.method, r.params.request.url.slice(0, 120));
  const d = r.params.request.postData || '';
  if (d) console.log('BODY:', d.slice(0, 6000));
}
const all = reqs.filter(r => /api-global|:20725/.test(r.params.request.url)).map(r => r.params.request.method + ' ' + r.params.request.url.replace(/^https?:\/\/[^/]+/, '').slice(0, 90));
console.log('ALL', [...new Set(all)].slice(-40).join('\n'));
ws.close();
