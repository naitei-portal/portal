/* 内定者ポータル 発行ページ（社内用） */
(() => {
  'use strict';
  const $ = id => document.getElementById(id), esc = Portal.esc, KEY = 'naitei-staff';
  let token = '', D = null;
  // ログインはこのタブを閉じるまで（最長12時間）
  const store = { get() { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch (e) { return null; } }, set(v) { try { v ? sessionStorage.setItem(KEY, JSON.stringify(v)) : sessionStorage.removeItem(KEY); } catch (e) { /* 保存できない環境 */ } } };

  async function api(action, o, raw) {
    let r;
    try { r = await Portal.call(Object.assign({ action, token }, o), ''); } catch (e) { throw new Error('通信に失敗しました。発行の途中だった場合は、押し直す前にページを開き直し、一覧に会社ができていないか確かめてください。'); }
    if (r.ok || raw === r.error) return r;
    if (r.error === 'auth') { store.set(null); token = ''; if ($('modal').open) $('modal').close(); $('page').hidden = true; $('gate').hidden = false; throw new Error('ログインの期限が切れました。もう一度ログインしてください。'); }
    throw new Error(r.error === 'message' ? r.message : 'うまくいきませんでした。少し待ってから、もう一度押してください。');
  }
  let tt; const toastEl = $('toast');
  function toast(m) { toastEl.textContent = m; (document.querySelector('dialog[open]') || document.body).append(toastEl); toastEl.hidden = false; clearTimeout(tt); tt = setTimeout(() => { toastEl.hidden = true; }, 5000); }
  async function work(b, label, fn, errEl) {
    if (b.disabled) return; const old = b.textContent; b.disabled = true; b.textContent = label; if (errEl) errEl.hidden = true;
    try { await fn(); } catch (e) { if (errEl) { errEl.textContent = e.message; errEl.hidden = false; } else toast(e.message); }
    b.disabled = false; b.textContent = old;
  }
  function arm(b, label) { if (b.dataset.armed) return true; const old = b.textContent; b.dataset.armed = 1; b.classList.add('armed'); b.textContent = label; setTimeout(() => { delete b.dataset.armed; b.classList.remove('armed'); if (!b.disabled) b.textContent = old; }, 5000); return false; }
  function modal(h) { const m = $('modal'); m.innerHTML = h; if (!m.open) m.showModal(); m.scrollTop = 0; }

  function years() {
    const n = new Date(), y = n.getFullYear() + (n.getMonth() >= 3 ? 1 : 0);
    $('n-years').innerHTML = [y, y + 1, y + 2].map((v, i) => `<label class="check"><input type="checkbox" value="${v}" ${i === 0 ? 'checked' : ''}>${String(v).slice(2)}卒</label>`).join('');
  }
  async function load() { D = await api('issueList'); $('gate').hidden = true; $('page').hidden = false; $('who').textContent = D.me + ' さん'; if (!$('n-years').innerHTML) years(); list(); }
  function list() {
    const n = s => s.normalize('NFKC').replace(/\s/g, '').toLowerCase(), q = n($('q').value);
    const l = D.companies.filter(c => n(c.name).includes(q));
    $('list').innerHTML = l.map(c => `<div class="co ${c.state === '利用中' ? '' : 'off'}"><div><h2>${esc(c.name)}様${c.state === '利用中' ? '' : '（停止中）'}</h2><small>${esc(c.at.slice(0, 10))} 発行　担当：${esc(c.staff)}</small></div><div class="acts">${c.state === '利用中' ? `<button type="button" class="btn small" data-open="${c.code}">管理サイトを開く</button>` : ''}<button type="button" class="btn small" data-co="${c.code}">担当者・パスワード</button></div></div>`).join('') || `<p style="padding:18px 4px">${D.companies.length ? '見つかりません。' : 'まだありません。'}</p>`;
  }

  /** お客様に送る文。URL とパスワードは別々に送れるように2つに分ける */
  function issued(name, l) {
    modal(`<h2>${esc(name)}様の発行ができました</h2><p class="warnbox">パスワードは、この画面でしか確認できません。閉じる前にお客様へ送ってください。URLとパスワードは、別々のメッセージで送ります。</p>${l.map((x, i) => `<div class="issued"><h3>${esc(x.name)}様へ</h3>
      <textarea readonly id="a${i}" aria-label="1通目">${esc(`${x.name} 様\n\n内定者ポータルの管理サイトをご用意しました。\n下のURLは${x.name}様専用です。ブックマークしてお使いください。\n\n管理サイト：${x.url}\n使い方：${D.manual}\n\nパスワードは、別のメッセージでお送りします。`)}</textarea><button type="button" class="btn small main" data-copy="a${i}">1通目（URL）をコピー</button>
      <textarea readonly id="b${i}" style="height:76px" aria-label="2通目">${esc(`管理サイトのパスワードです。\n${x.password}`)}</textarea><button type="button" class="btn small main" data-copy="b${i}">2通目（パスワード）をコピー</button></div>`).join('')}<div class="acts"><button type="button" class="btn" data-act="closeArm">送り終わったので閉じる</button></div>`);
  }
  async function company(code) {
    const c = D.companies.find(x => x.code === code), r = await api('issueCompany', { code });
    modal(`<h2>${esc(c.name)}様</h2><p class="note">年次：${r.years.map(y => `${y.year.slice(2)}卒${y.state === '終了' ? '（終了）' : ''}`).join('、')}</p><h3>お客様の担当者</h3><div>${r.admins.map(a => `<div class="mem"><div><b>${esc(a.name)}</b>${a.on ? '' : '（停止中）'}<br><small class="note">${a.last ? '最後のログイン ' + a.last.slice(0, 16) : 'まだログインしていません'}</small></div><div class="acts"><button type="button" class="btn small" data-mem="issue:${a.id}" data-code="${code}">パスワードを作り直す</button>${a.on ? `<button type="button" class="btn small danger" data-mem="stop:${a.id}" data-code="${code}">停止</button>` : ''}</div></div>`).join('')}</div>
      <label class="f"><span>担当者を追加</span><input id="add-name" maxlength="60" placeholder="氏名"></label><div class="acts"><button type="button" class="btn small main" data-mem="add:" data-code="${code}">追加して発行する</button></div>
      <div class="acts" style="border-top:1px solid var(--line);padding-top:16px"><button type="button" class="btn small ${c.state === '利用中' ? 'danger' : ''} left" data-status="${c.state === '利用中' ? '停止' : '利用中'}" data-code="${code}">${c.state === '利用中' ? 'このお客様の利用を止める' : '利用を再開する'}</button><button type="button" class="btn" data-act="close">閉じる</button></div>`);
  }

  async function create(force) {
    const name = $('n-name').value.trim();
    const r = await api('issueCreate', { name, years: [...$('n-years').querySelectorAll(':checked')].map(x => x.value), members: $('n-members').value.split(/\n/), color: $('n-color').value, samples: $('n-samples').checked, force }, 'duplicate');
    if (r.error === 'duplicate') { modal(`<h2>同じ会社名があります</h2><p>「${esc(name)}」は、すでに発行されているようです。担当者を増やすだけなら、下の一覧の「担当者・パスワード」から追加してください。年次を増やすだけなら、管理サイトの「設定」から追加できます。</p><p class="err" hidden></p><div class="acts"><button type="button" class="btn" data-act="close">やめる</button><button type="button" class="btn danger" data-act="force">別の会社として発行する</button></div>`); return; }
    issued(r.name, r.issued);
    $('new').reset(); years();
    await load();
  }

  $('new').addEventListener('submit', e => { e.preventDefault(); work($('n-btn'), '発行しています（30秒ほどかかります）…', () => create(false), $('n-err')); });
  $('q').addEventListener('input', list);
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
    if (d.act === 'logout') { store.set(null); location.reload(); }
    if (d.act === 'close') $('modal').close();
    if (d.act === 'closeArm' && arm(b, 'もう一度押すと閉じます')) $('modal').close();
    if (d.act === 'force') work(b, '発行しています…', () => create(true), $('modal').querySelector('.err'));
    if (d.copy) { const t = $(d.copy); if (Portal.copy(t.value)) { const o = b.textContent; b.textContent = 'コピーしました'; setTimeout(() => { b.textContent = o; }, 2500); } else t.select(); }
    if (d.co) work(b, '読み込み中…', () => company(d.co));
    if (d.open) {
      // 読み込みを待つと別タブが開けないので、先に空のタブを開いておく
      const w = window.open('', '_blank');
      work(b, '開いています…', async () => { try { const r = await api('issueOpen', { code: d.open }); const u = new URL(`../admin/index.html?c=${r.code}#t=${encodeURIComponent(r.token)}`, location.href).href; if (w) w.location.replace(u); else location.href = u; } catch (x) { if (w) w.close(); throw x; } });
    }
    if (d.mem) {
      const [op, id] = d.mem.split(':'), name = D.companies.find(c => c.code === d.code).name;
      if (op !== 'add' && !arm(b, op === 'stop' ? '本当に停止する' : '前のパスワードは使えなくなります')) return;
      work(b, '処理中…', async () => { const r = await api('issueMember', { code: d.code, op, id, name: op === 'add' ? $('add-name').value : undefined }); if (r.issued) issued(name, [r.issued]); else await company(d.code); });
    }
    if (d.status) { if (d.status === '停止' && !arm(b, '担当者も内定者も全員開けなくなります')) return; work(b, '変更中…', async () => { await api('issueStatus', { code: d.code, state: d.status }); await load(); $('modal').close(); toast(d.status === '停止' ? '利用を止めました。データは残っています。' : '再開しました。'); }); }
  });
  $('modal').addEventListener('cancel', e => { if ($('modal').querySelector('.issued')) e.preventDefault(); });

  $('gate-form').addEventListener('submit', async e => {
    e.preventDefault(); const b = $('gate-btn'), err = $('gate-err'), show = t => { err.textContent = t; err.hidden = false; }; err.hidden = true; b.disabled = true;
    try {
      const r = await Portal.call({ action: 'staffLogin', id: $('uid').value, password: $('pw').value.trim() }, '');
      if (r.ok) { token = r.token; store.set({ token, expires: r.expires }); $('pw').value = ''; await load(); }
      else show(r.error === 'locked' ? `続けて間違えたため、ロックしています。${r.minutes}分ほど待ってください。` : 'ログインIDかパスワードが違います。');
    } catch (x) { show('通信に失敗しました。もう一度押してください。'); }
    b.disabled = false;
  });
  if (!Portal.ready('')) { $('gate-msg').textContent = 'まだ公開の準備中です。'; $('gate-form').hidden = true; }
  const s = store.get(); if (s && s.expires > Date.now()) { token = s.token; load().catch(e => { $('gate-msg').textContent = e.message; }); }
})();
