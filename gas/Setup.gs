/**
 * 台帳のメニュー。最初に1回だけ「初期設定」を実行する。
 */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('内定者ポータル')
    .addItem('初期設定（最初に1回）', 'setupMaster')
    .addItem('お客様データの置き場所を決める', 'chooseRoot')
    .addItem('社内担当者を追加・パスワードを作り直す', 'issueStaff')
    .addItem('社内担当者を停止', 'stopStaff')
    .addToUi();
}

function setupMaster() {
  buildSheets_(master_(), Object.keys(M).map(k => M[k]));
  secret_();
  rootFolder_();
  SpreadsheetApp.getUi().alert('初期設定が終わりました。次に「社内担当者を追加」を実行してください。');
}

/** ないシートだけを作る。すべての列を文字として扱う */
function buildSheets_(ss, names) {
  names.forEach(name => {
    if (ss.getSheetByName(name)) return;
    const sh = ss.insertSheet(name);
    const h = HEADERS[name];
    if (h.length > sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), h.length - sh.getMaxColumns());
    sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).setNumberFormat('@');
    sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold').setBackground('#e8e6df');
    sh.setFrozenRows(1);
  });
  ss.getSheets().forEach(sh => {
    if (names.indexOf(sh.getName()) < 0 && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
}

/** 会社ごとのフォルダを入れる場所。決めていなければ、このアカウントのマイドライブに作る（共有はしない） */
function rootFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('ROOT_FOLDER');
  if (id) return DriveApp.getFolderById(id);
  const f = DriveApp.createFolder('内定者ポータル_お客様データ');
  props.setProperty('ROOT_FOLDER', f.getId());
  return f;
}

/** 共有ドライブなど、別のフォルダに置く。変えたあとに発行する会社から効く（発行済みの会社は動かさない） */
function chooseRoot() {
  const ui = SpreadsheetApp.getUi();
  const a = ui.prompt('お客様データの置き場所', '共有ドライブのフォルダを開き、アドレス欄の URL を貼ってください。\nこれから発行する会社のデータが、そのフォルダに入ります。', ui.ButtonSet.OK_CANCEL);
  if (a.getSelectedButton() !== ui.Button.OK) return;
  const r = setRoot_(a.getResponseText());
  ui.alert(r.ok ? `置き場所を「${r.name}」にしました。` : r.message);
}
function setRoot_(text) {
  const m = String(text).trim().match(/^(?:https:\/\/drive\.google\.com\/\S*folders\/)?([\w-]{10,})(?:[?#/]\S*)?$/);
  if (!m) return { ok: false, message: 'フォルダの URL を読み取れません。フォルダを開いた画面の URL を貼ってください。' };
  try {
    // 本番の発行と同じ操作を試し、できたときだけ切り替える
    const root = DriveApp.getFolderById(m[1]);
    const dir = root.createFolder('書き込みの確認（自動で消えます）');
    const file = DriveApp.getFileById(SpreadsheetApp.create('書き込みの確認').getId());
    file.moveTo(dir);
    SpreadsheetApp.openById(file.getId()).getSheets();
    dir.setTrashed(true);
    PropertiesService.getScriptProperties().setProperty('ROOT_FOLDER', m[1]);
    return { ok: true, name: root.getName() };
  } catch (e) {
    console.error(e);
    return { ok: false, message: 'このフォルダには置けません。置き場所は変えていません。共有ドライブのメンバーに、このアカウントが「コンテンツ管理者」で入っているか確かめてください。' };
  }
}

function issueStaff() {
  const ui = SpreadsheetApp.getUi();
  const a = ui.prompt('ログインID', '半角の英小文字と数字で入れてください（例：tanaka）。登録済みのIDを入れると、パスワードを作り直します。', ui.ButtonSet.OK_CANCEL);
  if (a.getSelectedButton() !== ui.Button.OK) return;
  const id = a.getResponseText().trim().toLowerCase();
  if (!/^[a-z0-9]{2,20}$/.test(id)) { ui.alert('IDは半角の英小文字と数字で、2〜20文字にしてください。'); return; }
  let row = readTable_(master_(), M.STAFF).rows.find(r => r['ログインID'] === id);
  let name = row && row['氏名'];
  if (!row) {
    const b = ui.prompt('氏名', '画面に表示する名前を入れてください。', ui.ButtonSet.OK_CANCEL);
    name = b.getResponseText().trim();
    if (b.getSelectedButton() !== ui.Button.OK || !name) return;
  }
  const password = withLock_(() => addStaff_(id, name));
  ui.alert('発行しました', `発行ページ：${SITE_URL}issue/\nログインID：${id}\nパスワード：${password}\n\nパスワードはこの画面でしか確認できません。`, ui.ButtonSet.OK);
}
function addStaff_(id, name) {
  const t = readTable_(master_(), M.STAFF);
  let row = t.rows.find(r => r['ログインID'] === id);
  if (!row) {
    insertRows_(t, [{ 'ログインID': id, '氏名': name, '利用': '1', '登録日時': now_() }]);
    row = t.rows[t.rows.length - 1];
  }
  updateRow_(t, row, { '利用': '1' });
  return setPassword_(t, row, 14);
}

function stopStaff() {
  const ui = SpreadsheetApp.getUi();
  const a = ui.prompt('停止する人のログインID', '停止すると、発行ページにすぐ入れなくなります。', ui.ButtonSet.OK_CANCEL);
  if (a.getSelectedButton() !== ui.Button.OK) return;
  const done = withLock_(() => {
    const t = readTable_(master_(), M.STAFF);
    const row = t.rows.find(r => r['ログインID'] === a.getResponseText().trim().toLowerCase());
    if (row) updateRow_(t, row, { '利用': '' });
    return !!row;
  });
  ui.alert(done ? '停止しました。' : 'そのIDは見つかりません。');
}
