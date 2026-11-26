// MCP 端到端：open-browser → connect-with-ws → navigate → 取文本/执行 JS/截图 → close
const { spawn, execSync } = require('child_process');
const fs = require('fs'); const os = require('os'); const path = require('path');
const NO = process.argv[2] || '1003';
const TOK = JSON.parse(fs.readFileSync(os.homedir() + '/Library/Application Support/adspower_global/premium-api.json', 'utf8')).token;
const evalJs = (js) => JSON.parse(execSync("curl -s -m 20 " + JSON.stringify('http://127.0.0.1:20727/ads/eval?token=' + TOK + '&js=' + encodeURIComponent(js))).toString()).result;
const KEY = String(evalJs("String((document.body.innerText||'').slice(0,4000))")).match(/API Key\s*\n\s*([A-Za-z0-9]{24,})/)[1];

const child = spawn(path.join(__dirname, 'node_modules/.bin/adspower-local-api-mcp'), [],
  { env: Object.assign({}, process.env, { PORT: '50325', API_KEY: KEY }), stdio: ['pipe', 'pipe', 'pipe'] });
let buf = ''; const pending = new Map(); const errlog = [];
child.stderr.on('data', (d) => { const t = d.toString().trim(); if (t) errlog.push(t.slice(0, 160)); });
child.stdout.on('data', (d) => {
  buf += d.toString(); let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    let m; try { m = JSON.parse(line); } catch (e) { continue; }
    if (m.id !== undefined && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  }
});
let seq = 0;
const rpc = (method, params, ms) => new Promise((res, rej) => {
  const id = ++seq; const t = setTimeout(() => rej(new Error(method + ' 超时')), ms || 40000);
  pending.set(id, (m) => { clearTimeout(t); res(m); });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
});
const notify = (m, p) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: m, params: p }) + '\n');
const text = (r) => r.error ? 'ERR ' + JSON.stringify(r.error).slice(0, 200)
  : (((r.result && r.result.content) || []).map((x) => x.text || x.type).join(' | ').replace(/\s+/g, ' ').slice(0, 220));
const procs = () => execSync("pgrep -f 'user-data-dir' | wc -l | tr -d ' '").toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = {};

async function call(tag, name, args, ms) {
  const t0 = Date.now();
  const r = await rpc('tools/call', { name, arguments: args || {} }, ms || 40000);
  const t = text(r);
  console.log('  ' + tag + ' (' + name + ') ' + Math.round((Date.now() - t0) / 1000) + 's → ' + t);
  out[tag] = t;
  return { raw: r, text: t };
}

(async () => {
  await rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'xiao3', version: '1' } }, 40000);
  notify('notifications/initialized', {});

  try { execSync("curl -s -m 5 'http://127.0.0.1:20727/ads/closeall?token=" + TOK + "' >/dev/null"); } catch (e) {}
  await sleep(7000);
  out.procs_before = procs();
  console.log('起始 chrome 进程数:', out.procs_before);

  const op = await call('open', 'open-browser', { profile_no: NO }, 200000);
  await sleep(2500);
  out.procs_after_open = procs();
  console.log('    开环境后进程数:', out.procs_before, '→', out.procs_after_open);
  const m = op.text.match(/ws:\/\/[^\s"'\\]+/);
  out.ws = m ? m[0] : null;
  console.log('    解析到 ws:', out.ws ? out.ws.slice(0, 70) : '（响应里没有 ws）');

  if (out.ws) {
    await call('connect', 'connect-browser-with-ws', { wsUrl: out.ws }, 60000);
    await call('navigate', 'navigate', { url: 'https://example.com/' }, 90000);
    await sleep(2000);
    await call('visible_text', 'get-page-visible-text', {}, 60000);
    await call('eval', 'evaluate-script', { script: 'navigator.webdriver + " | " + navigator.platform + " | " + navigator.languages.join(",")' }, 60000);
    await call('screenshot', 'screenshot', { savePath: '/tmp/mcp-shot.png' }, 60000);
    if (fs.existsSync('/tmp/mcp-shot.png')) console.log('    截图文件:', fs.statSync('/tmp/mcp-shot.png').size, 'bytes');
  }

  await call('close', 'close-browser', { profile_no: NO }, 120000);
  await sleep(5000);
  out.procs_after_close = procs();
  console.log('    关环境后进程数:', out.procs_after_open, '→', out.procs_after_close);

  if (errlog.length) { console.log('\nMCP stderr 摘要:'); errlog.slice(0, 5).forEach((l) => console.log('  ' + l)); }
  fs.writeFileSync(path.join(__dirname, 'mcp-results.json'), JSON.stringify(out, null, 1));
  console.log('\n结果已写 mcp-results.json');
  child.kill(); process.exit(0);
})().catch((e) => { console.log('出错:', e.message); child.kill(); process.exit(1); });
