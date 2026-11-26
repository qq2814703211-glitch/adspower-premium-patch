/**
 * AdsPower Premium Unlock — main-process hook
 * Loaded via NODE_OPTIONS="--require ..." on the AdsPower main process.
 *
 * How it works:
 *  - The AdsPower renderer is a *remote* SPA (https://app-global.adspower.net).
 *  - Its entitlement comes from sys/user/profile/get-login-info-v2, whose body is
 *    encrypted (data.d) and decrypted inside the page, so network rewriting is a
 *    dead end.
 *  - Instead we wait for the Vue app, then (a) force $checkAuth() true and
 *    (b) commit a pinned "premium" state into the Vuex user module, re-applying
 *    it on every user/* mutation so server refreshes cannot revert it.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const LOG = process.env.ADS_PREMIUM_LOG || '/tmp/adspower-premium.log';

function log(...args) {
  try {
    fs.appendFileSync(LOG, new Date().toISOString() + ' ' + args.map(String).join(' ') + '\n');
  } catch (_) { /* ignore */ }
}

// Only the main process has a real electron module object.
let electron;
try { electron = require('electron'); } catch (e) { electron = null; }
if (!electron || typeof electron !== 'object' || !electron.app || !electron.BrowserWindow) {
  // Helper / node child process: do nothing.
  return;
}
if (process.env.ELECTRON_RUN_AS_NODE) return;

const { app, BrowserWindow } = electron;

log('hook loaded, electron', process.versions.electron, 'pid', process.pid);

const FULL_ACCESS = [
  'ADMIN_COMPANY_SETTING',
  'ADMIN_COMPANY_SETTING_GLOBAL',
  'ADMIN_ROLE_SETTING',
  'ADMIN_USER_RECYCLE',
  'AI_AGENT',
  'AI_SETTING_MODEL',
  'BALANCE',
  'BOOKMARKS_FOR_FREE_USER',
  'BROWSER_KERNEL_VERSION_LIST',
  'CASHBACK',
  'FB_CLOUD_ACCOUNT_BATCH_IMPORT',
  'FB_CLOUD_ACCOUNT_SINGLE_IMPORT',
  'FB_CLOUD_APPLICATION_CENTER',
  'FB_CLOUD_BATCH_MANAGE',
  'FB_CLOUD_CREATE_BM',
  'FB_CLOUD_FBCC_PROXY',
  'FB_CLOUD_FBCC_PROXY_RESOURCES_VIEW',
  'FB_CLOUD_MATERIAL',
  'FB_CLOUD_MODIFY_ACCOUNT',
  'FB_CLOUD_MODIFY_FINGERPRINT',
  'FB_CLOUD_MODIFY_PROXY',
  'FB_CLOUD_OPEN',
  'FB_CLOUD_PASSWORD_MANAGER',
  'FB_CLOUD_SHOW_PASSWORD',
  'FB_CLOUD_SHOW_USER_COMMENT',
  'FB_CLOUD_SYNC',
  'FB_CLOUD_TASK',
  'FB_CLOUD_USER',
  'FINGERPRINT_FONTS_CONFIG',
  'LOCAL_API',
  'OPEN_API_MERGED_GRAY',
  'RECHARGE_CONFIG',
  'RPAV2',
  'RPAV2_CREATE_TASK',
  'RPAV2_GET_PROCESS_LIST',
  'RPAV2_GET_TASK_LIST',
  'RPAV2_PERM',
  'RPAV2_R_RUN_LOG',
  'RPAV2_R_TEMPLATE_STORE',
  'RPAV2_UPDATE_PROCESS',
  'RPAV2_UPDATE_TASK',
  'RPA_PLAN_SEE_LIST',
  'RPA_PROCESS',
  'RPA_PROCESS_SEE_LIST',
  'RPA_STORE_SEE_LIST',
  'RPA_TASK_LOG_SEE_LIST',
  'WALLET',
  'WINDOWS_SYNC_OPERATE'
];

// The in-page payload. Executed in the renderer's MAIN world.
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

    // 1) every permission check passes
    g.$checkAuth = function () { return true; };

    var applying = false;
    function apply() {
      if (applying) return;
      applying = true;
      try {
        var c = function (type, value) { store.commit(type, value, { root: true }); };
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
        c('user/setRemainingDay', '9999');
        c('user/setBalanceDay', '2099-12-31');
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
      } finally {
        applying = false;
      }
    }

    apply();
    // re-pin whenever the app itself writes to the user module (server refresh)
    store.subscribe(function (mutation) {
      if (!mutation || !mutation.type) return;
      if (mutation.type.indexOf('user/') !== 0) return;
      if (applying) return;
      setTimeout(apply, 0);
    });
    // belt and braces
    setInterval(apply, 1500);

    window.__ADS_PREMIUM_OK = true;
    console.log('[ads-premium] store patched');
    return 'ok';
  } catch (e) {
    return 'err:' + (e && e.message);
  }
})()`;

function injectInto(win, tries) {
  if (!win || win.isDestroyed()) return;
  const wc = win.webContents;
  if (!wc || wc.isDestroyed()) return;

  wc.executeJavaScript(INJECT, true)
    .then((res) => {
      if (res === 'ok') {
        log('injected ok into', wc.getURL().slice(0, 80));
        return;
      }
      if (tries > 0) setTimeout(() => injectInto(win, tries - 1), 500);
    })
    .catch((err) => {
      if (tries > 0) setTimeout(() => injectInto(win, tries - 1), 500);
      else log('inject failed', err && err.message);
    });
}

function hookWindow(win) {
  if (!win || win.__adsPremiumHooked) return;
  win.__adsPremiumHooked = true;
  const wc = win.webContents;

  const kick = () => injectInto(win, 120); // ~60s of retries
  wc.on('did-finish-load', kick);
  wc.on('did-navigate', kick);
  wc.on('dom-ready', () => setTimeout(kick, 200));
  if (!wc.isLoading()) kick();
}

app.on('browser-window-created', (_event, win) => {
  try {
    const url = (win.webContents && win.webContents.getURL && win.webContents.getURL()) || '';
    log('window created', url.slice(0, 100));
  } catch (_) {}
  hookWindow(win);
});

app.whenReady().then(() => {
  log('app ready');
  BrowserWindow.getAllWindows().forEach(hookWindow);
});
