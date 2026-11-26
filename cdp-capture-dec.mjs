const port = '19222';
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = list.find(t => t.type === 'page' && (t.url.includes('adspower') || t.url.includes('127.0.0.1:20730')));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 1; const pend = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params) => new Promise((res, rej) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 30000); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };

const wrapper = `(function(){
  var orig = JSON.parse;
  window.__PARSED = [];
  JSON.parse = function(t, r) {
    var v = orig.call(this, t, r);
    try {
      if (typeof t === 'string' && t.length > 20 && t.length < 40000 && t.charAt(0) === '{') {
        window.__PARSED.push(t);
        if (window.__PARSED.length > 120) window.__PARSED.shift();
      }
    } catch (e) {}
    return v;
  };
})();`;

await send('Page.addScriptToEvaluateOnNewDocument', { source: wrapper });
await ev(`location.href='https://app-global.adspower.net/browserList'`);
await new Promise(r => setTimeout(r, 12000));

console.log('OPEN', await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('新建环境')); if(!b) return 'no btn'; b.click(); return 'ok'; })()`));
await new Promise(r => setTimeout(r, 5000));
console.log('FILL', await ev(`(() => { const el=[...document.querySelectorAll('input')].find(i=>(i.placeholder||'').indexOf('环境名称')>-1); if(!el) return 'no input'; const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; s.call(el,'cap-'+Date.now()%1000); el.dispatchEvent(new Event('input',{bubbles:true})); return 'ok'; })()`));
await new Promise(r => setTimeout(r, 1200));
console.log('CLICK', await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='确定'); if(!b) return 'no btn'; b.click(); return 'clicked'; })()`));
await new Promise(r => setTimeout(r, 15000));

const parsed = await ev(`JSON.stringify((window.__PARSED||[]).slice(-25))`);
console.log('PARSED_COUNT', JSON.parse(parsed || '[]').length);
const arr = JSON.parse(parsed||'[]'); arr.forEach((x,i)=>console.log('---',i,x.slice(0,300)));
ws.close();