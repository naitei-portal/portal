/* サーバー側の試験： node test/api.test.js */
const assert = require('assert'), crypto = require('crypto');
const { createGas } = require('./gas-mock'), { seed } = require('./seed'), { code } = require('./server');
const g = createGas(code()), I = seed(g), call = g.call;
let n = 0; const t = (name, f) => { f(); n++; console.log('OK', name); };
const [y1, y2] = I.years;
const adm = call({ action: 'adminLogin', c: I.code, ...I.admin }).token;
const A = (action, o) => call({ action, token: adm, ...o });
const stu = i => call({ action: 'login', c: I.code, ...I.students[i] }).token;
const view = i => call({ action: 'data', token: stu(i) });
const staff = call({ action: 'staffLogin', ...I.staff }).token;
const day = k => new Date(Date.now() + 9 * 36e5 + k * 864e5).toISOString().slice(0, 10);

t('ハッシュが本物と同じ', () => {
  assert.equal(g.api.sha256_('内定者'), crypto.createHash('sha256').update('内定者').digest('hex'));
  assert.equal(g.api.random_(32).length, 32);
});
t('年次ごと・共通・個別の出し分け', () => {
  const a = view(0), b = view(1), c = view(3), T = v => v.events.filter(e => !e.mine).map(e => e.title);
  assert.deepEqual(T(a), ['入社前研修', '先輩社員とのオンライン座談会']);
  assert(T(b).includes('配属についての面談') && !T(a).includes('配属についての面談'));
  assert.deepEqual(T(c), ['インターン説明会', '先輩社員とのオンライン座談会']);
  assert(!T(a).includes('入社式'), '下書きは出ない');
  assert.equal(a.company.portal, `${y1}年度入社 内定者ポータル`); assert.equal(c.company.portal, `${y2}年度入社 内定者ポータル`);
});
t('秘密の列を返さない', () => {
  const s = JSON.stringify(A('adminData')) + JSON.stringify(call({ action: 'issueList', token: staff })) + JSON.stringify(call({ action: 'issueCompany', token: staff, code: I.code }));
  ['パスワードハッシュ', 'ソルト', 'アクセスキー'].forEach(k => assert(!s.includes(k), k));
});
t('トークンの使い回し・書き換えができない', () => {
  assert.equal(call({ action: 'adminData', token: stu(0) }).error, 'auth');
  assert.equal(call({ action: 'issueList', token: adm }).error, 'auth');
  assert.equal(call({ action: 'data', token: adm }).error, 'auth');
  assert.equal(call({ action: 'data', token: stu(0).replace('S001', 'S002') }).error, 'auth');
  assert.equal(call({ action: 'constructor' }).error, 'unknown_action');
  assert.equal(A('adminSave', { kind: 'constructor', item: {} }).error, 'bad_request');
});
t('別の会社のトークン・鍵は通らない', () => {
  const l = call({ action: 'issueList', token: staff }).companies.find(c => c.code !== I.code);
  assert.equal(call({ action: 'adminLogin', c: l.code, ...I.admin }).error, 'invalid');
  assert.equal(call({ action: 'adminData', token: adm.replace(I.code, l.code) }).error, 'auth');
});
t('5回間違えるとロック、正しくても入れない', () => {
  const x = { action: 'login', c: I.code, k: I.students[2].k };
  for (let i = 4; i > 0; i--) assert.equal(call({ ...x, password: 'x' }).remaining, i);
  assert.equal(call({ ...x, password: 'x' }).error, 'locked'); assert.equal(call({ ...x, password: I.students[2].password }).error, 'locked');
});
t('再発行すると前のパスワードとログインが無効', () => {
  const old = stu(1); const r = A('adminIssue', { ids: ['S002'] });
  assert(r.ok); assert.equal(call({ action: 'data', token: old }).error, 'auth'); assert.equal(call({ action: 'login', c: I.code, ...I.students[1] }).error, 'invalid');
  I.students[1].password = /パスワード：(\S+)/.exec(r.items[0].text)[1]; assert(view(1).ok);
});
const ev = o => ({ '宛先': '共通', 'タイトル': 'あ', '日付': day(5), '公開': true, ...o });
t('入力の確認', () => {
  const bad = (item, re, kind = 'event') => { const r = A('adminSave', { kind, item }); assert.equal(r.error, 'message', JSON.stringify(r)); assert.match(r.message, re); };
  bad(ev({ 'タイトル': '' }), /タイトル/); bad(ev({ '日付': '2027-02-30' }), /日付/); bad(ev({ '日付': '' }), /日付/); bad(ev({ '宛先': '年次' }), /年次/);
  bad(ev({ '宛先': '個別', '対象者': ['S999'] }), /1人/); bad(ev({ '宛先': '' }), /宛先/); bad(ev({ '開始': '15:00', '終了': '14:00' }), /終了/);
  bad(ev({ 'リンク': [{ label: 'x', url: 'javascript:alert(1)' }] }), /https/); bad({ '宛先': '共通', '種類': '記事', 'タイトル': 'a', 'URL': 'javascript:1' }, /https/, 'content');
  assert.equal(A('adminSettings', { values: { 'テーマ色': 'red' } }).error, 'message'); assert.equal(A('adminSettings', { values: { '会社コード': 'x' } }).error, 'server_error');
  assert(A('adminSave', { kind: 'event', item: ev({ '日付': '', '公開': false }) }).ok, '下書きは日付なしでよい');
});
t('=や+で始まる文字もそのまま戻る', () => {
  const r = A('adminSave', { kind: 'event', item: ev({ 'タイトル': '=SUM(1)', '場所': '+81', '詳細': "'a\nb" }) }).item;
  assert.equal(r['タイトル'], '=SUM(1)'); const e = view(0).events.find(x => x.id === r['予定ID']); assert.equal(e.place, '+81'); assert.equal(e.detail, "'a\nb");
  assert(A('adminDelete', { kind: 'event', id: r['予定ID'] }).ok); assert(!view(0).events.find(x => x.id === r['予定ID']));
});
t('同時に直したとき、後から保存した人に知らせる', () => {
  const r = A('adminSave', { kind: 'news', item: { '宛先': '共通', 'タイトル': 'x', '掲載日': day(0) } }).item, base = r['更新日時'];
  assert(A('adminSave', { kind: 'news', base, item: { ...r, 'タイトル': 'y' } }).ok);
  const z = A('adminSave', { kind: 'news', base: '古い', item: { ...r, 'リンク': [] } }); assert.match(z.message, /先に変更/);
});
t('下書きで作り、あとで公開しても NEW が付く', () => {
  const s = g.mock.books, tk = stu(0); call({ action: 'data', token: tk });
  const sh = Object.values(s).map(b => b.getSheetByName('内定者')).find(x => x && x.d.length > 3), h = sh.d[0];
  sh.d[1][h.indexOf('NEW基準日時')] = '2020-01-01 00:00:00';
  assert(call({ action: 'data', token: tk }).tasks.every(x => x.isNew));
});
t('公開開始日の前は出ない', () => {
  const r = A('adminSave', { kind: 'event', item: ev({ 'タイトル': '先の話', '公開開始日': day(1) }) }).item; assert(!view(0).events.find(e => e.id === r['予定ID']));
});
t('登録前に期限が過ぎた共通のやることは出ない', () => {
  const r = A('adminSave', { kind: 'task', item: { '宛先': '共通', 'タイトル': '昔の', '期限': day(-3), '完了の条件': '対応したで完了', '公開': true } }).item; assert(!view(0).tasks.find(e => e.id === r['タスクID']));
});
t('年次の追加と前年の写し', () => {
  const y3 = String(+y2 + 1), r = A('adminYearAdd', { year: y3, from: y1 }); assert(r.ok, JSON.stringify(r)); assert(r.copied >= 4);
  const d = A('adminData'), src = d.event.find(e => e['タイトル'] === '入社前研修' && e['対象年次'] === y1), c = d.event.find(e => e['タイトル'] === '入社前研修' && e['対象年次'] === y3);
  assert.equal(c['日付'], g.api.shiftYear_(src['日付'], 2)); assert.equal(c['公開'], ''); assert.equal(A('adminYearAdd', { year: y3 }).error, 'message');
  assert.equal(g.api.shiftYear_('2028-02-29', 1), '2029-02-28');
});
t('年次を終了すると、その年次だけ開けない', () => {
  const a = stu(0), c = stu(3); assert(A('adminYearSave', { year: y1, state: '終了' }).ok);
  assert.equal(call({ action: 'data', token: a }).error, 'auth'); assert(call({ action: 'data', token: c }).ok);
  assert.match(A('adminIssue', { ids: ['S001'] }).message, /終了/); assert(A('adminYearSave', { year: y1, state: '受付中' }).ok); assert(call({ action: 'data', token: a }).ok);
});
t('辞退にするとすぐ開けない', () => {
  const tk = stu(4), s = A('adminData').student.find(x => x['内定者ID'] === 'S006');
  assert(A('adminSave', { kind: 'student', item: { ...s, '状態': '辞退' } }).ok); assert.equal(call({ action: 'data', token: tk }).error, 'auth');
});
t('削除すると名前がシートからも消える', () => {
  assert(A('adminDelete', { kind: 'student', id: 'S004' }).ok); assert(!JSON.stringify(Object.values(g.mock.books).map(b => b.s.map(s => s.d))).includes('遠藤 陸'));
});
t('ファイルは本人宛ての署名がないと取れない', () => {
  const f = A('adminUpload', { name: 'a/b.pdf', mime: 'application/pdf', data: 'JVBERi0=' }).file; assert.equal(f.name, 'a_b.pdf');
  assert.equal(A('adminUpload', { name: 'a.html', mime: 'text/html', data: 'aaaa' }).error, 'message');
  A('adminSave', { kind: 'task', item: { '宛先': '年次', '対象年次': [y1], 'タイトル': '資料', '完了の条件': '確認したで完了', '公開': true, 'リンク': [{ label: '資料', fid: f.id }] } });
  const l = view(0).tasks.find(x => x.title === '資料').links[0]; assert(call({ action: 'file', token: stu(0), fid: l.fid, sig: l.sig }).ok);
  assert.equal(call({ action: 'file', token: stu(3), fid: l.fid, sig: l.sig }).error, 'auth_file'); assert.equal(call({ action: 'file', token: stu(0), fid: 'F999', sig: l.sig }).error, 'auth_file');
});
t('担当者の追加・停止', () => {
  const r = A('adminMember', { op: 'add', name: '新人' }), u = new URL(r.issued.url), x = call({ action: 'adminLogin', c: I.code, k: u.searchParams.get('k'), password: r.issued.password });
  assert(x.ok); assert.match(A('adminMember', { op: 'stop', id: 'A001' }).message, /自分/); assert(A('adminMember', { op: 'stop', id: r.admins.at(-1)['担当者ID'] }).ok); assert.equal(call({ action: 'adminData', token: x.token }).error, 'auth');
});
t('発行：同じ会社名は確認、停止で全員入れない、サポートで開ける', () => {
  const c = { action: 'issueCreate', token: staff, name: '(株)あおぞら　商店', years: [y1], members: ['a'] };
  assert.equal(call(c).error, 'duplicate'); const r = call({ ...c, force: true }); assert(r.ok);
  const d = call({ action: 'issueOpen', token: staff, code: I.code }); const o = call({ action: 'adminData', token: d.token }); assert(o.ok && o.me.support);
  const s = stu(0); call({ action: 'issueStatus', token: staff, code: I.code, state: '停止' }); assert.equal(call({ action: 'data', token: s }).error, 'auth'); assert.equal(call({ action: 'adminData', token: adm }).error, 'auth');
  call({ action: 'issueStatus', token: staff, code: I.code, state: '利用中' }); assert(call({ action: 'data', token: s }).ok);
  const u = new URL(r.issued[0].url), k = call({ action: 'adminLogin', c: r.code, k: u.searchParams.get('k'), password: r.issued[0].password }).token, n = call({ action: 'adminData', token: k });
  assert.equal(n.event.length, 2); assert(n.event.every(e => !e['公開']), 'ひな形は下書き');
});
t('プレビューは前回ログインを変えない', () => {
  const f = () => A('adminData').student.find(s => s['内定者ID'] === 'S003')['前回ログイン']; const b = f(); assert(A('adminPreview', { id: 'S003' }).ok); assert.equal(f(), b);
});
t('置き場所：使えないフォルダでは変えず、使えるフォルダなら次の会社から入る', () => {
  const old = g.api.rootFolder_().getId();
  assert(!g.api.setRoot_('https://example.com/abc').ok); assert(!g.api.setRoot_('https://drive.google.com/drive/folders/nonexistent1234').ok);
  assert.equal(g.api.rootFolder_().getId(), old);
  const f = g.api.rootFolder_().createFolder('共有ドライブ'), id = f.getId().padEnd(12, '0'); g.mock.folders[id] = { ...f, getId: () => id };
  const r = g.api.setRoot_(`https://drive.google.com/drive/u/0/folders/${id}?usp=sharing`); assert(r.ok, r.message); assert.equal(g.api.rootFolder_().getId(), id);
  assert(call({ action: 'issueCreate', token: staff, name: '株式会社おきば', years: [y1], members: ['a'] }).ok); assert(A('adminData').ok, '発行済みの会社はそのまま');
});
console.log(`${n}件すべてOK`);
