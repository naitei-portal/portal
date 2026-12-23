/* 内定者サイト・管理サイト・発行ページで共通に使う部品 */
window.Portal = (() => {
  'use strict';
  const base = new URL('.', document.currentScript.src).href;
  // 開いた場所によっては origin が "null" になる（試験用の枠の中など）
  const origin = window.origin === 'null' ? '*' : window.origin;
  const url = code => (window.PORTAL_CLIENTS || {})[code] || window.PORTAL_API || '';
  const ready = code => !!(window.PORTAL_CALL || url(code));

  async function call(body, code) {
    if (window.PORTAL_CALL) return window.PORTAL_CALL(body);
    // text/plain で送ると事前確認（CORS プリフライト）が発生しない
    const res = await fetch(url(code), { method: 'POST', body: JSON.stringify(body) });
    if (!res.ok) throw new Error('http ' + res.status);
    return res.json();
  }

  /* プレビューの枠の中から、外側の管理サイトに頼む */
  let seq = 0;
  function askParent(body) {
    return new Promise((ok, ng) => {
      const id = 'p' + (++seq);
      const h = e => {
        if (e.source !== window.parent || !e.data || e.data.type !== 'preview-reply' || e.data.id !== id) return;
        window.removeEventListener('message', h);
        if (e.data.res) ok(e.data.res); else ng(new Error('preview'));
      };
      window.addEventListener('message', h);
      window.parent.postMessage({ type: 'preview-ask', id, body: { action: body.action, fid: body.fid } }, origin);
    });
  }

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- ファイル。一度読んだものは、この端末に控えておく ---------- */
  const STORE = 'naitei-files';
  const mem = new Map();
  const cacheKey = key => base + '__file/' + encodeURIComponent(key);
  const openCache = async () => { try { return await caches.open(STORE); } catch (e) { return null; } };
  function file(key, fetcher) {
    if (!mem.has(key)) {
      const p = (async () => {
        const cache = await openCache();
        const hit = cache && await cache.match(cacheKey(key)).catch(() => null);
        let blob, name;
        if (hit) { blob = await hit.blob(); name = decodeURIComponent(hit.headers.get('x-name') || ''); }
        else {
          const r = await fetcher();
          if (!r.ok) throw new Error(r.error);
          blob = new Blob([Uint8Array.from(atob(r.data), c => c.charCodeAt(0))], { type: r.mime });
          name = r.name;
          if (cache) cache.put(cacheKey(key), new Response(blob, { headers: { 'content-type': r.mime, 'x-name': encodeURIComponent(name) } })).catch(() => {});
        }
        return { name, mime: blob.type, blob, url: URL.createObjectURL(blob) };
      })();
      mem.set(key, p);
      p.catch(() => mem.delete(key));
    }
    return mem.get(key);
  }
  function forget() { mem.clear(); try { caches.delete(STORE).catch(() => {}); } catch (e) { /* 使えない環境 */ } }

  /* ---------- PDF・写真を画面の中で開く（LINE の中のブラウザでも見られるように） ---------- */
  let pdfjs;
  async function view(f, from) {
    const box = document.createElement('dialog');
    box.className = 'viewer';
    box.innerHTML = `<div class="viewer-bar"><button type="button" class="viewer-close">← 閉じる</button><span>${esc(f.name)}</span>
      <a href="${f.url}" download="${esc(f.name)}">保存</a></div><div class="viewer-body"><p>読み込み中…</p></div>`;
    document.body.append(box);
    const body = box.querySelector('.viewer-body');
    box.querySelector('.viewer-close').onclick = () => box.close();
    let doc;
    box.addEventListener('close', () => { if (doc) doc.destroy(); box.remove(); if (from) from.focus(); });
    box.showModal();
    if (/^image\//.test(f.mime)) { const i = new Image(); i.src = f.url; i.alt = f.name; body.replaceChildren(i); return; }
    try {
      if (!pdfjs) {
        pdfjs = await import(base + 'vendor/pdfjs/pdf.min.mjs');
        pdfjs.GlobalWorkerOptions.workerSrc = base + 'vendor/pdfjs/pdf.worker.min.mjs';
      }
      const task = pdfjs.getDocument({ data: await f.blob.arrayBuffer(), cMapUrl: base + 'vendor/pdfjs/cmaps/', cMapPacked: true,
        standardFontDataUrl: base + 'vendor/pdfjs/standard_fonts/', wasmUrl: base + 'vendor/pdfjs/wasm/' });
      const pdf = await task.promise;
      doc = task;
      body.replaceChildren();
      const width = Math.min(body.clientWidth - 24, 900);
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      for (let n = 1; n <= pdf.numPages && box.open; n++) {
        const page = await pdf.getPage(n);
        const v = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width * ratio });
        const c = document.createElement('canvas');
        c.width = v.width; c.height = v.height; c.style.width = width + 'px';
        c.setAttribute('role', 'img'); c.setAttribute('aria-label', `${f.name} ${n}ページ目`);
        body.append(c);
        await page.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v }).promise;
      }
    } catch (e) {
      console.error(e);
      if (box.open) body.innerHTML = '<p>この画面では表示できませんでした。右上の「保存」から開いてください。</p>';
    }
  }

  /** クリップボードへ。使えない環境では選択してコピーする */
  function copy(text) {
    const t = document.createElement('textarea');
    t.value = text; t.style.cssText = 'position:fixed;top:0;opacity:0';
    (document.querySelector('dialog[open]:last-of-type') || document.body).append(t);
    t.select();
    let done = false;
    try { done = document.execCommand('copy'); } catch (e) { /* 下で試す */ }
    t.remove();
    if (!done && navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
    return done || !!navigator.clipboard;
  }

  return { base, origin, ready, call, askParent, esc, file, forget, view, copy };
})();
