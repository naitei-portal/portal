/* 触って試せるデモを demo/ に作る（架空データ。ブラウザの中だけで動き、保存されない） */
const fs = require('fs'), path = require('path'), R = path.join(__dirname, '..'), D = path.join(R, 'demo'), { code } = require('./server');
fs.rmSync(D, { recursive: true, force: true });
const W = (f, t) => { fs.mkdirSync(path.dirname(path.join(D, f)), { recursive: true }); fs.writeFileSync(path.join(D, f), t); };
for (const f of ['index.html', 'app.js', 'style.css', 'common.js', 'viewer.css', 'office.css', 'admin/index.html', 'admin/admin.js', 'admin/admin.css', 'issue/index.html', 'issue/issue.js', 'issue/issue.css', 'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs'])
  W('site/' + f, fs.readFileSync(path.join(R, 'docs', f)));
W('site/clients.js', `/* デモ用：外側のページに頼んで動かす */
(() => { let n = 0; const wait = {}, host = new URLSearchParams(location.search).get('preview') ? parent.parent : parent;
  addEventListener('message', e => { if (e.source === host && e.data && e.data.type === 'demo-res' && wait[e.data.id]) { wait[e.data.id](e.data.res); delete wait[e.data.id]; } });
  window.PORTAL_CALL = body => new Promise(ok => { const id = ++n; wait[id] = ok; host.postMessage({ type: 'demo', id, body }, '*'); });
  window.open = () => ({ location: { replace: u => host.postMessage({ type: 'demo-go', u }, '*') }, close() {} });
  const q = new URLSearchParams(location.search); addEventListener('load', () => { const p = document.getElementById('pw'), u = document.getElementById('uid'); if (p && q.get('pw')) p.value = q.get('pw'); if (u && q.get('uid')) u.value = q.get('uid'); });
})();`);
W('server.js', '/* 本番と同じ Apps Script のコード */\nwindow.GAS_CODE = ' + JSON.stringify(code()).replace(/</g, '\\u003c') + ';\n');
W('gas-mock.js', fs.readFileSync(path.join(__dirname, 'gas-mock.js'))); W('seed.js', fs.readFileSync(path.join(__dirname, 'seed.js')));
W('index.html', `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>内定者ポータルのデモ</title>
<meta name="claude:search" content="内定者ポータルを触って試せるデモ。発行ページ・お客様用の管理サイト・内定者のスマホ画面を切り替えて、発行や予定の追加を試せる。架空データで、保存はされない。">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@400;700&display=swap">
<style>*{box-sizing:border-box}html,body{height:100%;margin:0}:root{color-scheme:light}body{display:grid;grid-template-rows:auto minmax(0,1fr);font:15px/1.6 "Zen Kaku Gothic New","Hiragino Sans","Noto Sans JP",sans-serif;color:#22262b;background:#e4e1d8}
header{background:#22262b;color:#fff;padding:10px 16px;display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center}header b{margin-right:4px}header button{font:inherit;color:#fff;background:none;border:1px solid #868b90;border-radius:4px;padding:6px 14px;min-height:40px;cursor:pointer}header button[aria-pressed=true]{background:#fff;color:#22262b;font-weight:700}header button:focus-visible{outline:2px solid #fff;outline-offset:2px}header p{margin:0;font-size:14px;color:#d4d6d8}
main{min-height:0;height:100%}iframe{border:0;width:100%;height:100%;display:block;background:#fff}iframe.phone{width:min(400px,100%);margin:0 auto}[hidden]{display:none!important}</style></head>
<body><header><b>内定者ポータル デモ</b><button type="button" data-v="issue">1 発行ページ（社内）</button><button type="button" data-v="admin">2 管理サイト（お客様）</button><button type="button" data-v="portal">3 内定者の画面</button><p>架空データです。パスワードは入力済み。ページを開き直すと元に戻ります。</p></header>
<main id="m"></main>
<script src="gas-mock.js"></script><script src="server.js"></script><script src="seed.js"></script>
<script>{
const gas = createGas(GAS_CODE), I = seedDemo(gas), frames = {}, m = document.getElementById('m');
const q = o => '?' + new URLSearchParams(o);
const src = { issue: 'site/issue/index.html' + q({ uid: I.staff.id, pw: I.staff.password }), admin: 'site/admin/index.html' + q({ c: I.code, k: I.admin.k, pw: I.admin.password }), portal: 'site/index.html' + q({ c: I.code, k: I.students[0].k, pw: I.students[0].password }) };
addEventListener('message', e => { if (!e.data) return;
  if (e.data.type === 'demo-go' && frames.issue && e.source === frames.issue.contentWindow) { const u = new URL(e.data.u); if (frames.admin) frames.admin.remove(); delete frames.admin; src.admin = 'site/admin/index.html' + u.search + u.hash; show('admin'); return; }
  if (e.data.type !== 'demo') return; const res = gas.call(e.data.body); setTimeout(() => e.source.postMessage({ type: 'demo-res', id: e.data.id, res }, '*'), 150); });
const show = v => { if (!frames[v]) { const f = frames[v] = document.createElement('iframe'); f.src = src[v]; f.title = v; if (v === 'portal') f.className = 'phone'; m.append(f); }
  // 内定者の画面は、管理サイトで公開した内容が出るように毎回開き直す
  else if (v === 'portal') frames[v].src = src[v];
  for (const k in frames) frames[k].hidden = k !== v; document.querySelectorAll('[data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v)); };
document.querySelectorAll('[data-v]').forEach(b => b.onclick = () => show(b.dataset.v)); show('admin');
}</script></body></html>`);
