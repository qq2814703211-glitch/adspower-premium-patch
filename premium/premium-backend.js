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
const { execSync } = require('child_process');
const { app, BrowserWindow, session, net } = require('electron');

const LOG = '/tmp/adspower-premium.log';
function log(...args) {
  try { fs.appendFileSync(LOG, new Date().toISOString() + ' ' + args.map(String).join(' ') + '\n'); } catch (_) {}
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
      req.on('end', () => {
        let fake = null;
        try { fake = handleApi('https://api-global.adspower.net' + req.url, req.method, body); } catch (e) { fake = null; }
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
    if (u.pathname === '/ads/list') {
      const st = loadStore();
      return send(200, { code: 0, profiles: st.order.map((pid) => ({ id: pid, name: (st.profiles[pid] || {}).name || '', number: (st.profiles[pid] || {}).number || '' })) });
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
  return {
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
    last_openfb_time: p.last_openfb_time || '',
    created_time: p.created_time || '',
    login_user: p.login_user || '',
    password: p.password || '',
    login_user_comment: p.login_user_comment || '',
    major_ua_version: '',
    browser_kernel_config: JSON.stringify(fc.browser_kernel_config || { version: '156', type: 'chrome' })
  };
}

function withFields(row, fields) {
  if (!fields || !fields.length) return row;
  const out = {};
  fields.forEach((f) => { out[f] = ''; });
  Object.keys(row).forEach((k) => { out[k] = row[k]; });
  return out;
}

const DEFAULT_PROXY = { proxy_soft: 'no_proxy', proxy_type: '', proxy_host: '', proxy_port: '', proxy_user: '', proxy_password: '', latest_ip: '' };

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
  p.created_time = String(Math.floor(Date.now() / 1000));
  p.last_openfb_time = '';
  p.ip = '';
  p.ip_country = '';
  p.ip_region = '';
  p.ip_city = '';
  if (body.fingerprint_config) { try { p.fingerprint_config = JSON.parse(body.fingerprint_config); } catch (e) {} }
  if (body.proxy_config) { try { p.user_proxy_config = JSON.parse(body.proxy_config); } catch (e) {} }
  if (!p.user_proxy_config) p.user_proxy_config = Object.assign({}, DEFAULT_PROXY);
  normalizeProfile(p);
  st.profiles[id] = p;
  st.order.unshift(id);
  saveStore();
  log('create profile', id, p.name);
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
    ['name', 'batch_id', 'login_user', 'password', 'login_user_comment', 'domain_name', 'ipchecker'].forEach((k) => {
      if (typeof body[k] === 'string' && body[k] !== '') p[k] = body[k];
    });
    if (body.fingerprint_config) { try { p.fingerprint_config = JSON.parse(body.fingerprint_config); } catch (e) {} }
    if (body.proxy_config) { try { p.user_proxy_config = JSON.parse(body.proxy_config); } catch (e) {} }
    saveStore();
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

function handleApi(url, method, postData) {
  const u = String(url);
  const qi = u.indexOf('?');
  const params = parseForm(qi >= 0 ? u.slice(qi + 1) : '');
  const body = parseForm(postData);
  const st = loadStore();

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

  if (u.indexOf('/fbcc/user/get-user-count') > -1) {
    return { data: { total: String(st.order.length) }, code: 0, msg: 'Success' };
  }

  if (u.indexOf('/mix/browser/get-profile-detail') > -1) {
    const d = st.profiles[params.profile_id || ''];
    if (d) return { code: 0, msg: 'Success', data: { profile: d } };
    return null;
  }

  if (u.indexOf('/fbcc/user/single-import-user') > -1 || u.indexOf('/fbcc/user/create-user') > -1) {
    return createProfile(body);
  }

  if (u.indexOf('/fbcc/user/batch-del-v2') > -1 || u.indexOf('/fbcc/user/delete') > -1) {
    return deleteProfiles(body);
  }

  if (u.indexOf('/fbcc/user/update-user-info') > -1 || u.indexOf('/fbcc/user/update-user') > -1) {
    return updateProfile(body);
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
      const v = t === 'ip_scan_channel' ? 'ip2location' : (t === 'browser_security_lock' ? '1' : '');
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
  return null;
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
      try { fake = handleApi(request.url, request.method, request.postData); } catch (e) { log('handle err', e.message); }
    }
    if (fake) {
      const body = Buffer.from(JSON.stringify(fake), 'utf8').toString('base64');
      return send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: corsHeaders(), body });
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
  if (isOffline()) startSpaServer();
  setTimeout(() => { scheduleSeed(); }, 4000);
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
log('boot loaded');

require('./main.js');
