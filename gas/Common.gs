/**
 * 共通の小道具。シートの読み書き・日時・乱数。
 */

/** いま扱っている会社。1回の呼び出しの間だけ使う */
let CO_ = null;      // { code, name, ss, row }
let TABLES_ = {};    // 読んだシートの控え
let MASTER_ = null;

function master_() {
  if (!MASTER_) MASTER_ = SpreadsheetApp.getActiveSpreadsheet();
  return MASTER_;
}

/** 会社コードから会社を開く。利用中でなければ null（社内担当者の操作では any=true） */
function openCompany_(code, any) {
  const row = readTable_(master_(), M.COMPANIES).rows.find(r => r['会社コード'] === String(code || ''));
  if (!row || (!any && row['状態'] !== '利用中')) return null;
  CO_ = { code: row['会社コード'], name: row['会社名'], row, ss: SpreadsheetApp.openById(row['スプレッドシートID']) };
  return CO_;
}

/* ---------- シートの読み書き ---------- */

// 「=」などで始まる文字が計算式として扱われないよう、見えない印を付けて保存する
const GUARD = '\u200b';
function enc_(v) {
  if (v === true) return '1';
  if (v === false || v == null) return '';
  const s = String(v);
  return /^[=+\-@']/.test(s) ? GUARD + s : s;
}
function dec_(v) {
  if (v === true) return '1';
  if (v === false || v == null) return '';
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd'); // 手で直されて日付になった場合
  const s = String(v);
  return s.charAt(0) === GUARD ? s.slice(1) : s;
}

/** 1行目を見出しとして { sheet, headers, rows:[{見出し:文字, _row}] } を返す */
function readTable_(ss, name) {
  const key = ss.getId() + '|' + name;
  if (TABLES_[key]) return TABLES_[key];
  const sheet = ss.getSheetByName(name);
  if (!sheet) throw new Error(`シート「${name}」が見つかりません`);
  const values = sheet.getDataRange().getValues();
  const headers = values.shift().map(String);
  const rows = values.map((v, i) => {
    const o = { _row: i + 2 };
    headers.forEach((h, j) => { o[h] = dec_(v[j]); });
    return o;
  }).filter(r => r[headers[0]] !== '');
  TABLES_[key] = { ss, name, sheet, headers, rows };
  return TABLES_[key];
}
function table_(name) { return readTable_(CO_.ss, name); }
/** 削除していない行 */
function alive_(name) { return table_(name).rows.filter(r => r['削除'] !== '1'); }

function insertRows_(t, objs) {
  if (!objs.length) return;
  const start = t.sheet.getLastRow() + 1;
  const short = start + objs.length - 1 - t.sheet.getMaxRows();
  if (short > 0) t.sheet.insertRowsAfter(t.sheet.getMaxRows(), short + 200);
  t.sheet.getRange(start, 1, objs.length, t.headers.length).setNumberFormat('@')
    .setValues(objs.map(o => t.headers.map(h => enc_(o[h]))));
  objs.forEach((o, i) => {
    const r = { _row: start + i };
    t.headers.forEach(h => { r[h] = dec_(enc_(o[h])); });
    t.rows.push(r);
  });
}

/** 変わった列だけを書く（ほかの人が同じ行の別の列を直していても消さない） */
function updateRow_(t, row, patch) {
  Object.keys(patch).forEach(h => {
    const c = t.headers.indexOf(h);
    if (c < 0) throw new Error(`列「${h}」が見つかりません`);
    const v = enc_(patch[h]);
    if (enc_(row[h]) === v) return;
    t.sheet.getRange(row._row, c + 1).setNumberFormat('@').setValue(v);
    row[h] = dec_(v);
  });
}

/** 行は消さないので、番号は最後の番号の次を使う */
function nextNo_(t, prefix) {
  const idCol = t.headers[0];
  return t.rows.reduce((m, r) => Math.max(m, parseInt(r[idCol].slice(prefix.length), 10) || 0), 0) + 1;
}
function makeId_(prefix, n) { return prefix + String(n).padStart(3, '0'); }

/** 書き込みは1つずつ順番に行う。待っている間に変わった内容を読み直す */
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    TABLES_ = {};
    const out = fn();
    SpreadsheetApp.flush();
    return out;
  } finally {
    lock.releaseLock();
  }
}

function log_(who, message) {
  insertRows_(table_(SHEET.LOG), [{ '日時': now_(), 'だれが': who, '内容': message }]);
}
function logMaster_(who, message) {
  const t = readTable_(master_(), M.LOG);
  insertRows_(t, [{ '日時': now_(), 'だれが': who, '内容': message }]);
}

/* ---------- 設定 ---------- */

function settings_() {
  const o = Object.assign({}, DEFAULT_SETTINGS);
  table_(SHEET.SETTINGS).rows.forEach(r => { o[r['項目']] = r['値']; });
  return o;
}
function texts_(set) {
  const o = {};
  Object.keys(DEFAULT_TEXTS).forEach(k => { o[k] = set['言葉_' + k] || DEFAULT_TEXTS[k]; });
  return o;
}
function saveSettings_(values) {
  const t = table_(SHEET.SETTINGS);
  const add = [];
  Object.keys(values).forEach(k => {
    const r = t.rows.find(x => x['項目'] === k);
    if (r) updateRow_(t, r, { '値': values[k] });
    else add.push({ '項目': k, '値': values[k] });
  });
  insertRows_(t, add);
}

/* ---------- 日時（すべて日本時間の文字） ---------- */

function now_() { return stamp_(new Date()); }
function stamp_(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM-dd HH:mm:ss'); }
function today_() { return now_().slice(0, 10); }
function ms_(stamp) { return stamp ? new Date(stamp.replace(' ', 'T') + '+09:00').getTime() : 0; }
function isDate_(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
/** 年を足す。2月29日は28日にする */
function shiftYear_(ymd, n) {
  if (!isDate_(ymd)) return '';
  const s = (Number(ymd.slice(0, 4)) + n) + ymd.slice(4);
  return isDate_(s) ? s : s.slice(0, 8) + '28';
}

/* ---------- 乱数・ハッシュ ---------- */

function hex_(bytes) { return bytes.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join(''); }
function sha256_(text) {
  return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8));
}
/** 推測できないランダムな文字（UUID の乱数から作る。読み間違えやすい文字は使わない） */
function random_(length, charset) {
  const chars = charset || 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  while (out.length < length) {
    // UUID v4 のうち、固定の文字を含む部分（13・17文字目）は使わない
    const hex = Utilities.getUuid().replace(/-/g, '').replace(/^(.{12}).(.{3}).(.*)$/, '$1$2$3');
    for (let i = 0; i + 1 < hex.length && out.length < length; i += 2) {
      const n = parseInt(hex.substr(i, 2), 16);
      if (n < 256 - (256 % chars.length)) out += chars[n % chars.length];
    }
  }
  return out;
}
const KEY_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

function fail_(error, extra) { return Object.assign({ ok: false, error }, extra); }
/** 画面にそのまま出す文で止める */
function stop_(message) { const e = new Error(message); e.shown = true; throw e; }
