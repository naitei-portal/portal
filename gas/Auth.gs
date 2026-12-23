/**
 * ログイン。内定者（s）・お客様の担当者（a）・社内担当者（o）で同じ仕組みを使う。
 */

/** パスワードを確かめる。続けて間違えたら一定時間ロックする */
function checkPassword_(t, row, password) {
  const now = Date.now();
  const until = Number(row['ロック解除']) || 0;
  if (until > now) return fail_('locked', { minutes: Math.ceil((until - now) / 60000) });
  if (!row['パスワードハッシュ'] || sha256_(row['ソルト'] + String(password || '')) !== row['パスワードハッシュ']) {
    const n = (Number(row['失敗回数']) || 0) + 1;
    if (n >= MAX_FAIL) {
      updateRow_(t, row, { '失敗回数': 0, 'ロック解除': now + LOCK_MINUTES * 60000 });
      return fail_('locked', { minutes: LOCK_MINUTES });
    }
    updateRow_(t, row, { '失敗回数': n });
    return fail_('invalid', { remaining: MAX_FAIL - n });
  }
  updateRow_(t, row, { '失敗回数': 0, 'ロック解除': '' });
  return { ok: true };
}

/** 新しいパスワードを作って行に書く。前のパスワードとログインは使えなくなる */
function setPassword_(t, row, length) {
  const password = random_(length);
  const salt = random_(16);
  updateRow_(t, row, {
    'パスワードハッシュ': sha256_(salt + password), 'ソルト': salt,
    'ログイン世代': (Number(row['ログイン世代']) || 0) + 1, '失敗回数': 0, 'ロック解除': '',
  });
  return password;
}

function secret_() {
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty('TOKEN_SECRET');
  if (!s) { s = random_(48); props.setProperty('TOKEN_SECRET', s); }
  return s;
}
function sign_(text) { return hex_(Utilities.computeHmacSha256Signature(text, secret_())); }

/** 種類.会社コード.ID.世代.期限.署名 */
function makeToken_(role, code, id, gen, expires) {
  const body = [role, code, id, Number(gen) || 0, expires].join('.');
  return `${body}.${sign_(body)}`;
}
function readToken_(token, role) {
  const p = String(token || '').split('.');
  if (p.length !== 6 || p[0] !== role) return null;
  if (sign_(p.slice(0, 5).join('.')) !== p[5] || Number(p[4]) < Date.now()) return null;
  return { code: p[1], id: p[2], gen: p[3] };
}

/* ---------- 内定者 ---------- */

function activeYear_(year) {
  return table_(SHEET.YEARS).rows.find(y => y['年次'] === year && y['状態'] === '受付中');
}
function studentUsable_(s) {
  return s && s['削除'] !== '1' && s['利用'] === '1' && s['状態'] !== '辞退' && !!activeYear_(s['年次']);
}
function studentByKey_(req) {
  if (!openCompany_(req.c)) return null;
  const s = table_(SHEET.STUDENTS).rows.find(r => r['アクセスキー'] && r['アクセスキー'] === String(req.k || ''));
  return studentUsable_(s) ? s : null;
}

/** ログイン画面用の会社情報。有効な個別キーを持つ人にだけ返す */
function meta_(req) {
  const s = studentByKey_(req);
  if (!s) return fail_('invalid');
  const set = settings_();
  return { ok: true,
    company: { name: set['会社名'], portal: activeYear_(s['年次'])['ポータル名'], template: set['テンプレート'], color: set['テーマ色'], contact: set['問い合わせ先の表示'] },
    texts: { 'ログイン説明': texts_(set)['ログイン説明'] } };
}
function login_(req) {
  return withLock_(() => {
    const s = studentByKey_(req);
    if (!s) return fail_('invalid');
    const r = checkPassword_(table_(SHEET.STUDENTS), s, req.password);
    if (!r.ok) return r;
    const expires = Date.now() + (Number(settings_()['ログイン保持日数']) || 30) * 864e5;
    return { ok: true, token: makeToken_('s', CO_.code, s['内定者ID'], s['ログイン世代'], expires), expires };
  });
}
function asStudent_(req, fn) {
  const tk = readToken_(req.token, 's');
  if (!tk || !openCompany_(tk.code)) return fail_('auth');
  const s = table_(SHEET.STUDENTS).rows.find(r => r['内定者ID'] === tk.id);
  if (!studentUsable_(s) || String(Number(s['ログイン世代']) || 0) !== tk.gen) return fail_('auth');
  return fn(req, s);
}

/* ---------- お客様の担当者 ---------- */

function adminByKey_(req) {
  if (!openCompany_(req.c)) return null;
  return table_(SHEET.ADMINS).rows.find(r => r['アクセスキー'] && r['アクセスキー'] === String(req.k || '') && r['利用'] === '1') || null;
}
function adminMeta_(req) {
  const a = adminByKey_(req);
  return a ? { ok: true, company: settings_()['会社名'], name: a['氏名'] } : fail_('invalid');
}
function adminLogin_(req) {
  return withLock_(() => {
    const a = adminByKey_(req);
    if (!a) return fail_('invalid');
    const t = table_(SHEET.ADMINS);
    const r = checkPassword_(t, a, req.password);
    if (!r.ok) return r;
    updateRow_(t, a, { '前回ログイン': now_() });
    const expires = Date.now() + 14 * 864e5;
    return { ok: true, token: makeToken_('a', CO_.code, a['担当者ID'], a['ログイン世代'], expires), expires };
  });
}
/** 社内担当者が発行ページから開いた場合は ID が「OP-ログインID」になる */
function asAdmin_(req, fn) {
  const tk = readToken_(req.token, 'a');
  if (!tk || !openCompany_(tk.code)) return fail_('auth');
  let who;
  if (tk.id.indexOf('OP-') === 0) {
    const st = staffById_(tk.id.slice(3));
    if (!st || String(Number(st['ログイン世代']) || 0) !== tk.gen) return fail_('auth');
    who = { id: tk.id, name: 'サポート（' + st['氏名'] + '）', support: true };
  } else {
    const a = table_(SHEET.ADMINS).rows.find(r => r['担当者ID'] === tk.id);
    if (!a || a['利用'] !== '1' || String(Number(a['ログイン世代']) || 0) !== tk.gen) return fail_('auth');
    who = { id: tk.id, name: a['氏名'], support: false };
  }
  return fn(req, who);
}

/* ---------- 社内担当者 ---------- */

function staffById_(id) {
  return readTable_(master_(), M.STAFF).rows.find(r => r['ログインID'] === String(id || '').trim().toLowerCase() && r['利用'] === '1') || null;
}
function staffLogin_(req) {
  return withLock_(() => {
    const s = staffById_(req.id);
    if (!s) return fail_('invalid');
    const r = checkPassword_(readTable_(master_(), M.STAFF), s, req.password);
    if (!r.ok) return r;
    const expires = Date.now() + 12 * 36e5;
    return { ok: true, token: makeToken_('o', '-', s['ログインID'], s['ログイン世代'], expires), expires, name: s['氏名'] };
  });
}
function asStaff_(req, fn) {
  const tk = readToken_(req.token, 'o');
  const s = tk && staffById_(tk.id);
  if (!s || String(Number(s['ログイン世代']) || 0) !== tk.gen) return fail_('auth');
  return fn(req, s);
}
