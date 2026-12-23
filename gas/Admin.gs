/**
 * お客様の管理サイトの処理。
 */

const HIDDEN_COLS = ['アクセスキー', 'パスワードハッシュ', 'ソルト', 'ログイン世代', '失敗回数', 'ロック解除', '削除', 'NEW基準日時'];

function publicRow_(r) {
  const o = {};
  Object.keys(r).forEach(k => { if (k !== '_row' && HIDDEN_COLS.indexOf(k) < 0) o[k] = r[k]; });
  return o;
}
function publicStudent_(r) {
  return Object.assign(publicRow_(r), { url: r['アクセスキー'] ? studentUrl_(r['アクセスキー']) : '', locked: Number(r['ロック解除']) > Date.now() });
}
function studentUrl_(key) { return `${SITE_URL}?c=${CO_.code}&k=${key}`; }
function adminUrl_(key) { return `${SITE_URL}admin/?c=${CO_.code}&k=${key}`; }

/** 管理サイトに出すもの一式 */
function adminData_(req, who) {
  const set = settings_();
  const list = name => alive_(name).map(publicRow_);
  const checks = {};
  table_(SHEET.LOG_CHECK).rows.forEach(r => { checks[r['内定者ID'] + '|' + r['タスクID']] = { s: r['状態'], at: r['日時'] }; });
  return { ok: true, today: today_(), now: now_(), me: who, settings: set, texts: DEFAULT_TEXTS, linkTypes: LINK_TYPES,
    years: table_(SHEET.YEARS).rows.map(publicRow_),
    admins: table_(SHEET.ADMINS).rows.map(publicRow_),
    student: alive_(SHEET.STUDENTS).map(publicStudent_),
    event: list(SHEET.EVENTS), task: list(SHEET.TASKS), news: list(SHEET.NEWS), content: list(SHEET.CONTENTS), photo: list(SHEET.GALLERY),
    files: table_(SHEET.FILES).rows.map(r => ({ id: r['ファイルID'], name: r['名前'], mime: r['種類'] })),
    myEvents: table_(SHEET.LOG_MYEVENT).rows.filter(r => r['削除'] !== '1').map(publicRow_), checks };
}

/* ---------- 保存 ---------- */

/** 入力を確かめて、保存する形に整える */
function clean_(kind, item) {
  const def = KINDS[kind];
  const out = {};
  Object.keys(def.fields).forEach(name => {
    if (item[name] === undefined) return;
    out[name] = cleanValue_(name, def.fields[name], item[name]);
  });
  if (def.target) Object.assign(out, cleanTarget_(item));
  return out;
}

function cleanValue_(name, type, raw) {
  const v = String(raw == null ? '' : raw).replace(/\r\n?/g, '\n').trim();
  if (typeof type === 'number') {
    if (v.length > type) stop_(`「${name}」は${type}文字までです。`);
    return v;
  }
  if (Array.isArray(type)) {
    if (type.indexOf(v) < 0) stop_(`「${name}」を選んでください。`);
    return v;
  }
  switch (type) {
    case 'flag': return raw === true || v === '1' ? '1' : '';
    case 'date': if (v && !isDate_(v)) stop_(`「${name}」の日付を確かめてください。`); return v;
    case 'time': if (v && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) stop_(`「${name}」の時刻を確かめてください。`); return v;
    case 'year': if (!table_(SHEET.YEARS).rows.some(y => y['年次'] === v)) stop_('年次を選んでください。'); return v;
    case 'url': return cleanUrl_(name, v);
    case 'file': if (v && !fileExists_(v)) stop_(`「${name}」のファイルが見つかりません。もう一度選んでください。`); return v;
    case 'links': return cleanLinks_(raw);
  }
  throw new Error('type ' + type);
}
function fileExists_(fid) { return table_(SHEET.FILES).rows.some(f => f['ファイルID'] === fid); }
function cleanUrl_(name, v) {
  if (v && !/^https?:\/\/[^\s]+$/i.test(v)) stop_(`「${name}」は https:// から始まる URL を入れてください。`);
  return v;
}
/** [{label, url} か {label, fid}] → 「表示名|URL」の行 */
function cleanLinks_(list) {
  if (!Array.isArray(list)) list = parseLinks_(list); // 保存済みの形のまま送られてきた場合
  return list.slice(0, 20).map(l => {
    const label = String(l.label || '').replace(/[|\n\r]/g, ' ').trim().slice(0, 100);
    if (l.fid) {
      if (!fileExists_(l.fid)) stop_('添付したファイルが見つかりません。もう一度選んでください。');
      return `${label || '添付ファイル'}|file:${l.fid}`;
    }
    const url = cleanUrl_('リンク', String(l.url || '').trim());
    if (!url) return '';
    return `${label || 'リンクを開く'}|${url.replace(/\|/g, '%7C')}`;
  }).filter(Boolean).join('\n');
}

function cleanTarget_(item) {
  const list = v => (Array.isArray(v) ? v : String(v || '').split(',')).map(String).filter(Boolean);
  const to = item['宛先'];
  if (['共通', '年次', '個別'].indexOf(to) < 0) stop_('宛先を選んでください。');
  const out = { '宛先': to, '対象年次': '', '対象状態': '', '対象グループ': '', '対象者': '',
    '公開': item['公開'] === true || item['公開'] === '1' ? '1' : '',
    '公開開始日': cleanValue_('公開開始日', 'date', item['公開開始日']) };
  if (to === '年次') {
    const years = table_(SHEET.YEARS).rows.map(y => y['年次']);
    const picked = list(item['対象年次']).filter(y => years.indexOf(y) >= 0);
    if (!picked.length) stop_('送る年次を1つ以上選んでください。');
    out['対象年次'] = picked.join(',');
  }
  if (to === '個別') {
    const ids = alive_(SHEET.STUDENTS).map(s => s['内定者ID']);
    const picked = list(item['対象者']).filter(id => ids.indexOf(id) >= 0);
    if (!picked.length) stop_('送る人を1人以上選んでください。');
    out['対象者'] = picked.join(',');
  } else {
    if (item['対象状態']) out['対象状態'] = cleanValue_('対象状態', ['未承諾', '承諾済'], item['対象状態']);
    out['対象グループ'] = cleanValue_('対象グループ', 40, item['対象グループ']);
  }
  return out;
}

/** 新規（IDなし）か変更（IDあり）。base はその人が開いたときの更新日時 */
function adminSave_(req, who) {
  const def = Object.prototype.hasOwnProperty.call(KINDS, req.kind) ? KINDS[req.kind] : null;
  if (!def || !req.item) return fail_('bad_request');
  return withLock_(() => {
    const t = table_(SHEET[def.sheet]);
    const idCol = t.headers[0];
    const id = req.item[idCol];
    const row = id ? t.rows.find(r => r[idCol] === id && r['削除'] !== '1') : null;
    if (id && !row) stop_('この項目は、ほかの担当者が削除しました。「最新に更新」を押してください。');
    if (row && req.base !== undefined && req.base !== row['更新日時']) {
      stop_(`${row['更新者']}さんが先に変更しました。入力した内容を控えてから「最新に更新」を押し、もう一度直してください。`);
    }
    const v = clean_(req.kind, req.item);
    const merged = Object.assign({}, row || {}, v);
    if (req.kind === 'student') {
      if (!merged['氏名']) stop_('氏名を入れてください。');
      if (merged['状態'] === '辞退') v['利用'] = '';
    } else if (req.kind !== 'photo' && !merged['タイトル']) stop_('タイトルを入れてください。');
    // 下書きのうちは日付が空でもよい
    if (merged['公開'] === '1' || req.kind === 'photo') def.need.forEach(n => { if (!merged[n]) stop_(`公開するには「${n}」を入れてください。`); });
    if (merged['開始'] && merged['終了'] && merged['終了'] < merged['開始']) stop_('終了の時刻が、開始より前になっています。');

    const now = now_();
    v['更新日時'] = now + '.' + String(Date.now() % 1000).padStart(3, '0');
    v['更新者'] = who.name;
    if (def.target && v['公開'] === '1' && !(row && row['公開'] === '1')) v['公開日時'] = now;
    let saved = row;
    if (row) updateRow_(t, row, v);
    else {
      v[idCol] = makeId_(def.prefix, nextNo_(t, def.prefix));
      v['登録日時'] = now;
      insertRows_(t, [v]);
      saved = t.rows[t.rows.length - 1];
    }
    log_(who.name, `${SHEET[def.sheet]} ${saved[idCol]} を${row ? '変更' : '追加'}`);
    return { ok: true, item: req.kind === 'student' ? publicStudent_(saved) : publicRow_(saved) };
  });
}

function adminDelete_(req, who) {
  const def = Object.prototype.hasOwnProperty.call(KINDS, req.kind) ? KINDS[req.kind] : null;
  if (!def) return fail_('bad_request');
  return withLock_(() => {
    const t = table_(SHEET[def.sheet]);
    const row = t.rows.find(r => r[t.headers[0]] === req.id && r['削除'] !== '1');
    if (!row) return { ok: true };
    const patch = { '削除': '1', '更新日時': now_(), '更新者': who.name };
    if (req.kind === 'student') {
      // 名前などの個人情報はシートからも消す
      Object.assign(patch, { '氏名': '', '表示名': '', 'グループ': '', 'メモ': '', '利用': '', 'アクセスキー': '', 'パスワードハッシュ': '', 'ソルト': '' });
      const my = table_(SHEET.LOG_MYEVENT);
      my.rows.filter(r => r['内定者ID'] === req.id).forEach(r => updateRow_(my, r, { '内容': '', 'メモ': '', '削除': '1' }));
    }
    updateRow_(t, row, patch);
    log_(who.name, `${SHEET[def.sheet]} ${req.id} を削除`);
    return { ok: true };
  });
}

/* ---------- 内定者の登録・URLの発行 ---------- */

function adminStudentsAdd_(req, who) {
  return withLock_(() => {
    const base = clean_('student', { '年次': req.year, '状態': req.state });
    const rows = (Array.isArray(req.rows) ? req.rows : []).slice(0, 200)
      .map(r => clean_('student', { '氏名': r.name, '表示名': r.name, 'グループ': r.group || '' })).filter(r => r['氏名']);
    if (!rows.length) stop_('氏名を1人以上入れてください。');
    const t = table_(SHEET.STUDENTS);
    let n = nextNo_(t, 'S');
    const now = now_();
    insertRows_(t, rows.map(r => Object.assign(r, base, { '内定者ID': makeId_('S', n++), '利用': '1', '登録日時': now, '更新日時': now, '更新者': who.name })));
    log_(who.name, `内定者を${rows.length}人追加`);
    return { ok: true, items: t.rows.slice(-rows.length).map(publicStudent_) };
  });
}

function adminIssue_(req, who) {
  return withLock_(() => {
    const ids = (Array.isArray(req.ids) ? req.ids : []).slice(0, 100);
    const t = table_(SHEET.STUDENTS);
    const rows = t.rows.filter(r => ids.indexOf(r['内定者ID']) >= 0 && r['削除'] !== '1');
    if (!rows.length) stop_('発行する人を選んでください。');
    const ng = rows.filter(r => r['状態'] === '辞退' || !activeYear_(r['年次']));
    if (ng.length) stop_(`${ng.map(r => r['氏名']).join('、')}さんは、辞退または終了した年次のため発行できません。`);
    const tpl = texts_(settings_())['発行メッセージ'];
    const out = rows.map(r => {
      const key = r['アクセスキー'] || random_(32, KEY_CHARS);
      const password = setPassword_(t, r, 8);
      updateRow_(t, r, { 'アクセスキー': key, '発行日時': now_(), '利用': '1' });
      const map = { '名前': r['表示名'] || r['氏名'], 'URL': studentUrl_(key), 'パスワード': password };
      let text = tpl.replace(/\{(名前|URL|パスワード)\}/g, (m, k) => map[k]);
      // 文面から差し込みが消されていても、URL とパスワードは必ず届くようにする
      if (tpl.indexOf('{URL}') < 0) text += `\n\nURL：${map.URL}`;
      if (tpl.indexOf('{パスワード}') < 0) text += `\nパスワード：${password}`;
      return { id: r['内定者ID'], name: r['氏名'], text, item: publicStudent_(r) };
    });
    log_(who.name, `URL・パスワードを発行：${rows.map(r => r['内定者ID']).join('、')}`);
    return { ok: true, items: out };
  });
}

/** その内定者から見える画面のデータ。前回ログインは変えない */
function adminPreview_(req) {
  const s = alive_(SHEET.STUDENTS).find(r => r['内定者ID'] === req.id);
  return s ? studentView_(s, '') : fail_('not_found');
}

/* ---------- 設定 ---------- */

function adminSettings_(req, who) {
  const allow = {
    '会社名': 100, 'テンプレート': ['スタンダード', 'やわらか', 'きちんと'], 'トップ写真': 'file', '問い合わせ先の表示': 60,
    '自分の予定の追加': 'flag', '自分の予定の選択肢': 300,
  };
  return withLock_(() => {
    const out = {};
    const values = req.values || {};
    Object.keys(values).forEach(k => {
      const v = String(values[k] == null ? '' : values[k]).trim();
      if (allow[k]) out[k] = cleanValue_(k, allow[k], values[k]);
      else if (k === 'テーマ色') { if (!/^#[0-9a-f]{6}$/i.test(v)) stop_('テーマ色を選び直してください。'); out[k] = v; }
      else if (['ログイン保持日数', 'お知らせの表示件数', '期限が近い表示（日）'].indexOf(k) >= 0) {
        if (!/^\d{1,3}$/.test(v) || Number(v) < 1) stop_(`「${k}」は1以上の数字を入れてください。`);
        out[k] = String(Number(v));
      } else if (k.indexOf('リンク_') === 0 && LINK_TYPES.indexOf(k.slice(4)) >= 0) out[k] = cleanUrl_(k.slice(4), v);
      else if (k.indexOf('言葉_') === 0 && DEFAULT_TEXTS[k.slice(3)] !== undefined) out[k] = cleanValue_(k.slice(3), 1000, values[k]);
      else throw new Error('setting ' + k);
    });
    if (out['会社名'] === '') stop_('会社名を入れてください。');
    saveSettings_(out);
    log_(who.name, `設定を変更：${Object.keys(out).join('、')}`);
    return { ok: true, settings: settings_() };
  });
}

/* ---------- 年次 ---------- */

function cleanYear_(y) {
  const v = String(y || '').trim();
  if (!/^20\d{2}$/.test(v)) stop_('卒業する年を4桁で選んでください（例：2028）。');
  return v;
}
function yearRow_(year, portal) {
  return { '年次': year, 'ポータル名': portal || `${year}年度入社 内定者ポータル`, '状態': '受付中', '登録日時': now_() };
}

/** 年次を追加する。from を指定すると、その年次あての案内を下書きとして写す（日付は年の差だけずらす） */
function adminYearAdd_(req, who) {
  return withLock_(() => {
    const year = cleanYear_(req.year);
    const t = table_(SHEET.YEARS);
    if (t.rows.some(y => y['年次'] === year)) stop_(`${year.slice(2)}卒は、すでにあります。`);
    insertRows_(t, [yearRow_(year, cleanValue_('ポータル名', 60, req.portal))]);
    let copied = 0;
    if (req.from) {
      const gap = Number(year) - Number(cleanYear_(req.from));
      const now = now_();
      ['event', 'task', 'news'].forEach(kind => {
        const def = KINDS[kind];
        const s = table_(SHEET[def.sheet]);
        let n = nextNo_(s, def.prefix);
        const rows = s.rows.filter(r => r['削除'] !== '1' && r['宛先'] === '年次' && r['対象年次'].split(',').indexOf(req.from) >= 0).map(r => {
          const o = Object.assign({}, r, { [s.headers[0]]: makeId_(def.prefix, n++), '対象年次': year, '公開': '', '公開日時': '',
            '公開開始日': shiftYear_(r['公開開始日'], gap), '登録日時': now, '更新日時': now, '更新者': who.name });
          ['日付', '期限', '掲載日'].forEach(k => { if (o[k]) o[k] = shiftYear_(o[k], gap); });
          return o;
        });
        insertRows_(s, rows);
        copied += rows.length;
      });
    }
    log_(who.name, `${year}年次を追加（${copied}件を写した）`);
    return { ok: true, copied };
  });
}

function adminYearSave_(req, who) {
  return withLock_(() => {
    const t = table_(SHEET.YEARS);
    const row = t.rows.find(y => y['年次'] === String(req.year));
    if (!row) return fail_('not_found');
    const patch = {};
    if (req.portal !== undefined) { patch['ポータル名'] = cleanValue_('ポータル名', 60, req.portal); if (!patch['ポータル名']) stop_('ポータル名を入れてください。'); }
    if (req.state !== undefined) patch['状態'] = cleanValue_('状態', ['受付中', '終了'], req.state);
    updateRow_(t, row, patch);
    log_(who.name, `${row['年次']}年次を変更：${Object.keys(patch).map(k => patch[k]).join('、')}`);
    return { ok: true };
  });
}

/* ---------- 担当者 ---------- */

/** op: add（追加して発行）／ issue（パスワードを作り直す）／ stop ／ start */
function member_(req, whoName, selfId) {
  const t = table_(SHEET.ADMINS);
  if (req.op === 'add') {
    const name = cleanValue_('氏名', 60, req.name);
    if (!name) stop_('担当者の氏名を入れてください。');
    insertRows_(t, [{ '担当者ID': makeId_('A', nextNo_(t, 'A')), '氏名': name, '利用': '1', '登録日時': now_(), 'アクセスキー': random_(32, KEY_CHARS) }]);
    const row = t.rows[t.rows.length - 1];
    log_(whoName, `担当者 ${row['担当者ID']} を追加`);
    return { ok: true, issued: { name, url: adminUrl_(row['アクセスキー']), password: setPassword_(t, row, 12) } };
  }
  const row = t.rows.find(r => r['担当者ID'] === req.id);
  if (!row) return fail_('not_found');
  if (req.op === 'issue') {
    log_(whoName, `担当者 ${row['担当者ID']} のパスワードを再発行`);
    updateRow_(t, row, { '利用': '1' });
    return { ok: true, issued: { name: row['氏名'], url: adminUrl_(row['アクセスキー']), password: setPassword_(t, row, 12) } };
  }
  if (req.op === 'stop' && row['担当者ID'] === selfId) stop_('自分自身は停止できません。ほかの担当者にお願いしてください。');
  if (req.op !== 'stop' && req.op !== 'start') return fail_('bad_request');
  updateRow_(t, row, { '利用': req.op === 'start' ? '1' : '' });
  log_(whoName, `担当者 ${row['担当者ID']} を${req.op === 'start' ? '再開' : '停止'}`);
  return { ok: true };
}
function adminMember_(req, who) {
  return withLock_(() => Object.assign(member_(req, who.name, who.id), { admins: table_(SHEET.ADMINS).rows.map(publicRow_) }));
}

/* ---------- ファイル ---------- */

function adminUpload_(req, who) {
  const mime = String(req.mime || '');
  if (FILE_TYPES.indexOf(mime) < 0) stop_('アップロードできるのは、写真（JPG・PNG）と PDF です。Word や Excel は PDF にしてください。');
  const data = String(req.data || '');
  if (!data) return fail_('bad_request');
  if (data.length * 3 / 4 > MAX_FILE_BYTES) stop_('ファイルが大きすぎます。5MB までにしてください。');
  const name = String(req.name || 'file').replace(/[\\/:*?"<>|\n\r]/g, '_').slice(0, 100);
  const file = DriveApp.getFolderById(CO_.row['フォルダID']).createFile(Utilities.newBlob(Utilities.base64Decode(data), mime, name));
  return withLock_(() => {
    const t = table_(SHEET.FILES);
    const id = makeId_('F', nextNo_(t, 'F'));
    insertRows_(t, [{ 'ファイルID': id, 'ドライブID': file.getId(), '名前': name, '種類': mime, 'サイズ': Math.round(data.length * 3 / 4), '登録日時': now_(), '登録者': who.name }]);
    return { ok: true, file: { id, name, mime } };
  });
}
function adminFile_(req) { return fileBody_(req.fid); }
