/* デモが、制限のある枠（origin なし）の中でも動くか */
const http = require('http'), fs = require('fs'), path = require('path'), puppeteer = require(process.env.PUPPETEER), D = path.join(__dirname, '../demo');
const T = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css' };
(async () => {
  const s = http.createServer((q, r) => { const p = q.url.split('?')[0]; r.setHeader('access-control-allow-origin', '*'); if (p === '/') { r.setHeader('content-type', 'text/html'); return r.end('<body style="margin:0"><iframe sandbox="allow-scripts allow-forms" src="/index.html" style="border:0;width:100vw;height:100vh">'); } fs.readFile(path.join(D, p), (e, d) => { r.statusCode = e ? 404 : 200; r.setHeader('content-type', T[p.split('.').pop()] + ';charset=utf-8'); r.end(d); }); }).listen(0);
  await new Promise(r => s.on('listening', r)); const br = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  const p = await br.newPage(); await p.setViewport({ width: 1200, height: 800 }); p.on('pageerror', e => console.log('ERR', e.message)); await p.goto(`http://localhost:${s.address().port}/`, { waitUntil: 'networkidle0' });
  const top = await p.waitForFrame(f => f.url().endsWith('/index.html') && !f.url().includes('site'));
  const go = async (v, u, btn, text) => { await top.click(`[data-v=${v}]`); const f = await p.waitForFrame(f => f.url().includes(u)); await f.waitForSelector(btn, { visible: true, timeout: 5000 }); await new Promise(r => setTimeout(r, 400)); await f.click(btn); await f.waitForFunction(t => document.body.innerText.includes(t), { timeout: 5000 }, text); console.log('OK デモ', v); return f; };
  const a = await go('admin', 'site/admin', '#gate-btn', '今日の状況'); await go('issue', 'site/issue', '#gate-btn', '発行したお客様');
  await go('portal', 'site/index.html?c', '#login-btn', '青木 はるかさん'); await top.click('[data-v=admin]'); await a.click('[data-go=student]'); await a.click('[data-preview=S002]');
  const f = await p.waitForFrame(f => f.url().includes('preview=1')); await f.waitForSelector('#v-main', { visible: true, timeout: 5000 }); await f.waitForFunction(() => document.body.innerText.includes('石田 蓮さん'), { timeout: 5000 }); console.log('OK デモ プレビュー');
  await top.click('[data-v=issue]'); const is = p.frames().find(f => f.url().includes('site/issue')); await is.$$eval('[data-open]', b => b[1].click()); const a2 = await p.waitForFrame(f => f.url().includes('site/admin') && f.url().includes('#t=')); await a2.waitForSelector('.figs', { visible: true, timeout: 5000 }); console.log('OK デモ 発行ページから管理サイト', await a2.evaluate(() => document.body.innerText.slice(0, 40).replace(/\n/g, ' '))); process.exit(0);
})().catch(e => { console.log('失敗', e.message); process.exit(1); });
