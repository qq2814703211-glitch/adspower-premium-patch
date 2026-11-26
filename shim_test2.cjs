// 证明 shim 的另一半：不在清单里的路径仍然走原来的 https.request（原样发真云端）
const http = require('http');
const https = require('https');

const seen = [];
const realRequest = https.request;
https.request = function () {
  seen.push(Array.prototype.slice.call(arguments).map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' | ').slice(0, 160));
  return { on() {}, end() {}, write() {}, setTimeout() {} };
};
https.get = function () { return this.request.apply(this, arguments); };

require('./shim_prepend.js');

let serverHits = 0;
const srv = http.createServer((req, res) => { serverHits++; res.writeHead(200); res.end('{"code":0}'); });
srv.listen(20739, '127.0.0.1', () => {
  const r1 = https.request({ hostname: 'api-global.adspower.net', path: '/fbcc/local-api/get-user-list?page=1', method: 'GET' }, (res) => { res.resume(); });
  r1.on('error', () => {});
  r1.end();
  https.request({ hostname: 'api-global.adspower.net', path: '/sys/user/passport/login?_local_api=adspower', method: 'POST' }, () => {});
  https.request({ hostname: 'api-global.adspower.net', path: '/client/sys-client-version/get-version', method: 'GET' }, () => {});
  https.request({ hostname: 'api.adspower.net', path: '/fbcc/local-api/get-user-list', method: 'GET' }, () => {});
  setTimeout(() => {
    console.log('local server hits (应为 1):', serverHits);
    console.log('passthrough calls (应为 3):', seen.length);
    seen.forEach((s, i) => console.log('  #' + (i + 1), s));
    srv.close();
    process.exit(0);
  }, 400);
});
