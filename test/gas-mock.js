/* Apps Script の代わり（試験・デモ用）。Node とブラウザの両方で動く。
 * createGas(gasのコード) → { route(req), api: 中の関数, mock }
 */
(function (root) {
  function sha256(bytes) {
    const K = [], H = []; let n = 2;
    const isP = x => { for (let i = 2; i * i <= x; i++) if (x % i === 0) return false; return true; };
    const fr = x => ((x - Math.floor(x)) * 4294967296) | 0;
    while (K.length < 64) { if (isP(n)) { if (H.length < 8) H.push(fr(Math.pow(n, 1 / 2))); K.push(fr(Math.pow(n, 1 / 3))); } n++; }
    const l = bytes.length, m = new Uint8Array(((l + 9 + 63) >> 6) << 6); m.set(bytes); m[l] = 128;
    new DataView(m.buffer).setUint32(m.length - 4, l * 8);
    const w = new Int32Array(64), dv = new DataView(m.buffer), r = (x, k) => (x >>> k) | (x << (32 - k));
    for (let o = 0; o < m.length; o += 64) {
      for (let i = 0; i < 64; i++) w[i] = i < 16 ? dv.getInt32(o + i * 4)
        : (w[i - 16] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10))) | 0;
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) | 0; });
    }
    const out = new Uint8Array(32); H.forEach((v, i) => new DataView(out.buffer).setInt32(i * 4, v)); return out;
  }
  const utf8 = s => new TextEncoder().encode(s);
  const signed = u => Array.from(u, b => b > 127 ? b - 256 : b);
  function hmac(text, key) {
    let k = utf8(key); if (k.length > 64) k = sha256(k);
    const i = new Uint8Array(64).fill(0x36), o = new Uint8Array(64).fill(0x5c);
    k.forEach((b, x) => { i[x] ^= b; o[x] ^= b; });
    const cat = (a, b) => { const c = new Uint8Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; };
    return sha256(cat(o, sha256(cat(i, utf8(text)))));
  }

  function createGas(code) {
    let seq = 0; const books = {}, files = {}, folders = {}, props = {};
    class Range {
      constructor(sh, r, c, nr, nc) {
        if (r < 1 || c < 1 || nr < 1 || nc < 1 || r + nr - 1 > sh.maxR || c + nc - 1 > sh.maxC) throw new Error('範囲がシートの外です ' + [sh.name, r, c, nr, nc]);
        Object.assign(this, { sh, r, c, nr, nc });
      }
      getValues() { return Array.from({ length: this.nr }, (_, i) => Array.from({ length: this.nc }, (_, j) => (this.sh.d[this.r - 1 + i] || [])[this.c - 1 + j] ?? '')); }
      setValues(v) {
        if (v.length !== this.nr || v.some(x => x.length !== this.nc)) throw new Error('行と列の数が合いません');
        v.forEach((row, i) => row.forEach((x, j) => {
          if (typeof x !== 'string') throw new Error('文字以外を保存しようとしました: ' + typeof x);
          if (/^[=+']/.test(x)) throw new Error('計算式になります: ' + x);
          if (x.length > 50000) throw new Error('セルの上限を超えました');
          (this.sh.d[this.r - 1 + i] = this.sh.d[this.r - 1 + i] || [])[this.c - 1 + j] = x;
        })); return this;
      }
      setValue(v) { return this.setValues([[v]]); }
      setNumberFormat() { return this; } setFontWeight() { return this; } setBackground() { return this; }
    }
    class Sheet {
      constructor(name) { this.name = name; this.d = []; this.maxR = 1000; this.maxC = 26; }
      getName() { return this.name; } getMaxRows() { return this.maxR; } getMaxColumns() { return this.maxC; }
      getLastRow() { for (let i = this.d.length; i > 0; i--) if ((this.d[i - 1] || []).some(x => x !== '' && x != null)) return i; return 0; }
      getRange(r, c, nr = 1, nc = 1) { return new Range(this, r, c, nr, nc); }
      getDataRange() { return new Range(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, ...this.d.map(r => (r || []).length))); }
      insertRowsAfter(_, n) { this.maxR += n; } insertColumnsAfter(_, n) { this.maxC += n; } setFrozenRows() {}
    }
    class Book {
      constructor(name) { this.id = 'ss' + (++seq); this.name = name; this.s = [new Sheet('シート1')]; books[this.id] = this; files[this.id] = { getId: () => this.id, moveTo(f) { this.parent = f.getId(); } }; }
      getId() { return this.id; } getSheets() { return this.s.slice(); } getSheetByName(n) { return this.s.find(x => x.name === n) || null; }
      insertSheet(n) { const x = new Sheet(n); this.s.push(x); return x; } deleteSheet(x) { this.s = this.s.filter(y => y !== x); }
    }
    const folder = name => { const id = 'fd' + (++seq); return folders[id] = { getId: () => id, name, getName: () => name, setTrashed() { this.trashed = true; }, createFolder: folder,
      createFile(blob) { const fid = 'dr' + (++seq); return files[fid] = { getId: () => fid, getBlob: () => blob }; } }; };
    const master = new Book('台帳');
    const env = {
      SpreadsheetApp: { getActiveSpreadsheet: () => master, openById: id => { if (!books[id]) throw new Error('no book'); return books[id]; }, create: n => new Book(n), flush() {},
        getUi: () => ({ alert() {} }) },
      DriveApp: { getFolderById: id => { if (!folders[id]) throw new Error('no folder'); return folders[id]; }, getFileById: id => files[id], createFolder: folder },
      Utilities: {
        formatDate(d, tz, p) { const s = new Date(d.getTime() + 9 * 36e5).toISOString(); return p === 'yyyy-MM-dd' ? s.slice(0, 10) : s.slice(0, 19).replace('T', ' '); },
        getUuid: () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)),
        computeDigest: (a, t) => signed(sha256(utf8(t))), computeHmacSha256Signature: (t, k) => signed(hmac(t, k)),
        DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 },
        base64Encode: b => b, base64Decode: s => s, newBlob: (b, mime, name) => ({ getBytes: () => b, mime, name }),
      },
      LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
      PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
      ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ t, setMimeType() { return this; } }) },
    };
    const names = Object.keys(env);
    const api = new Function(...names, code + '\nreturn { doPost, route_, setupMaster, addStaff_, withLock_, shiftYear_, isDate_, random_, sha256_, setRoot_, rootFolder_, sign_, normName_ };')(...names.map(n => env[n]));
    return { api, mock: { books, master, files, folders }, call: req => JSON.parse(api.doPost({ postData: { contents: JSON.stringify(req) } }).t) };
  }
  root.createGas = createGas;
  if (typeof module !== 'undefined') module.exports = { createGas };
})(typeof globalThis !== 'undefined' ? globalThis : this);
