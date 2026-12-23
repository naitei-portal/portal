# 内定者ポータル

画面は GitHub Pages、データは Google スプレッドシート（Apps Script）。全社で1つの受け口を使う。

- `docs/` … 公開する画面。内定者サイト（`/`）、お客様の管理サイト（`/admin/`）、社内の発行ページ（`/issue/`）、運用マニュアル（`/manual/`）
- `docs/clients.js` … Apps Script のウェブアプリの URL
- `gas/` … Apps Script のコード
- `test/` … 試験（架空データ）。`sh test/run.sh`、手元で動かすときは `node test/server.js`

このリポジトリは公開されている。お客様・内定者の情報やパスワードを置かないこと。

PDF の表示に PDF.js（Apache License 2.0）を使っている。ライセンスは `docs/vendor/pdfjs/LICENSE`。
