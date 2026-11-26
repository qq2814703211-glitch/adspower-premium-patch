/**
 * AdsPower Premium Unlock — boot shim v2 (local profile backend)
 *
 * Replaces ./dist/premium-boot.js as the Electron entry.
 *  1. injects a document-start page script that answers the profile subsystem
 *     (list / detail / create / delete / update / usage) from localStorage, so
 *     environment count is unlimited and launching does not need the quota API;
 *  2. injects the Vuex entitlement pin after the SPA boots;
 *  3. loads the original bundle untouched.
 */
'use strict';

const fs = require('fs');
const { app, BrowserWindow } = require('electron');

const LOG = '/tmp/adspower-premium.log';
function log(...args) {
  try { fs.appendFileSync(LOG, new Date().toISOString() + ' ' + args.map(String).join(' ') + '\n'); } catch (_) {}
}

const PAGE_SCRIPT = String.raw`(function () {
  if (window.__ADS_PF) return;
  window.__ADS_PF = true;

  var LS_KEY = '__ADS_PF_V1';
  var API = 'https://api-global.adspower.net';
  var mem = null;

  function cpl() { try { return localStorage.getItem('LOCAL_KEY_IN_WEBSITE') || ''; } catch (e) { return ''; } }

  function load() {
    if (mem) return mem;
    try { mem = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) { mem = null; }
    if (!mem || !mem.profiles) mem = { profiles: {}, order: [], next: 1000, seeded: false };
    if (!mem.order) mem.order = Object.keys(mem.profiles);
    return mem;
  }
  function save() { try { localStorage.setItem(LS_KEY, JSON.stringify(mem)); } catch (e) {} }

  function genId() {
    var s = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var out = 'k1';
    for (var i = 0; i < 6; i++) out += s.charAt(Math.floor(Math.random() * s.length));
    return out;
  }

  function parseBody(body) {
    var o = {};
    if (!body || typeof body !== 'string') return o;
    if (body.charAt(0) === '{') { try { return JSON.parse(body); } catch (e) { return o; } }
    body.split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i < 0) return;
      try { o[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' ')); } catch (e) {}
    });
    return o;
  }

  function fetchDetail(id) {
    return fetch(API + '/mix/browser/get-profile-detail?profile_id=' + encodeURIComponent(id), {
      credentials: 'include', headers: { 'Cpl': cpl() }
    }).then(function (r) { return r.json(); }).then(function (j) {
      return (j && j.data && j.data.profile) || null;
    }).catch(function () { return null; });
  }

  var seeding = null;
  function seed() {
    if (seeding) return seeding;
    var st = load();
    if (st.seeded) return Promise.resolve(st);
    seeding = fetch(API + '/fbcc/user/get-user-list', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cpl': cpl() },
      body: 'fields=id,acc_id,number,name,batch_id&page=1&page_size=200'
    }).then(function (r) { return r.json(); }).then(function (j) {
      var list = (j && j.data && j.data.list) || [];
      var chain = Promise.resolve();
      var maxNum = st.next || 1000;
      list.forEach(function (it) {
        chain = chain.then(function () {
          if (!it.id || st.profiles[it.id]) return null;
          return fetchDetail(it.id).then(function (d) {
            if (!d) return;
            st.profiles[it.id] = d;
            if (st.order.indexOf(it.id) < 0) st.order.push(it.id);
            var n = parseInt(d.number || d.acc_id || '0', 10);
            if (n >= maxNum) maxNum = n + 1;
          });
        });
      });
      return chain.then(function () {
        st.next = maxNum;
        st.seeded = true;
        save();
        return st;
      });
    }).catch(function () { return st; });
    return seeding;
  }

  function rowOf(p, idx) {
    var fc = p.fingerprint_config || {};
    var pc = p.user_proxy_config || {};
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
    var out = {};
    for (var i = 0; i < fields.length; i++) out[fields[i]] = '';
    for (var k in row) if (Object.prototype.hasOwnProperty.call(row, k)) out[k] = row[k];
    return out;
  }

  function detailOf(id) {
    var st = load();
    return st.profiles[id] || null;
  }

  function createProfile(body) {
    var st = load();
    var tplId = st.order.length ? st.order[0] : null;
    var tpl = tplId ? st.profiles[tplId] : null;
    var p = tpl ? JSON.parse(JSON.stringify(tpl)) : { fingerprint_config: {} };
    var id = genId();
    var num = st.next++;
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
    if (body.fingerprint_config) {
      try { p.fingerprint_config = JSON.parse(body.fingerprint_config); } catch (e) {}
    }
    if (body.proxy_config) {
      try { p.user_proxy_config = JSON.parse(body.proxy_config); } catch (e) {}
    }
    st.profiles[id] = p;
    st.order.unshift(id);
    save();
    return { code: 0, msg: 'Success', data: { id: id, fbcc_user_id: id, acc_id: p.acc_id, number: p.number } };
  }

  function deleteProfiles(body) {
    var st = load();
    var raw = body.fbcc_user_ids || body.user_ids || body.ids || '';
    var ids = Array.isArray(raw) ? raw : String(raw).split(',');
    ids.forEach(function (id) {
      id = String(id).trim();
      if (!id) return;
      delete st.profiles[id];
      var i = st.order.indexOf(id);
      if (i >= 0) st.order.splice(i, 1);
    });
    save();
    return { code: 0, msg: 'Success', data: {} };
  }

  function updateProfile(body) {
    var st = load();
    var id = body.id || body.fbcc_user_id || body.user_id || '';
    if (!id && body.fbcc_user_ids) id = String(body.fbcc_user_ids).split(',')[0];
    var p = st.profiles[id];
    if (p) {
      ['name', 'batch_id', 'login_user', 'password', 'login_user_comment', 'domain_name', 'ipchecker'].forEach(function (k) {
        if (typeof body[k] === 'string' && body[k] !== '') p[k] = body[k];
      });
      if (body.fingerprint_config) { try { p.fingerprint_config = JSON.parse(body.fingerprint_config); } catch (e) {} }
      if (body.proxy_config) { try { p.user_proxy_config = JSON.parse(body.proxy_config); } catch (e) {} }
      save();
    }
    return { code: 0, msg: 'Success', data: {} };
  }

  function handle(url, method, body) {
    var u = String(url);
    var q = '';
    var qi = u.indexOf('?');
    if (qi >= 0) q = u.slice(qi + 1);
    var params = parseBody(q);
    var b = parseBody(body);
    var st, list, i;

    if (u.indexOf('/fbcc/user/get-user-list') > -1) {
      st = load();
      var fields = params.fields ? String(params.fields).split(',') : null;
      var kw = params.keyword || '';
      var page = parseInt(params.page || '1', 10) || 1;
      var size = parseInt(params.page_size || '50', 10) || 50;
      list = [];
      for (i = 0; i < st.order.length; i++) {
        var p = st.profiles[st.order[i]];
        if (!p) continue;
        if (kw && String(p.name || '').toLowerCase().indexOf(String(kw).toLowerCase()) < 0) continue;
        list.push(withFields(rowOf(p, i), fields));
      }
      var start = (page - 1) * size;
      return JSON.stringify({ data: { list: list.slice(start, start + size), page: page, page_size: size }, code: 0, msg: 'Success' });
    }

    if (u.indexOf('/fbcc/user/get-user-count') > -1) {
      st = load();
      return JSON.stringify({ data: { total: String(st.order.length) }, code: 0, msg: 'Success' });
    }

    if (u.indexOf('/mix/browser/get-profile-detail') > -1) {
      var d = detailOf(params.profile_id || '');
      if (d) return JSON.stringify({ code: 0, msg: 'Success', data: { profile: d } });
      return null;
    }

    if (u.indexOf('/fbcc/user/single-import-user') > -1 || u.indexOf('/fbcc/user/create-user') > -1) {
      return JSON.stringify(createProfile(b));
    }

    if (u.indexOf('/fbcc/user/batch-del-v2') > -1 || u.indexOf('/fbcc/user/delete') > -1) {
      return JSON.stringify(deleteProfiles(b));
    }

    if (u.indexOf('/fbcc/user/update-user-info') > -1 || u.indexOf('/fbcc/user/update-user') > -1) {
      return JSON.stringify(updateProfile(b));
    }

    if (u.indexOf('get-usage-stats') > -1) {
      st = load();
      var n = String(st.order.length);
      return JSON.stringify({ data: [
        { type: 'acc', used: n, total: '999999' },
        { type: 'user_num', used: '1', total: '999' },
        { type: 'import', used: '0', total: '999999' },
        { type: 'refresh_import_time', val: '-', down_time: '-' }
      ], code: 0, msg: 'Success' });
    }

    return null;
  }

  var XHR = window.XMLHttpRequest;
  var dText = Object.getOwnPropertyDescriptor(XHR.prototype, 'responseText');
  var dResp = Object.getOwnPropertyDescriptor(XHR.prototype, 'response');

  var origOpen = XHR.prototype.open;
  XHR.prototype.open = function (m, u) {
    this.__adsUrl = String(u || '');
    this.__adsMethod = String(m || 'GET');
    return origOpen.apply(this, arguments);
  };

  var origSend = XHR.prototype.send;
  XHR.prototype.send = function (body) {
    var xhr = this;
    var url = xhr.__adsUrl || '';
    var fake = null;
    if (url.indexOf('api-global.adspower.net') > -1) {
      try { fake = handle(url, xhr.__adsMethod, body); } catch (e) { fake = null; }
    }
    if (fake !== null) {
      try {
        if (dText && dText.get) Object.defineProperty(xhr, 'responseText', { configurable: true, get: function () { return fake; } });
        if (dResp && dResp.get) Object.defineProperty(xhr, 'response', {
          configurable: true,
          get: function () {
            if (xhr.responseType === 'json') { try { return JSON.parse(fake); } catch (e) { return null; } }
            var r = dResp.get.call(xhr);
            if (r && typeof r === 'object') { try { return JSON.parse(fake); } catch (e) { return r; } }
            return fake;
          }
        });
      } catch (e) {}
    }
    return origSend.apply(this, arguments);
  };

  seed().then(function (st) {
    window.__ADS_PF_STATE = { profiles: st.order.length, seeded: !!st.seeded };
    console.log('[ads-pf] local profile store ready:', st.order.length);
  });
  setInterval(function () {
    try { if (!mem) return; var s = JSON.stringify(mem); if (localStorage.getItem(LS_KEY) !== s) localStorage.setItem(LS_KEY, s); } catch (e) {}
  }, 3000);
})();`;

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

// ---------------------------------------------------------------------------

function injectInto(win, tries) {
  if (!win || win.isDestroyed()) return;
  const wc = win.webContents;
  if (!wc || wc.isDestroyed()) return;
  wc.executeJavaScript(INJECT, true).then((res) => {
    if (res === 'ok') { log('injected ok'); return; }
    if (tries > 0) setTimeout(() => injectInto(win, tries - 1), 500);
  }).catch(() => { if (tries > 0) setTimeout(() => injectInto(win, tries - 1), 500); });
}

const registered = new WeakSet();

function installPageScript(win) {
  if (!win || win.isDestroyed() || registered.has(win)) return;
  const wc = win.webContents;
  if (!wc || wc.isDestroyed()) return;
  registered.add(win);
  try {
    wc.debugger.attach('1.3');
    wc.debugger.sendCommand('Page.enable', {}).catch(() => {});
    wc.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_SCRIPT })
      .then(() => log('page script registered'))
      .catch((e) => log('page script failed', e && e.message));
  } catch (e) {
    log('debugger attach failed', e && e.message);
  }
}

function hookWindow(win) {
  if (!win || win.__adsPremiumHooked) return;
  win.__adsPremiumHooked = true;
  installPageScript(win);
  const wc = win.webContents;
  const kick = () => injectInto(win, 120);
  wc.on('did-finish-load', kick);
  wc.on('did-navigate', kick);
  wc.on('did-navigate-in-page', kick);
  wc.on('dom-ready', () => setTimeout(kick, 200));
  if (!wc.isLoading()) kick();
}

app.on('browser-window-created', (_e, win) => { log('window created'); hookWindow(win); });
app.whenReady().then(() => { log('ready'); BrowserWindow.getAllWindows().forEach(hookWindow); });

global.__ADS_PREMIUM__ = true;
log('boot loaded');

require('./main.js');
