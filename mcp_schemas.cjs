// 把关键 MCP 工具的入参 schema 打出来，避免再靠猜
const { spawn } = require('child_process');
const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const TOK = JSON.parse(fs.readFileSync(os.homedir() + '/Library/Application Support/adspower_global/premium-api.json', 'utf8')).token;
const evalJs = (js) => JSON.parse(execSync("curl -s -m 20 " + JSON.stringify('http://127.0.0.1:20727/ads/eval?token=' + TOK + '&js=' + encodeURIComponent(js))).toString()).result;
const KEY = String(evalJs("String((document.body.innerText||'').slice(0,4000))")).match(/API Key\s*\n\s*([A-Za-z0-9]{24,})/)[1];

const child = spawn(path.join(__dirname, 'node_modules/.bin/adspower-local-api-mcp'), [],
  { env: Object.assign({}, process.env, { PORT: '50325', API_KEY: KEY }), stdio: ['pipe', 'pipe', 'pipe'] });
let buf = ''; const pending = new Map();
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
  const id = ++seq; const t = setTimeout(() => rej(new Error(method + ' 超时')), ms || 30000);
  pending.set(id, (m) => { clearTimeout(t); res(m); });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
});
const notify = (m, p) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: m, params: p }) + '\n');

const WANT = ['open-browser', 'close-browser', 'get-browser-list', 'get-group-list', 'get-profile-ua',
  'connect-browser-with-ws', 'open-new-page', 'navigate', 'get-page-visible-text', 'evaluate-script',
  'click-element', 'screenshot', 'create-browser', 'update-browser', 'get-browser-active', 'close-all-profiles',
  'get-profile-cookies', 'update-patch'];

(async () => {
  await rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'schema', version: '1' } }, 40000);
  notify('notifications/initialized', {});
  const tl = await rpc('tools/list', {}, 30000);
  const tools = (tl.result && tl.result.tools) || [];
  const schemas = {};
  for (const t of tools) {
    if (!WANT.includes(t.name)) continue;
    const s = t.inputSchema || {};
    const props = s.properties || {};
    schemas[t.name] = {
      required: s.required || [],
      params: Object.keys(props).map((k) => k + ':' + (props[k].type || '?') + (props[k].description ? '（' + String(props[k].description).slice(0, 26) + '）' : ''))
    };
  }
  for (const n of WANT) {
    if (!schemas[n]) { console.log(n, '→ 未找到'); continue; }
    console.log('\n' + n);
    console.log('  required:', JSON.stringify(schemas[n].required));
    console.log('  params  :', schemas[n].params.join(', ').slice(0, 300));
  }
  fs.writeFileSync(path.join(__dirname, 'mcp-schemas.json'), JSON.stringify(schemas, null, 1));
  child.kill(); process.exit(0);
})().catch((e) => { console.log('出错:', e.message); child.kill(); process.exit(1); });
