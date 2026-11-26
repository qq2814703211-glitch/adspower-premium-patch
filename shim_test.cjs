// 单元验证 shim 的改写：不启动 app，只要 20731 上有个假服务
const http = require('http');
const https = require('https');
const shim = require('./shim_prepend.js');

const hits = [];
const srv = http.createServer((req, res) => {
  let b = '';
  req.on('data', (c) => (b += c));
  req.on('end', () => {
    hits.push({ m: req.method, u: req.url, body: b, stub: req.headers['x-ads-cloud-stub'], host: req.headers.host });
    const out = JSON.stringify({ code: 0, msg: 'ok', data: { url: req.url, method: req.method, body: b } });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(out);
  });
});

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => { let d = ''; res.on('data', (c) => (d += c)); res.on('end', () => resolve(d)); }).on('error', reject);
  });
}
function post(host, path, payload) {
  return new Promise((resolve, reject) => {
    const req = https.request({ hostname: host, path: path, method: 'POST', headers: { 'content-type': 'application/json', 'api-key': 'k' } }, (res) => {
      let d = ''; res.on('data', (c) => (d += c)); res.on('end', () => resolve(d));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

srv.listen(20731, '127.0.0.1', async () => {
  console.log('patched:', !!https.request.__adsCloudStubShim);
  const a = await get('https://api-global.adspower.net/fbcc/local-api/get-user-list?page=1&limit=10&_local_api=adspower');
  console.log('GET  ->', a);
  const b = await post('api-global.adspower.net', '/fbcc/user/create-user?_local_api=adspower', JSON.stringify({ name: 'x', batch_id: '0' }));
  console.log('POST ->', b);
  console.log('hit headers:', JSON.stringify(hits.map((h) => ({ m: h.m, u: h.u, stub: h.stub, host: h.host }))));
  srv.close();
});
