// MCP 实测：以 stdio 启动 AdsPower LocalAPI MCP Server，握手、列工具、真的开关浏览器
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const BIN = path.join(__dirname, 'node_modules/.bin/adspower-local-api-mcp');

// 自己取 token 与 API Key，避免依赖外部环境变量
const TOK = JSON.parse(fs.readFileSync(require('os').homedir() +
  '/Library/Application Support/adspower_global/premium-api.json', 'utf8')).token;
function evalJs(js) {
  const u = 'http://127.0.0.1:20727/ads/eval?token=' + TOK + '&js=' + encodeURIComponent(js);
  return JSON.parse(require('child_process').execSync("curl -s -m 20 " + JSON.stringify(u)).toString()).result;
}
const KEY = process.env.ADS_KEY || (String(evalJs("String((document.body.innerText||'').slice(0,4000))"))
  .match(/API Key\s*\n\s*([A-Za-z0-9]{24,})/) || [])[1];
if (!KEY) { console.log('取不到 API Key'); process.exit(1); }
const PID = process.argv[2] || 'k17obypp';

const child = spawn(BIN, [], {
  env: Object.assign({}, process.env, { PORT: '50325', API_KEY: KEY, https_proxy: process.env.https_proxy || '' }),
  stdio: ['pipe', 'pipe', 'pipe']
});

let buf = '';
const pending = new Map();
const note = (s) => console.log('  [mcp] ' + s);
child.stderr.on('data', (d) => { const t = d.toString().trim(); if (t) note(t.slice(0, 200)); });
child.stdout.on('data', (d) => {
  buf += d.toString();
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch (e) { note('非 JSON 行: ' + line.slice(0, 120)); continue; }
    if (msg.id !== undefined && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id); p.resolve(msg);
    }
  }
});

let seq = 0;
function rpc(method, params, timeoutMs) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(method + ' 超时')); }, timeoutMs || 20000);
    pending.set(id, { resolve: (m) => { clearTimeout(timer); resolve(m); } });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}
function notify(method, params) {
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
}
const short = (o) => JSON.stringify(o).slice(0, 300);

function chromeCount() {
  try {
    return execSync("pgrep -f 'user-data-dir' | wc -l | tr -d ' '").toString().trim();
  } catch (e) { return '0'; }
}

(async () => {
  const init = await rpc('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'xiao-verify', version: '1.0' }
  }, 40000);
  const si = init.result && init.result.serverInfo;
  console.log('MCP 握手成功: server =', si && si.name, si && si.version, '| protocol =', init.result && init.result.protocolVersion);
  notify('notifications/initialized', {});

  const tl = await rpc('tools/list', {}, 30000);
  const tools = (tl.result && tl.result.tools) || [];
  console.log('\n工具数:', tools.length);
  console.log('工具名:', tools.map((t) => t.name).join(', '));

  const pick = (re) => tools.map((t) => t.name).find((n) => re.test(n));
  const openT = pick(/(open|start)/i);
  const closeT = pick(/(close|stop)/i);
  const listT = pick(/(profile.*list|list.*profile|getProfileList|browsers)/i) || pick(/list/i);
  const statusT = pick(/(status|version|system)/i);
  console.log('\n选用: open=%s close=%s list=%s status=%s' , openT, closeT, listT, statusT);

  const out = { server: si, tool_count: tools.length, tools: tools.map((t) => t.name) };

  if (statusT) {
    const r = await rpc('tools/call', { name: statusT, arguments: {} }, 40000);
    out.status_call = short(r.result || r.error);
    console.log('\n[%s] →' , statusT, out.status_call);
  }

  if (listT) {
    const r = await rpc('tools/call', { name: listT, arguments: { page: 1, limit: 10 } }, 40000);
    out.list_call = short(r.result || r.error);
    console.log('[%s] →' , listT, out.list_call);
  }

  if (openT && closeT) {
    const before = chromeCount();
    try {
      execSync("curl -s -m 5 'http://127.0.0.1:20727/ads/close?token=" + TOK + "&id=" + PID + "' >/dev/null");
    } catch (e) {}
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    await sleep(6000);
    const mid = chromeCount();
    console.log('\n关闭后 chrome 进程数:', before, '→', mid);

    const t0 = Date.now();
    let r = await rpc('tools/call', { name: openT, arguments: { profile_id: PID } }, 200000);
    let txt = short(r.result || r.error);
    console.log('[%s profile_id] %ds →' , openT, Math.round((Date.now() - t0) / 1000), txt);
    if (r.result && /user_id/i.test(JSON.stringify(r.result))) {
      console.log('  （提示该工具要 user_id 参数）');
    }
    const after = chromeCount();
    console.log('MCP 开浏览器后 chrome 进程数:', mid, '→', after);
    out.open_call = txt;
    out.procs = { before, after_close: mid, after_open: after };

    await sleep(2000);
    const r2 = await rpc('tools/call', { name: closeT, arguments: { profile_id: PID } }, 120000);
    const after2 = chromeCount();
    console.log('[%s] →' , closeT, short(r2.result || r2.error));
    console.log('MCP 关浏览器后 chrome 进程数:', after, '→', after2);
    out.close_call = short(r2.result || r2.error);
    out.procs.after_close_by_mcp = after2;
  }

  fs.writeFileSync(path.join(__dirname, 'mcp-results.json'), JSON.stringify(out, null, 1));
  console.log('\n结果已写 mcp-results.json');
  child.kill();
  process.exit(0);
})().catch((e) => { console.log('MCP 测试出错:', e.message); child.kill(); process.exit(1); });
