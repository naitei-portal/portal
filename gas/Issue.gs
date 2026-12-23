/**
 * 発行ページ（社内用）の処理。
 */

function issueList_(req, staff) {
  return { ok: true, me: staff['氏名'], manual: SITE_URL + 'manual/customer.html',
    companies: readTable_(master_(), M.COMPANIES).rows.map(r => ({ code: r['会社コード'], name: r['会社名'], state: r['状態'], staff: r['社内担当'], at: r['発行日時'] })).reverse() };
}

/** 会社を1つ作る。スプレッドシート・フォルダ・担当者のログインまで、まとめて用意する */
function issueCreate_(req, staff) {
  const name = String(req.name || '').trim().slice(0, 100);
  if (!name) stop_('会社名を入れてください。');
  const years = (Array.isArray(req.years) ? req.years : []).map(cleanYear_).filter((y, i, a) => a.indexOf(y) === i).sort();
  if (!years.length) stop_('年次を1つ以上選んでください。');
  const members = (Array.isArray(req.members) ? req.members : []).map(x => String(x || '').trim().slice(0, 60)).filter(Boolean).slice(0, 10);
  if (!members.length) stop_('お客様の担当者を1人以上入れてください。');
  if (req.color && !/^#[0-9a-f]{6}$/i.test(req.color)) stop_('テーマ色を選び直してください。');

  return withLock_(() => {
    const t = readTable_(master_(), M.COMPANIES);
    if (!req.force && t.rows.some(r => normName_(r['会社名']) === normName_(name))) return fail_('duplicate');
    let code;
    do { code = random_(8, KEY_CHARS); } while (t.rows.some(r => r['会社コード'] === code));

    const folder = rootFolder_().createFolder(name + '様');
    const ss = SpreadsheetApp.create(`${name}様_内定者ポータル`);
    DriveApp.getFileById(ss.getId()).moveTo(folder);
    buildSheets_(ss, Object.keys(SHEET).map(k => SHEET[k]));
    const row = { '会社コード': code, '会社名': name, '状態': '利用中', 'スプレッドシートID': ss.getId(), 'フォルダID': folder.getId(), '社内担当': staff['氏名'], '発行日時': now_() };
    CO_ = { code, name, ss, row };

    saveSettings_({ '会社名': name, 'テーマ色': req.color || DEFAULT_SETTINGS['テーマ色'] });
    insertRows_(table_(SHEET.YEARS), years.map(y => yearRow_(y)));
    if (req.samples !== false) seedDrafts_(years);
    const issued = members.map(m => member_({ op: 'add', name: m }, staff['氏名']).issued);
    // 最後に台帳へ登録する（途中で失敗した会社は一覧に出ない）
    insertRows_(t, [row]);
    logMaster_(staff['氏名'], `発行：${code}`);
    return { ok: true, code, name, issued };
  });
}

function normName_(s) {
  return String(s).normalize('NFKC').replace(/株式会社|有限会社|合同会社|\(株\)|\(有\)/g, '').replace(/[\s\-‐‑–—―ー・.,、。]/g, '').toLowerCase();
}

function issueCompany_(req) {
  if (!openCompany_(req.code, true)) return fail_('not_found');
  return { ok: true, admins: table_(SHEET.ADMINS).rows.map(r => ({ id: r['担当者ID'], name: r['氏名'], on: r['利用'] === '1', last: r['前回ログイン'] })),
    years: table_(SHEET.YEARS).rows.map(r => ({ year: r['年次'], state: r['状態'] })) };
}
function issueMember_(req, staff) {
  return withLock_(() => {
    if (!openCompany_(req.code, true)) return fail_('not_found');
    const r = member_(req, staff['氏名']);
    if (r.ok) logMaster_(staff['氏名'], `担当者（${req.op}）：${req.code}`);
    return r;
  });
}
function issueStatus_(req, staff) {
  return withLock_(() => {
    const t = readTable_(master_(), M.COMPANIES);
    const row = t.rows.find(r => r['会社コード'] === req.code);
    if (!row || ['利用中', '停止'].indexOf(req.state) < 0) return fail_('bad_request');
    updateRow_(t, row, { '状態': req.state });
    logMaster_(staff['氏名'], `${req.state}に変更：${req.code}`);
    return { ok: true };
  });
}
/** サポート用に、お客様の管理サイトを2時間だけ開けるようにする */
function issueOpen_(req, staff) {
  if (!openCompany_(req.code)) return fail_('message', { message: '停止中の会社は開けません。' });
  logMaster_(staff['氏名'], `管理サイトを開いた：${req.code}`);
  const expires = Date.now() + 2 * 36e5;
  return { ok: true, code: req.code, token: makeToken_('a', req.code, 'OP-' + staff['ログインID'], staff['ログイン世代'], expires), expires };
}

/** よく使う案内のひな形。すべて下書きなので、お客様が日付を入れて公開するまで内定者には見えない */
function seedDrafts_(years) {
  const now = now_();
  const base = { '宛先': '年次', '対象年次': years.join(','), '登録日時': now, '更新日時': now, '更新者': 'ひな形' };
  const put = (sheet, prefix, rows) => {
    const t = table_(sheet);
    insertRows_(t, rows.map((r, i) => Object.assign({ [t.headers[0]]: makeId_(prefix, i + 1) }, base, r)));
  };
  put(SHEET.EVENTS, 'E', [
    { 'タイトル': '内定者顔合わせ', '開始': '14:00', '終了': '16:00', '場所': '本社 会議室', '詳細': '持ち物：筆記用具\n服装は自由です。' },
    { 'タイトル': '内定式', '開始': '13:00', '場所': '本社', '詳細': '詳しい内容は、近くなりましたらお知らせします。', '対象状態': '承諾済' },
  ]);
  put(SHEET.TASKS, 'T', [
    { 'タイトル': '入社承諾書の提出', '説明': '署名のうえ、郵送してください。', '完了の条件': '対応したで完了' },
    { 'タイトル': '内定者アンケートへの回答', '説明': '約5分で終わります。', '完了の条件': '対応したで完了' },
  ]);
  put(SHEET.NEWS, 'N', [
    { 'タイトル': '内定者のみなさんへ（はじめに読んでください）', '掲載日': today_(), '固定': '1',
      '本文': '内定おめでとうございます。\nこのページに、入社までの予定や準備していただくことを掲載します。\n\n困ったことがあれば、遠慮なく採用担当に連絡してください。' },
  ]);
}
