#!/usr/bin/env node
// 用法: node ads-eval.cjs "<javascript 表达式>"   （在 AdsPower 页面主世界执行）
const fs = require('fs'), os = require('os'), path = require('path');
const token = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(os.homedir(), 'Library/Application Support/adspower_global/premium-api.json'), 'utf8')).token; } catch (e) { return ''; }
})();
const expr = process.argv[2] || '1';
const url = 'http://127.0.0.1:20727/ads/eval?token=' + encodeURIComponent(token) + '&js=' + encodeURIComponent(expr);
fetch(url).then(r => r.json()).then(j => {
  if (j.code === 0) console.log(typeof j.result === 'string' ? j.result : JSON.stringify(j.result));
  else console.log('ERR', j.code, j.msg || '');
}).catch(e => console.log('HTTPERR', e.message));