/*! ADS-CLOUD-STUB-SHIM v2 */
/* AdsPower 本地服务（cwd_global/lib/main.min.js）用 axios 直连 api-global.adspower.net，
   会员态在云端，所以 LocalAPI / MCP 的 list/group/create 被 3500 挡掉、get-company-config 30s 超时。
   这段 shim 只做一件事：把「本地能答」的云端路径改写到 127.0.0.1:20731 的云端替身，
   其余路径原样走真云端（不重放 body，不复制 header）。幂等：已有标记就跳过。 */
;(function () {
  var MARK = '__adsCloudStubShim';
  var https;
  try { https = require('https'); } catch (e) { return; }
  if (!https || https.request[MARK]) return;

  var http = require('http');
  var PORT = parseInt(process.env.ADS_CLOUD_PORT, 10) || 20731;
  var HOSTS = ['api-global.adspower.net'];

  // 与 premium-backend.js 里云端替身的应答清单保持一致
  var RULES = [
    /^\/fbcc\/local-api\//,
    /^\/fbcc\/batch\//,
    /^\/fbcc\/user\/(get-user-list|get-open-user-list|get-user-count|create-user|update-user|update-user-info|batch-del|batch-del-v2|delete|check-security-lock-account|check-user-show-tips|none-exists|get-open-app-list|single-import-user|export-user-list)$/,
    /^\/sys\/user\/info\/get-my-api-key$/,
    /^\/sys\/company\/company\/get-company-config$/,
    /^\/sys\/user\/profile\/get-login-info$/,
    /^\/sys\/application\/application\/cate-list$/,
    /^\/sys\/config\/global-val\/(get-local-api-limit|get-val)$/
  ];

  function isStubPath(p) {
    var pathname = norm(p).split('?')[0];
    for (var i = 0; i < RULES.length; i++) { if (RULES[i].test(pathname)) return true; }
    return false;
  }

  // path 归一：本地服务传下来的 opts.path 常常没有前导斜杠（如 'sys/config/global-val/get-local-api-limit'），
  // 不归一的话 RULES 里的 ^\\/ 全都匹配不上，请求就漏去真云端被 3500 挡掉。
  function norm(p) {
    p = String(p || '/');
    return p.charAt(0) === '/' ? p : '/' + p;
  }

  // https.request(url, opts, cb) / https.request(url, cb) / https.request(opts, cb) 三种调用形都认
  function parseTarget(args) {
    var a0 = args[0], a1 = args[1];
    var t = { proto: '', host: '', path: '', opts: null, cb: null };
    if (typeof a0 === 'string') {
      var m = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/([^/?#]*)([^#]*)/.exec(a0);
      if (m) {
        t.proto = m[1].toLowerCase();
        t.host = m[2].split('@').pop().split(':')[0];
        t.path = m[3] || '/';
        t.opts = (a1 && typeof a1 === 'object') ? a1 : null;
        t.cb = (typeof a1 === 'function') ? a1 : (typeof args[2] === 'function' ? args[2] : null);
        return t;
      }
    }
    if (a0 && typeof a0 === 'object' && typeof a0.href === 'string' && typeof a0.protocol === 'string' && typeof a0.pathname === 'string') {
      t.proto = String(a0.protocol).replace(':', '').toLowerCase();
      t.host = String(a0.hostname || a0.host || '').split(':')[0];
      t.path = (a0.pathname || '/') + (a0.search || '');
      t.opts = (a1 && typeof a1 === 'object') ? a1 : null;
      t.cb = (typeof a1 === 'function') ? a1 : (typeof args[2] === 'function' ? args[2] : null);
      return t;
    }
    if (a0 && typeof a0 === 'object') {
      t.opts = a0;
      t.proto = String(a0.protocol || 'https').replace(':', '').toLowerCase();
      t.host = String(a0.hostname || a0.host || '').split(':')[0];
      t.path = a0.path || ((a0.pathname || '/') + (a0.search || ''));
      t.cb = (typeof a1 === 'function') ? a1 : null;
      return t;
    }
    return null;
  }

  function rewrite(t) {
    var o = {};
    var src = t.opts || {};
    for (var k in src) { if (Object.prototype.hasOwnProperty.call(src, k)) o[k] = src[k]; }
    o.protocol = 'http:';
    o.hostname = '127.0.0.1';
    o.host = '127.0.0.1:' + PORT;
    o.port = PORT;
    o.path = t.path;
    o.method = String((src.method || 'GET')).toUpperCase();
    o.agent = false;
    ['createConnection', 'servername', 'rejectUnauthorized', 'ca', 'cert', 'key', 'pfx', 'passphrase',
      'ciphers', 'secureProtocol', 'checkServerIdentity', 'minVersion', 'maxVersion', 'ALPNProtocols',
      '_defaultAgent', 'socketPath', 'localAddress', 'family', 'lookup'].forEach(function (x) { delete o[x]; });
    var h = {};
    if (src.headers) {
      for (var hk in src.headers) { if (Object.prototype.hasOwnProperty.call(src.headers, hk)) h[hk] = src.headers[hk]; }
    }
    h['x-ads-cloud-stub'] = '1';
    o.headers = h;
    return o;
  }

  function wrap(orig, isGet) {
    return function () {
      var args = Array.prototype.slice.call(arguments);
      var t = null;
      try { t = parseTarget(args); } catch (e) { t = null; }
      var hit = t && t.proto === 'https' && HOSTS.indexOf(t.host) > -1;
      if (hit && isStubPath(t.path)) {
        try {
          var req = http.request(rewrite(t), t.cb);
          if (isGet) { req.end(); }
          return req;
        } catch (e) { /* 落回真云端 */ }
      }
      if (hit && process.env.ADS_SHIM_LOG) { console.log('[SHIM] real-cloud ' + String(t.path).slice(0, 130)); }
      return orig.apply(this, args);
    };
  }

  https.request = wrap(https.request, false);
  https.request[MARK] = true;
  https.get = wrap(https.get, true);
  https.get[MARK] = true;
})();
