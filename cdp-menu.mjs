const port = '19222';
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page' && t.url.includes('adspower'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1; const pend = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params) => new Promise((res, rej) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 15000); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
const wait = (ms) => new Promise(r => setTimeout(r, ms));

const rect = JSON.parse(await ev(`(() => { const el=[...document.querySelectorAll('*')].filter(e=>e.children.length===0 && e.textContent.trim()==='premium-test-delete-me')[0]; const row=el.closest('.el-table-v2__row'); const r=row.getBoundingClientRect(); return JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height}); })()`));
console.log('RECT', JSON.stringify(rect));
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x + 300, y: rect.y + rect.h / 2 });
await wait(700);
console.log('HREFS', await ev(`(() => { const el=[...document.querySelectorAll('*')].filter(e=>e.children.length===0 && e.textContent.trim()==='premium-test-delete-me')[0]; const row=el.closest('.el-table-v2__row'); return JSON.stringify([...new Set([...row.querySelectorAll('use')].map(u=>u.getAttribute('xlink:href')))]); })()`));

// click the more menu if present
console.log('MORE', await ev(`(() => {
  const el=[...document.querySelectorAll('*')].filter(e=>e.children.length===0 && e.textContent.trim()==='premium-test-delete-me')[0];
  const row=el.closest('.el-table-v2__row');
  const u=row.querySelector('use[href="#icon-fbauto-more"]');
  if(!u) return 'no more icon';
  let t=u; for(let i=0;i<4&&t;i++){ t=t.parentElement; }
  const target = u.closest('div,button,span') || u.parentElement;
  target.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
  return 'clicked';
})()`));
await wait(1500);
console.log('MENU', await ev(`(() => { const items=[...document.querySelectorAll('[class*=dropdown] li, [class*=popper] li, [role=menuitem]')].map(e=>e.textContent.trim()).filter(Boolean).slice(0,20); return JSON.stringify(items); })()`));
const shot = await send('Page.captureScreenshot', { format: 'png' });
const fs = await import('node:fs');
fs.writeFileSync('shot12_menu.png', Buffer.from(shot.result.data, 'base64'));
console.log('SAVED shot12_menu.png');
ws.close();
