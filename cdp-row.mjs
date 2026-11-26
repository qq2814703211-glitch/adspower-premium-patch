const port = '19222';
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page' && t.url.includes('adspower'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1; const pending = new Map();
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params) => new Promise((res, rej) => { const i = id++; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pending.has(i)) { pending.delete(i); rej(new Error('timeout ' + method)); } }, 15000); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };

const rect = await ev(`(() => { const el=[...document.querySelectorAll('*')].filter(e=>e.children.length===0 && e.textContent.includes('premium-test'))[0]; const row=el.closest('.el-table-v2__row'); const r=row.getBoundingClientRect(); return JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height}); })()`);
console.log('RECT', rect);
const r = JSON.parse(rect);
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x + 400, y: r.y + r.h / 2 });
await new Promise(res => setTimeout(res, 800));
console.log('AFTER HOVER', await ev(`(() => { const cbs=[...document.querySelectorAll('input[type=checkbox]')].map(c=>({vis: getComputedStyle(c).display, hidden: c.closest('.el-checkbox') ? getComputedStyle(c.closest('.el-checkbox')).display : 'n/a'})); return JSON.stringify(cbs); })()`));

await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x + 400, y: r.y + r.h / 2, button: 'left', clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x + 400, y: r.y + r.h / 2, button: 'left', clickCount: 1 });
await new Promise(res => setTimeout(res, 1200));
console.log('AFTER CLICK', await ev(`(() => { const cbs=[...document.querySelectorAll('input[type=checkbox]')].map(c=>({checked:c.checked, vis:getComputedStyle(c.closest('.el-checkbox')||c).display})); return JSON.stringify(cbs); })()`));

const shot = await send('Page.captureScreenshot', { format: 'png' });
if (shot.result && shot.result.data) { const fs = await import('node:fs'); fs.writeFileSync('shot10_hover.png', Buffer.from(shot.result.data, 'base64')); console.log('SAVED shot10_hover.png'); }
ws.close();
