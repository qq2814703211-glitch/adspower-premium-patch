const PORT = process.argv[2] || '19222';
const fs = require('fs'); const os = require('os'); const path = require('path');
const results = [];
const rec = (n, ok, d) => { results.push({ n, ok, d }); console.log(`${ok === true ? 'PASS' : ok === 'noop' ? 'NOOP' : 'FAIL'}  ${n}  ${d || ''}`); };

const storePath = path.join(os.homedir(), 'Library/Application Support/adspower_global/premium-store.json');
const readStore = () => { try { return JSON.parse(fs.readFileSync(storePath, 'utf8')); } catch (e) { return {}; } };
const logFile = path.join(os.homedir(), 'Library/Application Support/adspower_global/cwd_global/log', `log.${new Date().toISOString().slice(0, 10)}.log`);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return false; } };

async function main() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(t => t.type === 'page' && (t.url.includes('adspower') || t.url.includes('127.0.0.1:20730')));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 1; const pend = new Map();
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
  const send = (method, params) => new Promise((res, rej) => { const i = id++; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend.has(i)) { pend.delete(i); rej(new Error('timeout ' + method)); } }, 30000); });
  const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.result && r.result.result ? r.result.result.value : undefined; };
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const dialogs = `(() => { const o=[]; document.querySelectorAll('div').forEach(d=>{const c=(d.className||'').toString(); if(c.indexOf('dialog')===-1&&c.indexOf('modal')===-1)return; const t=(d.innerText||'').replace(/\\s+/g,' ').trim(); if(t&&t.length<140&&d.children.length<30&&!/没有新通知/.test(t))o.push(t);}); return [...new Set(o)]; })()`;

  await ev(`location.href='https://app-global.adspower.net/browserList'`);
  await wait(7000);

  const st0 = readStore();
  const targetName = 'qa-edit-' + Date.now().toString().slice(-5);
  const targetId = (st0.order || []).find(k => (st0.profiles[k].name || '').indexOf('qa-745313') > -1) || (st0.order || [])[0];
  const rowIdx = (st0.order || []).indexOf(targetId);
  rec('定位测试环境', !!targetId, `id=${targetId} rowIdx=${rowIdx}`);

  // ---- 1. 打开 -> 记录 pid -> 关闭 -> 验证进程退出
  const btnIdx = rowIdx + 1;
  await ev(`(() => { const b=[...document.querySelectorAll('button')].filter(x=>x.innerText.trim()==='打开'); if(b.length>${btnIdx}) b[${btnIdx}].click(); return 1; })()`);
  await wait(16000);
  let pid = null;
  try {
    const log = fs.readFileSync(logFile, 'utf8');
    const m = log.match(new RegExp('\\[' + targetId + '\\]-browser pid:(\\d+)'));
    if (m) pid = parseInt(m[1], 10);
  } catch (e) {}
  rec('打开并拿到 pid', !!pid, `pid=${pid} alive=${pid ? alive(pid) : 'n/a'}`);

  await ev(`(() => { const b=[...document.querySelectorAll('button')].filter(x=>x.innerText.trim()==='关闭'); if(b.length) b[0].click(); return 1; })()`);
  await wait(7000);
  rec('关闭后进程退出', pid ? !alive(pid) : false, `pid=${pid} alive=${pid ? alive(pid) : 'n/a'}`);

  // ---- 2. 编辑改名（点行内铅笔 -> 编辑页 -> 改名 -> 保存）
  await ev(`location.href='https://app-global.adspower.net/browserList'`);
  await wait(6000);
  const entered = await ev(`(() => {
    const rows=[...document.querySelectorAll('.el-table-v2__row')];
    const row=rows.find(r=>r.innerText.indexOf(${JSON.stringify((st0.profiles[targetId] || {}).name || '')})>-1);
    if(!row) return 'norow';
    const svg=[...row.querySelectorAll('svg use')].find(u=>(u.getAttribute('xlink:href')||'').indexOf('edit')>-1);
    if(!svg) return 'noedit';
    (svg.closest('svg')||svg.parentElement).dispatchEvent(new MouseEvent('click',{bubbles:true}));
    return 'clicked';
  })()`);
  await wait(7000);
  const onEdit = await ev(`location.href + '|' + (document.body.innerText.indexOf('基础设置')>-1)`);
  rec('进入编辑页', String(onEdit).indexOf('true') > -1, `edit=${entered} url=${String(onEdit).slice(0, 90)}`);

  const renamed = await ev(`(() => {
    const el=[...document.querySelectorAll('input')].find(i=>(i.placeholder||'').indexOf('环境名称')>-1);
    if(!el) return 'noinput';
    const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;
    s.call(el, ${JSON.stringify(targetName)}); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true}));
    return 'ok';
  })()`);
  await wait(800);
  await ev(`(() => { const bs=[...document.querySelectorAll('button')].filter(x=>x.textContent.trim()==='确定'); (bs[bs.length-1]||{click(){}}).click(); return 1; })()`);
  await wait(9000);
  const st1 = readStore();
  rec('改名保存', (st1.profiles[targetId] || {}).name === targetName, `renamed=${renamed} name=${(st1.profiles[targetId] || {}).name}`);

  // ---- 3. 新建分组
  await ev(`location.href='https://app-global.adspower.net/group'`);
  await wait(6500);
  const gname = 'qa-group-' + Date.now().toString().slice(-4);
  const gclick = await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.replace(/\\s+/g,'').indexOf('创建分组')>-1); if(!b) return 'nobtn'; b.click(); return 'ok'; })()`);
  await wait(2500);
  const gfill = await ev(`(() => { const el=[...document.querySelectorAll('input')].find(i=>(i.placeholder||i.className||'').indexOf('分组')>-1) || document.querySelector('.el-dialog input'); if(!el) return 'noinput'; const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; s.call(el, ${JSON.stringify(gname)}); el.dispatchEvent(new Event('input',{bubbles:true})); return 'ok'; })()`);
  await wait(600);
  await ev(`(() => { const bs=[...document.querySelectorAll('button')].filter(x=>['确定','保存','创建'].includes(x.textContent.trim())); (bs[bs.length-1]||{click(){}}).click(); return 1; })()`);
  await wait(6000);
  const gbody = await ev(`document.body.innerText`);
  const gdlg = await ev(dialogs);
  rec('新建分组', gbody.indexOf(gname) > -1, `click=${gclick} fill=${gfill} 出现在页面=${gbody.indexOf(gname) > -1} dialogs=${JSON.stringify(gdlg).slice(0, 100)}`);

  // ---- 4. 删除环境（列表勾选 + 删除）
  await ev(`location.href='https://app-global.adspower.net/browserList'`);
  await wait(6500);
  const before = (readStore().order || []).length;
  const delRes = await ev(`(() => {
    const row=[...document.querySelectorAll('.el-table-v2__row')].find(r=>r.innerText.indexOf(${JSON.stringify(targetName)})>-1);
    if(!row) return 'norow';
    const cb=row.querySelector('input[type=checkbox]');
    if(cb){ cb.click(); return 'checked'; }
    return 'nocheckbox';
  })()`);
  await wait(1500);
  await ev(`(() => { const u=[...document.querySelectorAll('use')].find(x=>(x.getAttribute('xlink:href')||'')==='#icon-delete'); if(u){(u.closest('svg')||u.parentElement).dispatchEvent(new MouseEvent('click',{bubbles:true})); return 1;} return 0; })()`);
  await wait(2000);
  await ev(`(() => { const bs=[...document.querySelectorAll('button')].filter(x=>['确定','删除'].includes(x.textContent.trim())); (bs[bs.length-1]||{click(){}}).click(); return 1; })()`);
  await wait(6000);
  const after = (readStore().order || []).length;
  rec('删除环境(UI)', after === before - 1, `checkbox=${delRes} 数量 ${before}→${after}`);

  ws.close();
  const pass = results.filter(r => r.ok === true).length, fail = results.filter(r => r.ok === false).length;
  console.log(`\n===== PASS=${pass} FAIL=${fail} =====`);
  results.filter(r => r.ok === false).forEach(r => console.log('  FAIL:', r.n, r.d));
  fs.writeFileSync('/Users/dearglory/Global-session/adspower-re-20261107/qa-report2.json', JSON.stringify(results, null, 1));
}
main().catch(e => { console.log('SUITE ERROR', e.message); });