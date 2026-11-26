const port = '19222';
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page' && (t.url.includes('adspower') || t.url.includes('127.0.0.1:20730')));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1; const pend = new Map(); const events = [];
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method) events.push(m); });
const send = (method, params) => new Promise((res, rej) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 20000); });

await send('Runtime.enable', {});
await send('Log.enable', {});
await send('Runtime.evaluate', { expression: 'location.reload()' });
await new Promise(r => setTimeout(r, 14000));

const errs = events.filter(e => e.method === 'Runtime.exceptionThrown');
const logs = events.filter(e => e.method === 'Log.entryAdded' && ['error', 'warning'].includes(e.params.entry.level));
const cons = events.filter(e => e.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(e.params.type));

console.log('EXCEPTIONS', errs.length);
for (const e of errs.slice(0, 8)) {
  const d = e.params.exceptionDetails;
  console.log('  *', (d.exception && (d.exception.description || d.exception.value) || d.text || '').toString().split('\n')[0].slice(0, 220));
}
console.log('LOG ENTRIES', logs.length);
for (const e of logs.slice(0, 10)) console.log('  !', e.params.entry.text.slice(0, 200), '|', (e.params.entry.url || '').slice(0, 60));
console.log('CONSOLE', cons.length);
for (const e of cons.slice(0, 8)) {
  const a = (e.params.args || []).map(x => x.value || x.description || '').join(' ');
  console.log('  >', a.slice(0, 220));
}
ws.close();