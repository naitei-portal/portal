/* 画面を通しで動かす試験。4つの部分は独立していて、同時に動かせる（test/run.sh）。
 * PUPPETEER=<puppeteer-coreの場所> OUT=<画像の保存先> node test/ui.test.js issue|edit|people|mobile */
const assert = require('assert'), path = require('path'), fs = require('fs');
const puppeteer = require(process.env.PUPPETEER || 'puppeteer-core'); const { start } = require('./server');
const OUT = process.env.OUT || '/tmp', PART = process.argv[2];
let B;
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { server, info: I } = await start(0); B = `http://localhost:${server.address().port}/`;
  const br = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--no-first-run'] });
  const errs = [];
  const open = async (url, w, h) => { const p = await (await br.createBrowserContext()).newPage(); (globalThis.PAGES = globalThis.PAGES || []).push(p); await p.setViewport({ width: w, height: h, deviceScaleFactor: 2 }); p.on('pageerror', e => errs.push(url + ' ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(url + ' ' + m.text()); }); await p.goto(url, { waitUntil: 'networkidle0' }); return p; };
  const shot = (p, n) => p.screenshot({ path: path.join(OUT, n + '.png') });
  const click = async (p, sel) => { await p.waitForSelector(sel, { visible: true, timeout: 6000 }); await p.$eval(sel, e => e.scrollIntoView({ block: 'center' })); await p.click(sel); };
  const btn = async (p, text, root = 'body') => { const h = await p.waitForFunction((t, r) => { const l = [...document.querySelectorAll(r + ' button, ' + r + ' summary')].filter(b => b.textContent.trim().startsWith(t) && b.offsetParent && !b.disabled); return l[l.length - 1]; }, { timeout: 6000 }, text, root).catch(() => { throw new Error('ボタンがない: ' + text); }); await h.evaluate(e => e.scrollIntoView({ block: 'center' })); await h.click(); };
  const see = (p, t) => p.waitForFunction(x => document.body.innerText.includes(x), { timeout: 6000 }, t).catch(() => { throw new Error('出ない: ' + t); });
  const wide = async (p, n) => { const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(o <= 0, n + ' が横にはみ出す ' + o); };
  const step = n => console.log('OK', n);
  const set = (p, sel, v) => p.$eval(sel, (e, x) => { e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, v);

  if (PART === 'issue') {
  // 発行ページ
  const s = await open(B + 'issue/', 1200, 900);
  await s.type('#uid', I.staff.id); await s.type('#pw', I.staff.password); await s.click('#gate-btn'); await see(s, '発行したお客様');
  await s.type('#n-name', '株式会社みほん'); await s.type('#n-members', '田中 花子\n鈴木 一郎'); await shot(s, 'issue-form');
  await s.click('#n-btn'); await see(s, '株式会社みほん様の発行ができました'); await wait(400); await shot(s, 'issue-done');
  const a0 = await s.$eval('#a0', e => e.value), b0 = await s.$eval('#b0', e => e.value);
  await btn(s, '送り終わった'); await btn(s, 'もう一度押す'); await shot(s, 'issue-list'); await s.evaluate(() => scrollTo(0, 9999)); await wait(200); await shot(s, 'issue-list'); step('発行');
  await s.click('[data-co]'); await see(s, 'お客様の担当者'); await wait(200); await shot(s, 'issue-members'); await btn(s, '閉じる', '#modal');
  await s.setViewport({ width: 375, height: 800 }); await wide(s, '発行ページ'); 

  // 発行したURLで管理サイトに入れる
  const u = new URL(/管理サイト：(\S+)/.exec(a0)[1]); const n = await open(B + 'admin/' + u.search, 1280, 860);
  await see(n, '田中 花子さんのパスワード'); await shot(n, 'admin-login'); await n.type('#pw', b0.split('\n')[1]); await n.click('#gate-btn'); await see(n, '今日の状況'); await see(n, '下書きのまま'); step('発行したURLでログイン');

  // 発行ページから開く
  await s.setViewport({ width: 1200, height: 900 }); const [np] = await Promise.all([new Promise(r => s.once('popup', r)), s.evaluate(c => document.querySelector(`[data-open="${c}"]`).click(), I.code)]);
  await np.setViewport({ width: 1200, height: 800 }); await np.waitForFunction(() => document.body.innerText.includes('今日の状況'), { timeout: 6000 }); assert(!np.url().includes('#t=')); await see(np, 'サポート（運営 太郎）'); step('発行ページから管理サイトを開く');
  }
  if (PART === 'edit') {
  const a = await open(`${B}admin/?c=${I.code}&k=${I.admin.k}`, 1280, 860);
  await a.type('#pw', I.admin.password); await a.click('#gate-btn'); await see(a, '今日の状況'); await wait(200);
  // 予定を追加（年次ごと → 公開）
  await a.click('[data-go=calendar]'); await click(a, '.cell.today .n'); await wait(100); await shot(a, 'admin-day'); await btn(a, '予定', '#modal'); await see(a, 'だれに送りますか');
  assert.equal(await a.$eval('#modal', m => m.open), false);
  await a.type('#editor [name=タイトル]', '懇親会'); await set(a, '#editor [name=開始]', '18:00'); 
  await btn(a, '公開する', '#editor'); await see(a, '宛先を選んでください。');
  await click(a, '.kinds label:nth-child(2)'); await click(a, `[name=対象年次][value="${I.years[0]}"]`); await see(a, '届く人：4人'); await wait(150); await shot(a, 'admin-edit'); await a.$eval('.sheet-b', e => { e.scrollTop = 9999; }); await wait(100); await shot(a, 'admin-edit-to');
  await click(a, '.kinds label:nth-child(3)'); await see(a, '届く人：0人'); await a.$eval('[data-to=個別] input', e => e.click()); await see(a, '届く人：1人'); await wait(100); await shot(a, 'admin-edit-solo');
  await click(a, '.kinds label:nth-child(2)'); await see(a, '届く人：4人');
  await btn(a, '公開する', '#editor'); await see(a, '公開しました（4人に表示）'); await shot(a, 'admin-published'); step('予定の追加と公開');
  // 編集・公開をやめる
  await a.evaluate(() => [...document.querySelectorAll('.chip')].find(c => c.textContent.includes('懇親会')).click()); await set(a, '#editor [name=場所]', '駅前'); await btn(a, '変更を保存'); await see(a, '保存しました');
  await a.click('[data-go=event]'); await see(a, '駅前'); step('編集');
  // 変更を捨てる確認
  await btn(a, '編集'); await a.type('#editor [name=タイトル]', 'x'); await btn(a, '閉じる', '#editor'); await see(a, '入力を捨てて閉じる'); await btn(a, '入力を捨てて', '#editor'); assert(!(await a.$eval('#editor', e => e.open)));
  }
  if (PART === 'people') {
  const a = await open(`${B}admin/?c=${I.code}&k=${I.admin.k}`, 1280, 860);
  await a.type('#pw', I.admin.password); await a.click('#gate-btn'); await see(a, '今日の状況'); await wait(200);
  // PDFを添付したやること
  await a.click('[data-go=task]'); await btn(a, 'やることを追加'); await a.type('#editor [name=タイトル]', '案内を読む'); await a.click('.kinds label:nth-child(1)');
  const pdf = path.join(OUT, '入社の案内.pdf'); const pp = await br.newPage(); await pp.setContent('<h1 style="font-family:Hiragino Sans">入社のご案内</h1><p style="font-family:Hiragino Sans">持ち物を確認してください。</p>'); await pp.pdf({ path: pdf }); await pp.close();
  await (await a.$('[data-act=lkFile]')).uploadFile(pdf); await see(a, '添付：入社の案内.pdf'); await btn(a, '公開する', '#editor'); await see(a, '公開しました'); step('PDFの添付');
  // 写真
  const photo = path.join(OUT, 'test-photo.png'); await a.screenshot({ path: photo });
  await a.click('[data-go=intro]'); await (await a.$('[data-act=addPhotos]')).uploadFile(photo); await see(a, '1枚を追加しました'); await wait(300); assert(await a.$eval('.photo img', i => i.naturalWidth > 100 && i.naturalWidth <= 1600)); step('写真の追加');
  // 内定者の追加と発行
  await a.click('[data-go=student]'); await btn(a, '内定者を追加'); await set(a, '#b-names', '氏名\tグループ\n山田　太郎\t東京\n青木 はるか、大阪\n\n'); await see(a, '2人を追加します'); await see(a, '同じ名前があります：青木 はるか'); await shot(a, 'admin-bulk'); await set(a, '#b-names', '山田　太郎\t東京'); await btn(a, '追加する', '#modal'); await see(a, '1人を追加しました');
  await wait(100); await shot(a, 'admin-issue-select'); await btn(a, '選んだ人の'); await see(a, '1人のURLとパスワードを発行します'); await btn(a, '発行する', '#modal'); await see(a, '案内文ができました'); await wait(150); await shot(a, 'admin-issued');
  const t = await a.$eval('#iss0', e => e.value); await btn(a, '送り終わった'); await btn(a, 'もう一度押す'); step('内定者の追加と発行');
  // プレビュー
  await a.click('[data-preview=S001]'); const fr = await a.waitForFrame(f => f.url().includes('preview=1'), { timeout: 6000 }); await fr.waitForSelector('#v-main', { visible: true, timeout: 6000 }); await fr.waitForFunction(() => document.body.innerText.includes('青木 はるかさん'), { timeout: 6000 }); await wait(500); await shot(a, 'admin-preview'); await btn(a, '閉じる', '#modal'); step('プレビュー');
  // 設定
  await a.click('[data-go=settings]'); await set(a, '[name="問い合わせ先の表示"]', '人事部'); await a.evaluate(() => [...document.querySelectorAll('form[data-settings]')][0].querySelector('[type=submit]').click()); await see(a, '保存しました');
  await btn(a, '年次を追加'); await wait(100); await a.select('#y-from', I.years[0]); await shot(a, 'admin-year'); await btn(a, '追加する', '#modal'); await see(a, 'を追加しました'); await wait(100); await see(a, '件を下書きで写しました'); step('年次の追加と写し');
  await btn(a, String(I.years[0]).slice(2) + '卒', '#years'); await a.click('[data-go=home]'); await see(a, '内定者 5人'); await btn(a, 'すべて', '#years');
  await btn(a, '最新に更新'); await see(a, '最新の内容にしました');
  // 内定者サイト
  const x = new URL(/URL：(\S+)/.exec(t)[1]); const m = await open(B + x.search, 390, 844);
  await m.type('#pw', /パスワード：(\S+)/.exec(t)[1]); await m.click('#login-btn'); await see(m, '山田　太郎さん'); await wait(500); await shot(m, 'portal-home'); 
  await btn(m, '案内を読む'.slice(0, 0) || '入社の案内'); await m.waitForSelector('.viewer canvas', { timeout: 15000 }); await wait(600); await shot(m, 'portal-pdf'); await btn(m, '← 閉じる', '.viewer'); step('内定者サイトでPDFを開く');
  await m.evaluate(() => document.querySelector('[data-go=contents]').click()); await m.waitForFunction(() => { const i = document.querySelector('.gitem img'); return i && i.naturalWidth > 0; }, { timeout: 6000 }); await shot(m, 'portal-contents');
  await m.evaluate(() => document.querySelector('[data-go=todo]').click()); await btn(m, '確認した'); await wait(400); await wide(m, '内定者サイト'); step('写真・確認した');
  }
  if (PART === 'mobile') {
  const a = await open(`${B}admin/?c=${I.code}&k=${I.admin.k}`, 1280, 860);
  await a.type('#pw', I.admin.password); await a.click('#gate-btn'); await see(a, '今日の状況'); await wait(200);
  await shot(a, 'admin-home');
  for (const v of ['calendar', 'event', 'task', 'news', 'student', 'progress', 'intro', 'settings']) { await a.click(`[data-go="${v}"]`); await wait(250); await shot(a, 'admin-' + v); await wide(a, v); }
  step('各画面の表示');
  // スマホ
  await a.setViewport({ width: 375, height: 760, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  for (const v of ['home', 'calendar', 'event', 'student', 'progress', 'intro', 'settings']) { await a.$eval(`[data-go="${v}"]`, e => e.click()); await wait(200); await wide(a, 'スマホ ' + v); await shot(a, 'sp-' + v); }
  await a.$eval('[data-go=event]', e => e.click()); await btn(a, '予定を追加'); await wait(200); await wide(a, 'スマホ 入力'); await shot(a, 'sp-edit'); step('スマホの表示');

  }
  await br.close(); server.close();
  assert.deepEqual(errs.filter(e => !/favicon|404/.test(e)), []); console.log('すべてOK');
  process.exit(0);
})().catch(async e => {
  // 止まったときの画面の状態を残す
  for (const p of globalThis.PAGES || []) for (const f of p.frames()) console.error('[画面]', f.url().slice(0, 60), (await Promise.race([f.evaluate(() => document.readyState + ' ' + document.body.innerText.slice(0, 160).replace(/\n+/g, ' / ')).catch(x => x.message), wait(1500).then(() => '応答なし')])));
  console.error('失敗', e); process.exit(1);
});
