const port = '19222';
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page' && (t.url.includes('adspower') || t.url.includes('127.0.0.1:20730')));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1; const pend = new Map(); const events = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method) events.push(m); });
const send = (method, params) => new Promise((res, rej) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 30000); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };

await send('Network.enable', { maxTotalBufferSize: 200000000, maxResourceBufferSize: 50000000 });

await ev(`location.href='https://app-global.adspower.net/browserList'`);
await new Promise(r => setTimeout(r, 8000));

console.log('OPEN', await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('新建环境')); if(!b) return 'no btn'; b.click(); return 'ok'; })()`));
await new Promise(r => setTimeout(r, 5000));

console.log('FILL', await ev(`(() => {
  const el = [...document.querySelectorAll('input')].find(i => (i.placeholder||'').indexOf('环境名称') > -1);
  if (!el) return 'no input';
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(el, 'offline-test-' + Date.now() % 1000);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return 'filled:' + el.value;
})()`));
await new Promise(r => setTimeout(r, 1200));
console.log('CLICK', await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='确定'); if(!b) return 'no btn'; b.click(); return 'clicked'; })()`));

await new Promise(r => setTimeout(r, 15000));

// pending requests (sent but never finished)
const sent = events.filter(e => e.method === 'Network.requestWillBeSent');
const finished = new Set(events.filter(e => e.method === 'Network.responseReceived' || e.method === 'Network.loadingFailed').map(e => e.params.requestId));
const pending = sent.filter(e => !finished.has(e.params.requestId));
console.log('PENDING', pending.length);
for (const p of pending) console.log('  …', p.params.request.method, p.params.request.url.replace(/^https?:\/\/[^/]+/, '').slice(0, 80));

const api = sent.filter(e => /127\.0\.0\.1:2073|api-global/.test(e.params.request.url));
console.log('API CALLS', api.length);
for (const a of api.slice(-14)) console.log('  -', a.params.request.method, a.params.request.url.replace(/^https?:\/\/[^/]+/, '').slice(0, 70), (a.params.request.postData || '').slice(0, 70));

console.log('DIALOG', await ev(`(() => { const t=document.body.innerText; return JSON.stringify({spinning: !!document.querySelector('[class*=loading]'), txt: t.slice(-200).replace(/\\s+/g,' ')}); })()`));
ws.close();