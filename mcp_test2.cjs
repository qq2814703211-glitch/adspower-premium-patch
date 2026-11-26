// MCP 第二轮：按明确工具名验证「读配置 / 开环境 / 页面操作」是否真能干活
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const PID = process.argv[2] || 'k17obypp';
const BIN = path.join(__dirname, 'node_modules/.bin/adspower-local-api-mcp');

const TOK = JSON.parse(fs.readFileSync(os.homedir() + '/Library/Application Support/adspower_global/premium-api.json', 'utf8')).token;
const evalJs = (js) => {
  const u = 'http://127.0.0.1:20727/ads/eval?token=' + TOK + '&js=' + encodeURIComponent(js);
  return JSON.parse(execSync("curl -s -m 20 " + JSON.stringify(u)).toString()).result;
};
const KEY = String(evalJs("String((document.body.innerText||'').slice(0,4000))")).match(/API Key\s*\n\s*([A-Za-z0-9]{24,})/)[1];

const child = spawn(BIN, [], { env: Object.assign({}, process.env, { PORT: '50325', API_KEY: KEY }), stdio: ['pipe', 'pipe', 'pipe'] });
let buf = '';
const pending = new Map();
child.stdout.on('data', (d) => {
  buf += d.toString();
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    let m; try { m = JSON.parse(line); } catch (e) { continue; }
    if (m.id !== undefined && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); p(m); }
  }
});
let seq = 0;
const rpc = (method, params, ms) => new Promise((res, rej) => {
  const id = ++seq;
  const t = setTimeout(() => { pending.delete(id); rej(new Error(method + ' 超时')); }, ms || 30000);
  pending.set(id, (m) => { clearTimeout(t); res(m); });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
});
const notify = (method, params) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
const text = (r) => {
  if (r.error) return 'ERR ' + JSON.stringify(r.error).slice(0, 170);
  const c = (r.result && r.result.content) || [];
  return c.map((x) => x.text || x.type).join(' | ').replace(/\s+/g, ' ').slice(0, 200);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const procs = () => execSync("pgrep -f 'user-data-dir' | wc -l | tr -d ' '").toString().trim();

async function call(name, args, ms) {
  const r = await rpc('tools/call', { name, arguments: args || {} }, ms || 40000);
  const t = text(r);
  console.log('  %-24s %s' , name, t);
  return t;
}

(async () => {
  await rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'xiao-verify2', version: '1.0' } }, 40000);
  notify('notifications/initialized', {});
  const out = {};

  console.log('\n== 只读类（不经云端的本地能力） ==');
  out.kernel = await call('get-kernel-list', {});
  out.status = await call('check-status', {});

  console.log('\n== 读写环境配置类（会被云端付费判定影响的） ==');
  out.browser_list = await call('get-browser-list', { page: 1, limit: 10 });
  out.group_list = await call('get-group-list', { page: 1, limit: 10 });
  out.tag_list = await call('get-tag-list', {});
  out.opened = await call('get-opened-browser', {});
  out.ua = await call('get-profile-ua', { profile_id: PID });

  console.log('\n== 用 MCP 开环境 ==');
  try { execSync("curl -s -m 5 'http://127.0.0.1:20727/ads/close?token=" + TOK + "&id=" + PID + "' >/dev/null"); } catch (e) {}
  await sleep(6000);
  out.procs_before_open = procs();
  const t0 = Date.now();
  out.open = await call('open-browser', { profile_id: PID }, 200000);
  console.log('    用时 %ds' , Math.round((Date.now() - t0) / 1000));
  await sleep(3000);
  out.procs_after_open = procs();
  console.log('    chrome 进程数:', out.procs_before_open, '→', out.procs_after_open);

  console.log('\n== 用 MCP 直接操作页面（不经 Playwright） ==');
  out.navigate = await call('navigate', { profile_id: PID, url: 'https://example.com/' }, 90000);
  await sleep(2000);
  out.visible_text = await call('get-page-visible-text', { profile_id: PID }, 60000);
  out.eval = await call('evaluate-script', { profile_id: PID, script: 'navigator.userAgent + " || webdriver=" + navigator.webdriver' }, 60000);

  console.log('\n== 用 MCP 关环境 ==');
  out.close = await call('close-browser', { profile_id: PID }, 120000);
  await sleep(4000);
  out.procs_after_close = procs();
  console.log('    chrome 进程数:', out.procs_after_open, '→', out.procs_after_close);

  fs.writeFileSync(path.join(__dirname, 'mcp-results.json'), JSON.stringify(out, null, 1));
  console.log('\n结果已写 mcp-results.json');
  child.kill();
  process.exit(0);
})().catch((e) => { console.log('出错:', e.message); child.kill(); process.exit(1); });
