/**
 * シート名・列の定義。列の並びはここを正とする。
 * 1つの台帳（このスクリプトが付いたスプレッドシート）と、会社ごとのスプレッドシートを使う。
 * セルの値はすべて「書式なしテキスト」で保存する（日付や時刻のずれを防ぐため）。
 *   日付 yyyy-MM-dd ／ 時刻 HH:mm ／ 日時 yyyy-MM-dd HH:mm:ss（日本時間）／ チェック 1 か空欄
 */
const TZ = 'Asia/Tokyo';

/** 画面を公開している場所（GitHub Pages） */
const SITE_URL = 'https://naitei-portal.github.io/portal/';

/* 台帳のシート */
const M = { COMPANIES: '会社一覧', STAFF: '社内担当者', LOG: '操作ログ' };

/* 会社ごとのシート */
const SHEET = {
  SETTINGS: '設定', YEARS: '年次', ADMINS: '担当者', STUDENTS: '内定者',
  EVENTS: '予定', TASKS: 'やること', NEWS: 'お知らせ', CONTENTS: 'コンテンツ', GALLERY: '写真',
  FILES: 'ファイル', LOG_CHECK: '記録_チェック', LOG_MYEVENT: '記録_自分の予定', LOG: '操作ログ',
};

const AUTH_COLS = ['パスワードハッシュ', 'ソルト', 'ログイン世代', '失敗回数', 'ロック解除'];
const STAMP_COLS = ['登録日時', '更新日時', '更新者', '削除'];
const TARGET_COLS = ['宛先', '対象年次', '対象状態', '対象グループ', '対象者', '公開', '公開開始日', '公開日時'];

const HEADERS = {
  [M.COMPANIES]: ['会社コード', '会社名', '状態', 'スプレッドシートID', 'フォルダID', '社内担当', '発行日時'],
  [M.STAFF]: ['ログインID', '氏名', '利用', '登録日時', ...AUTH_COLS],
  [SHEET.SETTINGS]: ['項目', '値'],
  [SHEET.YEARS]: ['年次', 'ポータル名', '状態', '登録日時'],
  [SHEET.ADMINS]: ['担当者ID', '氏名', '利用', '前回ログイン', '登録日時', 'アクセスキー', ...AUTH_COLS],
  [SHEET.STUDENTS]: ['内定者ID', '氏名', '表示名', '年次', '状態', 'グループ', '利用', 'メモ', '前回ログイン', 'NEW基準日時', '発行日時',
    ...STAMP_COLS, 'アクセスキー', ...AUTH_COLS],
  [SHEET.EVENTS]: ['予定ID', '日付', '開始', '終了', 'タイトル', '場所', '詳細', 'リンク', ...TARGET_COLS, ...STAMP_COLS],
  [SHEET.TASKS]: ['タスクID', 'タイトル', '説明', '期限', 'リンク', '完了の条件', ...TARGET_COLS, ...STAMP_COLS],
  [SHEET.NEWS]: ['お知らせID', '掲載日', 'タイトル', '本文', 'リンク', '固定', ...TARGET_COLS, ...STAMP_COLS],
  [SHEET.CONTENTS]: ['コンテンツID', '種類', 'タイトル', '補足', 'サムネイル', 'URL', '本文', ...TARGET_COLS, ...STAMP_COLS],
  [SHEET.GALLERY]: ['写真ID', '画像', 'キャプション', '公開', ...STAMP_COLS],
  [SHEET.FILES]: ['ファイルID', 'ドライブID', '名前', '種類', 'サイズ', '登録日時', '登録者'],
  [SHEET.LOG_CHECK]: ['日時', '内定者ID', 'タスクID', '状態'],
  [SHEET.LOG_MYEVENT]: ['予定ID', '内定者ID', '日付', '開始', '終了', '内容', 'メモ', '登録日時', '削除'],
  [SHEET.LOG]: ['日時', 'だれが', '内容'],
};

/**
 * 管理サイトから編集できるもの。
 * text: 文字数の上限 ／ date・time・flag・pick・links・file: 値の種類
 */
const KINDS = {
  event: { sheet: 'EVENTS', prefix: 'E', target: true, need: ['日付'], fields: {
    '日付': 'date', '開始': 'time', '終了': 'time', 'タイトル': 100, '場所': 200, '詳細': 5000, 'リンク': 'links' } },
  task: { sheet: 'TASKS', prefix: 'T', target: true, need: [], fields: {
    'タイトル': 100, '説明': 5000, '期限': 'date', 'リンク': 'links', '完了の条件': ['対応したで完了', '確認したで完了'] } },
  news: { sheet: 'NEWS', prefix: 'N', target: true, need: ['掲載日'], fields: {
    '掲載日': 'date', 'タイトル': 100, '本文': 20000, 'リンク': 'links', '固定': 'flag' } },
  content: { sheet: 'CONTENTS', prefix: 'C', target: true, need: [], fields: {
    '種類': ['動画', '記事', '外部リンク'], 'タイトル': 100, '補足': 60, 'サムネイル': 'file', 'URL': 'url', '本文': 20000 } },
  photo: { sheet: 'GALLERY', prefix: 'P', target: false, need: ['画像'], fields: {
    '画像': 'file', 'キャプション': 60, '公開': 'flag' } },
  student: { sheet: 'STUDENTS', prefix: 'S', target: false, need: [], fields: {
    '氏名': 60, '表示名': 60, '年次': 'year', '状態': ['未承諾', '承諾済', '辞退'], 'グループ': 40, '利用': 'flag', 'メモ': 1000 } },
};

const LINK_TYPES = ['会社HP', '採用サイト', 'Instagram', 'X', 'YouTube', 'TikTok', 'note', 'LinkedIn', 'Facebook'];

/** 設定の初期値。シートに無い項目はこの値を使う */
const DEFAULT_SETTINGS = {
  '会社名': '', 'テンプレート': 'スタンダード', 'テーマ色': '#2f6fb3', 'トップ写真': '',
  '問い合わせ先の表示': '採用担当', 'ログイン保持日数': '30', 'お知らせの表示件数': '3', '期限が近い表示（日）': '7',
  '自分の予定の追加': '1', '自分の予定の選択肢': 'インターン出勤,アルバイト出勤,オンライン参加,その他',
};

const DEFAULT_TEXTS = {
  '挨拶': '{名前}さん、入社までよろしくお願いします',
  '見出し_やること': '今やること', '見出し_予定': 'これからの予定', '見出し_お知らせ': 'お知らせ',
  '見出し_リンク': '公式リンク', '見出し_ギャラリー': '職場の様子', '見出し_コンテンツ': '会社を知る',
  'メニュー_ホーム': 'ホーム', 'メニュー_やること': 'やること', 'メニュー_予定': '予定',
  'メニュー_お知らせ': 'お知らせ', 'メニュー_会社を知る': '会社を知る',
  'ログイン説明': 'ご案内したパスワード',
  'やることがないとき': '今やることはありません。おつかれさまでした。',
  'ページ下の注意書き': 'このページはあなた専用です。URLとパスワードは他の人に共有しないでください。',
  '発行メッセージ': '{名前}さん\n内定者ポータルのご案内です。\n今後の予定や準備していただくことは、こちらに掲載します。\n\nURL：{URL}\nパスワード：{パスワード}',
};

const STATE_LABEL = ['未確認', '確認済', '対応済'];
const MAX_FAIL = 5;
const LOCK_MINUTES = 15;
const NEW_REFRESH_MINUTES = 60;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];
