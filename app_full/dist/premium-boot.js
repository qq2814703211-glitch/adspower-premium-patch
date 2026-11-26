/**
 * AdsPower Premium Unlock — boot shim
 *
 * Replaces ./dist/main.js as the Electron entry (package.json "main").
 * Installs the entitlement hook, then loads the original bundle untouched.
 */
'use strict';

const fs = require('fs');
const { app, BrowserWindow } = require('electron');

const LOG = '/tmp/adspower-premium.log';
function log(...args) {
  try { fs.appendFileSync(LOG, new Date().toISOString() + ' ' + args.map(String).join(' ') + '\n'); } catch (_) {}
}

const FULL_ACCESS = [
  'ADMIN_COMPANY_SETTING', 'ADMIN_COMPANY_SETTING_GLOBAL', 'ADMIN_ROLE_SETTING', 'ADMIN_USER_RECYCLE',
  'AI_AGENT', 'AI_SETTING_MODEL', 'BALANCE', 'BOOKMARKS_FOR_FREE_USER', 'BROWSER_KERNEL_VERSION_LIST',
  'CASHBACK', 'FB_CLOUD_ACCOUNT_BATCH_IMPORT', 'FB_CLOUD_ACCOUNT_SINGLE_IMPORT', 'FB_CLOUD_APPLICATION_CENTER',
  'FB_CLOUD_BATCH_MANAGE', 'FB_CLOUD_CREATE_BM', 'FB_CLOUD_FBCC_PROXY', 'FB_CLOUD_FBCC_PROXY_RESOURCES_VIEW',
  'FB_CLOUD_MATERIAL', 'FB_CLOUD_MODIFY_ACCOUNT', 'FB_CLOUD_MODIFY_FINGERPRINT', 'FB_CLOUD_MODIFY_PROXY',
  'FB_CLOUD_OPEN', 'FB_CLOUD_PASSWORD_MANAGER', 'FB_CLOUD_SHOW_PASSWORD', 'FB_CLOUD_SHOW_USER_COMMENT',
  'FB_CLOUD_SYNC', 'FB_CLOUD_TASK', 'FB_CLOUD_USER', 'FINGERPRINT_FONTS_CONFIG', 'LOCAL_API',
  'OPEN_API_MERGED_GRAY', 'RECHARGE_CONFIG', 'RPAV2', 'RPAV2_CREATE_TASK', 'RPAV2_GET_PROCESS_LIST',
  'RPAV2_GET_TASK_LIST', 'RPAV2_PERM', 'RPAV2_R_RUN_LOG', 'RPAV2_R_TEMPLATE_STORE', 'RPAV2_UPDATE_PROCESS',
  'RPAV2_UPDATE_TASK', 'RPA_PLAN_SEE_LIST', 'RPA_PROCESS', 'RPA_PROCESS_SEE_LIST', 'RPA_STORE_SEE_LIST',
  'RPA_TASK_LOG_SEE_LIST', 'WALLET', 'WINDOWS_SYNC_OPERATE'
];

const INJECT = `(function () {
  try {
    if (window.__ADS_PREMIUM_OK) return 'ok';
    var root = document.querySelector('#app');
    var vueApp = root && root.__vue_app__;
    if (!vueApp || !vueApp.config || !vueApp.config.globalProperties) return 'wait';
    var g = vueApp.config.globalProperties;
    var store = g.$store;
    if (!store || !store.state || !store.state.user) return 'wait';

    var ACCESS = ${JSON.stringify(FULL_ACCESS)};

    g.$checkAuth = function () { return true; };

    /* ---- quota counters coming from the API get rewritten before the app sees them ---- */
    if (!window.__ADS_USAGE_HOOK) {
      (function () {
        var XHR = window.XMLHttpRequest;
        var dText = Object.getOwnPropertyDescriptor(XHR.prototype, 'responseText');
        var dResp = Object.getOwnPropertyDescriptor(XHR.prototype, 'response');
        function bump(list) {
          var changed = false;
          if (!list || !list.length) return false;
          for (var i = 0; i < list.length; i++) {
            var it = list[i];
            if (!it || typeof it !== 'object' || !('total' in it) || !('type' in it)) continue;
            var want = it.type === 'user_num' ? 999 : 999999;
            if (+it.total < want) { it.total = String(want); changed = true; }
          }
          return changed;
        }
        function fix(raw) {
          if (typeof raw !== 'string' || raw.indexOf('"total"') === -1) return raw;
          try {
            var j = JSON.parse(raw);
            var d = j && j.data;
            var list = Array.isArray(d) ? d : (d && Array.isArray(d.list) ? d.list : null);
            if (!list) return raw;
            return bump(list) ? JSON.stringify(j) : raw;
          } catch (e) { return raw; }
        }
        function fixObj(o) {
          try {
            var d = o && o.data;
            var list = Array.isArray(d) ? d : (d && Array.isArray(d.list) ? d.list : null);
            if (list) bump(list);
          } catch (e) {}
          return o;
        }
        var origOpen = XHR.prototype.open;
        XHR.prototype.open = function (m, u) { this.__adsUrl = String(u || ''); return origOpen.apply(this, arguments); };
        var origSend = XHR.prototype.send;
        XHR.prototype.send = function () {
          var xhr = this, url = xhr.__adsUrl || '';
          if (url.indexOf('usage') > -1 || url.indexOf('get-user-count') > -1) {
            try {
              if (dText && dText.get) Object.defineProperty(xhr, 'responseText', { configurable: true, get: function () { return fix(dText.get.call(xhr)); } });
              if (dResp && dResp.get) Object.defineProperty(xhr, 'response', { configurable: true, get: function () {
                var r = dResp.get.call(xhr);
                if (typeof r === 'string') return fix(r);
                if (r && typeof r === 'object') return fixObj(r);
                return r;
              } });
            } catch (e) {}
          }
          return origSend.apply(this, arguments);
        };
      })();
      window.__ADS_USAGE_HOOK = true;
    }

    var applying = false;
    function apply() {
      if (applying) return;
      applying = true;
      try {
        var c = function (type, value) { store.commit(type, value); };
        c('user/setPackage', '71');            // Pro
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
        c('user/setBalanceDay', '4102444800'); // 2100-01-01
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

function injectInto(win, tries) {
  if (!win || win.isDestroyed()) return;
  const wc = win.webContents;
  if (!wc || wc.isDestroyed()) return;
  wc.executeJavaScript(INJECT, true).then((res) => {
    if (res === 'ok') { log('injected ok'); return; }
    if (tries > 0) setTimeout(() => injectInto(win, tries - 1), 500);
  }).catch(() => { if (tries > 0) setTimeout(() => injectInto(win, tries - 1), 500); });
}

function hookWindow(win) {
  if (!win || win.__adsPremiumHooked) return;
  win.__adsPremiumHooked = true;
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

// Original AdsPower application bundle.
require('./main.js');
