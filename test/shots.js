/* 手順書用の画面画像を作る。架空データだけを使う。 PUPPETEER=... node test/shots.js */
const path = require('path'), puppeteer = require(process.env.PUPPETEER || 'puppeteer-core'), { start } = require('./server');
const C = path.join(__dirname, '../docs/manual/img/'), O = path.join(__dirname, '../手順書/img/');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { server, info: I } = await start(0), B = `http://localhost:${server.address().port}/`;
  const br = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  const open = async (u, w, h) => { const p = await (await br.createBrowserContext()).newPage(); await p.setViewport({ width: w, height: h, deviceScaleFactor: 2 }); await p.goto(u, { waitUntil: 'networkidle0' }); return p; };
  /** marks: [セレクタか「文字で始まるボタン」, 番号, 位置] を重ねて撮る */
  async function shot(p, file, marks = [], clip) {
    await p.mouse.move(0, 0); await wait(250);
    await p.evaluate(ms => ms.forEach(([q, n]) => {
      const e = q.startsWith('=') ? [...document.querySelectorAll('button,label.btn,h2,h3,summary')].filter(b => b.offsetParent && b.textContent.trim().startsWith(q.slice(1))).pop() : document.querySelector(q);
      if (!e) throw new Error('印の場所がない ' + q);
      const r = e.getBoundingClientRect(), d = document.createElement('div'); d.className = '__m'; d.textContent = n;
      d.style.cssText = `position:fixed;left:${e.type === 'checkbox' ? r.left - 34 : r.right - 13}px;top:${Math.max(2, e.type === 'checkbox' ? r.top - 6 : r.top - 17)}px;width:30px;height:30px;border-radius:50%;background:#c0341d;color:#fff;font:700 17px/30px "Zen Kaku Gothic New";text-align:center;z-index:99;box-shadow:0 0 0 2px #fff`;
      (document.querySelector('dialog[open]') && document.querySelector('dialog[open]').contains(e) ? document.querySelector('dialog[open]') : document.body).append(d);
    }), marks);
    if (clip) clip = { ...clip, y: clip.y + await p.evaluate(() => scrollY) };
    await p.screenshot({ path: file, type: 'jpeg', quality: 86, clip });
    await p.evaluate(() => document.querySelectorAll('.__m').forEach(x => x.remove()));
  }
  const press = async (p, t) => { await p.evaluate(x => { const b = [...document.querySelectorAll('button')].filter(e => e.offsetParent && e.textContent.trim().startsWith(x)).pop(); if (!b) throw new Error('ない ' + x); b.click(); }, t); await wait(300); };
  const val = (p, s, v) => p.$eval(s, (e, x) => { e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
  await Promise.all([staff(), admin()]);
  async function staff() {
    const s = await open(B + 'issue/', 1000, 760);
    await s.type('#uid', 'tanaka'); await val(s, '#pw', '12345678901234'); await shot(s, O + 'login.jpg', [['#uid', 1], ['#pw', 2], ['#gate-btn', 3]], { x: 200, y: 60, width: 600, height: 440 });
    await val(s, '#uid', I.staff.id); await val(s, '#pw', I.staff.password); await s.click('#gate-btn'); await s.waitForSelector('#n-name', { visible: true });
    await val(s, '#n-name', '株式会社みほん'); await val(s, '#n-members', '田中 花子\n鈴木 一郎'); await s.setViewport({ width: 1000, height: 820, deviceScaleFactor: 2 });
    await shot(s, O + 'form.jpg', [['#n-name', 1], ['#n-years', 2], ['#n-members', 3], ['#n-color', 4], ['#n-btn', 5]]);
    await s.click('#n-btn'); await s.waitForSelector('#a0'); await s.evaluate(() => document.activeElement.blur());
    await shot(s, O + 'done.jpg', [['[data-copy=a0]', 1], ['[data-copy=b0]', 2]], { x: 150, y: 10, width: 700, height: 560 });
    await press(s, '送り終わった'); await press(s, 'もう一度'); await s.evaluate(() => scrollTo(0, 9999));
    await shot(s, O + 'list.jpg', [['[data-open]', 1], ['[data-co]', 2]], { x: 0, y: 380, width: 1000, height: 440 });
    await s.click('[data-co]'); await s.waitForSelector('#add-name'); await shot(s, O + 'members.jpg', [['[data-mem^=issue]', 1], ['[data-mem^=stop]', 2], ['#add-name', 3], ['[data-status]', 4]], { x: 150, y: 120, width: 700, height: 580 });
  }
  async function admin() {
    const a = await open(`${B}admin/?c=${I.code}&k=${I.admin.k}`, 1180, 760), go = async v => { await a.click(`[data-go="${v}"]`); await wait(200); };
    await val(a, '#pw', '123456789012'); await shot(a, C + 'login.jpg', [['#pw', 1], ['#gate-btn', 2]], { x: 340, y: 80, width: 500, height: 400 });
    await val(a, '#pw', I.admin.password); await a.click('#gate-btn'); await a.waitForSelector('.figs');
    await shot(a, C + 'home.jpg', [['.years', 1], ['.figs', 2], ['.two h2', 3], ['.two section:nth-child(2) h2', 4]]); await shot(a, C + 'home-plain.jpg'); await shot(a, O + 'admin.jpg');
    await go('student'); await press(a, '内定者を追加'); await val(a, '#b-names', '山田 花子\n佐藤 健,インターン'); await shot(a, C + 'student-add.jpg', [['#b-names', 1], ['#b-year', 2], ['[data-act=bulkGo]', 3]], { x: 250, y: 80, width: 680, height: 600 });
    await a.click('[data-act=mclose]'); await wait(100); await press(a, 'まだ発行していない'); await shot(a, C + 'student-issue.jpg', [['[data-sel=S004]', 1], ['[data-act=issue]', 2]], { x: 232, y: 60, width: 948, height: 600 });
    await a.click('[data-act=issue]'); await wait(200); await a.click('[data-act=issueGo]'); await a.waitForSelector('#iss0'); await a.evaluate(() => { document.activeElement.blur(); document.querySelectorAll('.issued textarea').forEach(t => { t.style.height = '220px'; }); }); await shot(a, C + 'student-text.jpg', [['[data-copy=iss0]', 1]], { x: 250, y: 20, width: 680, height: 480 });
    await press(a, '送り終わった'); await press(a, 'もう一度');
    await a.click('[data-preview=S001]'); await wait(1200); await shot(a, C + 'preview.jpg', [], { x: 340, y: 40, width: 500, height: 680 }); await a.click('#modal [data-act=mclose]'); await wait(150);
    await go('event'); await a.click('[data-new=event]'); await wait(150); await a.setViewport({ width: 1180, height: 1240, deviceScaleFactor: 2 });
    await val(a, '#editor [name=タイトル]', '内定者懇親会'); await val(a, '#editor [name=日付]', `${Number(I.years[0])}-02-12`); await val(a, '#editor [name=開始]', '18:00'); await val(a, '#editor [name=終了]', '20:00'); await val(a, '#editor [name=場所]', '本社 1F ラウンジ'); await val(a, '#editor [name=詳細]', '軽食を用意します。服装は自由です。');
    await a.click('.kinds label:nth-child(2)'); await a.click(`[name=対象年次][value="${I.years[0]}"]`); await a.evaluate(() => document.activeElement.blur());
    await shot(a, C + 'edit.jpg', [['#editor [name=タイトル]', 1], ['#lks', 2], ['.to legend', 3], ['.reach', 4], ['#pubbtn', 5]], { x: 540, y: 0, width: 640, height: 1240 });
    await a.click('.kinds label:nth-child(3)'); await a.$$eval('[data-to=個別] input', l => l.slice(0, 2).forEach(x => x.click())); await a.evaluate(() => document.activeElement.blur());
    const r = await a.$eval('.to', e => { const b = e.getBoundingClientRect(); return { x: b.left - 10, y: b.top - 6, width: b.width + 20, height: b.height + 16 }; }); await shot(a, C + 'to-solo.jpg', [], r);
    await press(a, '下書きで保存'); await a.setViewport({ width: 1180, height: 860, deviceScaleFactor: 2 });
    await go('calendar'); await a.evaluate(() => { document.getElementById('toast').hidden = true; }); await a.evaluate(() => scrollTo(0, 230)); await shot(a, C + 'calendar.jpg', []);
    await a.evaluate(() => scrollTo(0, 0)); await a.setViewport({ width: 1180, height: 760, deviceScaleFactor: 2 }); await go('progress'); await shot(a, C + 'progress.jpg', [], { x: 232, y: 60, width: 948, height: 660 });
    await go('settings'); await shot(a, C + 'years.jpg', [['[data-act=yearAdd]', 1], ['[data-yearstate]', 2], ['[data-act=memberAdd]', 3]], { x: 232, y: 60, width: 948, height: 530 });
    await a.click('[data-act=yearAdd]'); await wait(150); await a.select('#y-from', I.years[0]); await shot(a, C + 'year-add.jpg', [['#y-year', 1], ['#y-from', 2]], { x: 250, y: 170, width: 680, height: 420 }); await a.click('[data-act=mclose]'); await wait(100);
    await go('intro'); await shot(a, C + 'intro.jpg', [], { x: 232, y: 60, width: 948, height: 600 });
    const m = await open(`${B}?c=${I.code}&k=${I.students[0].k}`, 390, 800); await val(m, '#pw', I.students[0].password); await m.click('#login-btn'); await m.waitForSelector('#v-main', { visible: true }); await wait(400); await shot(m, C + 'portal.jpg'); await shot(m, O + 'portal.jpg');
  }
  await br.close(); server.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
