/* 手元で3つの画面を動かす： node test/server.js → http://localhost:8765/ */
const http = require('http'), fs = require('fs'), path = require('path');
const { createGas } = require('./gas-mock'), { seed } = require('./seed');
const G = path.join(__dirname, '../gas');
const code = () => fs.readdirSync(G).filter(f => f.endsWith('.gs')).sort().map(f => fs.readFileSync(path.join(G, f), 'utf8')).join('\n');
const MIME = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', png: 'image/png', pdf: 'application/pdf' };
function start(port) {
  const gas = createGas(code()), info = seed(gas), root = path.join(__dirname, '../docs');
  const server = http.createServer((q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]);
    if (p === '/api') { let b = ''; q.on('data', d => { b += d; }); q.on('end', () => { r.setHeader('content-type', 'application/json'); r.end(gas.api.doPost({ postData: { contents: b } }).t); }); return; }
    if (p === '/clients.js') { r.setHeader('content-type', 'text/javascript'); r.end("window.PORTAL_API='/api';window.PORTAL_CLIENTS={};"); return; }
    let f = path.join(root, p); if (!f.startsWith(root)) { r.statusCode = 403; return r.end(); }
    if (p.endsWith('/')) f = path.join(f, 'index.html');
    fs.readFile(f, (e, d) => { if (e) { r.statusCode = 404; return r.end('404'); } r.setHeader('content-type', (MIME[f.split('.').pop()] || 'application/octet-stream') + ';charset=utf-8'); r.end(d); });
  });
  return new Promise(ok => server.listen(port, () => ok({ server, gas, info })));
}
module.exports = { start, code };
if (require.main === module) start(8765).then(({ info }) => {
  const b = 'http://localhost:8765/';
  console.log(`発行ページ   ${b}issue/   ID ${info.staff.id} / ${info.staff.password}\n管理サイト   ${b}admin/?c=${info.code}&k=${info.admin.k}   ${info.admin.password}\n内定者サイト ${b}?c=${info.code}&k=${info.students[0].k}   ${info.students[0].password}`);
});
