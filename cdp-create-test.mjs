const port = process.argv[2] || '19222';
const out = process.argv[3] || 'shot6_after_create.png';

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

await send('Network.enable', { maxTotalBufferSize: 100000000, maxResourceBufferSize: 50000000 });

const evalJs = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return r.result && r.result.result ? r.result.result.value : undefined;
};

// fill the profile name
console.log('FILL:', await evalJs(`(() => {
  const inputs = [...document.querySelectorAll('input')];
  const el = inputs.find(i => (i.placeholder||'').indexOf('环境名称') > -1) || inputs[0];
  if (!el) return 'no input';
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(el, 'premium-test-delete-me');
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return 'filled:' + el.value;
})()`));

await new Promise(r => setTimeout(r, 800));

console.log('CLICK:', await evalJs(`(() => {
  const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '确定');
  if (!btn) return 'no btn';
  btn.click();
  return 'clicked';
})()`));

await new Promise(r => setTimeout(r, 9000));

// collect responses of interest
const reqs = events.filter(e => e.method === 'Network.responseReceived');
const interesting = reqs.filter(e => /create|user\/create|browser-profile/.test(e.params.response.url));
console.log('INTERESTING', interesting.length);
for (const e of interesting.slice(0, 12)) {
  const url = e.params.response.url;
  let body = '';
  try {
    const b = await send('Network.getResponseBody', { requestId: e.params.requestId });
    body = (b.result && b.result.body || '').slice(0, 600);
  } catch (err) { body = 'ERR ' + err.message; }
  console.log('---', e.params.response.status, url.slice(0, 120));
  console.log('   ', body.replace(/\s+/g, ' '));
}

// screenshot
const shot = await send('Page.captureScreenshot', { format: 'png' });
if (shot.result && shot.result.data) {
  const fs = await import('node:fs');
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log('SAVED', out);
}
ws.close();
