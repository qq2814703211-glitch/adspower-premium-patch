/**
 * AdsPower Premium Unlock — boot shim v3
 *
 * - local profile backend in the MAIN process (JSON store on disk)
 * - CDP Fetch interception on api-global.adspower.net: list / detail / create /
 *   delete / update / usage are answered locally, everything else passes through
 * - Vuex entitlement pin injected into the SPA
 * - then loads the original bundle untouched
 */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const nodeNet = require('net');
const nodeTls = require('tls');
const { execSync } = require('child_process');
const { app, BrowserWindow, session, net } = require('electron');

const LOG = process.env.ADS_LOG || path.join(require('os').homedir(), 'Library', 'Logs', 'adspower-premium', 'premium.log');

// 日志落盘前统一脱敏：POSTDATA 里代理是 "proxy=host:port:user:pass" 形式，URL 里也可能带
// user:pass@；这里只留 3 字符前缀。所有日志都走 log()，所以这一个卡点就够。
function redactSecrets(s) {
  let t = String(s == null ? '' : s);
  const mask = (v) => { v = String(v == null ? '' : v); return v.length > 3 ? v.slice(0, 3) + '***' : v + '***'; };
  try {
    t = t.replace(/(^|[&\s])proxy=([^&\s]+)/gi, (m, pre, val) => {
      let dec = val;
      try { dec = decodeURIComponent(val); } catch (e) {}
      const parts = dec.split(':');
      if (parts.length >= 4) {
        const masked = parts[0] + ':' + parts[1] + ':' + mask(parts[2]) + ':' + mask(parts.slice(3).join(':'));
        return pre + 'proxy=' + masked;
      }
      return m;
    });
  } catch (e) {}
  try {
    t = t.replace(/("?(?:proxy_user|proxy_password|proxyUser|proxyPassword)"?\s*[:=]\s*"?)([^",}&\s]*)/gi,
      (m, a, b) => a + mask(b));
  } catch (e) {}
  try {
    t = t.replace(/(\b[a-z0-9+.-]{2,8}:\/\/[^\/:@\s]{1,64}:)([^@\s\/]{1,64})@/gi, (m, a, b) => a + mask(b) + '@');
  } catch (e) {}
  // POSTDATA 里 user_proxy_config / fingerprint_config 常被整体 encodeURIComponent 一次，
  // 于是明文变成 %22proxy_user%22%3A%22xxx%22 这种形态，上面两条规则抓不到。
  try {
    t = t.replace(/%22(proxy_user|proxy_password)%22%3A%22([^%"]*)%22/gi,
      (m, k, v) => '%22' + k + '%22%3A%22' + mask(v) + '%22');
  } catch (e) {}
  try {
    t = t.replace(/%22proxy%22%3A%22([^%"]*)%22/gi, (m, v) => {
      let dec = v;
      try { dec = decodeURIComponent(v); } catch (e) { return m; }
      const p = dec.split(':');
      if (p.length >= 4) {
        return '%22proxy%22%3A%22' + p[0] + '%3A' + p[1] + '%3A' + mask(p[2]) + '%3A' + mask(p.slice(3).join(':')) + '%22';
      }
      return m;
    });
  } catch (e) {}
  // 最后再用档案库里已知的真实口令做一次精确替换（覆盖上面规则没命中的畸形编码）
  try {
    const known = [];
    if (store && store.profiles) {
      Object.keys(store.profiles).forEach((k) => {
        const pc = (store.profiles[k] || {}).user_proxy_config || {};
        [pc.proxy_user, pc.proxy_password].forEach((v) => {
          v = String(v == null ? '' : v);
          if (v.length >= 4) { known.push(v); try { known.push(encodeURIComponent(v)); } catch (e) {} }
        });
      });
    }
    known.forEach((v) => { if (t.indexOf(v) > -1) t = t.split(v).join(mask(v)); });
  } catch (e) {}
  return t;
}

let __logDirReady = false;
function log(...args) {
  try {
    if (!__logDirReady) { fs.mkdirSync(path.dirname(LOG), { recursive: true }); __logDirReady = true; }
    fs.appendFileSync(LOG, new Date().toISOString() + ' ' + redactSecrets(args.map(String).join(' ')) + '\n');
  } catch (_) {}
}

const API = 'https://api-global.adspower.net';
const ORIGIN = 'https://app-global.adspower.net';
let STORE_PATH = null;
let store = null;

function loadStore() {
  if (store) return store;
  STORE_PATH = path.join(app.getPath('userData'), 'premium-store.json');
  try { store = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')); } catch (e) { store = null; }
  if (!store || !store.profiles) store = { profiles: {}, order: [], next: 1000, seeded: false };
  if (!store.order) store.order = Object.keys(store.profiles);
  if (!store.groups) store.groups = [];
  try { store.order.forEach((id) => normalizeProfile(store.profiles[id])); } catch (e) {}
  return store;
}
function saveStore() {
  try { fs.writeFileSync(STORE_PATH, JSON.stringify(store)); } catch (e) { log('store save failed', e.message); }
}

function kernelVersionOf() {
  const st = loadStore();
  for (const id of st.order) {
    const pf = st.profiles[id] || {};
    const v = ((pf.fingerprint_config || {}).browser_kernel_config || {}).version;
    if (v && /^[0-9]+$/.test(String(v))) return String(v);
  }
  return '156';
}

function normalizeProfile(p) {
  if (!p) return p;
  const fc = p.fingerprint_config || {};
  const bc = fc.browser_kernel_config || {};
  if (!bc.version || !/^[0-9]+$/.test(String(bc.version))) bc.version = kernelVersionOf();
  bc.type = bc.type || 'chrome';
  fc.browser_kernel_config = bc;
  if (!fc.random_ua) fc.random_ua = { ua_browser: '', ua_version: '', ua_system_version: '' };
  p.fingerprint_config = fc;
  return p;
}

function genId() {
  const s = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = 'k1';
  for (let i = 0; i < 6; i++) out += s.charAt(Math.floor(Math.random() * s.length));
  return out;
}

function parseForm(body) {
  const o = {};
  if (!body) return o;
  String(body).split('&').forEach((kv) => {
    const i = kv.indexOf('=');
    if (i < 0) return;
    try { o[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' ')); } catch (e) {}
  });
  return o;
}

// multipart/form-data：按 boundary 切段，取 name="..." 之后的 body（不做文件落盘）
function parseMultipart(body, contentType) {
  const o = {};
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(String(contentType || ''));
  const b = m ? String(m[1] || m[2]).trim() : '';
  if (!b) return o;
  String(body).split('--' + b).forEach((part) => {
    const i = part.indexOf('\r\n\r\n');
    if (i < 0) return;
    const head = part.slice(0, i);
    const nm = /name="([^"]*)"/i.exec(head);
    if (!nm) return;
    let val = part.slice(i + 4);
    if (val.slice(-2) === '\r\n') val = val.slice(0, -2);
    o[nm[1]] = val;
  });
  return o;
}

// 统一 body 解析：前端不同入口分别发 form-urlencoded / JSON / multipart，
// 以前只按 form 解析，JSON 或 multipart 会得到空对象，导致代理等字段整包丢失。
function parseBody(postData, contentType) {
  const raw = postData == null ? '' : String(postData);
  if (!raw) return {};
  const ct = String(contentType || '').toLowerCase();
  const head = raw.slice(0, 2);
  if (ct.indexOf('json') > -1 || head.charAt(0) === '{' || head.charAt(0) === '[') {
    try {
      const j = JSON.parse(raw);
      if (j && typeof j === 'object' && !Array.isArray(j)) return j;
    } catch (e) {}
  }
  if (ct.indexOf('multipart') > -1 || (raw.slice(0, 2) === '--' && /name="/.test(raw.slice(0, 2000)))) {
    const mp = parseMultipart(raw, contentType);
    if (Object.keys(mp).length) return mp;
  }
  const form = parseForm(raw);
  if (Object.keys(form).length) return form;
  try {
    const j = JSON.parse(raw);
    if (j && typeof j === 'object' && !Array.isArray(j)) return j;
  } catch (e) {}
  return form;
}

// ---------------------------------------------------------------- HTTP helper
let cplHeader = '';
let pausedCount = 0;
function apiRequest(url, opts = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    try {
      const req = net.request({ method: opts.method || 'GET', url, session: session.defaultSession });
      const headers = Object.assign({ 'Cpl': cplHeader, 'Accept': 'application/json' }, opts.headers || {});
      Object.keys(headers).forEach((k) => { if (headers[k]) req.setHeader(k, headers[k]); });
      let data = '';
      req.on('response', (resp) => {
        resp.on('data', (c) => { data += c.toString('utf8'); });
        resp.on('end', () => finish({ status: resp.statusCode, body: data }));
        resp.on('error', () => finish({ status: 0, body: '' }));
      });
      req.on('error', () => finish({ status: 0, body: '' }));
      if (opts.body) req.write(opts.body);
      req.end();
    } catch (e) { finish({ status: 0, body: '' }); }
  });
}

async function readCpl() {
  if (cplHeader) return cplHeader;
  const wins = BrowserWindow.getAllWindows();
  for (const w of wins) {
    try {
      const v = await w.webContents.executeJavaScript('(function(){try{return localStorage.getItem("LOCAL_KEY_IN_WEBSITE")||""}catch(e){return ""}})()', true);
      if (v) return v;
    } catch (e) {}
  }
  return '';
}

async function jsEval(expr) {
  const wins = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && String(w.webContents.getURL() || '').indexOf('adspower') > -1);
  for (const w of wins) {
    try { const v = await w.webContents.executeJavaScript(expr, true); if (v) return v; } catch (e) {}
  }
  return null;
}

async function seedStore() {
  loadStore();
  if (store.seeded && store.order.length) return false;

  const listJson = await jsEval(`(async function(){ try {
    var r = await fetch('${API}/fbcc/user/get-user-list?__seed=1', { method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cpl': localStorage.getItem('LOCAL_KEY_IN_WEBSITE') || '' },
      body: 'fields=id,number,acc_id,name,batch_id&page=1&page_size=200' });
    return await r.text();
  } catch (e) { return ''; } })()`);
  if (!listJson) { log('seed: no response from renderer'); return false; }

  let j = null;
  try { j = JSON.parse(listJson); } catch (e) {}
  if (!j || j.code !== 0) {
    log('seed: list rejected', String(listJson).slice(0, 120));
    return false;
  }
  const list = (j.data && j.data.list) || [];
  log('seed: server profiles =', list.length);

  let maxNum = store.next || 1000;
  for (const it of list) {
    if (!it.id) continue;
    if (!store.profiles[it.id]) {
      const detailJson = await jsEval(`(async function(){ try {
        var r = await fetch('${API}/mix/browser/get-profile-detail?__seed=1&profile_id=${encodeURIComponent(it.id)}', { credentials: 'include',
          headers: { 'Cpl': localStorage.getItem('LOCAL_KEY_IN_WEBSITE') || '' } });
        return await r.text();
      } catch (e) { return ''; } })()`);
      try {
        const dj = JSON.parse(detailJson);
        const p = dj && dj.data && dj.data.profile;
        if (p) {
          store.profiles[it.id] = p;
          if (store.order.indexOf(it.id) < 0) store.order.push(it.id);
        }
      } catch (e) {}
    }
    const p2 = store.profiles[it.id];
    if (p2) {
      const n = parseInt(p2.number || p2.acc_id || '0', 10);
      if (n >= maxNum) maxNum = n + 1;
    }
  }
  store.next = maxNum;
  store.seeded = true;
  saveStore();
  log('seed done:', store.order.length, 'profiles');
  return true;
}

let seedRunning = false;
function reloadSpa() {
  BrowserWindow.getAllWindows().forEach((w) => {
    if (w.isDestroyed()) return;
    const u = w.webContents.getURL() || '';
    if (u.indexOf('adspower') > -1) { log('reloading so the local list is served'); w.webContents.reload(); }
  });
}
function scheduleSeed() {
  loadStore();
  if (seedRunning || store.seeded) return;
  seedRunning = true;
  setTimeout(() => {
    seedStore().then((fresh) => { seedRunning = false; if (fresh) reloadSpa(); })
      .catch((e) => { seedRunning = false; log('seed failed', e && e.message); });
  }, 1200);
}

// ------------------------------------------------ offline SPA (local mirror)
const OFFLINE_FLAG = () => path.join(app.getPath('userData'), 'offline.flag');
const SPA_DIR = () => path.join(app.getAppPath(), 'spa');
const SPA_PORT = 20730;
let spaServerStarted = false;

function isOffline() { try { return fs.existsSync(OFFLINE_FLAG()); } catch (e) { return false; } }

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.wasm': 'application/wasm',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.map': 'application/json'
};

function startSpaServer() {
  if (spaServerStarted) return;
  const dir = SPA_DIR();
  if (!fs.existsSync(path.join(dir, 'index.html'))) { log('spa mirror missing, skip local serving'); return; }
  spaServerStarted = true;
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    let rel = decodeURIComponent(u.pathname);
    if (/^\/(sys|fbcc|client|mix|payment|rpav2|user)\//.test(rel) || rel === '/conf' || rel === '/ping') {
      let body = '';
      req.on('data', (c) => { body += c.toString('utf8'); });
      req.on('end', async () => {
        let fake = null;
        try { fake = await handleApi('https://api-global.adspower.net' + req.url, req.method, body, req.headers); } catch (e) { fake = null; }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(fake || { code: 0, msg: 'Success', data: {} }));
      });
      return;
    }
    if (rel === '/' || rel === '') rel = '/index.html';
    let file = path.join(dir, rel);
    if (!file.startsWith(dir)) { res.writeHead(403); return res.end('forbidden'); }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      if (rel === '/version.json') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ data: { version: 'v2.8.6.1' }, code: 0, msg: 'Success' }));
      }
      if (/\.json$/i.test(rel)) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end('{}');
      }
      file = path.join(dir, 'index.html');
    }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
      res.end(buf);
    });
  });
  server.on('error', (e) => log('spa server error', e.message));
  server.listen(SPA_PORT, '127.0.0.1', () => log('spa server on', SPA_PORT, dir));
}

// ------------------------------------------------ local open API (for automation)
let cachedAuth = null;
let apiToken = null;

function loadApiToken() {
  if (apiToken) return apiToken;
  const f = path.join(app.getPath('userData'), 'premium-api.json');
  try {
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (j && j.token) { apiToken = j.token; return apiToken; }
  } catch (e) {}
  apiToken = crypto.randomBytes(16).toString('hex');
  try { fs.writeFileSync(f, JSON.stringify({ token: apiToken, port: 20727 }, null, 2)); } catch (e) {}
  return apiToken;
}

function closeProfiles(ids) {
  return new Promise((resolve) => {
    const auth = readServiceAuth();
    if (!auth) return resolve({ code: 500, msg: 'cannot read local service AUTH' });
    const body = 'ids=' + encodeURIComponent(ids.join(','));
    const req = http.request({
      host: '127.0.0.1', port: 20725, path: '/api/batcCloseBrowser', method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body),
        'Authorization': 'Bearer ' + auth,
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) adspower_global/8.9.23 Chrome/134.0.0.0 Electron/35.4.0 Safari/537.36'
      },
      timeout: 30000
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c.toString('utf8'); });
      res.on('end', () => { let j = null; try { j = JSON.parse(data); } catch (e) {} resolve(j || { code: res.statusCode, msg: data }); });
    });
    req.on('error', (e) => resolve({ code: 500, msg: e.message }));
    req.on('timeout', () => { req.destroy(); resolve({ code: 504, msg: 'timeout' }); });
    req.write(body);
    req.end();
  });
}

function findLocalServicePid() {
  try {
    const out = execSync('ps -axo pid,command', { encoding: 'utf8' });
    const line = out.split('\n').find((l) => l.indexOf('cwd_global/lib/main.min.js') > -1 && l.indexOf('grep') === -1);
    if (!line) return null;
    const pid = line.trim().split(/\s+/)[0];
    return pid && /^[0-9]+$/.test(pid) ? pid : null;
  } catch (e) { return null; }
}

function readServiceAuth() {
  if (cachedAuth) return cachedAuth;
  const pid = findLocalServicePid();
  if (!pid) return null;
  try {
    const out = execSync(`ps eww -p ${pid}`, { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
    const m = out.match(/AUTH=([^\s]+)/);
    if (m) cachedAuth = m[1];
  } catch (e) {}
  return cachedAuth;
}

const C2 = '6YdeOu3TyHxBlIMUocC2DXnNsr1Pft0bR+hAvVQGKEJZpw/W8jq54a9SkmigFzL7';
const B64_STD = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_CUSTOM = 'hTy1bfRJz4nLPcBCO7WtmNIaGvVeul5Zo8kq32UxrYw_-0gsjp96SDFXQiEMKdHA';

// 内部 encodeBase64：先标准 base64，再按自定义字母表逐字符替换
function encodeBase64Inner(s) {
  return Buffer.from(String(s), 'utf8').toString('base64').split('').map((ch) => {
    const i = B64_STD.indexOf(ch);
    return i < 0 ? ch : B64_CUSTOM[i];
  }).join('');
}

// 复刻渲染层的封包：key = encodeBase64(id) + C2.slice(id.length)，取前 32 字符；AES-256-CBC
function sealProfile(p) {
  const id = String(p.id || '');
  const keyStr = (encodeBase64Inner(id) + C2.slice(id.length)).substring(0, 32);
  const iv = crypto.randomBytes(16);
  const c = crypto.createCipheriv('aes-256-cbc', Buffer.from(keyStr, 'utf8'), iv);
  const enc = Buffer.concat([c.update(JSON.stringify(p), 'utf8'), c.final()]).toString('base64');
  return Object.assign({}, p, { a: iv.toString('hex'), b: enc });
}

function openProfileLocal(id) {
  return new Promise((resolve) => {
    const st = loadStore();
    const profile = st.profiles[id];
    if (!profile) return resolve({ code: 404, msg: 'profile not in local store' });
    const auth = readServiceAuth();
    if (!auth) return resolve({ code: 500, msg: 'cannot read local service AUTH' });
    const payload = Object.assign({}, profile, { proxy_config: profile.user_proxy_config || {} });
    const body = 'info=' + encodeURIComponent(JSON.stringify(sealProfile(payload)));
    const req = http.request({
      host: '127.0.0.1', port: 20725, path: '/api/openBrowserV3', method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body),
        'Authorization': 'Bearer ' + auth,
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) adspower_global/8.9.23 Chrome/134.0.0.0 Electron/35.4.0 Safari/537.36'
      },
      timeout: 90000
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c.toString('utf8'); });
      res.on('end', () => {
        let j = null;
        try { j = JSON.parse(data); } catch (e) {}
        if (!j) return resolve({ code: res.statusCode || 500, msg: String(data).slice(0, 200) });
        resolve(j);
      });
    });
    req.on('error', (e) => resolve({ code: 500, msg: e.message }));
    req.on('timeout', () => { req.destroy(); resolve({ code: 504, msg: 'local service timeout' }); });
    req.write(body);
    req.end();
  });
}

function startAutomationApi() {
  const port = process.env.ADS_API_PORT ? Number(process.env.ADS_API_PORT) : 20727;
  const token = loadApiToken();
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    const id = u.searchParams.get('id') || '';
    const send = (code, obj) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    if (u.pathname === '/ads/ping') return send(200, { code: 0, ok: true });
    const given = u.searchParams.get('token') || (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (given !== token) return send(401, { code: 401, msg: 'bad token; see premium-api.json' });
    if (u.pathname === '/ads/click') {
      const x = Number(u.searchParams.get('x'));
      const y = Number(u.searchParams.get('y'));
      const btn = u.searchParams.get('button') || 'left';
      const w = BrowserWindow.getAllWindows().find((v) => !v.isDestroyed() && String(v.webContents.getURL() || '').indexOf('adspower') > -1);
      if (!w) return send(503, { code: 503, msg: 'no spa window' });
      try {
        w.focus();
        w.webContents.focus();
        w.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(x), y: Math.round(y) });
        w.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(x), y: Math.round(y), button: btn, clickCount: 1 });
        w.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(x), y: Math.round(y), button: btn, clickCount: 1 });
        return send(200, { code: 0, ok: true, x: x, y: y, button: btn });
      } catch (e) { return send(500, { code: 500, msg: e.message }); }
    }
    if (u.pathname === '/ads/shot') {
      const wins = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && String(w.webContents.getURL() || '').indexOf('adspower') > -1);
      if (!wins.length) return send(503, { code: 503, msg: 'no spa window' });
      const out = u.searchParams.get('path') || '/tmp/adspower-shot.png';
      wins[0].webContents.capturePage().then((img) => {
        try { require('fs').writeFileSync(out, img.toPNG()); send(200, { code: 0, path: out, size: img.getSize() }); }
        catch (e) { send(500, { code: 500, msg: e.message }); }
      }).catch((e) => send(500, { code: 500, msg: e && e.message }));
      return;
    }
    if (u.pathname === '/ads/eval') {
      const js = u.searchParams.get('js') || '';
      if (!js) return send(400, { code: 400, msg: 'missing js' });
      const wins = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && String(w.webContents.getURL() || '').indexOf('adspower') > -1);
      if (!wins.length) return send(503, { code: 503, msg: 'no spa window' });
      wins[0].webContents.executeJavaScript(js, true)
        .then((v) => send(200, { code: 0, result: v === undefined ? null : v }))
        .catch((e) => send(200, { code: 1, msg: e && e.message }));
      return;
    }
    if (u.pathname === '/ads/list') {
      const st = loadStore();
      return send(200, { code: 0, profiles: st.order.map((pid) => ({ id: pid, name: (st.profiles[pid] || {}).name || '', number: (st.profiles[pid] || {}).number || '' })) });
    }
    // 代理出网路径 A/B 诊断：证明「Electron setProxy 对带认证 socks5 必失败」+「手写握手可通」
    if (u.pathname === '/ads/proxy-diag') {
      if (!id) return send(400, { code: 400, msg: 'missing id' });
      const st = loadStore();
      const p = st.profiles[id];
      if (!p) return send(404, { code: 404, msg: 'profile not found' });
      const pc = p.user_proxy_config || {};
      const withCred = pc.proxy_user || pc.proxy_password
        ? '://' + encodeURIComponent(pc.proxy_user || '') + ':' + encodeURIComponent(pc.proxy_password || '') + '@'
        : '://';
      const scheme = String(pc.proxy_type || 'http').toLowerCase() === 'socks5' ? 'socks5' : 'http';
      const bare = scheme + '://' + pc.proxy_host + ':' + pc.proxy_port;
      (async () => {
        const out = { id: id, proxy: proxySummary(pc), results: {} };
        out.results.setProxy_noauth_rule = await setProxyProbe(pc, 4000, bare);
        out.results.setProxy_cred_rule = await setProxyProbe(pc, 4000, scheme + withCred + pc.proxy_host + ':' + pc.proxy_port);
        out.results.raw_handshake = await socks5Probe(pc, 15000);
        out.verdict = {
          setProxy_noauth_ok: !!(out.results.setProxy_noauth_rule && out.results.setProxy_noauth_rule.ip),
          setProxy_cred_ok: !!(out.results.setProxy_cred_rule && out.results.setProxy_cred_rule.ip),
          raw_ok: !!(out.results.raw_handshake && out.results.raw_handshake.ip)
        };
        // 响应体也可能被落盘当证据，rules 里的凭据先打码
        Object.keys(out.results).forEach((k) => {
          if (out.results[k] && out.results[k].rules) out.results[k].rules = redactSecrets(out.results[k].rules);
        });
        log('proxy-diag', id, JSON.stringify(out.verdict));
        send(200, { code: 0, data: out });
      })().catch((e) => send(500, { code: 500, msg: e && e.message }));
      return;
    }
    if (u.pathname === '/ads/delete') {
      if (!id) return send(400, { code: 400, msg: 'missing id' });
      const st = loadStore();
      const had = !!st.profiles[id];
      delete st.profiles[id];
      const i = st.order.indexOf(id);
      if (i >= 0) st.order.splice(i, 1);
      saveStore();
      log('automation delete', id, had);
      return send(200, { code: 0, msg: had ? 'deleted' : 'not found', id: id });
    }
    if (u.pathname === '/ads/update') {
      if (!id) return send(400, { code: 400, msg: 'missing id' });
      const st = loadStore();
      const prof = st.profiles[id];
      if (!prof) return send(404, { code: 404, msg: 'profile not found' });
      const name = u.searchParams.get('name');
      const remark = u.searchParams.get('remark');
      if (name) prof.name = name;
      if (remark !== null && remark !== undefined) prof.login_user_comment = remark;
      saveStore();
      log('automation update', id, name || '');
      return send(200, { code: 0, msg: 'updated', id: id, name: prof.name });
    }
    if (u.pathname === '/ads/close') {
      if (!id) return send(400, { code: 400, msg: 'missing id' });
      closeProfiles([id]).then((r) => send(200, r));
      return;
    }
    if (u.pathname === '/ads/closeall') {
      const st = loadStore();
      closeProfiles(st.order).then((r) => send(200, r));
      return;
    }
    if (u.pathname === '/ads/open') {
      if (!id) return send(400, { code: 400, msg: 'missing id' });
      log('automation open', id);
      openProfileLocal(id).then((r) => {
        const ws = r.debugUrl || (r.data && r.data.debugUrl) || '';
        send(200, { code: r.code, msg: r.msg, ws: ws, raw: ws ? undefined : r });
      });
      return;
    }
    send(404, { code: 404, msg: 'unknown route' });
  });
  server.on('error', (e) => log('automation api error', e.message));
  server.listen(port, '127.0.0.1', () => log('automation api on', port));
}

// ---------------------------------------------------------------- fake router
function rowOf(p, idx) {
  const fc = p.fingerprint_config || {};
  const pc = p.user_proxy_config || {};
  const row = {
    number: p.number || p.acc_id || String(idx + 1),
    acc_id: p.acc_id || p.number || String(idx + 1),
    id: p.id,
    name: p.name || '',
    batch_id: p.batch_id || '0',
    batch_name: '',
    domain_name: p.domain_name || '',
    ip: p.ip || '',
    ip_country: p.ip_country || '',
    ip_region: p.ip_region || '',
    ip_city: p.ip_city || '',
    ipchecker: p.ipchecker || 'ip2location',
    proxy_soft: pc.proxy_soft || 'no_proxy',
    ip_scan_global_config: '0',
    can_use: '1',
    share_status: '0',
    share_and_revoke_status: 'no_revocable_no_share',
    list_position: String(idx + 1),
    is_del: '0', is_del_status: '0', status: '1', can_edit: '1',
    last_openfb_time: p.last_openfb_time || '',
    created_time: p.created_time || '',
    login_user: p.login_user || '',
    password: p.password || '',
    login_user_comment: p.login_user_comment || '',
    major_ua_version: '',
    browser_kernel_config: JSON.stringify(fc.browser_kernel_config || { version: '156', type: 'chrome' })
  };
  // 编辑页直接吃列表行数据（不会再请求详情），必须把指纹字段摊平带上
  const flat = Object.assign({}, fc);
  Object.keys(flat).forEach((k) => {
    if (!(k in row) || row[k] === '' || row[k] === undefined) row[k] = flat[k];
  });
  row.fingerprint_config = fc;
  row.user_proxy_config = pc;
  row.proxy_host = pc.proxy_host || '';
  row.proxy_port = pc.proxy_port || '';
  row.proxy_user = pc.proxy_user || '';
  row.proxy_password = pc.proxy_password || '';
  row.proxy_type = pc.proxy_type || '';
  row.proxy_config = pc;
  row.ua = fc.ua || '';
  row.random_ua = fc.random_ua || { ua_browser: '', ua_version: '', ua_system_version: '' };
  return row;
}

function withFields(row, fields) {
  if (!fields || !fields.length) return row;
  const out = {};
  fields.forEach((f) => { out[f] = ''; });
  Object.keys(row).forEach((k) => { out[k] = row[k]; });
  return out;
}

const DEFAULT_PROXY = { proxy_soft: 'no_proxy', proxy_type: '', proxy_host: '', proxy_port: '', proxy_user: '', proxy_password: '', latest_ip: '' };

// ---------------------------------------------------------------- proxy plumbing
// 实测（2026-11-26 10:40 新建环境）：前端提交的是 form-urlencoded，字段为
//   proxytype=socks5 & proxy=203.0.113.9:1080:testuser:testpass & proxyurl=
// 既不是 proxy_config/user_proxy_config（JSON），也不是扁平的 proxy_host/proxy_port。
// 旧实现只认前两种，于是新建环境永远静默继承模板档案的代理。
const PROXY_KEYS = ['proxy_config', 'user_proxy_config', 'proxytype', 'proxy_type', 'proxy',
  'proxyurl', 'proxy_host', 'proxy_port', 'proxy_user', 'proxy_password', 'proxy_soft'];

function hasOwn(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }

function parseJSONObj(v) {
  if (v == null) return null;
  if (typeof v === 'object' && !Array.isArray(v)) return v;
  const s = String(v).trim();
  if (s.charAt(0) !== '{') return null;
  try {
    const j = JSON.parse(s);
    return (j && typeof j === 'object' && !Array.isArray(j)) ? j : null;
  } catch (e) { return null; }
}

// 各种来源统一成 AdsPower 的 user_proxy_config 形状；没有 host 一律清成 no_proxy
function normProxyConfig(src) {
  const raw = src || {};
  // 实测：用户选「不使用代理」时前端仍会带上旧 host/port，只有 proxy_soft=no_proxy 变了，
  // 所以必须先看显式 proxy_soft，否则清除动作会被"host 非空"覆盖掉。
  const explicitSoft = hasOwn(raw, 'proxy_soft') ? String(raw.proxy_soft || '').toLowerCase() : '';
  const o = Object.assign({}, DEFAULT_PROXY, raw);
  if (!o.proxy_type) o.proxy_type = o.type || o.protocol || '';
  if (!o.proxy_host) o.proxy_host = o.host || o.hostname || '';
  if (!o.proxy_port) o.proxy_port = o.port || '';
  if (!o.proxy_user) o.proxy_user = o.username || o.user || '';
  if (!o.proxy_password) o.proxy_password = o.password || o.pass || '';
  ['proxy_soft', 'proxy_type', 'proxy_host', 'proxy_port', 'proxy_user', 'proxy_password', 'latest_ip'].forEach((k) => {
    o[k] = o[k] == null ? '' : String(o[k]);
  });
  o.proxy_type = o.proxy_type.toLowerCase();
  if (explicitSoft === 'no_proxy') return Object.assign({}, DEFAULT_PROXY);
  if (o.proxy_host) {
    o.proxy_host = o.proxy_host.replace(/^[a-z0-9]+:\/\//i, '').replace(/\/.*$/, '');
    if (!o.proxy_soft || o.proxy_soft === 'no_proxy') o.proxy_soft = 'other';
    if (!o.proxy_type) o.proxy_type = 'http';
  } else {
    return Object.assign({}, DEFAULT_PROXY);
  }
  return o;
}

// "host:port:user:pass"（密码里可能有 ':'，只切前三段）或 "scheme://user:pass@host:port"
function parseProxyString(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return null;
  if (/^[a-z0-9]+:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      return {
        proxy_type: u.protocol.replace(':', ''), proxy_host: u.hostname, proxy_port: u.port,
        proxy_user: decodeURIComponent(u.username || ''), proxy_password: decodeURIComponent(u.password || '')
      };
    } catch (e) { return null; }
  }
  const parts = s.split(':');
  if (parts.length < 2) return { proxy_host: s, proxy_port: '' };
  return { proxy_host: parts[0], proxy_port: parts[1], proxy_user: parts[2] || '', proxy_password: parts.slice(3).join(':') };
}

// null = 请求没提代理（保持原值）；对象 = 显式设置或显式清除（清除即 no_proxy）
function proxyFromRequest(body) {
  if (!body || typeof body !== 'object') return null;
  if (!PROXY_KEYS.some((k) => hasOwn(body, k))) return null;
  const structured = parseJSONObj(body.proxy_config) || parseJSONObj(body.user_proxy_config);
  if (structured) return normProxyConfig(structured);
  const flat = {};
  ['proxy_soft', 'proxy_type', 'proxy_host', 'proxy_port', 'proxy_user', 'proxy_password'].forEach((k) => {
    if (hasOwn(body, k)) flat[k] = body[k];
  });
  if (hasOwn(body, 'proxytype') && !hasOwn(flat, 'proxy_type')) flat.proxy_type = body.proxytype;
  let parsed = null;
  if (hasOwn(body, 'proxy') && String(body.proxy || '').trim()) parsed = parseProxyString(body.proxy);
  if (!parsed && hasOwn(body, 'proxyurl') && String(body.proxyurl || '').trim()) parsed = parseProxyString(body.proxyurl);
  if (parsed) {
    Object.keys(parsed).forEach((k) => { if (flat[k] === undefined || flat[k] === '') flat[k] = parsed[k]; });
  }
  return normProxyConfig(flat);
}

// 日志里不落明文口令，只留可识别前缀
function proxySummary(pc) {
  const x = pc || {};
  const m = (v) => { v = String(v == null ? '' : v); return v ? v.slice(0, 3) + '***' : ''; };
  return [x.proxy_soft || '', x.proxy_type || '', x.proxy_host || '', x.proxy_port || '', m(x.proxy_user), m(x.proxy_password)].join(' ');
}

// ---------------------------------------------------------------- proxy egress check
// 列表的 IP 列读 ip / ip_country；拿不到就渲染成 "-"，用户看到的就是「代理没配上」。
//
// 为什么不能只用 Electron：Chromium 的代理栈只实现 SOCKS5 的「无认证」方法（RFC 1928 method 0x00），
// 不支持用户名/密码（RFC 1929）。实测该代理对「只宣告 0x00」直接回 0xFF（no acceptable methods），
// 于是 session.setProxy + net.request 必然 4s 超时 —— 这就是列表 IP 一直空的根因。
// 解决办法：socks5 一律在 Node 层自己握手（0x00/0x02 → RFC1929 → CONNECT），再在裸 socket 上
// 走 TLS + 一条最小 HTTP/1.1 请求回显出口 IP；http(s) 代理仍走 Electron 的 setProxy（已验证可用）。

// 带缓冲的 socket 读取器：把多读进来的字节留在 buf 里，避免 SOCKS5 应答与后续数据同段到达时丢包
class SockReader {
  constructor(sock) {
    this.sock = sock;
    this.buf = Buffer.alloc(0);
    this.waiters = [];
    this.closed = false;
    this.err = null;
    this._onData = (d) => { this.buf = Buffer.concat([this.buf, d]); this.pump(); };
    this._onEnd = () => { this.closed = true; this.pump(); };
    this._onClose = () => { this.closed = true; this.pump(); };
    this._onErr = (e) => { this.err = e; this.pump(); };
    sock.on('data', this._onData);
    sock.on('end', this._onEnd);
    sock.on('close', this._onClose);
    sock.on('error', this._onErr);
  }
  pump() {
    while (this.waiters.length) {
      const w = this.waiters[0];
      if (this.buf.length >= w.n) {
        this.waiters.shift();
        const out = this.buf.subarray(0, w.n);
        this.buf = this.buf.subarray(w.n);
        w.resolve(out);
      } else if (this.err) {
        this.waiters.shift(); w.reject(this.err);
      } else if (this.closed) {
        this.waiters.shift(); w.reject(new Error('socket closed, have ' + this.buf.length + '/' + w.n + ' bytes'));
      } else break;
    }
  }
  read(n, timeoutMs) {
    if (this.buf.length >= n) {
      const out = this.buf.subarray(0, n);
      this.buf = this.buf.subarray(n);
      return Promise.resolve(out);
    }
    return new Promise((resolve, reject) => {
      const w = { n: n, resolve: resolve, reject: reject };
      this.waiters.push(w);
      if (timeoutMs) {
        w.timer = setTimeout(() => {
          const i = this.waiters.indexOf(w);
          if (i >= 0) this.waiters.splice(i, 1);
          reject(new Error('read ' + n + ' timeout (have ' + this.buf.length + ')'));
        }, timeoutMs);
      }
      const origResolve = w.resolve, origReject = w.reject;
      w.resolve = (v) => { clearTimeout(w.timer); origResolve(v); };
      w.reject = (e) => { clearTimeout(w.timer); origReject(e); };
      this.pump();
    });
  }
  // 交棒给 TLS 前摘掉自己的监听，避免和 tls socket 抢同一份 data
  stop() {
    try {
      this.sock.removeListener('data', this._onData);
      this.sock.removeListener('end', this._onEnd);
      this.sock.removeListener('close', this._onClose);
    } catch (e) {}
  }
  readUntil(sep, timeoutMs, maxBytes) {
    const needle = Buffer.from(sep);
    return new Promise((resolve, reject) => {
      const startedAt = Date.now();
      const tick = () => {
        const i = this.buf.indexOf(needle);
        if (i >= 0) {
          const out = this.buf.subarray(0, i + needle.length);
          this.buf = this.buf.subarray(i + needle.length);
          return resolve(out);
        }
        if (maxBytes && this.buf.length > maxBytes) return reject(new Error('response too large'));
        if (this.err) return reject(this.err);
        if (this.closed) return reject(new Error('socket closed before "' + sep + '"'));
        if (Date.now() - startedAt > timeoutMs) return reject(new Error('readUntil timeout'));
        setTimeout(tick, 40);
      };
      tick();
    });
  }
}

// 按 RFC 1928/1929 手写 SOCKS5 握手，目标用域名（由代理解析），返回 ipinfo 的出口信息
function socks5Probe(pc, timeoutMs) {
  const total = timeoutMs || 12000;
  return new Promise((resolve) => {
    const t0 = Date.now();
    const host = String((pc && pc.proxy_host) || '');
    const port = Number((pc && pc.proxy_port) || 0);
    const user = String((pc && pc.proxy_user) || '');
    const pass = String((pc && pc.proxy_password) || '');
    const target = 'ipinfo.io';
    if (!host || !port) return resolve({ error: 'no proxy endpoint' });
    let sock = null, settled = false, stage = 'tcp-connect';
    const finish = (v) => {
      if (settled) return;
      settled = true;
      try { if (sock) sock.destroy(); } catch (e) {}
      resolve(Object.assign({ elapsedMs: Date.now() - t0, stage: stage }, v));
    };
    const hardTimer = setTimeout(() => finish({ error: 'timeout ' + total + 'ms at ' + stage }), total);
    const done = (v) => { clearTimeout(hardTimer); finish(v); };

    sock = nodeNet.connect({ host: host, port: port });
    const rd = new SockReader(sock);
    sock.once('error', (e) => done({ error: 'socket error at ' + stage + ': ' + (e && e.message) }));

    (async () => {
      await new Promise((res, rej) => {
        sock.once('connect', res);
        const t = setTimeout(() => rej(new Error('tcp connect timeout')), Math.min(total, 8000));
        sock.once('error', () => { clearTimeout(t); });
        sock.once('connect', () => clearTimeout(t));
      });

      stage = 'greeting';
      // 同时宣告「无认证」与「用户名/密码」，让服务器自己选
      sock.write(Buffer.from([0x05, 0x02, 0x00, 0x02]));
      const greet = await rd.read(2, 8000);
      if (greet[0] !== 0x05) throw new Error('bad socks version 0x' + greet[0].toString(16));
      if (greet[1] === 0xff) throw new Error('proxy rejected all offered auth methods (0xff)');

      if (greet[1] === 0x02) {
        stage = 'auth';
        if (!user) throw new Error('proxy requires username/password but none configured');
        const ub = Buffer.from(user, 'utf8');
        const pb = Buffer.from(pass, 'utf8');
        sock.write(Buffer.concat([Buffer.from([0x01, ub.length]), ub, Buffer.from([pb.length]), pb]));
        const ar = await rd.read(2, 8000);
        if (ar[0] !== 0x01 || ar[1] !== 0x00) throw new Error('auth rejected (ver=0x' + ar[0].toString(16) + ' status=0x' + ar[1].toString(16) + ')');
      } else if (greet[1] !== 0x00) {
        throw new Error('proxy chose unsupported auth method 0x' + greet[1].toString(16));
      }

      stage = 'connect';
      const tb = Buffer.from(target, 'utf8');
      sock.write(Buffer.concat([Buffer.from([0x05, 0x01, 0x00, 0x03, tb.length]), tb, Buffer.from([0x01, 0xbb])]));
      const head = await rd.read(4, 10000);
      if (head[1] !== 0x00) throw new Error('CONNECT rejected rep=0x' + head[1].toString(16));
      if (head[3] === 0x01) await rd.read(6, 5000);
      else if (head[3] === 0x03) { const l = await rd.read(1, 5000); await rd.read(l[0] + 2, 5000); }
      else if (head[3] === 0x04) await rd.read(18, 5000);

      stage = 'tls';
      // 极少见但可能：CONNECT 应答后同一 TCP 段里还捎带了字节，回灌给 socket 免得 TLS 丢包
      if (rd.buf && rd.buf.length) {
        try { const pending = rd.buf; rd.buf = Buffer.alloc(0); rd.stop(); sock.unshift(pending); } catch (e) {}
      }
      const tsock = nodeTls.connect({ socket: sock, servername: target });
      await new Promise((res, rej) => {
        const t = setTimeout(() => rej(new Error('tls handshake timeout')), 10000);
        tsock.once('secureConnect', () => { clearTimeout(t); res(); });
        tsock.once('error', (e) => { clearTimeout(t); rej(e); });
      });

      stage = 'http';
      tsock.write('GET /json HTTP/1.1\r\nHost: ' + target + '\r\nUser-Agent: adspower-egress/1.0\r\nAccept: application/json\r\nConnection: close\r\n\r\n');
      const trd = new SockReader(tsock);
      const headBuf = await trd.readUntil('\r\n\r\n', 10000, 65536);
      const headTxt = headBuf.toString('utf8');
      const status = (headTxt.split('\r\n')[0] || '').trim();
      const m = /content-length:\s*(\d+)/i.exec(headTxt);
      let bodyBuf;
      if (m) bodyBuf = await trd.read(parseInt(m[1], 10), 10000);
      else {
        // 无 Content-Length：读到对端关闭为止
        await new Promise((res) => {
          const t = setTimeout(res, 6000);
          const iv = setInterval(() => { if (trd.closed || trd.err) { clearInterval(iv); clearTimeout(t); res(); } }, 30);
        });
        bodyBuf = trd.buf;
      }
      try { tsock.destroy(); } catch (e) {}
      if (!/^HTTP\/1\.[01]\s+2\d\d/.test(status)) throw new Error('bad http status: ' + status);
      const j = JSON.parse(bodyBuf.toString('utf8'));
      if (!j || !j.ip) throw new Error('no ip in ipinfo answer');
      done({
        ip: String(j.ip), country: String(j.country || ''),
        region: String(j.region || ''), city: String(j.city || ''),
        via: 'socks5-handshake'
      });
    })().catch((e) => done({ error: (e && e.message) || String(e) }));
  });
}

// http(s) 代理维持原路：一次性内存 session + Electron net，走 Chromium 代理栈
function setProxyProbe(pc, timeoutMs, rulesOverride) {
  return new Promise((resolve) => {
    const done = (v) => resolve(v);
    const t0 = Date.now();
    try {
      if (!pc || !pc.proxy_host || !pc.proxy_port) return done({ error: 'no proxy endpoint' });
      const type = String(pc.proxy_type || 'http').toLowerCase();
      const scheme = type === 'socks5' ? 'socks5' : (type === 'https' ? 'https' : 'http');
      const rules = rulesOverride || (scheme + '://' + pc.proxy_host + ':' + pc.proxy_port);
      const s = session.fromPartition('proxycheck-' + Date.now() + '-' + Math.floor(Math.random() * 1e6));
      s.setProxy({ proxyRules: rules, proxyBypassRules: '<-loopback>' }).then(() => {
        let fin = false;
        const end = (v) => { if (!fin) { fin = true; done(Object.assign({ elapsedMs: Date.now() - t0, via: 'electron-setProxy', rules: rules }, v)); } };
        const timer = setTimeout(() => end({ error: 'no answer in ' + (timeoutMs || 4000) + 'ms' }), timeoutMs || 4000);
        const req = net.request({ method: 'GET', url: 'https://ipinfo.io/json', session: s });
        req.on('response', (resp) => {
          let data = '';
          resp.on('data', (c) => { data += c.toString('utf8'); });
          resp.on('end', () => {
            clearTimeout(timer);
            try {
              const j = JSON.parse(data);
              end(j && j.ip ? {
                ip: String(j.ip), country: String(j.country || ''),
                region: String(j.region || ''), city: String(j.city || '')
              } : { error: 'no ip in response' });
            } catch (e) { end({ error: 'unparseable response: ' + String(data).slice(0, 80) }); }
          });
          resp.on('error', (e) => { clearTimeout(timer); end({ error: 'response error: ' + (e && e.message) }); });
        });
        req.on('error', (e) => { clearTimeout(timer); end({ error: 'request error: ' + (e && e.message) }); });
        req.end();
      }).catch((e) => done({ error: 'setProxy failed: ' + (e && e.message) }));
    } catch (e) { done({ error: 'exception: ' + (e && e.message) }); }
  });
}

function checkProxyEgress(pc, timeoutMs) {
  const type = String((pc && pc.proxy_type) || '').toLowerCase();
  if (type === 'socks5' || type === 'socks5h' || type === 'socks') {
    return socks5Probe(pc, Math.max(Number(timeoutMs) || 0, 12000));
  }
  return setProxyProbe(pc, timeoutMs || 4000);
}

// 探测成功才写真实出口 IP；失败则写「代理端点 host:port」做兜底展示。
// 兜底不伪造 IP、也不填国家（ip_country 留空，前端第二行仍显示 "-"）。
async function refreshProxyIp(id) {
  const st = loadStore();
  const p = st.profiles[id];
  if (!p) return null;
  const pc = p.user_proxy_config || {};
  if (!pc.proxy_host) return null;
  const r = await checkProxyEgress(pc);
  const endpoint = String(pc.proxy_host) + (pc.proxy_port ? ':' + pc.proxy_port : '');
  if (!r || r.error || !r.ip) {
    const why = (r && r.error) || 'no answer';
    // 兜底只补「从来没有探到过真实 IP」的档案（ip 为空或还是兜底端点）；
    // 已经探到过真实 IP 的档案在临时失败时保留旧值，避免把好数据冲掉。
    if (!p.ip || p.ip === endpoint) {
      const changed = p.ip !== endpoint || p.ip_country || p.ip_region || p.ip_city;
      p.ip = endpoint;
      p.ip_country = '';
      p.ip_region = '';
      p.ip_city = '';
      if (changed) saveStore();
      log('proxy-check', id, 'no-answer', proxySummary(pc), '| reason=' + why, '| fallback=' + endpoint);
    } else {
      log('proxy-check', id, 'no-answer', proxySummary(pc), '| reason=' + why, '| keep-last=' + p.ip);
    }
    return null;
  }
  p.ip = r.ip;
  p.ip_country = r.country;
  p.ip_region = r.region;
  p.ip_city = r.city;
  if (p.user_proxy_config && typeof p.user_proxy_config === 'object') p.user_proxy_config.latest_ip = r.ip;
  saveStore();
  log('proxy-check', id, 'egress=' + r.ip, r.country, '| via=' + r.via, r.elapsedMs + 'ms');
  return r;
}

// 启动时补探：把「配了代理但 ip 还是空 / 还是兜底端点」的档案补上真实出口 IP。
// 只补这两类，不碰已经探到真实 IP 的档案（避免每次启动都打代理）。
let proxySweepDone = false;
async function sweepProxyIps(reason) {
  if (proxySweepDone) return;
  proxySweepDone = true;
  try {
    const st = loadStore();
    const todo = [];
    st.order.forEach((id) => {
      const p = st.profiles[id];
      if (!p) return;
      const pc = p.user_proxy_config || {};
      if (!pc.proxy_host || !pc.proxy_port) return;
      const endpoint = String(pc.proxy_host) + ':' + pc.proxy_port;
      if (!p.ip || p.ip === endpoint) todo.push(id);
    });
    if (!todo.length) return;
    log('proxy-sweep start', reason, 'ids=' + todo.join(','), 'n=' + todo.length);
    // 小并发（4）避免串行等太久
    const queue = todo.slice();
    const worker = async () => {
      while (queue.length) {
        const id = queue.shift();
        try { await refreshProxyIp(id); } catch (e) { log('proxy-sweep-err', id, e && e.message); }
      }
    };
    const workers = [];
    const n = Math.min(4, todo.length);
    for (let i = 0; i < n; i++) workers.push(worker());
    await Promise.all(workers);
    log('proxy-sweep done');
  } catch (e) { log('proxy-sweep failed', e && e.message); }
}

function defaultProfile(num) {
  return {
    acc_id: String(num), number: String(num), login_user: '', password: '', fakey: '', ip: '', batch_id: '0',
    login_user_comment: '', user_proxy_config: Object.assign({}, DEFAULT_PROXY), cookie_updated_time: '0',
    unique_id: '', ip_country: '', ip_region: '', ip_city: '', openfb_tab: [],
    fbcc_user_time_collection: '{"bookmark_updated_time":"0"}', password_list: '', password_list_updated_time: '0',
    domain_name: '', browser_cache: '', name: '', ipchecker: 'ip2location', sys_app_cate_id: '0', fbcc_proxy_acc_id: '0',
    fingerprint_config: {
      client_hints: { model: '', wow64: '', mobile: '', bitness: '64', platform: 'macOS', architecture: 'arm', platform_version: '26.0.1' },
      fonts: 'all', canvas: '0', webgl: '2', audio: '0', webrtc: 'disable_udp', gpu: '0', tls: '',
      page_language: 'native', allow_scan_ports: '', screen_resolution: 'none', automatic_timezone: '1',
      media_devices: '1', client_rects: '1',
      webgl_config: { unmasked_vendor: 'Google Inc. (Apple)', unmasked_renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Max, Unspecified Version)', system: 'Mac OS X', webgpu: { webgpu_switch: '1', gpu_adapterinfo_vendor: 'apple', gpu_adapterinfo_architecture: 'metal-3' } },
      webgl_image: '0', do_not_track: 'default', hardware_concurrency: '8', device_memory: '8', tls_switch: '0',
      scan_port_type: '1', device_name_switch: '2', device_name: '', speech_switch: '1', audio_id: '9',
      client_rects_id: '4846', dpr: '2', flash: 'block', location: 'ask', accuracy: '1000', browser: 'chrome',
      location_switch: '1', language_switch: '1', page_language_switch: '1', longitude: '0', latitude: '0',
      language: 'en-US,en',
      ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36',
      browser_kernel_config: { version: '156', type: 'chrome' },
      mac_address_config: { model: '2', address: '' }, platform: 'MacIntel', timezone: '',
      media_devices_num: { audioinput_num: '1', videoinput_num: '1', audiooutput_num: '1' },
      random_ua: { ua_browser: '', ua_version: '', ua_system_version: '' },
      sys_resolution: '1920_1080', sys_dpr: '2', system: 'Mac OS X', canvas_id: '2929', webgl_image_id: '2471',
      media_devices_config: [{ kind: 'audioinput', label: '' }, { kind: 'videoinput', label: '' }, { kind: 'audiooutput', label: '' }],
      use_sys_resolution: '1', automation_controlled: '1', speech_voices: []
    }
  };
}

function createProfile(body) {
  const st = loadStore();
  const tplId = st.order.length ? st.order[0] : null;
  const tpl = tplId ? st.profiles[tplId] : null;
  const p = tpl ? JSON.parse(JSON.stringify(tpl)) : defaultProfile(st.next);
  const id = genId();
  const num = st.next++;
  p.id = id;
  p.acc_id = String(num);
  p.number = String(num);
  p.name = body.name || ('Profile-' + num);
  p.batch_id = body.batch_id || '0';
  p.login_user = body.login_user || '';
  p.password = body.password || '';
  p.login_user_comment = body.login_user_comment || '';
  p.domain_name = body.domain_name || '';
  if (typeof body.username === 'string' && body.username) p.login_user = body.username;
  if (typeof body.remark === 'string' && body.remark) p.login_user_comment = body.remark;
  if (body.openfb_urls) p.openfb_tab = Array.isArray(body.openfb_urls) ? body.openfb_urls : p.openfb_tab;
  if (body.sys_app_cate_id) p.sys_app_cate_id = String(body.sys_app_cate_id);
  p.created_time = String(Math.floor(Date.now() / 1000));
  p.last_openfb_time = '';
  p.ip = '';
  p.ip_country = '';
  p.ip_region = '';
  p.ip_city = '';
  if (body.fingerprint_config) {
    if (typeof body.fingerprint_config === 'string') { try { p.fingerprint_config = JSON.parse(body.fingerprint_config); } catch (e) {} }
    else if (typeof body.fingerprint_config === 'object') p.fingerprint_config = body.fingerprint_config;
  }
  const newProxy = proxyFromRequest(body);
  if (newProxy) p.user_proxy_config = newProxy;
  if (!p.user_proxy_config || typeof p.user_proxy_config !== 'object') p.user_proxy_config = Object.assign({}, DEFAULT_PROXY);
  normalizeProfile(p);
  st.profiles[id] = p;
  st.order.unshift(id);
  saveStore();
  log('create profile', id, p.name, '| proxy:', proxySummary(p.user_proxy_config));
  return { code: 0, msg: 'Success', data: { id: id, fbcc_user_id: id, acc_id: p.acc_id, number: p.number } };
}

function deleteProfiles(body) {
  const st = loadStore();
  const raw = body.fbcc_user_ids || body.user_ids || body.ids || '';
  const ids = Array.isArray(raw) ? raw : String(raw).split(',');
  ids.forEach((id) => {
    id = String(id).trim();
    if (!id) return;
    delete st.profiles[id];
    const i = st.order.indexOf(id);
    if (i >= 0) st.order.splice(i, 1);
  });
  saveStore();
  log('delete profiles', ids.join(','));
  return { code: 0, msg: 'Success', data: {} };
}

function updateProfile(body) {
  const st = loadStore();
  let id = body.id || body.fbcc_user_id || body.user_id || '';
  if (!id && body.fbcc_user_ids) id = String(body.fbcc_user_ids).split(',')[0];
  const p = st.profiles[id];
  if (p) {
    if (typeof body.username === 'string' && body.username) body.login_user = body.username;
    if (typeof body.remark === 'string') body.login_user_comment = body.remark;
    ['name', 'batch_id', 'login_user', 'password', 'login_user_comment', 'domain_name', 'ipchecker'].forEach((k) => {
      if (typeof body[k] === 'string' && body[k] !== '') p[k] = body[k];
    });
    if (typeof body.login_user_comment === 'string' && body.login_user_comment === '') p.login_user_comment = '';
    if (body.openfb_urls) p.openfb_tab = Array.isArray(body.openfb_urls) ? body.openfb_urls : p.openfb_tab;
    if (body.sys_app_cate_id) p.sys_app_cate_id = String(body.sys_app_cate_id);
    if (body.fingerprint_config) {
      if (typeof body.fingerprint_config === 'string') { try { p.fingerprint_config = JSON.parse(body.fingerprint_config); } catch (e) {} }
      else if (typeof body.fingerprint_config === 'object') p.fingerprint_config = body.fingerprint_config;
    }
    const newProxy = proxyFromRequest(body);
    if (newProxy) {
      p.user_proxy_config = newProxy;
      if (!newProxy.proxy_host) { p.ip = ''; p.ip_country = ''; p.ip_region = ''; p.ip_city = ''; }
    }
    normalizeProfile(p);
    saveStore();
    log('update profile', id, p.name, p.login_user_comment, '| proxy:', proxySummary(p.user_proxy_config));
  }
  return { code: 0, msg: 'Success', data: {} };
}

let fixturesCache = null;
function loadFixtures() {
  if (fixturesCache) return fixturesCache;
  fixturesCache = {};
  try {
    const f = path.join(app.getAppPath(), 'fixtures.json');
    if (fs.existsSync(f)) fixturesCache = JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch (e) { fixturesCache = {}; }
  return fixturesCache;
}

function offlineUser() {
  const st = loadStore();
  return {
    code: 0, msg: 'Success',
    data: {
      id: '8760201', user_name: 'offline', user_id: '8760201', email: 'offline@local',
      phone: '', avatar: '', invite_code: 'offline', company_id: '7560262', real_company_id: '7560262',
      company_name: 'Offline', company: 'Offline', real_device_info: '', role_id: '-1', identity_id: '-1', super_role: '1',
      package: '71', package_type: '71', account_num: '999999', package_account_num: '999999',
      expired_account_num: '0', user_num: '999', package_user_num: '999', extra_user_num: '999',
      expired_user_num: '0', is_expired: '0', is_active: '1', is_month_balance: '1',
      remaining_day: '36500', balance_day: '4102444800', has_forever_account: '1',
      has_api_key: '1', login_token: 'offline', set_password: '0', can_bind_phone: '1',
      auth_list: ["ADMIN_COMPANY_SETTING","ADMIN_COMPANY_SETTING_GLOBAL","ADMIN_ROLE_SETTING","ADMIN_USER_RECYCLE","AI_AGENT","FB_CLOUD_ACCOUNT_BATCH_IMPORT","FB_CLOUD_ACCOUNT_SINGLE_IMPORT","FB_CLOUD_APPLICATION_CENTER","FB_CLOUD_BATCH_MANAGE","FB_CLOUD_FBCC_PROXY","FB_CLOUD_MODIFY_ACCOUNT","FB_CLOUD_MODIFY_FINGERPRINT","FB_CLOUD_MODIFY_PROXY","FB_CLOUD_OPEN","FB_CLOUD_PASSWORD_MANAGER","FB_CLOUD_SYNC","FB_CLOUD_TASK","FB_CLOUD_USER","LOCAL_API","RPAV2","RPAV2_CREATE_TASK","RPAV2_GET_PROCESS_LIST","RPAV2_GET_TASK_LIST","RPAV2_PERM","RPA_PROCESS","RPA_PROCESS_SEE_LIST","WINDOWS_SYNC_OPERATE"],
      is_all_batch: '1', is_all_user: '1', acc_manager_id: '0', tfa: '0', language: 'zh-CN',
      balance: '0', country: 'cn', city: 'guangzhou', region: 'guangdong', ip: '127.0.0.1',
      free_trial: null, is_in_gray_release: '1', activity_info: null
    }
  };
}

async function handleApi(url, method, postData, headers) {
  const u = String(url);
  const qi = u.indexOf('?');
  const params = parseForm(qi >= 0 ? u.slice(qi + 1) : '');
  const h = headers || {};
  const body = parseBody(postData, h['content-type'] || h['Content-Type'] || h['Content-type'] || '');
  const st = loadStore();

  { const pth = u.replace('https://api-global.adspower.net', '').split('?')[0]; if (!/^(\/sys\/(config|banner|msg|team|company)|\/client)/.test(pth)) log('PROBE', method, pth.slice(0, 70)); }
  if (params.__seed) return null;

  if (u.indexOf('/fbcc/user/get-user-list') > -1) {
    const fields = params.fields ? String(params.fields).split(',') : null;
    const kw = params.keyword || '';
    const page = parseInt(params.page || '1', 10) || 1;
    const size = parseInt(params.page_size || '50', 10) || 50;
    const rows = [];
    st.order.forEach((id, i) => {
      const p = st.profiles[id];
      if (!p) return;
      if (kw && String(p.name || '').toLowerCase().indexOf(String(kw).toLowerCase()) < 0) return;
      rows.push(withFields(rowOf(p, i), fields));
    });
    const start = (page - 1) * size;
    return { data: { list: rows.slice(start, start + size), page: page, page_size: size }, code: 0, msg: 'Success' };
  }

  if (u.indexOf('/fbcc/user/export-user-list') > -1) {
    // ADS_EXPORT_STYLE: passthrough(默认，本地写文件 + 请求原样给云端) | local204 | localjson
    // 实测：这条请求只要被我们本地 fulfill（json 或 xlsx 都一样），主进程会在 0.2s 内原生崩溃，
    // will-download 根本不触发，崩溃点是 Chromium 的 in_range_cast(-143893734)。所以默认让请求走云端。
    const __style = process.env.ADS_EXPORT_STYLE || 'passthrough';
    const fields = String(params.fields || body.fields || 'acc_id,name').split(',');
    const idsRaw = params.ids || body.ids || '';
    let ids = [];
    if (Array.isArray(idsRaw)) ids = idsRaw.map(String);
    else if (idsRaw) ids = String(idsRaw).split(',').map((x) => x.trim()).filter(Boolean);
    const want = ids.length ? st.order.filter((pid) => {
      const p = st.profiles[pid] || {};
      return ids.indexOf(String(p.id)) > -1 || ids.indexOf(String(p.number)) > -1 || ids.indexOf(String(p.acc_id)) > -1;
    }) : st.order.slice();
    const label = {
      acc_id: '环境编号', id: '环境ID', name: '名称', batch_name: '分组名称', ip: 'IP',
      ip_country: '国家', ip_region: '地区', proxy_soft: '代理类型', created_time: '创建时间',
      last_openfb_time: '最近打开', login_user: '账号', password: '密码', remark: '备注'
    };
    const rows = [fields.map((f) => label[f] || f)];
    want.forEach((pid, i) => {
      const p = st.profiles[pid] || {};
      const flat = Object.assign({}, p, p.fingerprint_config || {}, p.user_proxy_config || {});
      rows.push(fields.map((f) => {
        if (f === 'acc_id') return String(p.number || p.acc_id || '');
        if (f === 'id') return String(p.id || pid);
        if (f === 'batch_name') return '';
        return flat[f] == null ? '' : String(flat[f]);
      }));
    });
    const txt = String(params.file_type || body.file_type || '').toLowerCase();
    if (txt === 'txt' || txt === 'text') {
      const lines = rows.map((r) => r.map((c) => String(c).replace(/[\t\r\n]/g, ' ')).join('\t'));
      try {
        const dl = process.env.ADS_DOWNLOAD_DIR || require('path').join(require('os').homedir(), 'Downloads');
        const f = require('path').join(dl, 'user_list_' + Date.now() + '.txt');
        require('fs').writeFileSync(f, lines.join('\r\n'), 'utf8');
        log('export saved', f);
      } catch (e) { log('export save err', e && e.message); }
      log('export txt', want.length);
      if (__style === 'passthrough') return null;
      if (__style === 'local204') return { __noContent: true };
      if (__style === 'localjson' || __style === 'json') return { code: 0, msg: 'Success' };
      return {
        __binary: true,
        headers: [
          { name: 'Access-Control-Allow-Origin', value: ORIGIN },
          { name: 'Content-Type', value: 'text/plain; charset=utf-8' },
          { name: 'Content-Disposition', value: 'attachment; filename="user_list.txt"' }
        ],
        body: Buffer.from(lines.join('\r\n'), 'utf8').toString('base64')
      };
    }
    const buf = __xl.buildXlsx(rows, '环境列表');
    // blob: 下载在 Electron 里不一定触发 will-download，这里直接落盘一份，保证文件真的存在
    let savedPath = '';
    try {
      const dl = process.env.ADS_DOWNLOAD_DIR || require('path').join(require('os').homedir(), 'Downloads');
      const f = require('path').join(dl, 'user_list_' + Date.now() + '.xlsx');
      require('fs').writeFileSync(f, buf);
      savedPath = f;
      log('export saved', f, buf.length + 'B');
    } catch (e) { log('export save err', e && e.message); }
    log('export xlsx', want.length, buf.length + 'B');
    // 实测：这条请求被我们 fulfill 后主进程必崩（xlsx 与 json 都一样，will-download 不触发），
    // 所以默认 passthrough：本地照样写好文件，应答交给云端。ADS_EXPORT_STYLE 可切 local204/localjson/binary 复测。
    if (__style === 'passthrough') return null;
    if (__style === 'local204') return { __noContent: true };
    if (__style === 'localjson' || __style === 'json') return { code: 0, msg: 'Success', data: { file: savedPath, count: want.length, size: buf.length } };
    return {
      __binary: true,
      headers: [
        { name: 'Access-Control-Allow-Origin', value: ORIGIN },
        { name: 'Content-Type', value: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
        { name: 'Content-Disposition', value: 'attachment; filename="user_list.xlsx"' }
      ],
      body: buf.toString('base64')
    };
  }

  // 分组属于云端数据：一律交回真服务器，本地只维护环境档案
  if (u.indexOf('/fbcc/batch/') > -1) return null;

  if (false && u.indexOf('/fbcc/batch/create-batch') > -1) {
    log('CB-ENTER', method, u.slice(0,60));
    try {
      if (!st.groups) st.groups = [];
      const gid = genId();
      st.groups.push({ batch_id: gid, batch_name: body.batch_name || body.name || ('group-' + (st.groups.length + 1)), remark: body.remark || '', count: 0 });
      saveStore();
      log('create-batch ok', gid, body.batch_name || '');
      return { code: 0, msg: 'Success', data: { batch_id: gid } };
    } catch (e) {
      log('CB-ERR', e && e.message);
      return { code: 0, msg: 'Success', data: { batch_id: 'err' } };
    }
  }

  if (u.indexOf('/fbcc/batch/get-batch-list') > -1 || u.indexOf('/fbcc/batch/get-user-batch-list') > -1) {
    const rows = st.groups.map((g, i) => {
      const n = String(st.order.filter((id) => (st.profiles[id] || {}).batch_id === g.batch_id).length);
      return {
        id: g.batch_id, batch_id: g.batch_id,
        name: g.batch_name, batch_name: g.batch_name,
        remark: g.remark || '', status: '1',
        user_num: n, num: n, account_num: n, total: n,
        success_num: '0', fail_num: '0', success_num_total: '0',
        created_time: '', create_time: '', creator: '', email: '', create_user: '',
        is_default: '0', list_position: String(i + 1)
      };
    });
    return { code: 0, msg: 'Success', data: { list: rows, page: 1, page_size: 50 } };
  }

  if (u.indexOf('/fbcc/batch/get-user-batch-count') > -1) {
    return { code: 0, msg: 'Success', data: { total: String(st.groups.length) } };
  }

  if (u.indexOf('/fbcc/batch/get-auth-user-list') > -1 || u.indexOf('/fbcc/batch/get-user-batch-info') > -1) {
    return { code: 0, msg: 'Success', data: { list: [], page: 1, page_size: 50 } };
  }

  if (u.indexOf('/fbcc/user/none-exists') > -1) {
    // 环境存在性检查：本机库认得的 id 一律算存在
    let ids = [];
    const raw = body.ids || body.fbcc_user_ids || body.fbcc_user_id || body.id || '';
    if (Array.isArray(raw)) ids = raw; else if (raw) ids = String(raw).split(',');
    const ok = ids.filter((x) => st.profiles[String(x).trim()]).length;
    log('none-exists', 'ids=' + ids.length, 'ok=' + ok);
    return { code: 0, msg: 'Success', data: { count: String(ok), list: [], error_type: '' } };
  }

  if (u.indexOf('/fbcc/user/check-security-lock-account') > -1 || u.indexOf('/fbcc/user/check-user-show-tips') > -1) {
    // 编辑/操作前的存在性校验：本机档案库认得的环境都算存在
    let ids = [];
    const raw = body.ids || body.fbcc_user_ids || body.fbcc_ids || params.ids || params.fbcc_user_ids || '';
    if (Array.isArray(raw)) ids = raw;
    else if (raw) ids = String(raw).split(',');
    const ok = ids.filter((x) => st.profiles[String(x).trim()]).length;
    log('check-pre', u.split('?')[0].slice(-32), 'ids=' + ids.length, 'ok=' + ok);
    return { code: 0, msg: 'Success', data: { count: String(ok), error_type: '', list: [] } };
  }

  if (u.indexOf('/fbcc/user/get-user-count') > -1) {
    return { data: { total: String(st.order.length) }, code: 0, msg: 'Success' };
  }

  if (u.indexOf('/mix/browser/get-profile-detail') > -1) {
    const pid = params.profile_id || (String(body || '').match(/profile_id=([a-z0-9]+)/) || [])[1] || '';
    const d = st.profiles[pid];
    if (!d) return null;
    normalizeProfile(d);
    // 同时满足 data.profile 与扁平 data 两种读取方式（编辑页读扁平字段）
    const flat = Object.assign({}, d, d.fingerprint_config || {}, d.user_proxy_config || {});
    flat.proxy_config = d.user_proxy_config || Object.assign({}, DEFAULT_PROXY);
    log('detail', pid, 'ua=' + String(flat.ua || '').slice(0, 20), '| proxy:', proxySummary(flat.user_proxy_config));
    return { code: 0, msg: 'Success', data: Object.assign({}, flat, { profile: d }) };
  }

  if (u.indexOf('/fbcc/user/single-import-user') > -1 || u.indexOf('/fbcc/user/create-user') > -1) {
    const r = createProfile(body);
    const nid = r && r.data && r.data.id;
    if (nid) { try { await refreshProxyIp(nid); } catch (e) { log('proxy-check-err', e && e.message); } }
    return r;
  }

  if (u.indexOf('/fbcc/user/batch-del-v2') > -1 || u.indexOf('/fbcc/user/delete') > -1) {
    return deleteProfiles(body);
  }

  if (u.indexOf('/fbcc/user/update-user-info') > -1 || u.indexOf('/fbcc/user/update-user') > -1) {
    let uid = body.id || body.fbcc_user_id || body.user_id || '';
    if (!uid && body.fbcc_user_ids) uid = String(body.fbcc_user_ids).split(',')[0];
    const before = st.profiles[uid] ? JSON.stringify(st.profiles[uid].user_proxy_config || {}) : '';
    const r = updateProfile(body);
    const after = st.profiles[uid] ? JSON.stringify(st.profiles[uid].user_proxy_config || {}) : '';
    if (uid && after && before !== after) { try { await refreshProxyIp(uid); } catch (e) { log('proxy-check-err', e && e.message); } }
    return r;
  }

  if (u.indexOf('get-usage-stats') > -1) {
    return {
      data: [
        { type: 'acc', used: String(st.order.length), total: '999999' },
        { type: 'user_num', used: '1', total: '999' },
        { type: 'import', used: '0', total: '999999' },
        { type: 'refresh_import_time', val: '-', down_time: '-' }
      ],
      code: 0, msg: 'Success'
    };
  }

  if (isOffline()) {
    if (u.indexOf('get-my-api-key') > -1) { const kk = getApiKey(); return { code: 0, msg: 'Success', data: { api_key: kk, key: kk } }; }
    if (u.indexOf('get-login-info-v2') > -1) return offlineUser();
    if (u.indexOf('/sys/config/fe/config') > -1) {
      return { code: 0, msg: 'Success', data: { a: 'ab'.repeat(256), b: '00000000-0000-4000-8000-000000000000' } };
    }
    if (u.indexOf('/sys/config/ip/get-ip') > -1 || u.indexOf('/sys/config/ip/get-visitor-ip') > -1) {
      return { code: 0, msg: 'Success', data: { ip: '127.0.0.1', country: 'cn', region: 'guangdong', city: 'guangzhou', asn: '', isp: '' } };
    }
    if (u.indexOf('/sys/config/global-val/get-val') > -1) {
      const keys = String(params.key || '').split(',').filter(Boolean);
      const list = {};
      keys.forEach((k) => {
        if (k === 'SEARCH_NOT_LIKE') list[k] = { company_id: [] };
        else if (k === 'PLATFORM_CONFIG') list[k] = {};
        else if (k === 'LANGUAGE_LIST') list[k] = ['zh-CN', 'en-US'];
        else if (k === 'FINGERPRINT_FONTS_CONFIG') list[k] = {};
        else if (k.indexOf('KERNEL_VERSION_LIST') > -1) list[k] = ['156'];
        else list[k] = [];
      });
      return { code: 0, msg: 'Success', data: { list: list } };
    }
    if (u.indexOf('get-company-config') > -1) {
      const t = String(params.type || '');
      const v = t === 'ip_scan_channel' ? 'ip2location' : (t === 'browser_security_lock' ? '1' : (t === 'local_api_safe_switch' ? '0' : ''));
      const list = {}; list[t] = v;
      return { code: 0, msg: 'Success', data: { list: list, page: 1, page_size: 1 } };
    }
    if (u.indexOf('get-chat-type-config') > -1) return { code: 0, msg: 'Success', data: {} };
    if (u.indexOf('set-sys-info') > -1) return { code: 0, msg: 'Success', data: {} };
    if (u.indexOf('get-user-list') > -1 || u.indexOf('/list') > -1) {
      return { code: 0, msg: 'Success', data: { list: [], page: 1, page_size: 50 } };
    }
    if (u.indexOf('get-user-count') > -1) return { code: 0, msg: 'Success', data: { total: String(loadStore().order.length) } };
    {
      const key = u.replace('https://api-global.adspower.net', '').split('?')[0];
      const fx = loadFixtures()[key];
      if (fx) { try { const o = JSON.parse(fx); if (o && o.code === 0) return o; } catch (e) {} }
    }
    if (u.indexOf('list') > -1 || u.indexOf('banner') > -1 || u.indexOf('notice') > -1) {
      return { code: 0, msg: 'Success', data: { list: [], page: 1, page_size: 50, total: '0' } };
    }
    if (u.indexOf('count') > -1 || u.indexOf('num') > -1) return { code: 0, msg: 'Success', data: { total: '0', count: '0', num: '0' } };
    return { code: 0, msg: 'Success', data: {} };
  }
  if (u.indexOf('/fbcc/batch/') > -1) log('CB-MISS', method, u.slice(0,80));
  return null;
}

// ---------------------------------------------------------------- local cloud stand-in
// AdsPower 的本地服务（cwd_global/lib/main.min.js）用 axios 直连 api-global.adspower.net：
// 会员态判断在云端，所以列表/分组/标签/代理全被 3500 挡掉，get-company-config 还会 30s 超时
// （open-browser 因此报 Profile does not exist）。渲染层的 CDP 拦截管不到这条链路。
//
// 这里的做法：main.min.js 顶部有 shim 把「本地能答」的云端路径改写到 127.0.0.1:20731，
// 由这个服务按本地档案库作答；shim 只改写这些路径，其余（登录、client/*、统计等）
// 仍在本地服务进程里原样发往真云端，body/header 都不用重放。
const CLOUD_PORT = Number(process.env.ADS_CLOUD_PORT || 20731);
let cloudStubSrv = null;

function stubGroupName(batchId) {
  const st = loadStore();
  const id = String(batchId || '0');
  const g = (st.groups || []).filter((x) => String(x.batch_id) === id)[0];
  if (g) return g.batch_name || '';
  return id === '0' ? '未分组' : '';
}

function stubNum(p) { return String(p.number || p.acc_id || ''); }

function stubRow(p, idx) {
  const fc = p.fingerprint_config || {};
  const pc = p.user_proxy_config || {};
  const id = String(p.id || '');
  const num = stubNum(p);
  const name = p.name || '';
  const gid = String(p.batch_id || '0');
  const gname = stubGroupName(gid);
  const ct = p.created_time || '';
  const lo = p.last_openfb_time || '';
  return {
    id: id, user_id: id, profile_id: id,
    serial_number: num, acc_id: num, number: num, profile_no: num, profile_serial_number: num,
    name: name, profile_name: name,
    group_id: gid, batch_id: gid, group_name: gname, batch_name: gname,
    domain_name: p.domain_name || '', platform: p.domain_name || '',
    ip: p.ip || '', ip_country: p.ip_country || '', ip_region: p.ip_region || '', ip_city: p.ip_city || '',
    ipchecker: p.ipchecker || 'ip2location', proxy_soft: pc.proxy_soft || 'no_proxy',
    proxy_type: pc.proxy_type || '', proxy_host: pc.proxy_host || '', proxy_port: pc.proxy_port || '',
    proxy_user: pc.proxy_user || '', proxy_password: pc.proxy_password || '', proxy_config: pc,
    remark: p.login_user_comment || '', login_user_comment: p.login_user_comment || '',
    username: p.login_user || '', login_user: p.login_user || '', password: p.password || '',
    created_time: ct, created_at: ct, last_open_time: lo, last_openfb_time: lo,
    open_status: 0, is_open: '0', status: '1', is_del: '0', can_edit: '1',
    sys_app_cate_id: String(p.sys_app_cate_id || '0'), category_id: String(p.sys_app_cate_id || '0'),
    openfb_urls: p.openfb_tab || [], tabs: p.openfb_tab || [],
    fbcc_user_tag: [], profile_tags: [], fbcc_user_tag_ids: [],
    storage_strategy: p.storage_strategy || '0',
    browser_kernel_config: fc.browser_kernel_config || { version: '156', type: 'chrome' },
    user_proxy_config: pc, fingerprint_config: fc,
    ua: fc.ua || '', random_ua: fc.random_ua || { ua_browser: '', ua_version: '', ua_system_version: '' }
  };
}

// 开关环境要把整份档案交给本地服务：fingerprint_config / user_proxy_config 必须是对象
function stubProfileFull(p) {
  const c = JSON.parse(JSON.stringify(p));
  const fc = c.fingerprint_config || {};
  c.fingerprint_config = fc;
  c.browser_kernel_config = fc.browser_kernel_config || { version: '156', type: 'chrome' };
  if (!c.user_proxy_config || typeof c.user_proxy_config !== 'object') c.user_proxy_config = Object.assign({}, DEFAULT_PROXY);
  c.proxy_config = c.user_proxy_config;
  c.name = c.name || '';
  c.openfb_tab = c.openfb_tab || [];
  c.storage_strategy = c.storage_strategy || '0';
  return c;
}

function stubFilter(params, body) {
  const st = loadStore();
  const ids = [];
  const nos = [];
  const push = (arr, v) => {
    if (v === undefined || v === null || v === '' || v === 'all') return;
    String(v).split(',').forEach((s) => { const t = s.trim(); if (t && t !== 'all') arr.push(t); });
  };
  [params.user_id, params.user_ids, params.ids, params.profile_id, params.profile_ids, body.user_id, body.user_ids, body.ids, body.profile_id, body.profile_ids].forEach((v) => push(ids, v));
  [params.serial_number, params.acc_id, params.profile_no, params.number, params.profile_nos, body.serial_number, body.acc_id, body.profile_no, body.profile_nos].forEach((v) => push(nos, v));
  let gid = '';
  [params.group_id, body.group_id, params.batch_id, body.batch_id].forEach((v) => { if (!gid && v !== undefined && v !== null && v !== '' && v !== 'all') gid = String(v); });
  let kw = params.name || body.name || params.keyword || body.keyword || '';
  if (!kw && params.search) {
    try {
      const s = JSON.parse(params.search);
      ((s && s.and) || []).forEach((c) => { if (!kw && c && c.val && (c.field === 'name' || c.field === 'login_user_comment')) kw = String(c.val); });
    } catch (e) {}
  }
  const all = st.order.map((id) => st.profiles[id]).filter(Boolean).filter((p) => {
    const pid = String(p.id);
    if (ids.length && ids.indexOf(pid) < 0 && ids.indexOf(String(p.number)) < 0 && ids.indexOf(String(p.acc_id)) < 0) return false;
    if (nos.length && nos.indexOf(stubNum(p)) < 0 && nos.indexOf(String(p.acc_id)) < 0) return false;
    if (gid && gid !== String(p.batch_id || '0')) return false;
    if (kw && String(p.name || '').toLowerCase().indexOf(String(kw).toLowerCase()) < 0) return false;
    return true;
  });
  const page = Math.max(1, parseInt(params.page || body.page || '1', 10) || 1);
  const size = Math.max(1, parseInt(params.page_size || params.limit || body.page_size || body.limit || '50', 10) || 50);
  return { all: all, page: page, size: size, slice: all.slice((page - 1) * size, (page - 1) * size + size) };
}

function stubListPayload(params, body) {
  const f = stubFilter(params, body);
  const rows = f.slice.map((p, i) => stubRow(p, i));
  return {
    code: 0, msg: 'success',
    data: {
      list: rows, page: f.page, page_size: f.size, limit: f.size,
      total: f.all.length, total_count: f.all.length,
      total_pages: Math.max(1, Math.ceil(f.all.length / f.size))
    }
  };
}

function stubGroupRows() {
  const st = loadStore();
  const rows = (st.groups || []).map((g, i) => {
    const n = String(st.order.filter((id) => String((st.profiles[id] || {}).batch_id || '0') === String(g.batch_id)).length);
    return {
      id: g.batch_id, batch_id: g.batch_id, group_id: g.batch_id,
      name: g.batch_name, batch_name: g.batch_name, group_name: g.batch_name,
      remark: g.remark || '', status: '1', is_default: '0',
      user_num: n, num: n, account_num: n, total: n, count: n,
      success_num: '0', fail_num: '0', success_num_total: '0',
      created_time: g.created_time || '', create_time: g.created_time || '',
      creator: '', email: '', create_user: '', list_position: String(i + 1)
    };
  });
  const un = String(st.order.filter((id) => String((st.profiles[id] || {}).batch_id || '0') === '0').length);
  rows.unshift({
    id: '0', batch_id: '0', group_id: '0', name: '未分组', batch_name: '未分组', group_name: '未分组',
    remark: '', status: '1', is_default: '1', user_num: un, num: un, account_num: un, total: un, count: un,
    success_num: '0', fail_num: '0', success_num_total: '0', created_time: '', create_time: '',
    creator: '', email: '', create_user: '', list_position: '0'
  });
  return rows;
}

// API Key 由本地自己发：离线时服务拿不到云端 Key，门禁会把所有请求挡成 Require api-key
function getApiKey() {
  const st = loadStore();
  if (!st.api_key) {
    st.api_key = process.env.ADS_API_KEY ||
      ('ads' + require('crypto').randomBytes(12).toString('hex') + Date.now().toString(36));
    saveStore();
    log('api key issued locally', st.api_key);
  }
  return st.api_key;
}

function cloudAnswer(pathname, method, params, body) {
  const st = loadStore();
  const p = String(pathname || '/').replace(/\/+$/, '') || '/';

  if (p === '/sys/config/global-val/get-local-api-limit') {
    return { code: 0, msg: 'success', data: {} };
  }

  if (p === '/sys/config/global-val/get-val') {
    const keys = String(params.key || '').split(',').filter(Boolean);
    const list = {};
    keys.forEach((k) => { list[k] = k === 'PLATFORM_CONFIG' ? {} : []; });
    return { code: 0, msg: 'success', data: { list: list } };
  }

  if (p === '/sys/application/application/cate-list') {
    return { code: 0, msg: 'success', data: { list: [], page: 1, page_size: 50, total: '0' } };
  }

  // 本地服务也要拿 API Key：离线时云端拿不到，Key 由本地发一份（门禁 checkApiKeySafety 用它比对）
  if (p === '/sys/user/info/get-my-api-key') {
    const k2 = getApiKey();
    return { code: 0, msg: 'success', data: { api_key: k2, key: k2, remarks: 'local' } };
  }

  // 本地服务自己也要一份登录态：buildOpenBroswerInfo 拿它取 companyId / login_token / auth_list
  if (p === '/sys/user/profile/get-login-info') {
    return {
      code: 0, msg: 'success',
      data: {
        id: '8760201', user_id: '8760201', user_name: 'offline', email: 'offline@local',
        company_id: '7560262', invite_code: 'offline', login_token: 'offline',
        role_id: '-1', super_role: '1', package: '71', is_expired: '0', has_forever_account: '1',
        auth_list: ['LOCAL_API', 'FB_CLOUD_USER', 'FB_CLOUD_OPEN', 'FB_CLOUD_MODIFY_FINGERPRINT',
          'FB_CLOUD_MODIFY_PROXY', 'FB_CLOUD_SYNC', 'FB_CLOUD_PASSWORD_MANAGER', 'RPAV2'],
        is_all_batch: '1', is_all_user: '1', language: 'zh-CN'
      }
    };
  }

  if (p === '/sys/company/company/get-company-config') {
    const list = {
      ip_auto_proxy: '0', auto_proxy: '0', openfb_tab: '0', openfb_cookie: '0', openfb_bookmarks: '0',
      sync_password: '0', custom_icon: '0', custom_icon_position: '0', custom_icon_text_only: '0',
      luminati_session: '0', fb_network_acceleration_open: '0', browser_bookmarks: '',
      ignore_agent_config: '', name: '', browser_security_lock: '0', browser_security_lock_ignore_ids: '',
      timezone_geolocation: '0', open_google_api: '0', sync_browser_cache: '0', sync_localstorage_cache: '0',
      sync_indexeddb_cache: '0', sync_extension_cache: '0', sync_history: '0', sync_passkey: '0',
      translate_webpages: '0', disable_image: '0', blacklist: '', whitelist: '', url_list_user_role_active: '0',
      image_size: '', disable_video: '0', no_detect_tab: '0', browser_bookmarks_config: '',
      not_sync_cache_not_open: '0', not_find_proxy_not_open: '0', not_match_country_not_open: '0',
      domain_https: '0', del_slow_storage_switch: '0', del_slow_storage_content: '',
      disabled_browser_plugin_install_remove: '0', ban_dev_tools: '0', virtual_camera: '0', new_mobile_mode: '0',
      application_center: [], ip_scan_channel: 'ip2location', local_api_safe_switch: '0'
    };
    // 服务会带 ?type= 单项来问；未知项一律答 '0'，避免它把「没答」当默认开启，
    // 从而要求 api-key 头（而这版 LocalAPI 读不到 api-key，只认 login-token）。
    const wantType = String(params.type || '');
    if (wantType && list[wantType] === undefined) list[wantType] = '0';
    return { code: 0, msg: 'success', data: { list: list, page: 1, page_size: 1, total: '1' } };
  }

  // ---- 环境档案：列表
  if (p === '/fbcc/local-api/get-user-list' || p === '/fbcc/user/get-user-list') {
    return stubListPayload(params, body);
  }
  if (p === '/fbcc/local-api/get-user-fb-list' || p === '/fbcc/local-api/fbbird-user-list' ||
      p === '/fbcc/local-api/get-sys-user-list-by-api' || p === '/fbcc/local-api/list-fbcc-user-recycle-by-api' ||
      p === '/fbcc/local-api/list-fbcc-user-tag-by-api' || p === '/fbcc/local-api/get-proxy-list-by-api' ||
      p === '/fbcc/user/get-open-app-list') {
    return { code: 0, msg: 'success', data: { list: [], page: 1, page_size: 50, total: '0', total_count: 0 } };
  }
  if (p === '/fbcc/local-api/get-traffic-usage-by-api') {
    return { code: 0, msg: 'success', data: { list: [], total: '0', used: '0', traffic_total: '0', traffic_used: '0' } };
  }

  // ---- 开关环境：本地服务要整份档案
  if (p === '/fbcc/user/get-open-user-list') {
    const f = stubFilter(params, body);
    const hit = f.all[0];
    if (!hit) return { code: 0, msg: 'success', data: { list: [], page: 1, page_size: 50, total: '0' } };
    const row = stubProfileFull(hit);
    return { code: 0, msg: 'success', data: { list: [row], page: 1, page_size: 50, total: '1', total_count: 1 } };
  }
  if (p === '/fbcc/local-api/user-detail') {
    const f = stubFilter(params, body);
    const hit = f.all[0];
    if (!hit) return { code: -1, msg: 'Profile does not exist' };
    return { code: 0, msg: 'success', data: stubProfileFull(hit) };
  }

  // ---- 环境档案：增 / 改 / 删
  if (p === '/fbcc/user/create-user' || p === '/fbcc/user/single-import-user') {
    const r = createProfile(body);
    return r;
  }
  if (p === '/fbcc/user/update-user' || p === '/fbcc/user/update-user-info') {
    return updateProfile(body);
  }
  if (p === '/fbcc/user/batch-del' || p === '/fbcc/user/batch-del-v2' || p === '/fbcc/user/delete') {
    return deleteProfiles(body);
  }
  if (p === '/fbcc/user/get-user-count') {
    return { code: 0, msg: 'success', data: { total: String(st.order.length) } };
  }
  if (p === '/fbcc/user/check-security-lock-account' || p === '/fbcc/user/check-user-show-tips' || p === '/fbcc/user/none-exists') {
    const f = stubFilter(params, body);
    log('STUB-CHECK', p.slice(-28), 'ids=' + String(body.ids || params.ids || '').slice(0, 60), 'ok=' + f.all.length);
    return { code: 0, msg: 'success', data: { count: String(f.all.length), error_type: '', list: [] } };
  }

  // ---- 分组
  if (p === '/fbcc/local-api/get-sys-user-group-list-by-api' || p === '/fbcc/batch/get-batch-list' ||
      p === '/fbcc/batch/get-user-batch-list') {
    const rows = stubGroupRows();
    return { code: 0, msg: 'success', data: { list: rows, page: 1, page_size: 50, total: rows.length, total_count: rows.length } };
  }
  if (p === '/fbcc/batch/get-user-batch-count') {
    return { code: 0, msg: 'success', data: { total: String(stubGroupRows().length) } };
  }
  if (p === '/fbcc/batch/create-batch') {
    if (!st.groups) st.groups = [];
    const gid = genId();
    st.groups.push({ batch_id: gid, batch_name: body.batch_name || body.name || ('group-' + (st.groups.length + 1)), remark: body.remark || '', created_time: String(Math.floor(Date.now() / 1000)) });
    saveStore();
    log('STUB-GROUP-CREATE', gid, body.batch_name || body.name || '');
    return { code: 0, msg: 'success', data: { batch_id: gid, group_id: gid } };
  }
  if (p === '/fbcc/local-api/update-batch-name') {
    const gid = String(body.batch_id || params.batch_id || '');
    const g = (st.groups || []).filter((x) => String(x.batch_id) === gid)[0];
    if (g) { g.batch_name = body.batch_name || body.name || g.batch_name; saveStore(); }
    log('STUB-GROUP-RENAME', gid, g ? g.batch_name : 'miss');
    return { code: 0, msg: 'success', data: {} };
  }

  // ---- 指纹 / UA 批量查询
  if (p === '/fbcc/local-api/batch-get-user-agent-by-api') {
    const f = stubFilter(params, body);
    const rows = f.all.map((x) => ({
      profile_id: String(x.id), id: String(x.id), user_id: String(x.id),
      profile_no: stubNum(x), serial_number: stubNum(x), acc_id: stubNum(x),
      ua: (x.fingerprint_config || {}).ua || '',
      user_agent: (x.fingerprint_config || {}).ua || ''
    }));
    return { code: 0, msg: 'success', data: { list: rows, page: 1, page_size: 50, total: String(rows.length), total_count: rows.length } };
  }

  // ---- 代理相关写路径：本地不维护代理池，直接成功，避免 3500
  if (/^\/fbcc\/local-api\/(create|update|delete)-proxy-by-api$/.test(p) ||
      p === '/fbcc/local-api/batch-update-fingerprint-by-api') {
    if (p === '/fbcc/local-api/batch-update-fingerprint-by-api') {
      const ids = String(body.ids || params.ids || '').split(',').map((s) => s.trim()).filter(Boolean);
      ids.forEach((id) => {
        const t = st.profiles[id];
        if (!t) return;
        if (body.fingerprint_config) { try { t.fingerprint_config = JSON.parse(body.fingerprint_config); } catch (e) {} }
      });
      saveStore();
    }
    return { code: 0, msg: 'success', data: {} };
  }

  // 兜底：local-api / batch 命名空间下未显式实现的路由也不要 404（404 会让调用方报
  // "Request failed with status code 404"，比空列表更难排查）
  if (p.indexOf('/fbcc/local-api/') === 0 || p.indexOf('/fbcc/batch/') === 0) {
    log('STUB-FALLBACK', p);
    return { code: 0, msg: 'success', data: { list: [], page: 1, page_size: 50, total: '0', total_count: 0 } };
  }

  return null;
}

function startCloudStub() {
  if (cloudStubSrv) return cloudStubSrv;
  cloudStubSrv = http.createServer((req, res) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size < 8 * 1024 * 1024) chunks.push(c); });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const u = String(req.url || '/');
      const qi = u.indexOf('?');
      const pathname = (qi >= 0 ? u.slice(0, qi) : u).replace(/\/+$/, '') || '/';
      const params = parseForm(qi >= 0 ? u.slice(qi + 1) : '');
      let body = {};
      if (raw) {
        body = parseBody(raw, req.headers && (req.headers['content-type'] || req.headers['Content-Type']));
        if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
      }
      let out = null;
      try {
        out = cloudAnswer(pathname, req.method, params, body);
      } catch (e) {
        log('CLOUD-STUB-ERR', pathname, (e && e.message) || String(e));
        out = { code: -1, msg: 'ads-cloud-stub error: ' + ((e && e.message) || 'unknown') };
      }
      if (!out) {
        log('CLOUD-STUB-MISS', req.method, pathname);
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ code: -1, msg: 'ads-cloud-stub: no local answer for ' + pathname }));
        return;
      }
      try { log('CLOUD-STUB', req.method, pathname, 'code=' + out.code); } catch (e) {}
      const buf = Buffer.from(JSON.stringify(out), 'utf8');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': buf.length });
      res.end(buf);
    });
  });
  cloudStubSrv.on('error', (e) => log('CLOUD-STUB-LISTEN-ERR', (e && e.message) || String(e)));
  cloudStubSrv.listen(CLOUD_PORT, '127.0.0.1', () => log('cloud stub listening', CLOUD_PORT));
  return cloudStubSrv;
}

// ---------------------------------------------------------------- CDP Fetch
const attached = new WeakSet();

function corsHeaders() {
  return [
    { name: 'Access-Control-Allow-Origin', value: ORIGIN },
    { name: 'Access-Control-Allow-Credentials', value: 'true' },
    { name: 'Access-Control-Allow-Methods', value: 'GET,POST,PUT,DELETE,OPTIONS' },
    { name: 'Access-Control-Allow-Headers', value: 'content-type,cpl,authorization,login-token,x-client-local-api-version,x-adspower-client,x-mcp-client,x-requested-with,accept,cache-control,pragma,if-none-match' },
    { name: 'Access-Control-Expose-Headers', value: 'content-length' },
    { name: 'Content-Type', value: 'application/json; charset=utf-8' }
  ];
}

async function onPaused(wc, params) {
  const { requestId, request } = params;
  const send = (m, p) => wc.debugger.sendCommand(m, p).catch((e) => log('cdp cmd fail', e && e.message));
  try {
    pausedCount++;
    if (pausedCount <= 40) log('paused', request.method, String(request.url).replace(/^https?:\/\/[^/]+/, '').slice(0, 70));
    if (request && request.headers) {
      const c = request.headers.Cpl || request.headers.cpl || request.headers.CPL;
      if (c && !cplHeader) { cplHeader = c; log('captured Cpl header'); scheduleSeed(); }
    }
    if (request.method === 'OPTIONS') {
      // let the real preflight through: the server's CORS answer is authoritative
      return send('Fetch.continueRequest', { requestId });
    }
    let fake = null;
    if (request.url.indexOf('api-global.adspower.net') > -1) {
      // [EVIDENCE] 抓取新建/编辑环境请求的真实编码与字段：ct / postData 可用性 / 原始 body 前 1200 字符
      if (/\/fbcc\/user\/(single-import-user|create-user|update-user-info|update-user)(\?|$)/.test(request.url)) {
        try {
          const h = request.headers || {};
          const ct = h['Content-Type'] || h['content-type'] || '';
          const pd = request.postData;
          log('POSTDATA', request.method,
            String(request.url).replace(/^https?:\/\/[^/]+/, '').slice(0, 100),
            'ct=' + String(ct).slice(0, 80),
            'len=' + (pd === undefined ? 'undefined' : String(pd).length),
            'body=' + String(pd === undefined ? '' : pd).slice(0, 1200));
        } catch (e) { log('POSTDATA-ERR', e && e.message); }
      }
      try { fake = await handleApi(request.url, request.method, request.postData, request.headers); } catch (e) { log('handle err', e.message); }
    }
    if (fake && fake.__noContent) {
      return send('Fetch.fulfillRequest', {
        requestId,
        responseCode: 204,
        responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: ORIGIN }],
        body: ''
      });
    }
    if (fake && fake.__binary) {
      const hb = fake.headers.slice();
      hb.push({ name: 'Content-Length', value: String(Buffer.byteLength(fake.body, 'base64')) });
      return send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: hb, body: fake.body });
    }
    if (fake) {
      const json = JSON.stringify(fake);
      const body = Buffer.from(json, 'utf8').toString('base64');
      const hs = corsHeaders();
      // 实测：被 fulfill 的响应若不声明 Content-Length，页面把它当 blob 下载时 Electron 会原生崩溃（导出必崩）
      hs.push({ name: 'Content-Length', value: String(Buffer.byteLength(json, 'utf8')) });
      return send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: hs, body });
    }
    return send('Fetch.continueRequest', { requestId });
  } catch (e) {
    log('paused handler err', e && e.message);
    try { await wc.debugger.sendCommand('Fetch.continueRequest', { requestId }); } catch (_) {}
  }
}

function attachInterception(target) {
  const wc = (target && target.webContents) ? target.webContents : target;
  if (!wc || wc.isDestroyed() || attached.has(wc)) return;
  attached.add(wc);
  try {
    wc.debugger.attach('1.3');
  } catch (e) {
    log('debugger attach failed', e && e.message);
    return;
  }
  wc.debugger.on('message', (_e, method, params) => {
    if (method === 'Fetch.requestPaused') onPaused(wc, params);
  });
  wc.debugger.sendCommand('Fetch.enable', {
    patterns: [
      { urlPattern: '*api-global.adspower.net*', requestStage: 'Request' }
    ]
  }).then(() => log('fetch interception on'))
    .catch((e) => log('Fetch.enable failed', e && e.message));
}

// ---------------------------------------------------------------- Vuex pin
const INJECT = String.raw`(function () {
  try {
    if (window.__ADS_PREMIUM_OK) return 'ok';
    var root = document.querySelector('#app');
    var vueApp = root && root.__vue_app__;
    if (!vueApp || !vueApp.config || !vueApp.config.globalProperties) return 'wait';
    var g = vueApp.config.globalProperties;
    var store = g.$store;
    if (!store || !store.state || !store.state.user) return 'wait';
    var ACCESS = ["ADMIN_COMPANY_SETTING","ADMIN_COMPANY_SETTING_GLOBAL","ADMIN_ROLE_SETTING","ADMIN_USER_RECYCLE","AI_AGENT","AI_SETTING_MODEL","BALANCE","BOOKMARKS_FOR_FREE_USER","BROWSER_KERNEL_VERSION_LIST","CASHBACK","FB_CLOUD_ACCOUNT_BATCH_IMPORT","FB_CLOUD_ACCOUNT_SINGLE_IMPORT","FB_CLOUD_APPLICATION_CENTER","FB_CLOUD_BATCH_MANAGE","FB_CLOUD_CREATE_BM","FB_CLOUD_FBCC_PROXY","FB_CLOUD_FBCC_PROXY_RESOURCES_VIEW","FB_CLOUD_MATERIAL","FB_CLOUD_MODIFY_ACCOUNT","FB_CLOUD_MODIFY_FINGERPRINT","FB_CLOUD_MODIFY_PROXY","FB_CLOUD_OPEN","FB_CLOUD_PASSWORD_MANAGER","FB_CLOUD_SHOW_PASSWORD","FB_CLOUD_SHOW_USER_COMMENT","FB_CLOUD_SYNC","FB_CLOUD_TASK","FB_CLOUD_USER","FINGERPRINT_FONTS_CONFIG","LOCAL_API","OPEN_API_MERGED_GRAY","RECHARGE_CONFIG","RPAV2","RPAV2_CREATE_TASK","RPAV2_GET_PROCESS_LIST","RPAV2_GET_TASK_LIST","RPAV2_PERM","RPAV2_R_RUN_LOG","RPAV2_R_TEMPLATE_STORE","RPAV2_UPDATE_PROCESS","RPAV2_UPDATE_TASK","RPA_PLAN_SEE_LIST","RPA_PROCESS","RPA_PROCESS_SEE_LIST","RPA_STORE_SEE_LIST","RPA_TASK_LOG_SEE_LIST","WALLET","WINDOWS_SYNC_OPERATE"];
    g.$checkAuth = function () { return true; };
    var applying = false;
    function apply() {
      if (applying) return;
      applying = true;
      try {
        var c = function (type, value) { store.commit(type, value); };
        c('user/setPackage', '71');
        c('user/setIsBase', false);
        c('user/setIsExpired', '0');
        c('user/setIsShowExpired', '0');
        c('user/setHasForeverAccount', true);
        c('user/setAccountNum', '999999');
        c('user/setPackageAccountNum', '999999');
        c('user/setExpiredAccountNum', '0');
        c('user/setUserNum', '999');
        c('user/setPackageUserNum', '999');
        c('user/setExtraUserNum', '999');
        c('user/setExpiredUserNum', '0');
        c('user/setRemainingDay', '36500');
        c('user/setBalanceDay', '4102444800');
        c('user/setRoleId', '-1');
        c('user/setSuperRole', true);
        c('user/setHasPower', true);
        c('user/setIsSpecialVersion', false);
        c('user/setIsStaff', false);
        c('user/setIsLimitPayBanner', '0');
        c('user/setHasAPIKey', '1');
        c('user/setIsFreeTrialStatus', false);
        c('user/setFreeTrialInfo', {});
        var cur = (store.state.user.access || []);
        var merged = cur.slice();
        for (var i = 0; i < ACCESS.length; i++) if (merged.indexOf(ACCESS[i]) === -1) merged.push(ACCESS[i]);
        c('user/setAccess', merged);
        c('updatePackageInfo', [
          { type: 'user_num', used: '1', total: '999' },
          { type: 'acc', used: '1', total: '999999' },
          { type: 'import', used: '0', total: '999999' },
          { type: 'refresh_import_time', val: '-', down_time: '-' }
        ]);
        c('setRenewalGuide', false);
        c('setUpdateGuide', false);
      } finally { applying = false; }
    }
    apply();
    store.subscribe(function (m) {
      if (!m || !m.type || applying) return;
      if (m.type.indexOf('user/') !== 0 && m.type !== 'updatePackageInfo' && m.type !== 'setRenewalGuide') return;
      setTimeout(apply, 0);
    });
    if (!store.__adsDispatchWrapped) {
      var origDispatch = store.dispatch;
      store.dispatch = function (type, payload, opts) {
        var p = origDispatch.call(store, type, payload, opts);
        if (type === 'getUsageList' && p && p.then) return p.then(function (r) { setTimeout(apply, 0); return r; });
        return p;
      };
      store.__adsDispatchWrapped = true;
    }
    setInterval(apply, 1500);
    window.__ADS_PREMIUM_OK = true;
    console.log('[ads-premium] patched');
    return 'ok';
  } catch (e) { return 'err:' + (e && e.message); }
})()`;

async function ensureOfflineToken(wc) {
  if (!isOffline() || !wc || wc.isDestroyed()) return;
  const auth = readServiceAuth();
  if (!auth) return;
  try {
    const cur = await wc.executeJavaScript('(function(){try{return localStorage.getItem("LOCAL_KEY_IN_WEBSITE")||""}catch(e){return ""}})()', true);
    if (cur !== auth) {
      await wc.executeJavaScript('(function(){try{localStorage.setItem("LOCAL_KEY_IN_WEBSITE", ' + JSON.stringify(auth) + ')}catch(e){}; return 1})()', true);
      if (!wc.__adsTokenReloaded) {
        wc.__adsTokenReloaded = true;
        log('offline: injected service token, reloading');
        wc.reload();
      }
    }
  } catch (e) {}
}

function injectInto(win, tries) {
  if (!win || win.isDestroyed()) return;
  const wc = win.webContents;
  if (!wc || wc.isDestroyed()) return;
  wc.executeJavaScript(INJECT, true).then((res) => {
    if (res === 'ok') { log('injected ok'); return; }
    if (tries > 0) setTimeout(() => injectInto(win, tries - 1), 500);
  }).catch(() => { if (tries > 0) setTimeout(() => injectInto(win, tries - 1), 500); });
}

let reloadAfterSeedDone = false;
const hooked = new WeakSet();
function hookWindow(win) {
  if (!win || win.isDestroyed() || hooked.has(win)) return;
  hooked.add(win);
  attachInterception(win);
  const wc = win.webContents;
  const kick = () => injectInto(win, 120);
  wc.on('did-finish-load', () => {
    ensureOfflineToken(wc);
    kick();
    if (reloadAfterSeedDone) {
      reloadAfterSeedDone = false;
      log('reloading once so the local list is served');
      wc.reload();
    }
  });
  wc.on('did-navigate', kick);
  wc.on('did-navigate-in-page', kick);
  wc.on('dom-ready', () => setTimeout(kick, 200));
  if (!wc.isLoading()) kick();
}

if (isOffline()) {
  try {
    session.defaultSession.webRequest.onBeforeRequest({
      urls: ['https://app-global.adspower.net/*', 'https://ip-scan.adspower.net/*', 'https://ipv2-scan.adspower.net/*', 'https://sys-test.adspower.net/*']
    }, (details, cb) => {
      const u = details.url.replace(/^https:\/\/(app-global|ip-scan|ipv2-scan|sys-test)\.adspower\.net/, 'http://127.0.0.1:' + SPA_PORT);
      cb({ redirectURL: u });
    });
    log('offline: app-global redirected to local mirror');
  } catch (e) { log('redirect setup failed', e.message); }
}

const redirectedSessions = new WeakSet();
app.on('web-contents-created', (_e, wc) => {
  if (!wc || wc.isDestroyed()) return;
  if (wc.getType && wc.getType() === 'webview') return;
  attachInterception(wc);
  if (isOffline()) {
    try {
      const sess = wc.session;
      if (sess && !redirectedSessions.has(sess)) {
        redirectedSessions.add(sess);
        sess.webRequest.onBeforeRequest({
          urls: [
            'https://app-global.adspower.net/*',
            'https://ip-scan.adspower.net/*',
            'https://ipv2-scan.adspower.net/*',
            'https://sys-test.adspower.net/*'
          ]
        }, (details, cb) => {
          let u = details.url;
          u = u.replace(/^https:\/\/(app-global|ip-scan|ipv2-scan|sys-test)\.adspower\.net/, 'http://127.0.0.1:' + SPA_PORT);
          cb({ redirectURL: u });
        });
        log('offline: session redirect installed');
      }
    } catch (e) { log('session redirect failed', e.message); }
  }
});
app.on('browser-window-created', (_e, win) => { log('window created'); hookWindow(win); });
app.whenReady().then(() => {
  log('ready');
  loadStore();
  BrowserWindow.getAllWindows().forEach(hookWindow);
  startAutomationApi();
  try { startCloudStub(); } catch (e) { log('cloud stub start failed', e && e.message); }
  if (isOffline()) startSpaServer();
  setTimeout(() => { scheduleSeed(); }, 4000);
  // 启动补探出口 IP：SPA 首次拉列表之前尽量把 socks5 档案的 ip 填好
  setTimeout(() => { sweepProxyIps('boot').catch(() => {}); }, 1200);
});

// 目录加载模式下 Resources/app.asar 不存在，本机服务里写死的 app.asar 路径要改指向 app/
function patchServicePaths() {
  try {
    const dst = path.join(app.getPath('userData'), 'cwd_global/lib/main.min.js');
    if (!fs.existsSync(dst)) return;
    let txt = fs.readFileSync(dst, 'utf8');
    let changed = false;
    if (txt.indexOf('"./app.asar/') > -1) {
      txt = txt.split('"./app.asar/').join('"./app/');
      changed = true;
    }
    const wl = 'r=t.split("?")[0];return s.some(';
    if (txt.indexOf(wl) > -1) { txt = txt.split(wl).join('r=t.split("?")[0];return!0||s.some('); changed = true; }
    if (changed) { fs.writeFileSync(dst, txt); log('patched service lib (paths + whitelist)'); }
  } catch (e) { log('patchServicePaths failed', e.message); }
}
patchServicePaths();

global.__ADS_PREMIUM__ = true;
let __BW;
try { __BW = require('electron').BrowserWindow; } catch (e) {}

// 关掉自动更新：它会下载官方包并在后台 quitAndInstall，把破解版换回原版
try {
  const { autoUpdater } = require('electron');
  if (autoUpdater) {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    if (typeof autoUpdater.removeAllListeners === 'function') autoUpdater.removeAllListeners();
    log('autoupdater disabled');
  }
} catch (e) { log('autoupdater skip', e.message); }

try {
  const up = require('electron-updater');
  if (up && up.autoUpdater) {
    up.autoUpdater.autoDownload = false;
    up.autoUpdater.autoInstallOnAppQuit = false;
    if (typeof up.autoUpdater.removeAllListeners === 'function') up.autoUpdater.removeAllListeners();
    log('electron-updater disabled');
  }
} catch (e) {}

// 记录谁在调用 quit（诊断自退出）
try {
  const _origQuit = app.quit.bind(app);
  app.quit = function () {
    log('QUIT-CALLED', (new Error().stack || '').split('\n').slice(1, 4).join(' | ').slice(0, 300));
    return _origQuit();
  };
  // 只记日志，一律放行：exit/relaunch 同样是用户主动退出/重启的正常路径
  const _origExit = app.exit.bind(app);
  app.exit = function (code) {
    log('EXIT-CALLED', 'code=' + code);
    return _origExit(code);
  };
  const _origRel = app.relaunch.bind(app);
  app.relaunch = function (opts) {
    log('RELAUNCH-CALLED');
    return _origRel(opts);
  };
  const _origPExit = process.exit.bind(process);
  process.exit = function (code) {
    log('PEXIT-CALLED', 'code=' + code);
    return _origPExit(code);
  };
} catch (e) {}

// 退出链路诊断
process.on('exit', (code) => { try { log('PROC-EXIT', 'code=' + code, (new Error().stack || '').split('\n').slice(1, 5).join(' | ').slice(0, 400)); } catch (e) {} });
process.on('uncaughtException', (e) => { try { log('UNCAUGHT', (e && e.message || '') + ' :: ' + ((e && e.stack) || '').split('\n').slice(0, 3).join(' | ')); } catch (x) {} });
process.on('unhandledRejection', (e) => { try { log('UNHANDLED-REJ', String(e && e.message || e).slice(0, 200)); } catch (x) {} });
try {
  app.on('before-quit', () => {
    let alive = 0;
    try { alive = __BW.getAllWindows().filter((w) => !w.isDestroyed()).length; } catch (x) {}
    // 只记录日志，不调用 preventDefault：该事件同样由用户主动退出触发
    // （Dock 右键 → NSApplication terminate → before-quit，此时窗口仍在），
    // 取消它等于取消用户的所有退出方式。
    log('BEFORE-QUIT', 'windows=' + alive);
  });
  app.on('will-quit', () => log('WILL-QUIT'));
  app.on('quit', (e, code) => log('APP-QUIT', 'code=' + code));
} catch (e) {}

log('boot loaded');

const __xl = require('./xlsx-lite.js');

// ---------------------------------------------------------------- 下载落盘
// SPA 用 blob: + <a download> 导出；Electron 必须接管 will-download 才会真的写文件
// ADS_DOWNLOAD_HOOK=0 可整段关掉（诊断用：导出时主进程原生崩溃，怀疑与下载项有关）
if (process.env.ADS_DOWNLOAD_HOOK === '0') { log('download hook disabled'); } else try {
  const __ses = require('electron').session;
  const __dlDir = process.env.ADS_DOWNLOAD_DIR || require('path').join(require('os').homedir(), 'Downloads');
  app.whenReady().then(() => {
    __ses.defaultSession.on('will-download', (e, item) => {
      try {
        const name = item.getFilename() || ('adspower-' + Date.now());
        const target = require('path').join(__dlDir, name);
        item.setSavePath(target);
        log('download start', name);
        item.once('done', (_ev, state) => log('download done', state, target));
      } catch (err) { log('download hook err', err && err.message); }
    });
    log('download hook on', __dlDir);
  }).catch(() => {});
  // 窗口可能跑在分区会话上（不是 defaultSession），这里按 webContents 的会话再挂一次，并直接取消下载项：
  // 文件已经由服务端写好，取消可以让 Electron 不再走它自己的下载落盘（本机该路径会让主进程原生崩溃）
  const attachWc = (wc) => {
    try {
      if (wc.__adsDlHook) return;
      wc.__adsDlHook = 1;
      wc.session.on('will-download', (_e2, item) => {
        try {
          const nm = item.getFilename() || ('adspower-' + Date.now());
          log('download start(wc)', nm, 'wc=' + wc.id);
          if (process.env.ADS_DOWNLOAD_CANCEL !== '0') { item.cancel(); log('download cancelled', nm); }
          else { item.setSavePath(require('path').join(__dlDir, nm)); }
        } catch (err) { log('dl wc err', err && err.message); }
      });
      log('dl hook attached wc=' + wc.id);
    } catch (e) { log('dl wc session fail', e && e.message); }
  };
  app.on('web-contents-created', (_ev, wc) => attachWc(wc));
  try {
    const all = require('electron').webContents.getAllWebContents();
    log('existing wc', all.length);
    all.forEach(attachWc);
  } catch (e) { log('dl enumerate fail', e && e.message); }
} catch (e) { log('download hook fail', e && e.message); }


// ---------------------------------------------------------------- 更新请求阻断
// 外壳进程每小时请求 client/sys-client-version/get-latest-version；拿到新版本会
// 下载官方安装包并在后台替换本地构建，导致本地配置丢失。在这一层让它永远失败，
// 从而不需要在 before-quit 里阻塞用户退出。
try {
  const __https = require('https');
  const __BLK = /client\/sys-client-version\/get-latest-version/;
  const __hit = (s) => typeof s === 'string' && __BLK.test(s);
  const __optHit = (o) => o && typeof o === 'object' && __BLK.test(String(o.path || '') + String(o.href || ''));
  const __neutOpts = (o) => Object.assign({}, o, { hostname: '127.0.0.1', host: '127.0.0.1', port: 1 });
  const __fromUrl = (s, extra) => {
    const u = new URL(s);
    return Object.assign({}, extra || {}, {
      hostname: '127.0.0.1', host: '127.0.0.1', port: 1,
      path: u.pathname + u.search,
      method: (extra && extra.method) || 'GET',
    });
  };
  for (const fn of ['request', 'get']) {
    const orig = __https[fn];
    __https[fn] = function (a, b, c) {
      try {
        if (__hit(a)) {
          log('BLOCK-UPDATE', String(a).slice(0, 200));
          if (typeof b === 'function') return orig.call(__https, __fromUrl(a), b);
          return orig.call(__https, __fromUrl(a, b), c);
        }
        if (__optHit(a)) {
          log('BLOCK-UPDATE', String(a.path || a.href || '').slice(0, 200));
          return orig.call(__https, __neutOpts(a), b, c);
        }
      } catch (e) { log('BLOCK-UPDATE err', e && e.message); }
      return orig.apply(__https, arguments);
    };
  }
  log('BLOCK-UPDATE armed');
} catch (e) { log('BLOCK-UPDATE skip', e && e.message); }

require('./main.js');
