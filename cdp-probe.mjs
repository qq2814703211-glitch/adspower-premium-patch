const port = '19222';
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page' && t.url.includes('adspower'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1; const pend = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params) => new Promise((res, rej) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 20000); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };

const probe = `(function(){
  window.__HITS = [];
  var X = XMLHttpRequest.prototype, os = X.send, oo = X.open;
  X.open = function(m,u){ this.__u = String(u||''); return oo.apply(this, arguments); };
  X.send = function(b){ try { window.__HITS.push('XHR ' + String(this.__u).slice(0,70)); } catch(e){} return os.apply(this, arguments); };
  var of = window.fetch;
  window.fetch = function(){ try { window.__HITS.push('FETCH ' + String(arguments[0]).slice(0,70)); } catch(e){} return of.apply(this, arguments); };
})();`;

await send('Page.addScriptToEvaluateOnNewDocument', { source: probe });
await ev(`location.reload()`);
await new Promise(r => setTimeout(r, 15000));
console.log('HITS', await ev(`JSON.stringify((window.__HITS||[]).slice(0,40))`));
console.log('PF', await ev(`JSON.stringify({pf: typeof window.__ADS_PF, state: window.__ADS_PF_STATE})`));
ws.close();
