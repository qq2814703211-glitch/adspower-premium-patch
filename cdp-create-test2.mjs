const port = process.argv[2] || '19222';
const out = process.argv[3] || 'shot7.png';
const name = process.argv[4] || 'premium-test-2';

const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page' && t.url.includes('adspower'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let id = 1;
const pending = new Map();
const events = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res } = pending.get(m.id); pending.delete(m.id); res(m); }
  else if (m.method) events.push(m);
});
const send = (method, params) => new Promise((res, rej) => {
  const myId = id++;
  pending.set(myId, { res });
  ws.send(JSON.stringify({ id: myId, method, params }));
  setTimeout(() => { if (pending.has(myId)) { pending.delete(myId); rej(new Error('timeout ' + method)); } }, 20000);
});
const evalJs = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return r.result && r.result.result ? r.result.result.value : undefined;
};

await send('Network.enable', { maxTotalBufferSize: 200000000, maxResourceBufferSize: 100000000 });

console.log('OPEN:', await evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('新建环境')); if(!b) return 'no btn'; b.click(); return 'ok'; })()`));
await new Promise(r => setTimeout(r, 4000));

console.log('FILL:', await evalJs(`(() => {
  const inputs = [...document.querySelectorAll('input')];
  const el = inputs.find(i => (i.placeholder||'').indexOf('环境名称') > -1);
  if (!el) return 'no input';
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(el, ${JSON.stringify(name)});
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return 'filled:' + el.value;
})()`));
await new Promise(r => setTimeout(r, 600));
console.log('CLICK:', await evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='确定'); if(!b) return 'no btn'; b.click(); return 'clicked'; })()`));
await new Promise(r => setTimeout(r, 10000));

const reqs = events.filter(e => e.method === 'Network.responseReceived');
const api = reqs.filter(e => /adspower|fbcc|sys\//.test(e.params.response.url));
console.log('API RESPONSES', api.length);
for (const e of api.slice(-25)) {
  const url = e.params.response.url;
  let body = '';
  try {
    const b = await send('Network.getResponseBody', { requestId: e.params.requestId });
    body = (b.result && b.result.body || '').slice(0, 400);
  } catch (err) { body = 'ERR ' + err.message; }
  console.log('---', e.params.response.status, url.replace(/^https?:\/\/[^/]+/, '').slice(0, 110));
  console.log('    ', body.replace(/\s+/g, ' '));
}

const shot = await send('Page.captureScreenshot', { format: 'png' });
if (shot.result && shot.result.data) {
  const fs = await import('node:fs');
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log('SAVED', out);
}
ws.close();
