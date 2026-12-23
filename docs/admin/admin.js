/* 内定者ポータル 管理サイト（お客様の採用担当者用）
 * URL: admin/?c=会社コード&k=担当者キー
 * サーバーから1回で全部のデータを受け取り、保存したものだけ手元のデータに反映する。
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = Portal.esc;
  const Q = new URLSearchParams(location.search);
  const C = Q.get('c') || '', K = Q.get('k') || '';
  const KEY = `naitei-admin:${C}:${K}`;
  const WEEK = '日月火水木金土';
  const YEAR_COLORS = ['#24476b', '#8c5426', '#4d6a35', '#75456d'];

  let D = null, token = '', busy = 0;
  const S = { view: 'home', year: '', tab: { event: 'open', task: 'open', news: 'open', content: 'open' }, month: '', show: { event: 1, task: 1, news: 1, my: 1 }, sel: new Set(), only: false };

  const NOUN = { event: '予定', task: 'やること', news: 'お知らせ', content: 'コンテンツ', photo: '写真', student: '内定者' };
  const IDCOL = { event: '予定ID', task: 'タスクID', news: 'お知らせID', content: 'コンテンツID', photo: '写真ID', student: '内定者ID' };
  const DATE = { event: '日付', task: '期限', news: '掲載日' };
  const NAV = [['home', 'ホーム'], ['calendar', 'カレンダー'], 0, ['event', '予定'], ['task', 'やること'], ['news', 'お知らせ'], 0,
    ['student', '内定者'], ['progress', '対応状況'], 0, ['intro', '会社紹介'], ['settings', '設定']];

  /* ---------- 通信 ---------- */
  const mem = {};
  const store = (area, key) => ({
    get() { try { return JSON.parse(window[area].getItem(key)); } catch (e) { return mem[key] || null; } },
    set(v) { mem[key] = v; try { v ? window[area].setItem(key, JSON.stringify(v)) : window[area].removeItem(key); } catch (e) { /* 保存できない環境 */ } },
  });
  const saved = store('localStorage', KEY), support = store('sessionStorage', 'naitei-support:' + C);

  /** 失敗したときは、画面に出す文を持った Error を投げる */
  async function api(action, o) {
    let r;
    try { r = await Portal.call(Object.assign({ action, c: C, token }, o), ''); } catch (e) { throw new Error('通信に失敗しました。通信環境を確かめて、もう一度押してください。'); }
    if (r.ok) return r;
    if (r.error === 'auth') { saved.set(null); support.set(null); token = ''; D = null; gate('ログインの期限が切れました。もう一度パスワードを入れてください。'); throw new Error('もう一度ログインしてください。'); }
    throw new Error(r.error === 'message' ? r.message : '保存できませんでした。少し待ってから、もう一度押してください。');
  }
  /** ボタンを押している間は押せなくして、失敗したら文を出す */
  async function work(btn, label, fn) {
    if (btn && btn.disabled) return;
    const old = btn && btn.textContent;
    if (btn) { btn.disabled = true; if (label) btn.textContent = label; }
    busy++;
    try { return await fn(); } catch (e) { const box = btn && btn.closest('dialog') && btn.closest('dialog').querySelector('.err'); if (box) { box.textContent = e.message; box.hidden = false; box.scrollIntoView({ block: 'nearest' }); } else toast(e.message); } finally {
      busy--; if (btn) { btn.disabled = false; if (label) btn.textContent = old; }
    }
  }

  let toastT;
  const el = $('toast');
  function toast(msg, act) {
    el.textContent = msg;
    if (act) { const b = document.createElement('button'); b.type = 'button'; b.textContent = act[0]; b.onclick = act[1]; el.append(b); }
    // 開いているダイアログの上にも出るようにする
    (document.querySelector('dialog[open]') || document.body).append(el);
    el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, act ? 9000 : 3500);
  }

  /* ---------- 日付 ---------- */
  const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const add = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const md = s => { if (!s) return '日付なし'; const d = pd(s); return `${d.getFullYear() !== pd(D.today).getFullYear() ? d.getFullYear() + '/' : ''}${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）`; };
  const when = s => s ? `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))} ${s.slice(11, 16)}` : '';
  const span = i => [i['開始'], i['終了']].filter(Boolean).join('〜');

  /* ---------- 年次・宛先 ---------- */
  const yl = y => String(y).slice(2) + '卒';
  const yc = y => YEAR_COLORS[Math.max(0, D.years.map(x => x['年次']).sort().indexOf(y)) % YEAR_COLORS.length];
  const active = () => D.years.filter(y => y['状態'] === '受付中').map(y => y['年次']).sort();
  const scope = () => S.year ? [S.year] : active();
  const csv = s => String(s || '').split(',').filter(Boolean);
  const person = id => D.student.find(s => s['内定者ID'] === id);
  const usable = s => s['利用'] === '1' && s['状態'] !== '辞退' && active().includes(s['年次']);
  function hits(i, s) {
    if (i['宛先'] === '個別') return csv(i['対象者']).includes(s['内定者ID']);
    if (i['宛先'] === '年次' && !csv(i['対象年次']).includes(s['年次'])) return false;
    return (!i['対象状態'] || i['対象状態'] === s['状態']) && (!i['対象グループ'] || i['対象グループ'] === s['グループ']);
  }
  const gets = (task, s) => hits(task, s) && !(task['期限'] && task['期限'] < s['登録日時'].slice(0, 10));
  const reach = i => D.student.filter(s => usable(s) && hits(i, s));
  const people = () => D.student.filter(s => scope().includes(s['年次']));
  function inScope(i) {
    if (i['宛先'] === '共通') return true;
    const ys = i['宛先'] === '年次' ? csv(i['対象年次']) : csv(i['対象者']).map(id => (person(id) || {})['年次']);
    return ys.some(y => scope().includes(y)) || (i['宛先'] === '個別' && !ys.filter(Boolean).length);
  }
  const items = kind => D[kind].filter(inScope);
  function color(i) {
    if (i['宛先'] === '年次' && csv(i['対象年次']).length === 1) return yc(i['対象年次']);
    if (i['宛先'] === '個別') { const p = person(csv(i['対象者'])[0]); if (p) return yc(p['年次']); }
    return '#565c63';
  }
  function toTag(i) {
    const extra = [i['対象状態'] && i['対象状態'] + 'の人', i['対象グループ']].filter(Boolean).join('・');
    let t;
    if (i['宛先'] === '共通') t = '<span class="tag">共通</span>';
    else if (i['宛先'] === '年次') t = csv(i['対象年次']).map(y => `<span class="tag" style="--c:${yc(y)}">${yl(y)}</span>`).join(' ');
    else { const n = csv(i['対象者']).map(person).filter(Boolean); t = `<span class="tag solo">個別</span> <span>${esc(n.length ? n[0]['氏名'] + 'さん' + (n.length > 1 ? ` ほか${n.length - 1}人` : '') : '対象者なし')}</span>`; }
    return t + (extra ? ` <span>${esc(extra)}のみ</span>` : '');
  }
  function state(i, kind) {
    if (i['公開'] !== '1') return 'draft';
    if (i['公開開始日'] && i['公開開始日'] > D.today) return 'wait';
    if (kind === 'event' && i['日付'] < D.today) return 'past';
    if (kind === 'task' && i['期限'] && i['期限'] < add(D.today, -30)) return 'past';
    return 'open';
  }
  const stText = (i, kind) => ({ draft: '下書き', wait: md(i['公開開始日']) + 'から表示', past: '終了', open: '公開中' })[state(i, kind)];
  const chk = (s, t) => (D.checks[s['内定者ID'] + '|' + t['タスクID']] || {}).s || '未確認';
  const openTasks = () => items('task').filter(t => ['open', 'past'].includes(state(t, 'task')));

  /* ---------- 画面の枠 ---------- */
  function render() {
    if (!D) return;
    $('gate').hidden = true; $('shell').hidden = false;
    $('co').textContent = D.settings['会社名'];
    $('who').textContent = D.me.name + (D.me.support ? '' : ' さん');
    document.title = `${D.settings['会社名']}｜内定者ポータル 管理サイト`;
    if (S.year && !D.years.some(y => y['年次'] === S.year)) S.year = '';
    $('nav').innerHTML = NAV.map(n => n ? `<button type="button" data-go="${n[0]}" ${S.view === n[0] ? 'aria-current="page"' : ''}>${n[1]}</button>` : '<div class="gap"></div>').join('');
    const ys = D.years.slice().sort((a, b) => a['年次'].localeCompare(b['年次']));
    $('years').innerHTML = [['', 'すべて'], ...ys.filter(y => y['状態'] === '受付中' || S.year === y['年次']).map(y => [y['年次'], yl(y['年次']) + (y['状態'] === '終了' ? '（終了）' : '')])]
      .map(([v, t]) => `<button type="button" data-year="${v}" aria-pressed="${S.year === v}">${t}</button>`).join('');
    $('synced').textContent = `${D.now.slice(11, 16)} 時点`;
    const cur = $('nav').querySelector('[aria-current]');
    $('nav').scrollLeft = cur.offsetLeft - $('nav').clientWidth / 2 + cur.clientWidth / 2;
    const v = $('view');
    v.innerHTML = VIEWS[S.view]();
    fillImages(v);
  }
  const head = (title, sub, acts) => `<div class="head"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${acts ? `<div class="acts">${acts}</div>` : ''}</div>`;
  const newBtn = (kind, main) => `<button type="button" class="btn ${main ? 'main' : ''}" data-new="${kind}">${NOUN[kind]}を追加</button>`;

  const VIEWS = {
    home() {
      const soon = add(D.today, 14);
      const list = [...items('event').filter(e => e['日付'] >= D.today && e['日付'] <= soon).map(e => ({ d: e['日付'], k: 'event', i: e })),
        ...items('task').filter(t => t['期限'] >= D.today && t['期限'] <= soon).map(t => ({ d: t['期限'], k: 'task', i: t }))].sort((a, b) => (a.d + (a.i['開始'] || '')).localeCompare(b.d + (b.i['開始'] || '')));
      const ppl = people().filter(usable);
      const late = ppl.map(s => ({ s, t: openTasks().filter(t => gets(t, s) && t['期限'] && t['期限'] < add(D.today, 3) && chk(s, t) !== '対応済') })).filter(x => x.t.length);
      const never = ppl.filter(s => !s['前回ログイン']);
      // 1人につき1行にまとめる
      const care = ppl.map(s => ({ s, l: [...(s['前回ログイン'] ? [] : [s['発行日時'] ? 'URLを送ったあと、まだ開いていません' : 'URLをまだ発行していません']),
        ...((late.find(x => x.s === s) || { t: [] }).t.map(t => `${esc(t['タイトル'])}（${md(t['期限'])}まで・${chk(s, t)}）`))] })).filter(x => x.l.length);
      const week = items('event').filter(e => e['日付'] >= D.today && e['日付'] <= add(D.today, 6)).length;
      const drafts = ['event', 'task', 'news'].reduce((n, k) => n + items(k).filter(i => state(i, k) === 'draft').length, 0);
      const fig = (n, unit, t, go, al) => `<button type="button" data-go="${go}" class="${al && n ? 'alert' : ''}">${t}<b>${n}<small>${unit}</small></b></button>`;
      return head('今日の状況', `${md(D.today)}　内定者 ${ppl.length}人`, newBtn('event', 1) + newBtn('task') + newBtn('news')) +
        `<div class="figs">${fig(late.length, '人', '期限が近い・過ぎた', 'progress', 1)}${fig(never.length, '人', 'まだ開いていない', 'student', 1)}${fig(week, '件', '7日以内の予定', 'calendar')}${fig(drafts, '件', '下書きのまま', S.view === 'home' && items('event').some(i => state(i, 'event') === 'draft') ? 'event:draft' : items('task').some(i => state(i, 'task') === 'draft') ? 'task:draft' : 'news:draft')}</div>
        <div class="two"><section><h2>これから2週間</h2><div class="rows">${list.map(x => `<button type="button" class="row day" data-edit="${x.k}:${x.i[IDCOL[x.k]]}"><time>${md(x.d)}</time><span>${x.k === 'task' ? '期限：' : ''}${esc(x.i['タイトル'])}<br><small>${x.k === 'event' ? esc([span(x.i), x.i['場所']].filter(Boolean).join('　')) : `${done(x.i)}が完了`}${state(x.i, x.k) === 'draft' ? '　下書き' : ''}</small></span><span>${toTag(x.i)}</span></button>`).join('') || '<p class="none">予定も期限もありません。</p>'}</div></section>
        <section><h2>声をかけたい人</h2><div class="rows">${care.map(({ s, l }) => `<button type="button" class="row" data-person="${s['内定者ID']}"><span><b>${esc(s['氏名'])}</b>さん　<span class="tag" style="--c:${yc(s['年次'])}">${yl(s['年次'])}</span></span><small>${l.join('<br>')}</small></button>`).join('') || '<p class="none">いまはいません。</p>'}</div></section></div>`;
    },

    calendar() {
      if (!S.month) S.month = D.today.slice(0, 7);
      const first = pd(S.month + '-01');
      const start = add(S.month + '-01', -first.getDay());
      const by = {};
      const put = (d, h, o) => { if (d) (by[d] = by[d] || []).push({ h, o }); };
      const chip = (k, i, pre, t) => `<button type="button" class="chip ${state(i, k) === 'draft' ? 'draft' : ''}" style="--c:${color(i)}" data-edit="${k}:${i[IDCOL[k]]}" title="${esc(i['タイトル'])}"><i>${pre}</i> <b>${esc(i['タイトル'])}</b>${t}</button>`;
      const sfx = i => i['宛先'] === '共通' ? ' <i>共通</i>' : i['宛先'] === '個別' ? ' <i>個別</i>' : ` <i>${csv(i['対象年次']).map(yl).join('・')}</i>`;
      if (S.show.event) items('event').forEach(e => put(e['日付'], chip('event', e, e['開始'], sfx(e)), '1' + e['開始']));
      if (S.show.task) items('task').forEach(t => put(t['期限'], chip('task', t, '期限', sfx(t)), '2'));
      if (S.show.news) items('news').forEach(n => put(n['公開開始日'] || n['掲載日'], chip('news', n, 'お知らせ', sfx(n)), '3'));
      if (S.show.my) D.myEvents.forEach(m => { const s = person(m['内定者ID']); if (s && scope().includes(s['年次'])) put(m['日付'], `<button type="button" class="chip my" style="--c:${yc(s['年次'])}" data-my="${m['予定ID']}"><i>${m['開始']}</i> ${esc(s['氏名'])}さん ${esc(m['内容'])}</button>`, '4' + m['開始']); });
      Object.values(by).forEach(l => l.sort((a, b) => a.o.localeCompare(b.o)));
      const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
      const n = Math.ceil((first.getDay() + last) / 7) * 7;
      let cells = '', agenda = '';
      for (let k = 0; k < n; k++) {
        const d = add(start, k), dt = pd(d), on = d.slice(0, 7) === S.month, l = by[d] || [];
        cells += `<div class="cell ${on ? '' : 'off'} ${d === D.today ? 'today' : ''}"><button type="button" class="n ${dt.getDay() === 0 ? 'sun' : dt.getDay() === 6 ? 'sat' : ''}" data-day="${d}" aria-label="${md(d)}に追加">${dt.getDate()}</button>${l.map(x => x.h).join('')}</div>`;
        if (on && l.length) agenda += `<div class="row"><b>${md(d)}</b>${l.map(x => x.h).join('')}</div>`;
      }
      const box = (k, t) => `<label class="check"><input type="checkbox" data-show="${k}" ${S.show[k] ? 'checked' : ''}>${t}</label>`;
      return head('カレンダー', '日付の数字を押すと、その日に予定ややることを追加できます。') +
        `<div class="cal-h"><h2>${first.getFullYear()}年${first.getMonth() + 1}月</h2><div class="acts"><button type="button" class="btn small" data-month="-1">前の月</button><button type="button" class="btn small" data-month="0">今月</button><button type="button" class="btn small" data-month="1">次の月</button></div></div>
        <div><div>${box('event', '予定')}${box('task', 'やることの期限')}${box('news', 'お知らせ')}${box('my', '内定者が入れた予定')}</div>
        <p class="legend"><span class="tag">共通</span>${scope().map(y => `<span class="tag" style="--c:${yc(y)}">${yl(y)}</span>`).join('')}<span>点線の枠は下書き（内定者には見えません）</span></p></div>
        <div><div class="cal">${[...WEEK].map((w, k) => `<div class="w ${k === 0 ? 'sun' : k === 6 ? 'sat' : ''}">${w}</div>`).join('')}${cells}</div><div class="agenda rows">${agenda || '<p class="none">この月は何もありません。</p>'}</div></div>`;
    },

    event: () => listView('event', '顔合わせや研修など、日時の決まったものです。'),
    task: () => listView('task', '提出や回答など、内定者にしてほしいことです。'),
    news: () => listView('news', '予定ややること以外の連絡です。'),

    student() {
      const l = people().sort((a, b) => (a['状態'] === '辞退') - (b['状態'] === '辞退') || a['年次'].localeCompare(b['年次']) || a['内定者ID'].localeCompare(b['内定者ID']));
      const yet = l.filter(s => usable(s) && !s['発行日時']);
      S.sel = new Set([...S.sel].filter(id => l.some(s => s['内定者ID'] === id)));
      return head('内定者', 'ここでURLとパスワードを発行し、LINEなどで本人に送ります。', '<button type="button" class="btn main" data-act="bulkAdd">内定者を追加</button>') +
        (l.length ? `<div class="bulk"><span id="selcount">${S.sel.size}人を選択中</span><button type="button" class="btn small main" data-act="issue">選んだ人のURL・パスワードを発行</button>${yet.length ? `<button type="button" class="text" data-act="selYet">まだ発行していない${yet.length}人を選ぶ</button>` : ''}</div>
        <table class="people"><thead><tr><th><input type="checkbox" data-act="selAll" aria-label="全員を選ぶ"></th><th>氏名</th><th>年次</th><th>状態</th><th>グループ</th><th>URLの発行</th><th>最後に開いた日</th><th></th></tr></thead><tbody>${l.map(s => {
          const id = s['内定者ID'];
          return `<tr><td><input type="checkbox" data-sel="${id}" ${S.sel.has(id) ? 'checked' : ''} ${usable(s) ? '' : 'disabled'} aria-label="${esc(s['氏名'])}さんを選ぶ"></td><td><button type="button" class="nm" data-edit="student:${id}">${esc(s['氏名'])}</button></td><td><span class="tag" style="--c:${yc(s['年次'])}">${yl(s['年次'])}</span></td><td>${esc(s['状態'])}${s['状態'] !== '辞退' && s['利用'] !== '1' ? '（停止中）' : ''}</td><td>${esc(s['グループ'])}</td><td data-l="URLの発行">${s['発行日時'] ? when(s['発行日時']) : '<span class="st draft">まだ</span>'}</td><td data-l="最後に開いた日">${s['前回ログイン'] ? when(s['前回ログイン']) : s['発行日時'] ? '<span class="st draft">まだ開いていない</span>' : '—'}${s.locked ? '<br><span class="st draft">15分ロック中</span>' : ''}</td><td><button type="button" class="btn small" data-preview="${id}">画面を見る</button></td></tr>`;
        }).join('')}</tbody></table>` : '<p class="none">内定者がまだいません。「内定者を追加」から登録してください。</p>');
    },

    progress() {
      const t = openTasks().sort((a, b) => (b['期限'] || '9').localeCompare(a['期限'] || '9'));
      let ppl = people().filter(usable);
      if (S.only) ppl = ppl.filter(s => t.some(x => gets(x, s) && chk(s, x) !== '対応済'));
      return head('対応状況', '内定者が「確認した」「対応した」を押すと、ここに出ます。') +
        `<div><label class="check"><input type="checkbox" data-act="only" ${S.only ? 'checked' : ''}>終わっていない人だけ表示</label></div>` +
        (t.length && ppl.length ? `<div class="scroll"><table class="matrix"><thead><tr><th>内定者</th>${t.map(x => `<th>${esc(x['タイトル'])}<small>${x['期限'] ? md(x['期限']) + 'まで' : '期限なし'}</small><small>${done(x)}が完了</small></th>`).join('')}</tr></thead><tbody>${ppl.map(s => `<tr><th>${esc(s['氏名'])}<br><span class="tag" style="--c:${yc(s['年次'])}">${yl(s['年次'])}</span></th>${t.map(x => {
          if (!gets(x, s)) return '<td class="dn">対象外</td>';
          const c = chk(s, x), at = (D.checks[s['内定者ID'] + '|' + x['タスクID']] || {}).at;
          const late = c !== '対応済' && x['期限'] && x['期限'] < D.today;
          return `<td class="${{ '未確認': 'd0', '確認済': 'd1', '対応済': 'd2' }[c]} ${late ? 'late' : ''}">${c === '対応済' ? '完了' : c}${late ? '（期限切れ）' : ''}${at ? `<br><small>${when(at)}</small>` : ''}</td>`;
        }).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="none">表示するものがありません。</p>');
    },

    intro() {
      return head('会社紹介', '内定者サイトの「会社を知る」に出ます。年次に関係なく全員に見えます（記事・動画は宛先を選べます）。') +
        `<section class="block"><div class="head"><h2>写真</h2><label class="btn small">写真を追加<input type="file" accept="image/*" multiple hidden data-act="addPhotos"></label></div>
        ${D.photo.length ? `<div class="photos">${D.photo.map(p => `<div class="photo"><img data-img="${p['画像']}" alt="${esc(p['キャプション'])}"><span>${esc(p['キャプション']) || '<span class="note">説明なし</span>'}</span><span class="acts" style="justify-content:flex-start"><span class="st ${p['公開'] === '1' ? 'open' : 'draft'}">${p['公開'] === '1' ? '公開中' : '非公開'}</span><button type="button" class="text" data-edit="photo:${p['写真ID']}">直す</button></span></div>`).join('')}</div><p class="note">内定者サイトに出るのは、公開中の写真のうち10枚までです。</p>` : '<p class="note">職場の写真を3〜5枚入れるのがおすすめです。横長の写真がきれいに見えます。</p>'}</section>
        <section class="block"><div class="head"><h2>動画・記事・外部リンク</h2>${newBtn('content')}</div><div>${D.content.map(c => itemRow('content', c)).join('') || '<p class="note">社長のメッセージ動画や、先輩社員のインタビュー記事などを載せられます。</p>'}</div></section>
        <form class="block" data-settings><h2>公式サイト・SNS</h2><p class="note">URLを入れたものだけが表示されます。</p><div class="grid2">${D.linkTypes.map(k => fld('リンク_' + k, k, D.settings['リンク_' + k] || '', 'url')).join('')}</div>${saveBar}</form>`;
    },

    settings() {
      const s = D.settings;
      const endable = D.years.slice().sort((a, b) => b['年次'].localeCompare(a['年次']));
      return head('設定') +
        `<section class="block"><div class="head"><div><h2>年次</h2><p>年次を増やすと、27卒と28卒のように並行して案内できます。</p></div><button type="button" class="btn small" data-act="yearAdd">年次を追加</button></div><div>${endable.map(y => `<div class="line"><div><span class="tag" style="--c:${yc(y['年次'])}">${yl(y['年次'])}</span>　<b>${esc(y['ポータル名'])}</b><br><small class="note">${D.student.filter(p => p['年次'] === y['年次']).length}人　${y['状態'] === '終了' ? '終了（内定者サイトは開けません）' : '受付中'}</small></div><div class="acts"><button type="button" class="btn small" data-yearedit="${y['年次']}">名前を直す</button><button type="button" class="btn small ${y['状態'] === '終了' ? '' : 'danger'}" data-yearstate="${y['年次']}">${y['状態'] === '終了' ? '受付中に戻す' : 'この年次を終了'}</button>${y['状態'] === '終了' ? `<button type="button" class="text" data-year="${y['年次']}">記録を見る</button>` : ''}</div></div>`).join('')}</div></section>
        <section class="block"><div class="head"><div><h2>担当者</h2><p>管理サイトを使う人です。1人ずつURLとパスワードが違います。</p></div><button type="button" class="btn small" data-act="memberAdd">担当者を追加</button></div><div>${D.admins.map(a => `<div class="line"><div><b>${esc(a['氏名'])}</b>${a['担当者ID'] === D.me.id ? '（あなた）' : ''}<br><small class="note">${a['利用'] === '1' ? (a['前回ログイン'] ? '最後のログイン ' + when(a['前回ログイン']) : 'まだログインしていません') : '停止中'}</small></div><div class="acts"><button type="button" class="btn small" data-member="issue:${a['担当者ID']}">パスワードを作り直す</button>${a['担当者ID'] === D.me.id ? '' : a['利用'] === '1' ? `<button type="button" class="btn small danger" data-member="stop:${a['担当者ID']}">停止</button>` : ''}</div></div>`).join('')}</div></section>
        <form class="block" data-settings><h2>会社名・見た目</h2><div class="grid2">${fld('会社名', '会社名', s['会社名'])}${fld('問い合わせ先の表示', '問い合わせ先', s['問い合わせ先の表示'], 'text', 'ログイン画面に「〇〇までご連絡ください」と出ます')}
          <label class="f"><span>デザイン</span><select name="テンプレート">${['スタンダード', 'やわらか', 'きちんと'].map(o => `<option ${s['テンプレート'] === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
          <label class="f"><span>テーマの色</span><input type="color" name="テーマ色" value="${esc(s['テーマ色'])}"></label></div>
          <div class="f"><span>一番上の写真</span>${picker('トップ写真', s['トップ写真'])}<small>なければ、テーマの色の背景になります。</small></div>${saveBar}</form>
        <form class="block" data-settings><h2>表示のしかた</h2><div class="grid2">${fld('お知らせの表示件数', 'お知らせを最初に何件出すか', s['お知らせの表示件数'], 'number')}${fld('期限が近い表示（日）', '期限の何日前から目立たせるか', s['期限が近い表示（日）'], 'number')}${fld('ログイン保持日数', 'パスワードを入れ直さずに使える日数', s['ログイン保持日数'], 'number')}${fld('自分の予定の選択肢', '内定者が追加できる予定の種類', s['自分の予定の選択肢'], 'text', '「,」で区切ります')}</div>
          <label class="check"><input type="checkbox" name="自分の予定の追加" ${s['自分の予定の追加'] === '1' ? 'checked' : ''}>内定者が自分で予定（インターンの出勤など）を追加できる</label>${saveBar}</form>
        <form class="block" data-settings><h2>内定者サイトの言葉</h2><p class="note">空欄にすると、うすい文字の言葉が使われます。{名前} は本人の名前に置き換わります。</p>
          <label class="f"><span>URLを送るときの案内文<small>　{名前} {URL} {パスワード} は自動で入ります</small></span><textarea name="言葉_発行メッセージ" rows="8" placeholder="${esc(D.texts['発行メッセージ'])}">${esc(s['言葉_発行メッセージ'] || '')}</textarea></label>
          <div class="grid2">${Object.keys(D.texts).filter(k => k !== '発行メッセージ').map(k => fld('言葉_' + k, k.replace('_', '：'), s['言葉_' + k] || '', 'text', '', D.texts[k])).join('')}</div>${saveBar}</form>`;
    },
  };
  const saveBar = '<div class="acts"><button type="submit" class="btn main">保存する</button></div>';
  const fld = (name, label, v, type = 'text', help = '', ph = '') => `<label class="f"><span>${esc(label)}</span><input type="${type}" name="${esc(name)}" value="${esc(v)}" placeholder="${esc(ph)}" ${type === 'number' ? 'min="1" max="999"' : ''}>${help ? `<small>${help}</small>` : ''}</label>`;
  function done(t) { const l = D.student.filter(s => usable(s) && scope().includes(s['年次']) && gets(t, s)); return `${l.filter(s => chk(s, t) === '対応済').length}/${l.length}人`; }

  /* ---------- 予定・やること・お知らせの一覧 ---------- */
  function listView(kind, sub) {
    const all = items(kind), tab = S.tab[kind];
    const pick = { open: i => ['open', 'wait'].includes(state(i, kind)), draft: i => state(i, kind) === 'draft', past: i => state(i, kind) === 'past' };
    const dk = DATE[kind], asc = kind !== 'news' && tab !== 'past';
    const l = all.filter(pick[tab]).sort((a, b) => (asc ? 1 : -1) * (a[dk] || '9999').localeCompare(b[dk] || '9999'));
    const tb = (k, t) => `<button type="button" role="tab" aria-selected="${tab === k}" data-tab="${kind}:${k}">${t}（${all.filter(pick[k]).length}）</button>`;
    return head(NOUN[kind], sub, newBtn(kind, 1)) + `<div><div class="tabs" role="tablist">${tb('open', '公開中')}${tb('draft', '下書き')}${kind === 'news' ? '' : tb('past', '終わったもの')}</div>${l.map(i => itemRow(kind, i)).join('') || `<p class="none">${tab === 'draft' ? '下書きはありません。' : 'まだありません。'}</p>`}</div>`;
  }
  function itemRow(kind, i) {
    const id = i[IDCOL[kind]], st = state(i, kind), dk = DATE[kind];
    return `<article class="item"><time>${dk ? (kind === 'task' && !i[dk] ? '期限なし' : md(i[dk])) : esc(i['種類'])}<small>${kind === 'event' ? span(i) : kind === 'task' && i[dk] ? 'まで' : ''}</small></time>
      <div><button type="button" class="t" data-edit="${kind}:${id}">${esc(i['タイトル'])}</button><div class="m"><span class="st ${st}">${stText(i, kind)}</span><span>${toTag(i)}</span>${kind === 'task' && st !== 'draft' ? `<span>${done(i)}が完了</span>` : ''}${i['固定'] === '1' ? '<span>一番上に固定</span>' : ''}${i['場所'] ? `<span>${esc(i['場所'])}</span>` : ''}</div></div>
      <div class="acts"><button type="button" class="btn small" data-edit="${kind}:${id}">編集</button><button type="button" class="btn small" data-dup="${kind}:${id}">複製</button></div></article>`;
  }

  /* ---------- 写真・ファイル ---------- */
  const loadFile = fid => Portal.file(`${C}:${fid}`, () => api('adminFile', { fid }));
  function fillImages(root) { root.querySelectorAll('img[data-img]').forEach(async el => { if (el.dataset.img) try { el.src = (await loadFile(el.dataset.img)).url; } catch (e) { el.alt = '写真を読み込めませんでした'; } }); }
  const picker = (name, fid) => `<div class="pick" data-pick><input type="hidden" name="${name}" value="${esc(fid || '')}">${fid ? `<img data-img="${esc(fid)}" alt="いまの写真">` : ''}<label class="btn small">${fid ? '写真を変える' : '写真を選ぶ'}<input type="file" accept="image/*" hidden data-act="pickPhoto"></label>${fid ? '<button type="button" class="text" data-act="pickClear">外す</button>' : ''}</div>`;

  /** 写真は長いほうを1600pxに縮めてから送る。PDFはそのまま送る */
  async function upload(file) {
    let blob = file, name = file.name;
    if (/^image\//.test(file.type) || /\.(heic|heif)$/i.test(name)) {
      let img;
      try { img = await createImageBitmap(file); } catch (e) { throw new Error(`「${name}」を読み込めませんでした。JPG か PNG の写真にしてください。`); }
      const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .85)); name = name.replace(/\.\w+$/, '') + '.jpg';
    } else if (file.type !== 'application/pdf') throw new Error('添付できるのは、写真と PDF です。Word や Excel は PDF にしてから選んでください。');
    if (blob.size > 5 * 1024 * 1024) throw new Error(`「${name}」は5MBを超えています。小さくしてから選んでください。`);
    const data = await new Promise((ok, ng) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = ng; r.readAsDataURL(blob); });
    const r = await api('adminUpload', { name, mime: blob.type, data });
    D.files.push(r.file);
    return r.file;
  }

  /* ---------- 入力画面 ---------- */
  let E = null; // { kind, item, base, dirty }
  const linkList = text => String(text || '').split('\n').filter(Boolean).map(l => { const i = l.lastIndexOf('|'), u = l.slice(i + 1), m = /^file:(F\d+)$/.exec(u); return m ? { label: l.slice(0, i), fid: m[1] } : { label: l.slice(0, i), url: u }; });
  const linkRow = l => `<div class="lk" data-lk ${l.fid ? `data-fid="${l.fid}"` : ''}><input class="in" data-l="label" value="${esc(l.label)}" placeholder="ボタンの文字（例：出欠フォーム）" aria-label="ボタンの文字">${l.fid ? `<span class="file">添付：${esc((D.files.find(f => f.id === l.fid) || {}).name)}</span>` : `<input class="in" data-l="url" type="url" value="${esc(l.url)}" placeholder="https://" aria-label="URL">`}<button type="button" class="text" data-act="lkDel">外す</button></div>`;

  function edit(kind, item, isNew) {
    const i = Object.assign({}, item);
    E = { kind, item: i, isNew, base: isNew ? undefined : item['更新日時'], dirty: false };
    const v = k => esc(i[k] || '');
    const text = (k, label, o = {}) => `<label class="f"><span>${label || k}${o.help ? `<small>　${o.help}</small>` : ''}</span><input name="${k}" type="${o.type || 'text'}" value="${v(k)}" maxlength="${o.max || 100}" placeholder="${o.ph || ''}" ${o.list ? `list="${o.list}"` : ''}></label>`;
    const area = (k, label, ph) => `<label class="f"><span>${label}</span><textarea name="${k}" rows="6" placeholder="${ph || ''}">${v(k)}</textarea></label>`;
    const sel = (k, label, opts) => `<label class="f"><span>${label}</span><select name="${k}">${opts.map(o => { const [val, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${i[k] === val ? 'selected' : ''}>${esc(t)}</option>`; }).join('')}</select></label>`;
    const links = `<div class="f"><span>リンク・添付ファイル</span><div id="lks">${linkList(i['リンク']).map(linkRow).join('')}</div><div class="acts" style="justify-content:flex-start"><button type="button" class="btn small" data-act="lkAdd">リンクを追加</button><label class="btn small">PDF・写真を添付<input type="file" accept="application/pdf,image/*" hidden data-act="lkFile"></label></div></div>`;
    const groups = [...new Set(D.student.map(s => s['グループ']).filter(Boolean))];
    const glist = `<datalist id="groups">${groups.map(g => `<option value="${esc(g)}">`).join('')}</datalist>`;
    const B = {
      event: () => text('タイトル', '予定の名前', { ph: '例：内定者顔合わせ' }) + `<div class="cols">${text('日付', '', { type: 'date' })}${text('開始', '開始', { type: 'time' })}${text('終了', '終了', { type: 'time' })}</div>` + text('場所', '場所', { max: 200, ph: '例：本社 5F 会議室、オンライン' }) + area('詳細', '詳しい内容', '持ち物や服装など') + links,
      task: () => text('タイトル', 'してほしいこと', { ph: '例：入社承諾書の提出' }) + `<div class="grid2">${text('期限', '期限', { type: 'date', help: 'なければ空欄' })}${sel('完了の条件', '完了のしかた', [['対応したで完了', '「確認した」→「対応した」の2段階'], ['確認したで完了', '「確認した」だけ（読むだけのもの）']])}</div>` + area('説明', '説明', 'やり方や注意点など') + links,
      news: () => text('タイトル', 'タイトル', { ph: '例：集合場所が変わりました' }) + text('掲載日', '掲載日', { type: 'date' }) + area('本文', '本文', '空の行を入れると、段落が分かれます') + links + `<label class="check"><input type="checkbox" name="固定" ${i['固定'] === '1' ? 'checked' : ''}>一番上に固定する（1件だけ。複数あるときは新しいもの）</label>`,
      content: () => sel('種類', '種類', ['記事', '動画', '外部リンク']) + text('タイトル', 'タイトル') + text('補足', '短い補足', { max: 60, ph: '例：3分、2024年入社' }) + text('URL', 'URL', { type: 'url', max: 2000, help: '動画はYouTubeのURL', ph: 'https://' }) + area('本文', '記事の本文') + `<div class="f"><span>一覧に出す写真<small>　YouTubeは自動で出ます</small></span>${picker('サムネイル', i['サムネイル'])}</div>`,
      photo: () => `<div class="f"><span>写真</span>${picker('画像', i['画像'])}</div>` + text('キャプション', '写真の説明', { max: 60, ph: '例：月1回の勉強会' }) + `<label class="check"><input type="checkbox" name="公開" ${i['公開'] === '1' ? 'checked' : ''}>内定者サイトに出す</label>`,
      student: () => text('氏名', '氏名', { max: 60 }) + text('表示名', '画面での呼び名', { max: 60, help: '空欄なら氏名' }) + `<div class="grid2">${sel('年次', '年次', D.years.map(y => [y['年次'], yl(y['年次'])]))}${sel('状態', '状態', ['未承諾', '承諾済', '辞退'])}</div>` + text('グループ', 'グループ', { max: 40, help: '例：インターン、東京勤務。案内をしぼるときに使います', list: 'groups' }) + glist + `<label class="check"><input type="checkbox" name="利用" ${i['利用'] === '1' ? 'checked' : ''}>内定者サイトを開けるようにする</label><p class="note">状態を「辞退」にして保存すると、すぐに開けなくなります。</p>` + area('メモ', 'メモ（内定者には見えません）'),
    };
    const target = ['event', 'task', 'news', 'content'].includes(kind);
    const pub = i['公開'] === '1';
    $('editor').innerHTML = `<form novalidate><div class="sheet-h"><h2>${NOUN[kind]}を${isNew ? '追加' : '編集'}</h2><button type="button" class="text" data-act="close">閉じる</button></div><div class="sheet-b">${B[kind]()}${target ? toBox(i, glist) : ''}${!isNew && i['更新者'] ? `<p class="note">最後の変更：${esc(i['更新者'])}　${when(i['更新日時'])}</p>` : ''}</div>
      <div class="sheet-f"><p class="err" role="alert" hidden></p><div class="acts">${isNew ? '' : '<button type="button" class="btn danger left" data-act="del">削除</button>'}${target
        ? pub ? '<button type="button" class="btn" data-save="0">公開をやめる</button><button type="button" class="btn main" data-save="1">変更を保存</button>' : '<button type="button" class="btn" data-save="0">下書きで保存</button><button type="button" class="btn main" data-save="1" id="pubbtn">公開する</button>'
        : '<button type="button" class="btn main" data-save="">保存する</button>'}</div></div></form>`;
    fillImages($('editor'));
    if (!$('editor').open) $('editor').showModal();
    if (target) drawTo();
    const f = $('editor').querySelector('input:not([type=hidden]):not([type=file])'); if (isNew && f) f.focus();
  }

  function toBox(i, glist) {
    const act = active(), ys = csv(i['対象年次']);
    const kind = (k, t, sub) => `<label><span><input type="radio" name="宛先" value="${k}" ${i['宛先'] === k ? 'checked' : ''}>${t}</span><small>${sub}</small></label>`;
    return `<fieldset class="to"><legend>だれに送りますか</legend><div class="kinds">${kind('共通', '共通', 'すべての年次の全員')}${kind('年次', '年次ごと', act.map(yl).join('・') + 'から選ぶ')}${kind('個別', '個別', '名前で選ぶ')}</div>
      <div data-to="年次">${D.years.slice().sort((a, b) => a['年次'].localeCompare(b['年次'])).filter(y => y['状態'] === '受付中' || ys.includes(y['年次'])).map(y => `<label class="check"><input type="checkbox" name="対象年次" value="${y['年次']}" ${ys.includes(y['年次']) ? 'checked' : ''}>${yl(y['年次'])}</label>`).join('')}</div>
      <div data-to="個別" class="plist">${D.student.filter(s => usable(s) || csv(i['対象者']).includes(s['内定者ID'])).map(s => `<label class="check"><input type="checkbox" name="対象者" value="${s['内定者ID']}" ${csv(i['対象者']).includes(s['内定者ID']) ? 'checked' : ''}>${esc(s['氏名'])}（${yl(s['年次'])}）</label>`).join('') || '内定者がまだいません'}</div>
      <details data-to="共通 年次" ${i['対象状態'] || i['対象グループ'] ? 'open' : ''}><summary>さらにしぼる（承諾済の人だけ、など）</summary><div class="grid2" style="margin-top:8px"><label class="f"><span>状態</span><select name="対象状態"><option value="">しぼらない</option>${['承諾済', '未承諾'].map(o => `<option ${i['対象状態'] === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label><label class="f"><span>グループ</span><input name="対象グループ" list="groups" maxlength="40" value="${esc(i['対象グループ'])}"></label></div></details>
      <p class="reach" id="reach" aria-live="polite"></p>${glist}</fieldset>
      <label class="f"><span>表示を始める日<small>　空欄なら、公開したらすぐ表示</small></span><input type="date" name="公開開始日" value="${esc(i['公開開始日'])}"></label>`;
  }
  /** 宛先の選び方に合わせて、選ぶ欄と届く人数を出し直す */
  function drawTo() {
    const i = readForm();
    $('editor').querySelectorAll('[data-to]').forEach(el => { el.hidden = !el.dataset.to.split(' ').includes(i['宛先']); });
    const l = reach(Object.assign({}, i, { '対象年次': i['対象年次'].join(','), '対象者': i['対象者'].join(',') }));
    $('reach').innerHTML = i['宛先'] ? `届く人：${l.length}人 <small>${esc(l.slice(0, 6).map(s => s['氏名']).join('、'))}${l.length > 6 ? ' ほか' : ''}</small>` : '宛先を選んでください';
    if ($('pubbtn')) $('pubbtn').textContent = i['宛先'] ? `公開する（${l.length}人）` : '公開する';
  }
  function readForm() {
    const f = $('editor').querySelector('form'), o = Object.assign({}, E.item);
    ['対象年次', '対象者'].forEach(k => { if (f.elements['宛先']) o[k] = [...f.querySelectorAll(`[name="${k}"]:checked`)].map(x => x.value); });
    f.querySelectorAll('[name]').forEach(el => {
      if (el.name === '対象年次' || el.name === '対象者') return;
      if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; } else o[el.name] = el.type === 'checkbox' ? el.checked : el.value;
    });
    if ($('lks')) o['リンク'] = [...f.querySelectorAll('[data-lk]')].map(r => ({ label: r.querySelector('[data-l=label]').value, fid: r.dataset.fid, url: r.dataset.fid ? undefined : r.querySelector('[data-l=url]').value }));
    return o;
  }
  function put(kind, item) { const k = IDCOL[kind], n = D[kind].findIndex(x => x[k] === item[k]); if (n < 0) D[kind].push(item); else D[kind][n] = item; }

  function save(btn) {
    return work(btn, '保存中…', async () => {
      const { kind, base, isNew } = E, item = readForm(), was = E.item['公開'] === '1';
      if (btn.dataset.save !== '') item['公開'] = btn.dataset.save === '1';
      const r = await api('adminSave', { kind, item, base });
      put(kind, r.item);
      E = null; $('editor').close();
      if (S.tab[kind] && r.item['公開'] !== undefined) S.tab[kind] = ({ draft: 'draft', past: 'past' })[state(r.item, kind)] || 'open';
      render();
      if (item['公開'] === true && !was && kind !== 'photo') toast(state(r.item, kind) === 'wait' ? '予約しました。' : `公開しました（${reach(r.item).length}人に表示）。`, ['LINEで送る文をコピー', () => { Portal.copy(`内定者ポータルを更新しました。\n「${r.item['タイトル']}」をご確認ください。`); toast('コピーしました'); }]);
      else toast(kind === 'student' && isNew ? '追加しました' : '保存しました');
    });
  }
  function closeEditor(btn) {
    if (E && E.dirty && !arm(btn, '入力を捨てて閉じる')) return;
    E = null; $('editor').close();
  }
  /** 取り消せない操作は、2回押して実行する */
  function arm(btn, label) {
    if (btn.dataset.armed) return true;
    const old = btn.textContent;
    btn.dataset.armed = '1'; btn.classList.add('armed'); btn.textContent = label;
    setTimeout(() => { delete btn.dataset.armed; btn.classList.remove('armed'); if (!btn.disabled) btn.textContent = old; }, 5000);
    return false;
  }

  function blank(kind, date) {
    const year = S.year && active().includes(S.year) ? S.year : '';
    const o = { '宛先': year ? '年次' : active().length > 1 ? '' : '共通', '対象年次': year, 'リンク': '' };
    if (kind === 'news') o['掲載日'] = date || D.today; else if (DATE[kind]) o[DATE[kind]] = date || '';
    if (kind === 'task') o['完了の条件'] = '対応したで完了';
    if (kind === 'content') Object.assign(o, { '種類': '記事', '宛先': '共通', '対象年次': '' });
    return o;
  }

  /* ---------- 小さい画面（確認・発行の結果など） ---------- */
  function modal(html, wide) { const m = $('modal'); m.className = 'modal' + (wide ? ' wide' : ''); m.innerHTML = html; if (!m.open) m.showModal(); m.scrollTop = 0; return m; }
  const closeBtn = t => `<button type="button" class="btn" data-act="mclose">${t || '閉じる'}</button>`;

  function askIssue() {
    const l = [...S.sel].map(person);
    if (!l.length) { toast('発行する人の左の四角を選んでください'); return; }
    const re = l.filter(s => s['発行日時']);
    modal(`<h2>${l.length}人のURLとパスワードを発行します</h2><p>${esc(l.map(s => s['氏名']).join('、'))}</p>${re.length ? `<p class="warnbox"><b>${esc(re.map(s => s['氏名']).join('、'))}さんは発行済みです。</b>発行し直すと、前のパスワードは使えなくなります。URLは変わりません。</p>` : ''}<p class="err" hidden></p><div class="acts">${closeBtn('やめる')}<button type="button" class="btn main" data-act="issueGo">発行する</button></div>`);
  }
  function showIssued(list) {
    modal(`<h2>案内文ができました</h2><p class="warnbox">パスワードは、この画面でしか確認できません。閉じる前に、1人ずつコピーして本人に送ってください。</p>${list.map((x, n) => `<div class="issued"><h3>${esc(x.name)}さん</h3><textarea readonly id="iss${n}" aria-label="${esc(x.name)}さんへの案内文">${esc(x.text)}</textarea><button type="button" class="btn small main" data-copy="iss${n}">コピー</button></div>`).join('')}<div class="acts"><button type="button" class="btn" data-act="mcloseArm">送り終わったので閉じる</button></div>`);
  }
  function showMember(x) {
    showIssued([{ name: x.name, text: `内定者ポータルの管理サイトです。\n\nURL：${x.url}\nパスワード：${x.password}` }]);
  }

  function bulkAdd() {
    const act = active();
    if (!act.length) { toast('先に「設定」で年次を追加してください'); return; }
    modal(`<h2>内定者を追加</h2><p>1行に1人ずつ、氏名を入れてください。Excel の列をそのまま貼り付けることもできます。</p>
      <label class="f"><span>氏名<small>　グループも入れるときは「氏名,グループ」</small></span><textarea id="b-names" rows="7" placeholder="山田 花子&#10;佐藤 健,インターン"></textarea></label>
      <div class="grid2"><label class="f"><span>年次</span><select id="b-year">${act.map(y => `<option value="${y}" ${S.year === y ? 'selected' : ''}>${yl(y)}</option>`).join('')}</select></label><label class="f"><span>状態</span><select id="b-state"><option>未承諾</option><option>承諾済</option></select></label></div>
      <p class="reach" id="b-count"></p><p class="note">住所・電話番号・学校名は入れないでください。登録しただけでは、本人には何も送られません。</p><p class="err" hidden></p><div class="acts">${closeBtn('やめる')}<button type="button" class="btn main" data-act="bulkGo">追加する</button></div>`);
    $('b-names').addEventListener('input', bulkCount); $('b-year').addEventListener('change', bulkCount); $('b-names').focus();
  }
  // 区切りはタブ・カンマ・読点。氏名の間の空白は、区切りとして扱わない
  const bulkRows = () => $('b-names').value.split(/\r?\n/).map(l => l.split(/[\t,，、]/).map(x => x.trim())).map(p => ({ name: p[0], group: p[1] || '' })).filter(r => r.name && !/^(氏名|名前|お名前)$/.test(r.name));
  function bulkCount() {
    const n = s => s.normalize('NFKC').replace(/\s/g, ''), r = bulkRows(), y = $('b-year').value;
    const dup = r.filter((x, k) => r.findIndex(z => n(z.name) === n(x.name)) < k || D.student.some(s => s['年次'] === y && n(s['氏名']) === n(x.name)));
    $('b-count').innerHTML = `${r.length}人を追加します${dup.length ? `<br><small class="err">同じ名前があります：${esc(dup.map(x => x.name).join('、'))}（同姓同名でなければ消してください）</small>` : ''}`;
  }

  function yearAdd() {
    const have = D.years.map(y => y['年次']).sort(), next = have.length ? Number(have[have.length - 1]) + 1 : pd(D.today).getFullYear() + 1;
    const opts = []; for (let y = next - 4; y <= next + 3; y++) if (!have.includes(String(y))) opts.push(String(y));
    modal(`<h2>年次を追加</h2><div class="grid2"><label class="f"><span>卒業する年</span><select id="y-year">${opts.map(y => `<option value="${y}" ${Number(y) === next ? 'selected' : ''}>${y}年卒（${yl(y)}）</option>`).join('')}</select></label>
      <label class="f"><span>前の年次から写す</span><select id="y-from"><option value="">写さない</option>${have.slice().reverse().map(y => `<option value="${y}">${yl(y)}あての案内を写す</option>`).join('')}</select></label></div>
      <p class="note">写すと、その年次あての予定・やること・お知らせが下書きで入ります。日付は、27卒から28卒なら1年後にずれます。曜日は変わるので、日付を確かめてから公開してください。共通の案内は、写さなくても新しい年次に出ます。</p><p class="err" hidden></p><div class="acts">${closeBtn('やめる')}<button type="button" class="btn main" data-act="yearGo">追加する</button></div>`);
  }

  /* 内定者の画面のプレビュー */
  let PV = null;
  function preview(id) {
    const s = person(id);
    modal(`<div class="head"><h2>${esc(s['氏名'])}さんの画面</h2><button type="button" class="text" data-act="mclose">閉じる</button></div><iframe class="phone" title="${esc(s['氏名'])}さんの画面" src="../index.html?preview=1"></iframe><p class="note">公開中のものだけが出ます。ここでボタンを押しても記録されません。</p>`, true);
    PV = { frame: $('modal').querySelector('iframe'), data: api('adminPreview', { id }) };
    PV.data.catch(e => toast(e.message));
  }
  window.addEventListener('message', async e => {
    if (!PV || !PV.frame.contentWindow || e.source !== PV.frame.contentWindow || !e.data) return;
    const w = PV.frame.contentWindow;
    try {
      if (e.data.type === 'preview-ready') w.postMessage({ type: 'preview-data', data: await PV.data }, Portal.origin);
      if (e.data.type === 'preview-ask') {
        let res = null;
        if (e.data.body.action === 'file') res = await api('adminFile', { fid: e.data.body.fid }).catch(() => null);
        w.postMessage({ type: 'preview-reply', id: e.data.id, res }, Portal.origin);
      }
    } catch (x) { /* 読み込みの失敗は上で知らせている */ }
  });

  /* ---------- 操作 ---------- */
  const ACT = {
    reload: b => work(b, '更新中…', async () => { await load(); toast('最新の内容にしました'); }),
    logout: b => { if (!arm(b, 'もう一度押す')) return; saved.set(null); support.set(null); Portal.forget(); location.reload(); },
    close: closeEditor,
    mclose: () => $('modal').close(),
    mcloseArm: b => { if (arm(b, 'もう一度押すと閉じます')) $('modal').close(); },
    lkAdd: () => { $('lks').insertAdjacentHTML('beforeend', linkRow({ label: '', url: '' })); $('lks').lastElementChild.querySelector('input').focus(); },
    lkDel: b => { b.closest('[data-lk]').remove(); E.dirty = true; },
    pickClear: b => { const p = b.closest('[data-pick]'); p.outerHTML = picker(p.querySelector('[type=hidden]').name, ''); if (E) E.dirty = true; },
    del: b => {
      const st = E.kind === 'student';
      if (!arm(b, st ? '名前と記録を消す（戻せません）' : '本当に削除する')) return;
      work(b, '削除中…', async () => { const { kind, item } = E, id = item[IDCOL[kind]]; await api('adminDelete', { kind, id }); D[kind] = D[kind].filter(x => x[IDCOL[kind]] !== id); if (st) D.myEvents = D.myEvents.filter(m => m['内定者ID'] !== id); E = null; $('editor').close(); render(); toast('削除しました'); });
    },
    bulkAdd, yearAdd, issue: askIssue,
    bulkGo: b => { const rows = bulkRows(); work(b, '追加中…', async () => { const r = await api('adminStudentsAdd', { year: $('b-year').value, state: $('b-state').value, rows }); D.student.push(...r.items); S.sel = new Set(r.items.map(x => x['内定者ID'])); if (S.year && S.year !== $('b-year').value) S.year = ''; $('modal').close(); render(); toast(`${r.items.length}人を追加しました。続けてURLを発行できます。`); }); },
    issueGo: b => work(b, '発行中…', async () => { const r = await api('adminIssue', { ids: [...S.sel] }); r.items.forEach(x => put('student', x.item)); S.sel.clear(); render(); showIssued(r.items); }),
    selYet: () => { S.sel = new Set(people().filter(s => usable(s) && !s['発行日時']).map(s => s['内定者ID'])); render(); },
    yearGo: b => work(b, '追加中…', async () => { const y = $('y-year').value, r = await api('adminYearAdd', { year: y, from: $('y-from').value }); await load(); $('modal').close(); S.year = y; render(); toast(`${yl(y)}を追加しました。${r.copied ? `${r.copied}件を下書きで写しました。` : ''}`); }),
    memberAdd: () => { modal(`<h2>担当者を追加</h2><label class="f"><span>氏名</span><input id="m-name" maxlength="60"></label><p class="note">追加した人は、あなたと同じことがすべてできます。</p><p class="err" hidden></p><div class="acts">${closeBtn('やめる')}<button type="button" class="btn main" data-act="memberGo">追加して発行する</button></div>`); $('m-name').focus(); },
    memberGo: b => work(b, '発行中…', async () => { const r = await api('adminMember', { op: 'add', name: $('m-name').value }); D.admins = r.admins; render(); showMember(r.issued); }),
    yearName: b => work(b, '保存中…', async () => { await api('adminYearSave', { year: b.dataset.y, portal: $('y-name').value }); await load(); $('modal').close(); toast('保存しました'); }),
  };

  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.act && ACT[d.act]) return ACT[d.act](b);
    if (d.go) { const [v, tab] = d.go.split(':'); S.view = v; if (tab) S.tab[v] = tab; render(); window.scrollTo(0, 0); return; }
    if (d.year !== undefined) { S.year = d.year; if (S.view === 'settings' && d.year && !active().includes(d.year)) S.view = 'progress'; render(); return; }
    if (d.tab) { const [k, t] = d.tab.split(':'); S.tab[k] = t; render(); return; }
    if (d.month !== undefined) { if (d.month === '0') S.month = D.today.slice(0, 7); else { const x = pd(S.month + '-01'); x.setMonth(x.getMonth() + Number(d.month)); S.month = ymd(x).slice(0, 7); } render(); return; }
    if (d.new) return edit(d.new, blank(d.new, d.date), true) || ($('modal').open && $('modal').close());
    if (d.edit) { const [k, id] = d.edit.split(':'); const i = D[k].find(x => x[IDCOL[k]] === id); if (i) edit(k, i); return; }
    if (d.dup) { const [k, id] = d.dup.split(':'); const i = Object.assign({}, D[k].find(x => x[IDCOL[k]] === id)); [IDCOL[k], '公開', '公開開始日', '更新日時', '更新者', '固定'].forEach(x => { i[x] = ''; }); edit(k, i, true); toast('複製しました。まだ保存されていません'); return; }
    if (d.save !== undefined) return save(b);
    if (d.day) { modal(`<h2>${md(d.day)}に追加</h2><div class="acts" style="justify-content:flex-start">${['event', 'task', 'news'].map(k => `<button type="button" class="btn" data-new="${k}" data-date="${d.day}">${k === 'task' ? 'この日が期限のやること' : NOUN[k]}</button>`).join('')}</div><div class="acts">${closeBtn('やめる')}</div>`); return; }
    if (d.my) { const m = D.myEvents.find(x => x['予定ID'] === d.my), s = person(m['内定者ID']); modal(`<h2>${esc(s['氏名'])}さんが入れた予定</h2><p><b>${md(m['日付'])}　${span(m)}</b><br>${esc(m['内容'])}</p>${m['メモ'] ? `<p>メモ：${esc(m['メモ'])}</p>` : ''}<p class="note">本人だけが消せます。</p><div class="acts">${closeBtn()}</div>`); return; }
    if (d.person) { const s = person(d.person); edit('student', s); return; }
    if (d.preview) return preview(d.preview);
    if (d.copy) { const t = $(d.copy); if (Portal.copy(t.value)) { b.textContent = 'コピーしました'; } else { t.select(); toast('文を選びました。コピーしてください'); } return; }
    if (d.yearedit) { const y = D.years.find(x => x['年次'] === d.yearedit); modal(`<h2>${yl(d.yearedit)}のポータル名</h2><label class="f"><span>内定者サイトの上に出る名前</span><input id="y-name" maxlength="60" value="${esc(y['ポータル名'])}"></label><p class="err" hidden></p><div class="acts">${closeBtn('やめる')}<button type="button" class="btn main" data-act="yearName" data-y="${d.yearedit}">保存する</button></div>`); return; }
    if (d.yearstate) { const y = D.years.find(x => x['年次'] === d.yearstate), end = y['状態'] === '受付中'; if (end && !arm(b, `${yl(y['年次'])}の全員が開けなくなります`)) return; work(b, '変更中…', async () => { await api('adminYearSave', { year: y['年次'], state: end ? '終了' : '受付中' }); await load(); toast(end ? `${yl(y['年次'])}を終了しました。記録は残っています` : '受付中に戻しました'); }); return; }
    if (d.member) { const [op, id] = d.member.split(':'); if (!arm(b, op === 'stop' ? '本当に停止する' : '前のパスワードは使えなくなります')) return; work(b, '処理中…', async () => { const r = await api('adminMember', { op, id }); D.admins = r.admins; render(); if (r.issued) showMember(r.issued); else toast('停止しました'); }); }
  });

  document.addEventListener('change', e => {
    const el = e.target, a = el.dataset.act;
    if (el.dataset.sel) { S.sel[el.checked ? 'add' : 'delete'](el.dataset.sel); $('selcount').textContent = `${S.sel.size}人を選択中`; return; }
    if (a === 'selAll') { S.sel = new Set(el.checked ? people().filter(usable).map(s => s['内定者ID']) : []); $('view').querySelectorAll('[data-sel]').forEach(x => { x.checked = S.sel.has(x.dataset.sel); }); $('selcount').textContent = `${S.sel.size}人を選択中`; return; }
    if (el.dataset.show) { S.show[el.dataset.show] = el.checked; render(); return; }
    if (a === 'only') { S.only = el.checked; render(); return; }
    if (el.type === 'file' && el.files.length) {
      const files = [...el.files], label = el.closest('label'), node = label.firstChild, old = node.nodeValue;
      node.nodeValue = '送信中…'; el.disabled = true;
      (async () => {
        try {
          if (a === 'lkFile') { const f = await upload(files[0]); $('lks').insertAdjacentHTML('beforeend', linkRow({ label: f.name.replace(/\.\w+$/, ''), fid: f.id })); E.dirty = true; }
          if (a === 'pickPhoto') { const p = el.closest('[data-pick]'), f = await upload(files[0]), box = p.parentElement; p.outerHTML = picker(p.querySelector('[type=hidden]').name, f.id); fillImages(box); if (E) E.dirty = true; }
          if (a === 'addPhotos') { let n = 0; for (const x of files) { const f = await upload(x); node.nodeValue = `送信中… ${++n}/${files.length}`; put('photo', (await api('adminSave', { kind: 'photo', item: { '画像': f.id, 'キャプション': '', '公開': true } })).item); } render(); toast(`${files.length}枚を追加しました`); }
        } catch (x) { toast(x.message); if (a === 'addPhotos') render(); }
        if (label.isConnected) { node.nodeValue = old; el.disabled = false; el.value = ''; }
      })();
    }
  });
  $('editor').addEventListener('input', () => { if (!E) return; E.dirty = true; $('editor').querySelector('.err').hidden = true; if ($('reach')) drawTo(); });
  $('editor').addEventListener('submit', e => { e.preventDefault(); });
  $('editor').addEventListener('cancel', e => { if (E && E.dirty) { e.preventDefault(); closeEditor($('editor').querySelector('[data-act=close]')); } else E = null; });
  $('modal').addEventListener('cancel', e => { if ($('modal').querySelector('.issued')) e.preventDefault(); });
  $('modal').addEventListener('close', () => { if ($('modal').open) return; PV = null; $('modal').innerHTML = ''; });
  window.addEventListener('beforeunload', e => { if ((E && E.dirty) || busy) e.preventDefault(); });

  $('view').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target, values = {};
    f.querySelectorAll('[name]').forEach(el => { const v = el.type === 'checkbox' ? el.checked : el.value; const old = D.settings[el.name] || ''; if ((v === true ? '1' : v === false ? '' : v) !== old) values[el.name] = v; });
    if (!Object.keys(values).length) { toast('変わったところはありません'); return; }
    work(e.submitter, '保存中…', async () => { D.settings = (await api('adminSettings', { values })).settings; $('co').textContent = D.settings['会社名']; toast('保存しました'); });
  });

  /* ---------- ログイン ---------- */
  function gate(msg) {
    ['editor', 'modal'].forEach(id => { if ($(id).open) $(id).close(); });
    $('shell').hidden = true; $('gate').hidden = false;
    $('gate-msg').textContent = msg || 'パスワードを入れてください。'; $('gate-form').hidden = !K; $('pw').focus();
  }
  $('gate-form').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('gate-err'), b = $('gate-btn'), show = t => { err.textContent = t; err.hidden = false; };
    err.hidden = true;
    if (!$('pw').value.trim()) return show('パスワードを入れてください。');
    b.disabled = true; b.textContent = '確認中…';
    try {
      const r = await Portal.call({ action: 'adminLogin', c: C, k: K, password: $('pw').value.trim() }, '');
      if (r.ok) { token = r.token; saved.set({ token, expires: r.expires }); $('pw').value = ''; b.textContent = '読み込み中…'; await load(); }
      else if (r.error === 'locked') show(`続けて間違えたため、ロックしています。${r.minutes}分ほど待ってから、もう一度入れてください。`);
      else show(r.remaining != null ? `パスワードが違います（あと${r.remaining}回間違えると、しばらくロックされます）。` : 'このURLは使えません。担当者にご確認ください。');
    } catch (x) { show('通信に失敗しました。もう一度押してください。'); }
    b.disabled = false; b.textContent = '管理サイトを開く';
  });

  async function load() { D = await api('adminData'); render(); }

  (async function boot() {
    // 発行ページから開いたとき。トークンは控えたら URL から消す
    const h = /^#t=(.+)$/.exec(location.hash);
    if (h) { support.set({ token: decodeURIComponent(h[1]) }); try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* 試験用の枠 */ } }
    const s = support.get() || (saved.get() && saved.get().expires > Date.now() ? saved.get() : null);
    if (!C || (!K && !s) || !Portal.ready('')) { $('gate-msg').textContent = 'URLが正しくありません。お送りしたURLを、最初から最後までコピーして開いてください。'; return; }
    if (s) { token = s.token; try { await load(); } catch (e) { if (token) $('gate-msg').textContent = e.message; } return; }
    try {
      const r = await Portal.call({ action: 'adminMeta', c: C, k: K }, '');
      if (!r.ok) { $('gate-msg').textContent = 'このURLは使えません。ほかの担当者の方か、株式会社シンミドウの担当者にご連絡ください。'; return; }
      $('gate-co').textContent = r.company; gate(`${r.name}さんのパスワードを入れてください。`);
    } catch (e) { $('gate-msg').textContent = '通信に失敗しました。ページを開き直してください。'; }
  })();
})();
