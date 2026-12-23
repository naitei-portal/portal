/* 試験・デモ用の架空データ。実在の会社・人物ではない。今日を基準に日付を作る。 */
(function (root) {
  function seed(gas) {
    const { api, call } = gas;
    api.setupMaster();
    const staffPw = api.withLock_(() => api.addStaff_('demo', '運営 太郎'));
    const ok = r => { if (!r.ok) throw new Error(JSON.stringify(r)); return r; };
    const st = ok(call({ action: 'staffLogin', id: 'demo', password: staffPw })).token;
    const jst = new Date(Date.now() + 9 * 36e5);
    const day = n => new Date(jst.getTime() + n * 864e5).toISOString().slice(0, 10);
    const Y = jst.getUTCFullYear() + (jst.getUTCMonth() >= 3 ? 1 : 0), y1 = String(Y), y2 = String(Y + 1);
    const c = ok(call({ action: 'issueCreate', token: st, name: '株式会社あおぞら商店', years: [y1, y2], members: ['採用 花子', '人事 一郎'], color: '#2f6f6a', samples: false }));
    ok(call({ action: 'issueCreate', token: st, name: '株式会社みなと製作所', years: [y1], members: ['総務 二郎'] }));
    const u = new URL(c.issued[0].url), k = u.searchParams.get('k');
    const tk = ok(call({ action: 'adminLogin', c: c.code, k, password: c.issued[0].password })).token;
    const A = (action, o) => ok(call(Object.assign({ action, token: tk }, o)));
    const save = (kind, item) => A('adminSave', { kind, item }).item;
    A('adminStudentsAdd', { year: y1, state: '承諾済', rows: ['青木 はるか', '石田 蓮', '上野 さくら', '遠藤 陸'].map(name => ({ name })) });
    A('adminStudentsAdd', { year: y2, state: '未承諾', rows: [{ name: '小川 結衣', group: 'インターン' }, { name: '加藤 大和', group: 'インターン' }, { name: '木村 凛' }] });
    const pub = { '公開': true };
    save('event', { '宛先': '年次', '対象年次': [y1], 'タイトル': '入社前研修', '日付': day(6), '開始': '10:00', '終了': '16:00', '場所': '本社 5F 会議室', '詳細': '持ち物：筆記用具\n昼食はこちらで用意します。', ...pub });
    save('event', { '宛先': '共通', 'タイトル': '先輩社員とのオンライン座談会', '日付': day(12), '開始': '19:00', '終了': '20:00', '場所': 'オンライン', 'リンク': [{ label: '参加URL', url: 'https://example.com/meet' }], ...pub });
    save('event', { '宛先': '年次', '対象年次': [y2], 'タイトル': 'インターン説明会', '日付': day(3), '開始': '15:00', '終了': '16:30', '場所': '本社', ...pub });
    save('event', { '宛先': '個別', '対象者': ['S002'], 'タイトル': '配属についての面談', '日付': day(8), '開始': '13:00', '終了': '13:30', '場所': 'オンライン', ...pub });
    save('event', { '宛先': '年次', '対象年次': [y1], 'タイトル': '入社式', '日付': day(24), '開始': '09:30', '場所': '本社 大会議室' });
    save('task', { '宛先': '年次', '対象年次': [y1], 'タイトル': '入社承諾書の提出', '説明': '署名のうえ、郵送してください。', '期限': day(2), '完了の条件': '対応したで完了', ...pub });
    save('task', { '宛先': '共通', 'タイトル': '内定者アンケートへの回答', '説明': '約5分で終わります。', '期限': day(9), 'リンク': [{ label: 'アンケートに回答する', url: 'https://example.com/form' }], '完了の条件': '対応したで完了', ...pub });
    save('task', { '宛先': '年次', '対象年次': [y2], 'タイトル': 'インターンの希望日を連絡', '期限': day(5), '完了の条件': '対応したで完了', ...pub });
    save('news', { '宛先': '共通', 'タイトル': '内定者のみなさんへ（はじめに読んでください）', '掲載日': day(-10), '固定': true, '本文': '内定おめでとうございます。\nこのページに、入社までの予定や準備していただくことを掲載します。\n\n困ったことがあれば、遠慮なく採用担当に連絡してください。', ...pub });
    save('news', { '宛先': '年次', '対象年次': [y1], 'タイトル': '入社前研修の会場が決まりました', '掲載日': day(-1), '本文': '本社5Fの会議室で行います。受付で名前をお伝えください。', ...pub });
    save('news', { '宛先': '年次', '対象年次': [y2], 'タイトル': 'インターンの服装について', '掲載日': day(-3), '本文': 'オフィスカジュアルでお越しください。', ...pub });
    save('content', { '宛先': '共通', '種類': '記事', 'タイトル': '入社2年目の1日', '補足': '3分で読めます', '本文': '9:00 出社。メールの確認から始めます。\n\n13:00 お客様との打ち合わせに同席します。', ...pub });
    A('adminSettings', { values: { 'リンク_会社HP': 'https://example.com', 'リンク_Instagram': 'https://example.com/ig' } });
    const iss = A('adminIssue', { ids: ['S001', 'S002', 'S003', 'S005', 'S006'] }).items;
    const pw = t => /パスワード：(\S+)/.exec(t)[1], sk = t => new URL(/URL：(\S+)/.exec(t)[1]).searchParams.get('k');
    const S = iss.map(i => ({ k: sk(i.text), password: pw(i.text) }));
    const act = (i, f) => { const t = ok(call({ action: 'login', c: c.code, ...S[i] })).token; call({ action: 'data', token: t }); f((a, o) => ok(call({ action: a, token: t, ...o }))); };
    act(0, f => { f('check', { taskId: 'T001', state: 2 }); f('check', { taskId: 'T002', state: 1 }); });
    act(1, f => f('check', { taskId: 'T001', state: 1 }));
    act(3, f => { f('check', { taskId: 'T003', state: 2 }); f('addEvent', { date: day(4), start: '10:00', end: '15:00', title: 'インターン出勤', memo: '午後は早めに帰ります' }); });
    return { code: c.code, years: [y1, y2], staff: { id: 'demo', password: staffPw }, admin: { k, password: c.issued[0].password }, students: S };
  }
  root.seedDemo = seed;
  if (typeof module !== 'undefined') module.exports = { seed };
})(typeof globalThis !== 'undefined' ? globalThis : this);
