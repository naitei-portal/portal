/**
 * 内定者サイトのデータ。
 */

/** この案内を、この内定者に見せるか（公開かどうかは別に見る） */
function matches_(item, s) {
  const has = (list, v) => String(list || '').split(',').indexOf(v) >= 0;
  if (item['宛先'] === '個別') return has(item['対象者'], s['内定者ID']);
  if (item['宛先'] === '年次' && !has(item['対象年次'], s['年次'])) return false;
  if (item['対象状態'] && item['対象状態'] !== s['状態']) return false;
  if (item['対象グループ'] && item['対象グループ'] !== s['グループ']) return false;
  return true;
}
function isOpen_(item) {
  return item['公開'] === '1' && (!item['公開開始日'] || item['公開開始日'] <= today_());
}
/** 内定者から見えるようになった日時（NEW の判定に使う） */
function openedAt_(item) {
  const start = item['公開開始日'] ? item['公開開始日'] + ' 00:00:00' : '';
  return start > item['公開日時'] ? start : item['公開日時'];
}
/** 登録する前に期限が過ぎていたものは、あとから入った人には出さない */
function taskFor_(task, s) {
  return matches_(task, s) && !(task['期限'] && task['期限'] < s['登録日時'].slice(0, 10));
}

function fileSig_(s, fid) { return sign_(['file', CO_.code, s['内定者ID'], fid].join('.')).slice(0, 24); }

function data_(req, s) {
  const newBase = touchLogin_(s);
  return studentView_(s, newBase);
}

function studentView_(s, newBase) {
  const set = settings_();
  const today = today_();
  const isNew = r => !!newBase && openedAt_(r) > newBase;
  const fref = v => v ? { fid: v, sig: fileSig_(s, v) } : null;
  const links = text => parseLinks_(text).map(l => l.fid ? Object.assign(l, { sig: fileSig_(s, l.fid) }) : l);
  const seen = name => alive_(name).filter(r => isOpen_(r) && matches_(r, s));

  const events = seen(SHEET.EVENTS).filter(r => r['日付'] >= today).map(r => ({
    id: r['予定ID'], date: r['日付'], start: r['開始'], end: r['終了'], title: r['タイトル'], place: r['場所'],
    detail: r['詳細'], links: links(r['リンク']), target: r['宛先'] === '個別' ? '個別のご案内' : '', isNew: isNew(r), mine: false,
  })).concat(table_(SHEET.LOG_MYEVENT).rows.filter(r => r['内定者ID'] === s['内定者ID'] && r['削除'] !== '1' && r['日付'] >= today).map(r => ({
    id: r['予定ID'], date: r['日付'], start: r['開始'], end: r['終了'], title: r['内容'], detail: r['メモ'], links: [], mine: true,
  }))).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));

  const checks = {};
  table_(SHEET.LOG_CHECK).rows.forEach(r => { if (r['内定者ID'] === s['内定者ID']) checks[r['タスクID']] = r; });
  const tasks = seen(SHEET.TASKS).filter(r => taskFor_(r, s)).map(r => {
    const c = checks[r['タスクID']];
    const state = c ? Math.max(0, STATE_LABEL.indexOf(c['状態'])) : 0;
    return { id: r['タスクID'], title: r['タイトル'], desc: r['説明'], due: r['期限'], links: links(r['リンク']),
      confirmOnly: r['完了の条件'] === '確認したで完了', state, doneAt: state === 2 ? c['日時'].slice(0, 10) : '', isNew: isNew(r) };
  });

  const newsRows = seen(SHEET.NEWS).sort((a, b) => b['掲載日'].localeCompare(a['掲載日']) || b['お知らせID'].localeCompare(a['お知らせID']));
  const pinned = newsRows.find(r => r['固定'] === '1');
  const news = newsRows.map(r => ({ id: r['お知らせID'], date: r['掲載日'], title: r['タイトル'], body: r['本文'],
    links: links(r['リンク']), pinned: r === pinned, isNew: isNew(r) }));

  const contents = seen(SHEET.CONTENTS).map(r => ({ id: r['コンテンツID'], type: r['種類'], title: r['タイトル'], note: r['補足'],
    thumb: youtubeThumb_(r['URL']), thumbFile: fref(r['サムネイル']), url: r['URL'], body: r['本文'], isNew: isNew(r) }));
  const gallery = alive_(SHEET.GALLERY).filter(r => r['公開'] === '1' && r['画像']).slice(0, 10)
    .map(r => ({ file: fref(r['画像']), caption: r['キャプション'] }));

  return { ok: true,
    company: { name: set['会社名'], portal: (table_(SHEET.YEARS).rows.find(y => y['年次'] === s['年次']) || {})['ポータル名'] || '',
      template: set['テンプレート'], color: set['テーマ色'], heroFile: fref(set['トップ写真']), contact: set['問い合わせ先の表示'],
      newsCount: Number(set['お知らせの表示件数']) || 3, dueSoonDays: Number(set['期限が近い表示（日）']) || 7,
      allowMyEvents: set['自分の予定の追加'] === '1',
      myEventOptions: set['自分の予定の選択肢'].split(/[,、]/).map(x => x.trim()).filter(Boolean) },
    texts: texts_(set), me: { id: s['内定者ID'], name: s['表示名'] || s['氏名'] }, today,
    events, tasks, news, contents, gallery,
    links: LINK_TYPES.filter(k => set['リンク_' + k]).map(k => ({ type: k, url: set['リンク_' + k] })) };
}

/** 前回ログインを更新し、NEW の基準を返す。続けて開いても NEW が消えないよう、間が空いたときだけ進める */
function touchLogin_(s) {
  const t = table_(SHEET.STUDENTS);
  const now = now_();
  const last = s['前回ログイン'];
  const patch = { '前回ログイン': now };
  if (!last) patch['NEW基準日時'] = now;
  else if (ms_(now) - ms_(last) >= NEW_REFRESH_MINUTES * 60000) patch['NEW基準日時'] = last;
  updateRow_(t, s, patch);
  return s['NEW基準日時'];
}

function check_(req, s) {
  const state = Number(req.state);
  return withLock_(() => {
    const t = alive_(SHEET.TASKS).find(r => r['タスクID'] === req.taskId);
    if (!t || !isOpen_(t) || !matches_(t, s) || [0, 1, 2].indexOf(state) < 0) return fail_('bad_request');
    insertRows_(table_(SHEET.LOG_CHECK), [{ '日時': now_(), '内定者ID': s['内定者ID'], 'タスクID': t['タスクID'], '状態': STATE_LABEL[state] }]);
    return { ok: true, state, doneAt: state === 2 ? today_() : '' };
  });
}

function addEvent_(req, s) {
  if (settings_()['自分の予定の追加'] !== '1') return fail_('disabled');
  const time = v => /^\d{2}:\d{2}$/.test(String(v || '')) ? String(v) : '';
  const title = String(req.title || '').trim().slice(0, 40);
  if (!isDate_(req.date) || !title) return fail_('bad_request');
  return withLock_(() => {
    const t = table_(SHEET.LOG_MYEVENT);
    const id = makeId_('M', nextNo_(t, 'M'));
    insertRows_(t, [{ '予定ID': id, '内定者ID': s['内定者ID'], '日付': req.date, '開始': time(req.start), '終了': time(req.end),
      '内容': title, 'メモ': String(req.memo || '').slice(0, 100), '登録日時': now_() }]);
    return { ok: true, id };
  });
}

function deleteEvent_(req, s) {
  return withLock_(() => {
    const t = table_(SHEET.LOG_MYEVENT);
    const r = t.rows.find(x => x['予定ID'] === req.id && x['内定者ID'] === s['内定者ID']);
    if (!r) return fail_('not_found');
    updateRow_(t, r, { '削除': '1' });
    return { ok: true };
  });
}

function studentFile_(req, s) {
  if (String(req.sig || '') !== fileSig_(s, String(req.fid || ''))) return fail_('auth_file');
  return fileBody_(req.fid);
}

/* ---------- リンク・ファイル ---------- */

/** 「表示名|URL」を1行1つ。アップロードしたファイルは「表示名|file:F001」 */
function parseLinks_(text) {
  return String(text || '').split('\n').map(line => {
    const i = line.lastIndexOf('|');
    if (i < 0) return null;
    const label = line.slice(0, i), url = line.slice(i + 1);
    const m = /^file:(F\d+)$/.exec(url);
    if (m) return { label, fid: m[1], file: true };
    return /^https?:\/\//i.test(url) ? { label, url, file: false } : null;
  }).filter(Boolean);
}

function fileBody_(fid) {
  const f = table_(SHEET.FILES).rows.find(r => r['ファイルID'] === String(fid));
  if (!f) return fail_('not_found');
  const blob = DriveApp.getFileById(f['ドライブID']).getBlob();
  return { ok: true, name: f['名前'], mime: f['種類'], data: Utilities.base64Encode(blob.getBytes()) };
}

function youtubeThumb_(url) {
  const m = String(url || '').match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/);
  return m ? `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg` : '';
}
