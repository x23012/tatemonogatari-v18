/* たてものがたり めぐりアプリ（ビルド不要・素のJavaScript） */
'use strict';

const LS_CUR = 'tatemono.current.v1';
const LS_PREF = 'tatemono.pref.v1';
const LS_MONTHS = 'tatemono.months.v1';
const MAX_WAYPOINTS = 9;
/** 印刷カードの点数の色（左上のマークと四すみの点の色）。カードPDFから測った値 */
const POINT_COLOR = { 6: '#1c1c1c', 5: '#f07d1a', 4: '#0f9a94', 3: '#d6337f', 2: '#1f5fb4', 1: '#3e8e45' };   // ver18 のカードの点数の色
const WARP_COLOR = '#8a8a8a';   // ワープカードのマークの色

let CARDS = [];
const BYID = new Map();
const S = {
  cur: load(LS_CUR, []),           // いま選んでいるカードID（並び＝ルート順）
  pref: Object.assign({ mode: 'transit', fromHere: false, zsort: 'kana' }, load(LS_PREF, {})),   // zsort：カード一覧の並び（kana 50音順 / pts 点数順）
  months: load(LS_MONTHS, {}),     // カードID → スタンプの月（写真まとめ読みで入れたとき）
  zq: '', zcat: '',                       // 図鑑：しぼりこみ
  by: { name: true, area: true },         // 検索のことばを、名前・地域のどちらで（両方も）さがすか
};

/* ---------- 小さな道具 ---------- */
function load(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 保存できない環境 */ } }
const saveCur = () => { save(LS_CUR, S.cur); updateNav(); };   // ルートの数を下のナビにも出す
const savePref = () => save(LS_PREF, S.pref);
const saveMonths = () => save(LS_MONTHS, S.months);
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** `{漢字|よみ}` → <ruby>。UIの文言にも同じ書き方を使う */
const R = s => esc(s).replace(/\{([^|}]+)\|([^}]+)\}/g, '<ruby>$1<rt>$2</rt></ruby>');
const stripRuby = s => String(s ?? '').replace(/\{([^|}]+)\|[^}]+\}/g, '$1');
const BASE = () => location.origin + location.pathname.replace(/index\.html$/, '');

let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.innerHTML = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

/* 建物の写真は著作権のため使わない。かわりに2種類の絵を使う */
/** カードの絵（イラスト版のカードの表。点数や名前つき）：一覧と、読みとったカードの確認に。illust/<id>.jpg */
const art = (c, cls = '') => `<img class="art ${cls}" src="illust/${esc(c.id)}.jpg" alt="${esc(c.name)}のカード" loading="lazy" decoding="async" width="360" height="360">`;
/** 建物のイラスト（点数や名前のない素材の絵）：選んだ後の画面（くわしい・ルート・ホーム）に。
 * big：くわしい画面用の大きい絵（art/l/、横800px）。ふだんは軽い絵（art/、横360px） */
const pic = (c, cls = '', big = false) => `<img class="pic ${cls}" src="art/${big ? 'l/' : ''}${esc(c.id)}.jpg" alt="${esc(c.name)}のイラスト" loading="lazy" decoding="async">`;
const pt = (c, big = false) => `<span class="pt${big ? ' big' : ''}" style="--c:${c.color}" aria-label="${c.points}点"><b>${c.points}</b><small>てん</small></span>`;
const gatsu = m => `${m}<ruby>月<rt>がつ</rt></ruby>`;
const CATS = ['国宝', '重要文化財', '登録有形文化財'];
/** 検索のことばが入っているか。名前（よみ・べつの名前もふくむ）と地域（市町・地区）の、選んだ方で調べる */
const matchQ = (c, q) => !q || [
  ...(S.by.name ? [c.name, c.name_kana, c.other_name, c.official_name] : []),
  ...(S.by.area ? [c.city, c.region] : []),
].some(v => String(v || '').toLowerCase().includes(q));
/** 検索らんと「名前」「地域」のボタン。はじめは両方。おすと、その方がはずれる（もう一度おすと、もどる）。
 * 両方はずれそうなときは、おしていない方を選ぶ */
const BY = [['name', '名前'], ['area', '地域']];
const searchPlaceholder = ex => S.by.name && S.by.area ? `名前や 市・町で さがす（れい：${ex}）` : S.by.name ? '名前で さがす' : `市・町や 地区で さがす（れい：${ex}）`;
const searchBox = (id, value, ex) => `
    <label class="sr" for="${id}">さがす</label>
    <input class="search" id="${id}" type="search" placeholder="${searchPlaceholder(ex)}" data-ex="${ex}" value="${esc(value)}" autocomplete="off">
    <div class="chips by" role="group" aria-label="さがす所"><span class="by-label">${R('さがす{所|ところ}')}</span>${BY.map(([v, l]) => `<button class="chip" data-act="by" data-v="${v}" aria-pressed="${S.by[v]}">${l}</button>`).join('')}</div>`;
/** くわしい画面（カード・図鑑）の上の部分：大きなイラスト・点数・区分・名前・ひとこと・説明 */
const cardHead = c => `
    <div class="detail-fix">${pic(c, 'detail-photo', true)}</div>
    <div class="detail-head">${pt(c, true)}<div><span class="tag">${esc(c.category)}</span><h2>${R(c.name_ruby)}</h2></div></div>
    ${c.other_name ? `<p class="alias">べつの名前：${esc(c.other_name)}</p>` : ''}
    <p class="catch" style="--c:${c.color}">${esc(c.catchphrase)}</p>
    <p>${esc(c.description)}</p>`;

/* ---------- ルート計算 ---------- */
const hasGeo = c => c && c.lat != null && c.lng != null;
const place = c => hasGeo(c) ? `${c.lat},${c.lng}` : c.map_query;
function km(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
/** 最寄りを順にたどる。start が無ければ1枚目から */
function nearestOrder(ids, start) {
  const rest = ids.map(id => BYID.get(id));
  const out = [];
  let here = start || rest.shift();
  if (!start) out.push(here);
  while (rest.length) {
    let bi = 0, bd = Infinity;
    rest.forEach((c, i) => { const d = km(here, c); if (d < bd) { bd = d; bi = i; } });
    here = rest.splice(bi, 1)[0];
    out.push(here);
  }
  return out.map(c => c.id);
}

function dirUrl(origin, dests, mode) {
  const p = new URLSearchParams({ api: '1' });
  if (origin) p.set('origin', origin);
  p.set('destination', dests[dests.length - 1]);
  if (dests.length > 1) p.set('waypoints', dests.slice(0, -1).join('|'));
  p.set('travelmode', mode);
  return 'https://www.google.com/maps/dir/?' + p.toString();
}
const searchUrl = c => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(place(c));

/** 経由地9か所までに区切る。fromHere なら最初の区間は出発地を空けて Googleマップに現在地を使わせる（位置は送らない） */
function segments(ids, fromHere, mode) {
  const pts = ids.map(id => place(BYID.get(id)));
  const out = [];
  if (!pts.length) return out;
  if (pts.length === 1 && !fromHere) return [{ from: 1, to: 1, url: searchUrl(BYID.get(ids[0])) }];
  let i = 0, first = true;
  while (true) {
    if (first && fromHere) {
      const chunk = pts.slice(0, MAX_WAYPOINTS + 1);
      out.push({ from: 0, to: chunk.length, url: dirUrl(null, chunk, mode) });
      i = chunk.length - 1;
    } else {
      const chunk = pts.slice(i, i + MAX_WAYPOINTS + 2);
      if (chunk.length < 2) break;
      out.push({ from: i + 1, to: i + chunk.length, url: dirUrl(chunk[0], chunk.slice(1), mode) });
      i += chunk.length - 1;
    }
    first = false;
    if (i >= pts.length - 1) break;
  }
  return out;
}
function legUrl(ids, idx, mode) {
  const to = place(BYID.get(ids[idx]));
  return dirUrl(idx === 0 ? null : place(BYID.get(ids[idx - 1])), [to], mode);
}
const shareUrl = ids => `${BASE()}?route=${ids.join(',')}`;
const parseIds = s => [...new Set(String(s || '').split(/[,\s]+/).filter(Boolean).map(Number).filter(n => Number.isInteger(n) && BYID.has(n)))];

async function shareRoute(ids) {
  const url = shareUrl(ids);
  const text = `たてものがたりのルート（${ids.length}か所）: ` + ids.map(id => BYID.get(id).name).join(' → ');
  if (navigator.share) {
    try { await navigator.share({ title: 'たてものがたり', text, url }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('リンクをコピーしたよ'); }
  catch { window.prompt('このリンクをコピーしてね', url); }
}

function addCard(id, quiet) {
  if (!BYID.has(id)) return false;
  if (S.cur.includes(id)) { if (!quiet) toast(`${esc(BYID.get(id).name)}は もう入っているよ`); return false; }
  S.cur.push(id); saveCur();
  if (!quiet) toast(`${esc(BYID.get(id).name)}を入れたよ`);
  return true;
}
/* ---------- 画面 ---------- */
const VIEWS = {};

/* ---------- カード図鑑（見るだけ） ---------- */
let MORE = {};   // data/card_more.json：文化遺産オンラインの解説をもとにした、カードより少しくわしい情報
VIEWS.zukan = id => (id !== undefined && id !== '' ? zukanDetail(id) : zukanList());

function zukanList() {
  const cats = [['', 'すべて'], ...CATS.map(v => [v, v])];
  return {
    title: R('カード{一覧|いちらん}'), back: false,
    html: `
    <p class="muted" style="margin-top:0">${R('{右下|みぎした}の「＋」で、ルートに{入|い}れられるよ。{建物|たてもの}をおすと、くわしい{話|はなし}が{見|み}られるよ。')}</p>
    <a class="btn primary" href="#/look" style="margin-bottom:12px"><span class="ico">📷</span>${R('カードをカメラで{調|しら}べる')}</a>
    ${searchBox('zq', S.zq, '岡崎')}
    <div class="chips by" role="group" aria-label="ならべかた"><span class="by-label">${R('ならび')}</span>${ZSORT.map(([v, l]) => `<button class="chip" data-act="zsort" data-v="${v}" aria-pressed="${S.pref.zsort === v}">${R(l)}</button>`).join('')}</div>
    <div class="chips" role="group" aria-label="区分">${cats.map(([v, l]) => `<button class="chip" data-act="zcat" data-v="${v}" aria-pressed="${S.zcat === v}">${l}</button>`).join('')}</div>
    <p class="count" id="zcount"></p>
    <ul class="zk-grid" id="zlist"></ul>`,
    after() {
      $('#zq').addEventListener('input', e => { S.zq = e.target.value; renderZukan(); });
      renderZukan();
    },
  };
}
/** カード一覧の並び。点数順は高い順、同じ点数の中は50音順（CARDS は、はじめから50音順） */
const zukanOrder = () => S.pref.zsort === 'pts' ? [...CARDS].sort((a, b) => b.points - a.points) : CARDS;
const ZSORT = [['kana', '50{音|おん}{順|じゅん}'], ['pts', '{点数|てんすう}の{高|たか}い{順|じゅん}']];
function renderZukan() {
  const q = S.zq.trim().toLowerCase();
  const list = zukanOrder().filter(c => (!S.zcat || c.category === S.zcat) && matchQ(c, q));
  $('#zlist').innerHTML = list.map(c => { const on = S.cur.includes(c.id); return `<li class="${on ? 'on' : ''}"><a class="zk" href="#/zukan/${c.id}" style="--c:${c.color}">
      ${art(c, 'zk-ph')}
      <span class="zk-nm">${R(c.name_ruby)}</span>
      <span class="zk-sub">${esc(c.city)}</span>
    </a><button class="zk-add" type="button" data-act="ztoggle" data-id="${c.id}" aria-pressed="${on}" aria-label="${esc(c.name)}を${on ? 'ルートからはずす' : 'ルートに入れる'}">${on ? '✓' : '＋'}</button></li>`; }).join('') || `<li class="empty">見つからなかったよ。ことばを かえてみてね。</li>`;
  $('#zcount').textContent = `${list.length}まい`;
}

function zukanDetail(id) {
  const c = BYID.get(Number(id));
  if (!c) return VIEWS.notfound();
  const m = MORE[c.id] || {};
  const order = zukanOrder(), i = order.indexOf(c), prev = order[i - 1], next = order[i + 1];   // となりは、一覧で選んだ並びのとおり
  const fact = (k, v) => v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '';
  return {
    title: R('カード{図鑑|ずかん}'), back: true,
    html: `${cardHead(c)}
    <button class="btn ${S.cur.includes(c.id) ? '' : 'primary'}" data-act="toggleDetail" data-id="${c.id}" style="width:100%;margin:6px 0">${S.cur.includes(c.id) ? R('ルートからはずす') : `＋ ${R('ルートに{入|い}れる')}`}</button>
    ${m.more ? `<section class="zk-more"><h3>${R('もう{少|すこ}しくわしく')}</h3><p>${esc(m.more)}</p>
      ${m.look && m.look.length ? `<h3>${R('{見|み}どころ')}</h3><ul class="zk-look">${m.look.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}</section>` : ''}
    <dl class="facts">
      ${fact('建てた年', m.built)}
      ${fact('つくった人', m.by)}
      ${fact('時代', c.era)}
      ${fact('使いみち', c.use)}
      ${fact('つくり', c.structure)}
      ${fact('ばしょ', m.address || `${c.city}（${c.region}）`)}
      ${m.listed && m.listed.length ? `<dt>文化財に<br>なった日</dt><dd>${m.listed.map(esc).join('<br>')}</dd>` : ''}
    </dl>
    ${c.heritage_url ? `<section class="zk-online">
      <h3>${R('もっと{知|し}りたいときは')}</h3>
      <p>${R('{文化庁|ぶんかちょう}の「{文化遺産|ぶんかいさん}オンライン」に、{正式|せいしき}な{説明|せつめい}がのっているよ。')}</p>
      <a class="btn primary" href="${esc(c.heritage_url)}" target="_blank" rel="noopener"><span class="ico">🏛️</span>${R('{文化遺産|ぶんかいさん}オンラインで{見|み}る')}</a>
    </section>` : ''}
    <div class="stack">
      <a class="btn blue" href="${searchUrl(c)}" target="_blank" rel="noopener"><span class="ico">📍</span>${R('{地図|ちず}で{見|み}る')}</a>
    </div>
    <nav class="zk-pn" aria-label="となりのカード">
      ${prev ? `<button class="btn small" type="button" data-act="zgo" data-id="${prev.id}" data-dir="prev">‹ ${esc(prev.name)}</button>` : '<span></span>'}
      ${next ? `<button class="btn small" type="button" data-act="zgo" data-id="${next.id}" data-dir="next">${esc(next.name)} ›</button>` : '<span></span>'}
    </nav>
    <p class="zk-swipe">${i + 1} / ${order.length}　・　${R('{左右|さゆう}にスライドすると、となりの{文化財|ぶんかざい}へ')}</p>
    <p class="muted" style="font-size:13px">${R('「もう{少|すこ}しくわしく」「{見|み}どころ」は、{文化遺産|ぶんかいさん}オンライン（{文化庁|ぶんかちょう}）の{解説|かいせつ}をもとに、みじかくまとめたものです。')}</p>`,
  };
}

/** 「どんな旅か」の箱。tripText.js（trip_text.json のテーマと文の部品）で、カードの組み合わせからタイトルと本文を作る。
 * short: タイトルだけ（写真の確認画面用） */
let TRIP = null;
function tabiBox(items, short) {
  if (typeof TripText === 'undefined' || !TRIP) return '';
  const ids = items.map(x => x.card && x.card.id).filter(id => typeof id === 'number');
  const t = TripText.describeTrip(ids, TRIP, { cards: CARDS });
  if (!t) return '';
  return `<section class="tabi">
    <p class="tabi-label">${R('あなたの{旅|たび}')}</p>
    <h3 class="tabi-title">${esc(t.title)}</h3>
    ${short ? '' : `<p class="tabi-text">${esc(t.text)}</p>`}
  </section>`;
}

/** kind: 'cur' いまのルート / 'x' 共有されたもの */
VIEWS.route = (kind, arg) => {
  let ids;
  if (kind === 'x') ids = parseIds(decodeURIComponent(arg || ''));
  else ids = S.cur;
  const editable = !kind || kind === 'cur';
  const allGeo = ids.length > 1 && ids.every(id => hasGeo(BYID.get(id)));
  const total = ids.reduce((a, id) => a + BYID.get(id).points, 0);
  const segs = segments(ids, S.pref.fromHere, S.pref.mode);
  const modes = [['transit', '🚃 電車・バス'], ['driving', '🚗 車'], ['walking', '🚶 歩き']];

  if (!ids.length) return {
    title: R('ルートの{確認|かくにん}'), back: false,
    html: `<div class="empty"><p style="font-size:44px;margin:0">🃏</p><p>${R('まだカードが{入|はい}っていないよ。')}</p></div>
      <div class="stack"><a class="btn primary" href="#/photo"><span class="ico">📷</span>${R('カメラで{読|よ}む')}</a><a class="btn" href="#/zukan"><span class="ico">📖</span>${R('カード{一覧|いちらん}から{足|た}す')}</a></div>`,
  };

  const stop = (id, i) => {
    const c = BYID.get(id);
    return `<li class="stop" style="--c:${c.color}">
      <span class="no">${i + 1}</span>
      <div class="card">
        <div class="top">${pic(c, 'thumb')}<div style="flex:1;min-width:0"><button class="nm" data-act="detail" data-id="${c.id}">${R(c.name_ruby)}</button><div class="muted" style="font-size:13px">${editable && S.months[c.id] ? `<span class="month">${gatsu(S.months[c.id])}</span> ` : ''}${esc(c.city)}</div></div>${pt(c)}</div>
        <div class="tools">
          ${editable ? `<button class="ibtn" data-act="up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="上へ">▲</button>
          <button class="ibtn" data-act="down" data-i="${i}" ${i === ids.length - 1 ? 'disabled' : ''} aria-label="下へ">▼</button>
          <button class="ibtn" data-act="remove" data-i="${i}" aria-label="けす">✕</button>` : ''}
          <a class="ibtn go" href="${legUrl(ids, i, S.pref.mode)}" target="_blank" rel="noopener" aria-label="${i === 0 ? '' : `${i}ばんから`}${esc(c.name)}への行き方">${R('{行|い}き{方|かた} ›')}</a>
        </div>
      </div>
    </li>`;
  };

  return {
    title: kind === 'x' ? R('{届|とど}いたルート') : R('ルートの{確認|かくにん}'),
    back: kind === 'x',   // 自分のルートは下のメニューの1つ
    html: `
    ${kind === 'x' ? `<div class="banner">${R('ルートが{届|とど}いたよ！「このルートを{直|なお}す」で、{自分|じぶん}のルートにできるよ。')}</div>` : ''}
    <p><b>${ids.length}か所</b> ・ ${R('カードの{点数|てんすう}')} ${total}てん</p>
    ${tabiBox(ids.map(id => ({ card: BYID.get(id), month: editable ? S.months[id] : undefined })))}
    ${editable && ids.length > 1 ? (allGeo
      ? `<button class="btn small" data-act="sort" style="width:100%;margin-bottom:8px">📍 ${R('{近|ちか}い{順|じゅん}に{並|なら}べる')}</button>`
      : `<p class="note">${R('{近|ちか}い{順|じゅん}に{並|なら}べる{機能|きのう}は、{場所|ばしょ}のデータが{入|はい}ったら{使|つか}えるよ。いまは{選|えら}んだ{順|じゅん}。▲▼で{入|い}れかえてね。')}</p>`) : ''}
    <ol class="stops">${ids.map(stop).join('')}</ol>

    <section class="panel">
      <h3>${R('Googleマップで{案内|あんない}')}</h3>
      <div class="seg" role="group" aria-label="のりもの">${modes.map(([v, l]) => `<button data-act="mode" data-v="${v}" aria-pressed="${S.pref.mode === v}">${l}</button>`).join('')}</div>
      <label class="toggle"><input type="checkbox" data-act="fromHere" ${S.pref.fromHere ? 'checked' : ''}><span>${R('{今|いま}いる{場所|ばしょ}から{出発|しゅっぱつ}')}</span></label>
      <div class="stack" style="margin-top:8px">
        ${segs.map((s, k) => `<a class="btn primary" href="${s.url}" target="_blank" rel="noopener"><span class="ico">🧭</span>${segs.length > 1 ? `${k + 1}つめの区間（${s.from ? s.from : '今いる場所'}→${s.to}）` : R('{案内|あんない}をはじめる')}</a>`).join('')}
      </div>
      ${segs.length > 1 ? `<p class="note">${R('{一度|いちど}に{寄|よ}れるのは9か{所|しょ}までなので、{区間|くかん}に{分|わ}けたよ。')}</p>` : ''}
      ${S.pref.mode === 'transit' && ids.length > 2 ? `<p class="note">${R('{電車|でんしゃ}・バスでは、{寄|よ}り{道|みち}つきの{案内|あんない}が{出|で}ないことがあるよ。そのときは、それぞれの「{行|い}き{方|かた}」を{使|つか}ってね。')}</p>` : ''}
      <p class="muted" style="font-size:13px">${R('{今|いま}いる{場所|ばしょ}は、このアプリからは{送|おく}りません（Googleマップが{調|しら}べます）。')}</p>
    </section>

    <button class="btn" data-act="share" data-ids="${ids.join(',')}" style="width:100%"><span class="ico">📤</span>${R('{共有|きょうゆう}')}</button>
    <div class="stack" style="margin-top:14px">
      ${editable
        ? `<a class="btn ghost" href="#/zukan">＋ ${R('カード{一覧|いちらん}から{足|た}す')}</a><button class="btn ghost" data-act="clear">${R('ルートをぜんぶ{消|け}す')}</button>`
        : `<button class="btn ghost" data-act="edit" data-ids="${ids.join(',')}">✏️ ${R('このルートを{直|なお}す')}</button>`}
    </div>`,
  };
};

/** カメラで調べる：プレイ中に「このカードなんだろう？」と思ったとき用。ルートには入れず、図鑑のページを開く */
VIEWS.look = () => ({
  title: R('カードを{調|しら}べる'), back: true,
  html: `
  <p class="muted" style="margin-top:0">${R('{知|し}りたいカードを{枠|わく}に{合|あ}わせると、{図鑑|ずかん}のページが{開|ひら}くよ。ルートには{入|はい}らないよ。')}</p>
  <div class="cam" id="cam"><video id="video" playsinline muted></video>
    <div class="frame" hidden id="frame"><i></i><i></i><i></i><i></i></div>
    <div class="msg" id="camMsg">${R('カメラを{準備|じゅんび}しているよ…')}</div>
  </div>
  <p class="scan-status" id="scanStatus">${R('カードを{枠|わく}にぴったり{合|あ}わせてね')}</p>
  <div id="cand" class="cand" hidden></div>
  <p class="muted" style="font-size:14px">${R('{明|あか}るい{所|ところ}で、{真上|まうえ}から{映|うつ}すと{読|よ}みやすいよ。{読|よ}めないときは「ずかん」の{検索|けんさく}を{使|つか}ってね。')}</p>`,
  after() { startScan(); },
});

VIEWS.photo = () => ({
  title: R('カメラで{読|よ}む'), back: false,   // 最初の画面（下のメニューで行き来する）
  html: `
  <div class="photo-guide">
    <p><b>${R('ゲームの{最後|さいご}に{持|も}っていたカードを、スタンプをのせたまま{並|なら}べて{撮|と}ってね。')}</b></p>
    <ul>
      <li>${R('カードどうしを{少|すこ}しはなす')}</li>
      <li>${R('{自分|じぶん}の{席|せき}から、{真上|まうえ}に{近|ちか}い{角度|かくど}で')}</li>
      <li>${R('{明|あか}るい{所|ところ}で、カードが{全部|ぜんぶ}{入|はい}るように')}</li>
      <li>${R('カードの{四|よ}すみの{点|てん}が、ぼけずに{写|うつ}るように')}</li>
    </ul>
    <p class="muted">${R('スタンプの{数字|すうじ}（＝{月|つき}）の{小|ちい}さい{順|じゅん}に{並|なら}べて、ルートにするよ。')}</p>
  </div>
  <div class="row">
    <label class="btn primary" style="cursor:pointer"><span class="ico">📷</span>${R('{写真|しゃしん}を{撮|と}る')}<input type="file" accept="image/*" capture="environment" class="photo-in" hidden></label>
    <label class="btn" style="cursor:pointer"><span class="ico">🖼️</span>${R('アルバム')}<input type="file" accept="image/*" class="photo-in" hidden></label>
  </div>
  <div id="photoOut"></div>
  <section class="panel photo-more">
    <h3>${R('カード{一覧|いちらん}から{足|た}す')}</h3>
    <p class="muted">${R('{写真|しゃしん}で{読|よ}めなかったカードや、{行|い}きたい{建物|たてもの}は、カード{一覧|いちらん}の「＋」でルートに{入|い}れられるよ。')}</p>
    <a class="btn" href="#/zukan" style="width:100%"><span class="ico">📖</span>${R('カード{一覧|いちらん}を{開|ひら}く')}</a>
  </section>`,
  after() {
    document.querySelectorAll('.photo-in').forEach(i => i.addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) readPhoto(f); }));
    if (photoState.res) renderPhotoResult();
  },
});

/* ---------- 遊び方（説明書 A4 表裏 と同じ順番・同じ絵。絵は説明書から切り出し） ---------- */
VIEWS.rules = () => {
  const img = (name, alt, cls = '') => `<img class="rimg ${cls}" src="img/rules/${name}.jpg" alt="${alt}" loading="lazy" decoding="async">`;
  const step = (n, head, body, pic) => `<div class="rstep"><div class="rstep-t"><h3><span class="rnum">${n}</span><span>${R(head)}</span></h3>${body ? `<p>${R(body)}</p>` : ''}</div>${pic || ''}</div>`;
  const point = (t, cls = '') => `<p class="rpoint ${cls}"><b>${cls ? 'ちゅうい' : 'ポイント'}</b>${R(t)}</p>`;
  const h2 = (n, t, sub) => `<h2 class="rh"><span class="rh-n">${n}</span><span>${R(t)}</span></h2>${sub ? `<p class="muted rh-sub">${R(sub)}</p>` : ''}`;
  return {
    title: R('{遊|あそ}び{方|かた}'), back: false,
    html: `<div class="rules">
  ${h2(1, 'どんなゲーム？')}
  <div class="rgrid3">
    <figure>${img('game-1', '裏向きのカードをめくる')}<figcaption><b>${R('① {裏向|うらむ}きのカードをめくる')}</b></figcaption></figure>
    <figure>${img('game-2', 'カードにスタンプを置く')}<figcaption><b>${R('② スタンプを{置|お}いて{自分|じぶん}のものに')}</b></figcaption></figure>
    <figure>${img('game-3', '大きい数字のスタンプを重ねる')}<figcaption><b>${R('③ {大|おお}きい{数字|すうじ}で、うばい{合|あ}う')}</b></figcaption></figure>
  </div>
  <p class="rgoal">${R('12{枚|まい}のスタンプをぜんぶ{置|お}きおわったとき、{持|も}っている{建物|たてもの}の{点数|てんすう}の{合計|ごうけい}がいちばん{多|おお}い{人|ひと}の{勝|か}ち！')}</p>

  ${h2(2, '{入|はい}っているもの')}
  <ul class="ritems">
    <li>${img('item-cards', '文化財カード')}<div><b>${R('{文化財|ぶんかざい}カード')}</b><span class="rcount">${R('47{枚|まい}')}</span></div></li>
    <li>${img('item-warp', 'ワープカード')}<div><b>${R('ワープカード')}</b><span class="rcount">${R('2{枚|まい}')}</span></div></li>
    <li>${img('item-stamps', 'スタンプ')}<div><b>${R('スタンプ')}</b><span class="rcount">${R('1〜12×4{色|しょく}')}</span></div></li>
    <li>${img('item-pieces', '移動コマ4色')}<div><b>${R('{移動|いどう}コマ')}</b><span class="rcount">${R('4{個|こ}')}</span></div></li>
    <li>${img('item-dice', 'サイコロ')}<div><b>${R('サイコロ')}</b><span class="rcount">${R('1{個|こ}')}</span></div></li>
    <li>${img('item-reverse', 'リバースカード ふつうとリバース')}<div><b>${R('リバースカード')}</b><span class="rcount">${R('1{枚|まい}（{表|おもて}と{裏|うら}）')}</span></div></li>
  </ul>

  ${h2(3, 'カードの{見|み}かた')}
  <div class="rcard">${img('card-parts', 'カードの見かた ①点数 ②名前 ③建物の絵 ④ひとことの説明')}
    <ol class="rparts"><li><b>${R('{点数|てんすう}（1〜6{点|てん}）')}</b></li>
    <li><b>${R('{名前|なまえ}')}</b></li>
    <li><b>${R('{建物|たてもの}の{絵|え}')}</b></li>
    <li><b>${R('ひとことの{説明|せつめい}')}</b></li></ol></div>
  <div class="rcount-box"><b>${R('{点数|てんすう}の{色|いろ}と{枚数|まいすう}')}</b>
    <ul class="rcounts">${[1, 2, 3, 4, 5, 6].map(n => `<li><span class="rpt" style="background:${POINT_COLOR[n]}">${n}<small>${R('{点|てん}')}</small></span><b>${CARDS.filter(c => c.points === n).length}</b>${R('{枚|まい}')}</li>`).join('')}</ul>
    <p>${R(`{文化財|ぶんかざい}カード ${CARDS.length}{枚|まい}。ほかに、ワープカード（1{点|てん}）が2{枚|まい}。`)}</p></div>
  <div class="rgrid2">
    <figure>${img('item-warp', 'ワープカード')}<figcaption><b>${R('ワープカードは1{点|てん}。')}</b></figcaption></figure>
    <figure>${img('card-back', 'カードの裏')}<figcaption><b>${R('{裏|うら}はぜんぶ{同|おな}じもよう。')}</b></figcaption></figure>
  </div>

  ${h2(4, 'じゅんび')}
  ${step(1, 'カードをならべる', 'カード49{枚|まい}をまぜて、{裏向|うらむ}きのまま、たて7・よこ7にならべる。', img('prep-1', '7×7にならべたカード', 'sq'))}
  ${step(2, '{色|いろ}を{決|き}める', '{自分|じぶん}の{色|いろ}のスタンプ12{枚|まい}と{移動|いどう}コマを{受|う}け{取|と}る。', img('prep-2', 'スタンプ12枚'))}
  ${step(3, 'リバースカードを{置|お}く', '「ふつう」の{面|めん}を{上|うえ}にして、{横|よこ}に{置|お}く。', img('prep-3', 'リバースカードのふつうの面', 'sm'))}
  ${step(4, '{順番|じゅんばん}を{決|き}める', 'じゃんけんで1{番|ばん}を{決|き}める。1{番|ばん}の{左|ひだり}どなりが2{番|ばん}…と{時計回|とけいまわ}り。', img('prep-4', '時計回りの順番'))}

  ${h2(5, 'スタート（1{回目|かいめ}）')}
  ${step(1, 'さいごの{人|ひと}から、コマを{置|お}く', 'さいごの{人|ひと}から{逆|ぎゃく}の{順|じゅん}に、{好|す}きな{裏向|うらむ}きのカードにコマを{置|お}く。ほかの{人|ひと}と{同|おな}じカードには{置|お}けない。', img('start-1', 'コマを置いた順番'))}
  ${step(2, '「せーの」で、いっせいにめくる', '{全員|ぜんいん}が{置|お}いたら、コマの{下|した}のカードを{全員|ぜんいん}いっしょに{表|おもて}にする。', img('start-2', 'いっせいにめくったところ'))}
  ${step(3, '「1」のスタンプを{置|お}く', 'めくったカードに「1」のスタンプを{置|お}く。これでその{建物|たてもの}は{自分|じぶん}のもの！', img('start-3', '1のスタンプを置いたところ'))}

  ${h2(6, '2{回目|かいめ}からの{手番|てばん}')}
  ${step(1, 'サイコロをふる', '1〜3の{数|かず}だけ{進|すす}む。ふつうのサイコロなら、4→1、5→2、6→3。', img('turn-dice', 'サイコロの読みかえ', 'sm'))}
  ${step(2, 'たてかよこに{進|すす}む', 'たてかよこに、まっすぐ。ななめと{外|そと}はだめ。', img('turn-move', 'まっすぐ進めるところ（○）。ななめ（×）には行けない', 'sq'))}
  ${step(3, '{裏向|うらむ}きなら、めくる', '{表|おもて}にしたら、{最後|さいご}まで{表|おもて}のまま。', img('turn-flip', '裏向きのカードを表にする'))}
  ${step(4, 'スタンプを1{枚|まい}{置|お}く', 'かならず1{枚|まい}。どの{数字|すうじ}でもいい。{使|つか}ったスタンプは、もどらない。', img('turn-stamp', 'カードにスタンプを置く', 'sm'))}
  <div class="rbox"><b>${R('{回|かい}ごとに、{最初|さいしょ}にやる{人|ひと}は{左|ひだり}どなりへ{交代|こうたい}')}</b>${img('turn-order', '1回目、2回目、3回目、4回目と、最初の人が左どなりにかわる', 'wide')}</div>

  ${h2(7, 'スタンプでうばい{合|あ}う')}
  <p class="rgoal">${R('いちばん{上|うえ}のスタンプの{色|いろ}の{人|ひと}が、その{建物|たてもの}の{持|も}ち{主|ぬし}')}</p>
  <div class="rgrid2 rfight">
    <figure><figcaption class="top"><b>${R('{大|おお}きい{数字|すうじ}で、うばう')}</b></figcaption>${img('fight-1', 'ピンクの5の上に、みずいろの9')}<figcaption><span class="ok">${R('みずいろのものに！')}</span></figcaption></figure>
    <figure><figcaption class="top"><b>${R('{同|おな}じ{数字|すうじ}では、うばえない')}</b></figcaption>${img('fight-2', 'くろの7と、ピンクの7')}<figcaption><span>${R('くろのまま')}</span></figcaption></figure>
    <figure><figcaption class="top"><b>${R('{負|ま}ける{数字|すうじ}を{置|お}いてもいい')}</b></figcaption>${img('fight-3', 'しろの10と、みずいろの2')}<figcaption><span>${R('しろのまま')}</span></figcaption></figure>
    <figure><figcaption class="top"><b>${R('{自分|じぶん}の{建物|たてもの}を{守|まも}る')}</b></figcaption>${img('fight-4', 'ピンクの4の上に、ピンクの11')}<figcaption><span class="ok">${R('うばわれにくい！')}</span></figcaption></figure>
  </div>
  ${point('{負|ま}けたスタンプは、いちばん{上|うえ}のすぐ{下|した}に{入|い}れる。うばわれても、{取|と}り{返|かえ}せる。')}

  ${h2(8, 'ワープカード')}
  ${step(1, 'ほかの{人|ひと}のワープカードをうばったら', '{表向|おもてむ}きのカードなら、どこへでも{移動|いどう}できる。', img('warp-1', 'ワープカードの3の上に8', 'sm'))}
  ${step(2, '{行|い}けるのは{表向|おもてむ}きのカードだけ', 'ワープした{先|さき}では、スタンプを{置|お}かず、うばうこともできない。', img('warp-2', '行けるのは表向きのカード（○）', 'sq'))}
  ${point('だれのものでもない・{自分|じぶん}のワープカードでは、ワープできない。', 'warn')}

  ${h2(9, 'リバース')}
  <p class="rgek"><b style="font-size:20px;letter-spacing:.1em">${R('リバース')}</b>　${R('{英語|えいご}で「ひっくり{返|かえ}す」という{意味|いみ}。')}</p>
  ${step(1, 'どこかの{建物|たてもの}に4{枚目|まいめ}のスタンプが{置|お}かれたら', 'リバースカードをひっくり{返|かえ}す。', img('rev-1', '4枚目のスタンプでリバースカードをひっくり返す'))}
  ${img('rev-scale', 'ふつう：大きい数字が強い。リバース：小さい数字が強い', 'wide')}
  ${point('{一度|いちど}ひっくり{返|かえ}したら、{最後|さいご}まで{元|もと}にもどらない。4{枚目|まいめ}の{勝|か}ち{負|ま}けは、ひっくり{返|かえ}す{前|まえ}のルールで{決|き}める。')}

  ${h2(10, 'ゲームのおわりと{点数|てんすう}')}
  <p>${R('{全員|ぜんいん}が12{枚|まい}{使|つか}ったらおしまい。いちばん{上|うえ}が{自分|じぶん}のスタンプの{建物|たてもの}の{点数|てんすう}を{足|た}す。')}</p>
  <h3 class="rh3">${R('ボーナス')}</h3>
  <ul class="rbonus">
    <li><span class="rplus">${R('+3{点|てん}')}</span><span>${R('いちばん{多|おお}く{重|かさ}なった{建物|たてもの}の{持|も}ち{主|ぬし}')}</span></li>
    <li><span class="rplus">${R('1{点|てん}→2{点|てん}')}</span><span>${R('1{点|てん}の{建物|たてもの}をいちばん{多|おお}く{持|も}つ{人|ひと}は、1{点|てん}が2{点|てん}に')}</span></li>
  </ul>
  <div class="rbox"><b>${R('{計算|けいさん}の{例|れい}')}</b>${img('end-calc', '6点、4点、3点、1点の建物3枚で2×3、合計19点', 'wide')}</div>
  <p class="rgoal">${R('{合計|ごうけい}がいちばん{多|おお}い{人|ひと}の{勝|か}ち！{同点|どうてん}ならみんな{勝|か}ち')}</p>

  <div class="rafter"><h2>${R('ゲームのあとは、{本物|ほんもの}を{見|み}に{行|い}こう！')}</h2>
    <p>${R('カードの{建物|たてもの}は、ぜんぶ{愛知県|あいちけん}にある{本物|ほんもの}の{文化財|ぶんかざい}。アプリで、{集|あつ}めた{建物|たてもの}をめぐるルートを{作|つく}れます。')}</p></div>
  </div>`,
  };
};

VIEWS.notfound = () => ({ title: 'みつかりません', back: true, html: `<div class="empty"><p>${R('{見|み}つからなかったよ。')}</p><a class="btn" href="#/">${R('カメラで{読|よ}む へ')}</a></div>` });

/* ---------- ルーター ---------- */
function router() {
  stopScan();
  const parts = (location.hash.replace(/^#\/?/, '') || '').split('/');
  const page = parts[0] || 'photo';   // 最初の画面は「カメラで読む」
  let v;
  if (page === 'route') v = VIEWS.route(parts[1] || 'cur', parts[2]);
  else if (page === 'card') v = VIEWS.zukan(parts[1]);   // 前のリンク用
  else if (page === 'zukan') v = VIEWS.zukan(parts[1]);
  else v = (VIEWS[page] || VIEWS.notfound)();
  document.body.dataset.page = page;
  $('#title').innerHTML = v.title;
  $('#back').hidden = !v.back;
  $('#main').innerHTML = v.html;
  document.title = page === 'photo' ? 'たてものがたり' : `${v.title.replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '')} | たてものがたり`;
  if (v.after) v.after();
  updateNav(page === 'look' ? 'zukan' : page);   // 調べる画面は、図鑑の仲間
  window.scrollTo(0, 0);
}

/* ---------- 下のナビ（どの画面からでも移動できる） ---------- */
let navPage = 'photo';
function updateNav(page) {
  if (page !== undefined) navPage = page;
  document.querySelectorAll('#tabs [data-page]').forEach(a => {
    if (a.dataset.page === navPage) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const n = S.cur.length, b = $('#tabCount');
  if (b) { b.hidden = !n; b.textContent = n; }
  const rt = document.querySelector('#tabs [data-page=route]');
  if (rt) rt.setAttribute('aria-label', n ? `ルート（${n}か所）` : 'ルート');
}
function rerender() { const y = window.scrollY; router(); window.scrollTo(0, y); }

/* ---------- 操作 ---------- */
const ACT = {
  back() { if (navStack.length > 1) history.back(); else location.hash = '#/'; },
  jump(el) { const t = document.getElementById(el.dataset.to); if (t) { t.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); t.querySelector('h2').focus({ preventScroll: true }); } },
  detail(el) { location.hash = `#/zukan/${el.dataset.id}`; },
  zgo(el) { zukanGo(Number(el.dataset.id), el.dataset.dir); },
  by(el) {
    const v = el.dataset.v, other = v === 'name' ? 'area' : 'name';
    S.by[v] = !S.by[v];
    if (!S.by.name && !S.by.area) S.by[other] = true;   // 両方はずれたら、おしていない方を選ぶ
    document.querySelectorAll('[data-act=by]').forEach(b => b.setAttribute('aria-pressed', S.by[b.dataset.v]));
    const box = $('#zq'); if (box) box.placeholder = searchPlaceholder(box.dataset.ex);
    if ($('#zlist')) renderZukan();
  },
  zsort(el) { S.pref.zsort = el.dataset.v; savePref(); document.querySelectorAll('[data-act=zsort]').forEach(b => b.setAttribute('aria-pressed', b === el)); renderZukan(); },
  zcat(el) { S.zcat = el.dataset.v; document.querySelectorAll('[data-act=zcat]').forEach(b => b.setAttribute('aria-pressed', b === el)); renderZukan(); },
  /** 図鑑の一覧の「＋」：ルートに入れる・はずす（画面は作り直さない） */
  ztoggle(el) {
    const id = Number(el.dataset.id), i = S.cur.indexOf(id), c = BYID.get(id);
    if (i >= 0) { S.cur.splice(i, 1); saveCur(); toast(`${esc(c.name)}をはずしたよ`); } else addCard(id);
    const on = S.cur.includes(id);
    el.setAttribute('aria-pressed', on); el.setAttribute('aria-label', `${c.name}を${on ? 'ルートからはずす' : 'ルートに入れる'}`);
    el.innerHTML = on ? '✓' : '＋'; el.closest('li').classList.toggle('on', on);
  },
  toggleDetail(el) {
    const id = Number(el.dataset.id), i = S.cur.indexOf(id);
    if (i >= 0) { S.cur.splice(i, 1); saveCur(); toast('ルートからはずしたよ'); } else addCard(id);
    rerender();
  },
  up(el) { const i = +el.dataset.i; [S.cur[i - 1], S.cur[i]] = [S.cur[i], S.cur[i - 1]]; saveCur(); rerender(); },
  down(el) { const i = +el.dataset.i; [S.cur[i + 1], S.cur[i]] = [S.cur[i], S.cur[i + 1]]; saveCur(); rerender(); },
  remove(el) { const c = BYID.get(S.cur[+el.dataset.i]); S.cur.splice(+el.dataset.i, 1); saveCur(); toast(`${esc(c.name)}をはずしたよ`); rerender(); },
  clear() { if (confirm('ルートのカードをぜんぶ消しますか？')) { S.cur = []; saveCur(); S.months = {}; saveMonths(); rerender(); } },
  mode(el) { S.pref.mode = el.dataset.v; savePref(); rerender(); },
  fromHere(el) { S.pref.fromHere = el.checked; savePref(); rerender(); },
  sort() {
    const done = start => { S.cur = nearestOrder(S.cur, start); saveCur(); toast(start ? '今いる場所から近い順にしたよ' : '1まい目から近い順にしたよ'); rerender(); };
    if (!navigator.geolocation) return done(null);
    navigator.geolocation.getCurrentPosition(p => done({ lat: p.coords.latitude, lng: p.coords.longitude }), () => done(null), { timeout: 8000, maximumAge: 300000 });
  },
  share(el) { shareRoute(parseIds(el.dataset.ids)); },
  edit(el) {
    if (S.cur.length && !confirm('いまのルートを、このルートで置きかえますか？')) return;
    S.cur = parseIds(el.dataset.ids); saveCur(); location.hash = '#/route';
  },
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.tagName === 'INPUT') return;
  const fn = ACT[el.dataset.act]; if (fn) { e.preventDefault(); fn(el); }
});
document.addEventListener('change', e => {
  const el = e.target.closest('input[data-act]'); if (el && ACT[el.dataset.act]) ACT[el.dataset.act](el);
});
const navStack = [location.hash];
let navReplace = false;   // 図鑑でとなりへ移るときは、履歴を積まない（「もどる」で一覧へもどれるように）
window.addEventListener('hashchange', () => {
  if (navReplace) { navStack[navStack.length - 1] = location.hash; navReplace = false; }
  else if (navStack.length > 1 && navStack[navStack.length - 2] === location.hash) navStack.pop(); else navStack.push(location.hash);
  router();
});

/* ---------- 図鑑：左右にスライドして、となりの文化財へ ---------- */
function zukanGo(id, dir) {
  if (!BYID.has(id)) return;
  navReplace = true;
  location.replace(`#/zukan/${id}`);
  const m = $('#main');
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    m.classList.remove('slide-next', 'slide-prev'); void m.offsetWidth; m.classList.add(dir === 'prev' ? 'slide-prev' : 'slide-next');
  }
}
(() => {
  let x0 = null, y0 = 0, t0 = 0;
  const onDetail = () => /^#\/zukan\/\d+$/.test(location.hash);
  document.addEventListener('touchstart', e => {
    if (!onDetail() || e.touches.length !== 1 || e.target.closest('input, textarea, select')) { x0 = null; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now();
  }, { passive: true });
  document.addEventListener('touchend', e => {
    if (x0 === null || !onDetail()) return;
    const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
    x0 = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5 || Date.now() - t0 > 900) return;   // たてのスクロールや、ゆっくりした動きは無視
    const order = zukanOrder(), i = order.findIndex(c => c.id === Number(location.hash.split('/')[2]));
    const to = order[i + (dx < 0 ? 1 : -1)];   // 左へ払う＝つぎ、右へ払う＝まえ
    if (to) zukanGo(to.id, dx < 0 ? 'next' : 'prev');
  }, { passive: true });
})();

/* ---------- カメラでカードを読む ---------- */
// 点数の色と写真の模様で見分け、四すみの点で確かめる（matcher.js, dots.js）。QRが印刷されたカードは、使える端末ではQRでも読む
const CAP = CardMatcher.SRC;                 // 読み取り画像 144px
const CARD_IN_CAP = 120;                     // そのうちカードが入るはずの大きさ
const GUIDE = 0.76;                          // 枠の大きさ（カメラ画面に対して）
let stream = null, scanTimer = 0, qrDetector = null, matcherReady = null;
let paused = false, lastTop = null, streak = 0;
const cooldown = new Map();                  // id → この時刻まで同じカードを出さない

function ensureMatcher() {
  if (!matcherReady) { Dots.setCodes(CARDS); matcherReady = CardMatcher.load([...CARDS.map(c => c.id), 'warp']); }
  return matcherReady;
}
const capCanvas = document.createElement('canvas');
capCanvas.width = capCanvas.height = CAP;
const capCtx = capCanvas.getContext('2d', { willReadFrequently: true });

async function startScan() {
  const msg = $('#camMsg'), video = $('#video');
  paused = false; lastTop = null; streak = 0;
  if (!navigator.mediaDevices?.getUserMedia) { msg.innerHTML = R('このブラウザではカメラが{使|つか}えないよ。「カード{一覧|いちらん}」の「＋」を{使|つか}ってね。'); return; }
  const ready = ensureMatcher();
  try {
    if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) qrDetector = new BarcodeDetector({ formats: ['qr_code'] });
  } catch { qrDetector = null; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
  } catch {
    msg.innerHTML = R('カメラを{使|つか}えなかったよ。{設定|せってい}でカメラを{許可|きょか}するか、「カード{一覧|いちらん}」の「＋」を{使|つか}ってね。'); return;
  }
  if (!$('#video')) { stopScan(); return; } // すでに別の画面
  video.srcObject = stream; await video.play().catch(() => {});
  await ready;
  if (!$('#video')) { stopScan(); return; }
  msg.hidden = true; $('#frame').hidden = false;
  const loop = async () => {
    if (!stream) return;
    if (!paused) await tick();
    scanTimer = setTimeout(loop, 220);
  };
  loop();
}
function stopScan() {
  clearTimeout(scanTimer);
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
}
/** 枠の部分（＋まわりに少し余白）を 144px に切り出す */
function capture() {
  const v = $('#video'); if (!v || v.readyState < 2 || !v.videoWidth) return null;
  const side = Math.min(v.videoWidth, v.videoHeight);           // object-fit: cover の正方形で見えている範囲
  const cap = side * GUIDE * CAP / CARD_IN_CAP;
  const sx = (v.videoWidth - cap) / 2, sy = (v.videoHeight - cap) / 2;
  capCtx.drawImage(v, sx, sy, cap, cap, 0, 0, CAP, CAP);
  lastCap = { sx, sy, cap };
  return capCtx.getImageData(0, 0, CAP, CAP).data;
}
/** 四すみの点を、同じ範囲を大きく（HI px）切り出して読む。top: rank() の1位（見本と重なった位置） */
const HI = 480;
const hiCanvas = document.createElement('canvas');
hiCanvas.width = hiCanvas.height = HI;
const hiCtx = hiCanvas.getContext('2d', { willReadFrequently: true });
let lastCap = null;
const FIT_OK_D = 1.6, FIT_OK_M = 0.15, FIT_SURE_D = 1.2, FIT_SURE_M = 0.2;   // わくで合わせ直したときの判定（dev/look-test.html と同じ）
/** 同じ範囲を大きく（HI px）切り出して、色わく版の白い線とわくでカードの位置・傾きを合わせ直し、
 * その位置で四すみの点を読み、絵ももう一度見比べる。top: rank() の1位（だいたいの位置） */
function readNow(top) {
  const v = $('#video'); if (!v || !lastCap || !top || top.x0 == null) return null;
  const { sx, sy, cap } = lastCap;
  hiCtx.drawImage(v, sx, sy, cap, cap, 0, 0, HI, HI);
  const hi = hiCtx.getImageData(0, 0, HI, HI).data, raw = Dots.getter(hi, HI);
  const fit = Dots.fitFrame(raw, top);
  if (fit) {
    const keep = Dots.search; Dots.setSearch(0.012);           // 位置が合っているので、点はせまく探す
    const get = (u, vv, out) => { const [x, y] = fit.map(u, vv); raw(x, y, out); };
    const dots = Dots.readAnyOrientation(k => Dots.rotate(get, k), fit.size * cap);
    Dots.setSearch(keep);
    const best = new Map();                                     // 絵を4つの向きで見比べ、カードごとにいちばん近い向き
    for (let r = 0; r < 4; r++) {
      const q = CardMatcher.rawFeatures(hi, HI, HI, (u, vv) => { [u, vv] = CardMatcher.turn(u, vv, r); const [x, y] = fit.map(u, vv); return [x * HI, y * HI]; });
      for (const e of CardMatcher.compareRaw(q)) { const c = best.get(e.id); if (!c || e.d < c.d) best.set(e.id, e); }
    }
    return { dots, fit, fl: [...best.values()].sort((a, b) => a.d - b.d) };
  }
  const get = (u, vv, out) => { [u, vv] = CardMatcher.turn(u, vv, top.rot); raw(top.x0 + u * top.size, top.y0 + vv * top.size, out); };
  return { dots: Dots.readAnyOrientation(k => Dots.rotate(get, k), top.size * cap), fit: null };
}
async function tick() {
  const v = $('#video'); if (!v) return;
  if (qrDetector) {
    try {
      const r = await qrDetector.detect(v);
      if (r[0]?.rawValue) { const id = cardFromText(r[0].rawValue); if (id != null && BYID.has(id)) { propose([{ id, d: 0 }], true); return; } }
    } catch { /* QRは読めなくてもよい */ }
  }
  const px = capture(); if (!px) return;
  let list = CardMatcher.rank(px, CAP, CAP, CARD_IN_CAP);
  const rd = readNow(list[0]);
  let ok, sure;
  if (rd && rd.fit) {
    // わくが見つかった：合わせ直した位置の見比べを使う。
    // 「はっきり読めた」（調べるときはすぐ図鑑を開く）のは、絵の差がはっきりしていて、四すみの点の数も合ったときだけ
    list = Dots.rerank(rd.fl, rd.dots);
    const top = list[0], m0 = rd.fl[1].d - rd.fl[0].d;
    ok = top.d < FIT_OK_D && list[1].d - top.d > FIT_OK_M;
    sure = dotsAgree(top, rd.dots) && rd.fl[0].id === top.id && top.d < FIT_SURE_D && m0 > FIT_SURE_M;
  } else {
    // わくが見つからない：候補を出すだけで、すぐには開かない（まちがいを防ぐ）
    list = Dots.rerank(list, rd && rd.dots);
    const j = CardMatcher.judge(list);
    ok = j.ok; sure = false;
  }
  const top = list[0];
  const st = $('#scanStatus');
  if (!ok) { streak = 0; lastTop = null; if (st) st.innerHTML = R('カードを{枠|わく}にぴったり{合|あ}わせてね'); return; }
  if ((cooldown.get(top.id) || 0) > Date.now()) return;
  streak = top.id === lastTop ? streak + 1 : 1; lastTop = top.id;
  if (st) st.innerHTML = R('{読|よ}みとり{中|ちゅう}…そのまま{動|うご}かさないでね');
  if (streak >= 3) propose(list, sure);
}
/** 読んだ四すみの点の数が、そのカードの点の数と同じか（自信があるときだけ true） */
function dotsAgree(c, st) {
  if (!c || !st || !st.code || !(st.conf > 0.55) || !(st.quality >= 35)) return false;
  const code = Dots.codeOf(c.id);
  return !!code && code.every((n, i) => n === st.code[i]);
}
/** 「これかな？」を出す。1位を大きく、ほかの候補を小さく */
function propose(list, sure) {
  const box = $('#cand'); if (!box) return;
  const top = list[0];
  if (top.id === 'warp') {
    cooldown.set('warp', Date.now() + 4000); streak = 0;
    toast(R('ワープカードだよ。ほかの{人|ひと}のワープカードをうばうと、{好|す}きな{場所|ばしょ}へ{行|い}ける'));
    return;
  }
  if (sure) { lookOpen(top.id); return; }   // はっきり読めたら、すぐ図鑑へ
  paused = true; streak = 0;
  const st = $('#scanStatus'); if (st) st.innerHTML = R('{見|み}つけたよ！');
  if (navigator.vibrate) navigator.vibrate(40);
  const c = BYID.get(top.id);
  const alts = list.slice(1).filter(e => e.id !== 'warp').slice(0, 2).map(e => BYID.get(e.id));
  box.innerHTML = `
    <div class="cand-main" style="--c:${c.color}">
      ${art(c)}
      <div><p class="cand-q">${sure ? 'このカードだね！' : 'このカードかな？'}</p>
      <p class="cand-nm">${R(c.name_ruby)}</p>${pt(c)}</div>
    </div>
    <button class="btn primary" data-act="lookOpen" data-id="${c.id}"><span class="ico">📖</span>${R('{図鑑|ずかん}で{見|み}る')}</button>
    ${alts.length ? `<p class="muted" style="margin:12px 0 4px">${R('ちがうときは、こっちかな？')}</p>
    <div class="cand-alts">${alts.map(a => `<button data-act="lookOpen" data-id="${a.id}" style="--c:${a.color}">${art(a)}<span>${R(a.name_ruby)}</span></button>`).join('')}</div>` : ''}
    <button class="btn ghost" data-act="retry" style="margin-top:10px">${R('ほかのカードを{調|しら}べる')}</button>`;
  box.hidden = false;
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function closeCand(id) {
  const box = $('#cand'); if (box) { box.hidden = true; box.innerHTML = ''; }
  if (id != null) cooldown.set(id, Date.now() + 5000);
  lastTop = null; streak = 0;
  const st = $('#scanStatus'); if (st) st.innerHTML = R('つぎのカードを{枠|わく}に{合|あ}わせてね');
  setTimeout(() => { paused = false; }, 600);
}
ACT.retry = () => closeCand(lastTop);
/** 調べる：図鑑のそのカードのページへ（もどると、またカメラで調べられる） */
function lookOpen(id) {
  if (!BYID.has(id)) return;
  cooldown.set(id, Date.now() + 5000);
  if (navigator.vibrate) navigator.vibrate(40);
  location.hash = `#/zukan/${id}`;
}
ACT.lookOpen = el => lookOpen(Number(el.dataset.id));

function cardFromText(text) {
  try { const u = new URL(text, BASE()); const c = u.searchParams.get('card'); if (c != null) return Number(c); } catch { /* URLでない */ }
  return /^\d+$/.test(text.trim()) ? Number(text.trim()) : null;
}
/* ---------- 写真1枚でまとめて読む ---------- */
const COLOR_LABEL = { black: 'くろ', white: 'しろ', pink: 'ピンク', blue: 'みずいろ', red: '赤', yellow: '黄', green: '緑', purple: '紫' };   // スタンプの色（ゲームの色は くろ・しろ・ピンク・みずいろ）
const COLOR_CSS = { black: '#222', white: '#9a9a9a', pink: '#d0559b', blue: '#3aaecb', red: '#c8323a', yellow: '#e0b100', green: '#2f9a4f', purple: '#7a4bb3' };
const photoState = { res: null, color: null, rows: [] };

async function readPhoto(file) {
  const out = $('#photoOut'); if (!out) return;
  out.innerHTML = `<p class="scan-status" id="photoStep">${R('{準備|じゅんび}しているよ…')}</p>`;
  try {
    await ensureMatcher();
    const res = await PhotoReader.read(file, step => { const el = $('#photoStep'); if (el) el.textContent = step + '…'; });
    photoState.res = res;
    // いちばん多い色を「自分」に
    const count = {};
    res.items.forEach(it => { count[it.stamp.color] = (count[it.stamp.color] || 0) + 1; });
    photoState.color = Object.keys(count).sort((a, b) => count[b] - count[a])[0] || null;
    photoState.rows = res.items.map(it => ({
      month: it.number.num, id: it.id === 'warp' ? 'warp' : it.id, use: true, color: it.stamp.color,
      sureNum: it.number.margin > 0.15 && it.number.score > 0.6 && !it.number.fixedFrom,   // 新しいスタンプの試験で、正しく読めたものは差 0.18 以上
      crop: it.crop.toDataURL('image/jpeg', 0.8),
    }));
    if (!$('#photoOut')) return;
    renderPhotoResult();
  } catch (e) {
    console.error(e);
    out.innerHTML = `<p class="note">${R('{読|よ}みこめなかったよ。もう{一度|いちど}{撮|と}ってみてね。')}</p>`;
  }
}

/** 読みとった写真に、自分のカードの枠と月を書きこんだ絵。月や色を直したときだけ描き直す */
let overviewCache = { key: '', url: '' };
function photoOverview() {
  const { canvas, items } = photoState.res;
  const key = photoState.color + '|' + photoState.rows.map(r => `${r.month}${r.use ? '+' : '-'}${r.color}`).join(',');
  if (overviewCache.res === photoState.res && overviewCache.key === key) return overviewCache.url;
  const c = document.createElement('canvas'), k = Math.min(1, 900 / canvas.width);
  c.width = canvas.width * k; c.height = canvas.height * k;
  const x = c.getContext('2d'); x.drawImage(canvas, 0, 0, c.width, c.height);
  x.font = `bold ${Math.max(14, 22 * k)}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
  items.forEach((it, i) => {
    const row = photoState.rows[i], mine = row.color === photoState.color && row.use;
    const cd = it.card;
    x.save(); x.translate(cd.cx * k, cd.cy * k); x.rotate(cd.angle);
    x.lineWidth = 3; x.strokeStyle = mine ? '#ffd400' : 'rgba(255,255,255,.5)';
    x.strokeRect(-cd.side * k / 2, -cd.side * k / 2, cd.side * k, cd.side * k); x.restore();
    if (mine) {
      const r = Math.max(12, it.stamp.r * k * 1.4);
      x.fillStyle = '#ffd400'; x.beginPath(); x.arc(it.stamp.cx * k + it.stamp.r * k * 2.2, it.stamp.cy * k - it.stamp.r * k * 2.2, r, 0, 7); x.fill();
      x.fillStyle = '#222'; x.fillText(String(row.month), it.stamp.cx * k + it.stamp.r * k * 2.2, it.stamp.cy * k - it.stamp.r * k * 2.2 + 1);
    }
  });
  overviewCache = { res: photoState.res, key, url: c.toDataURL('image/jpeg', 0.85) };
  return overviewCache.url;
}

function renderPhotoResult() {
  const out = $('#photoOut'); if (!out || !photoState.res) return;
  const rows = photoState.rows;
  if (!rows.length) {
    out.innerHTML = `<p class="note">${R('スタンプが{見|み}つからなかったよ。カードを{少|すこ}しはなして、{明|あか}るい{所|ところ}で{撮|と}ってみてね。')}</p>`;
    return;
  }
  const colors = [...new Set(rows.map(r => r.color))];
  const mine = rows.map((r, i) => ({ ...r, i })).filter(r => r.color === photoState.color).sort((a, b) => a.month - b.month);
  const dupMonth = new Set(mine.filter(r => r.use).map(r => r.month).filter((m, j, a) => a.indexOf(m) !== j));
  const dupCard = new Set(mine.filter(r => r.use && r.id !== 'warp').map(r => r.id).filter((m, j, a) => a.indexOf(m) !== j));   // ワープは2枚あってよい
  // どこが重なっているかを書く（例：「犬山城が 3月と7月の 2つにあるよ」「5月が 犬山城と徳川美術館の 2つにあるよ」）
  const cardName = id => id === 'warp' ? 'ワープ' : esc(BYID.get(id).name);
  const dupCardMsg = [...dupCard].map(id => { const ms = mine.filter(r => r.use && r.id === id).map(r => r.month);
    return `<b>${cardName(id)}</b>${R('が')} ${ms.map(gatsu).join('と')}${R('の')} ${ms.length}${R('つにあるよ。')}`; });
  const dupMonthMsg = [...dupMonth].sort((a, b) => a - b).map(m => { const ids = mine.filter(r => r.use && r.month === m).map(r => r.id);
    return `<b>${gatsu(m)}</b>${R('が')} ${ids.map(cardName).join('と')}${R('の')} ${ids.length}${R('つにあるよ。')}`; });
  const okCount = mine.filter(r => r.use && r.id !== 'warp').length;
  out.innerHTML = `
    <img class="photo-overview" src="${photoOverview()}" alt="読みとった写真">
    ${colors.length > 1 ? `<p style="margin:12px 0 4px"><b>${R('{自分|じぶん}のスタンプの{色|いろ}は？')}</b></p>
      <div class="chips">${colors.map(c => `<button class="chip" data-act="photoColor" data-v="${c}" aria-pressed="${c === photoState.color}" style="--c:${COLOR_CSS[c] || '#444'}">${COLOR_LABEL[c] || c}（${rows.filter(r => r.color === c).length}）</button>`).join('')}</div>` : ''}
    <p class="muted" style="margin-top:12px">${R('{月|つき}がちがっていたら{直|なお}してね。ルートに{入|い}れないカードは「{入|い}れる」をはずしてね。')}<span class="warn-dot"></span>${R('は{自信|じしん}がないところ。')}</p>
    <ol class="photo-list">${mine.map(r => {
      const c = r.id === 'warp' ? null : BYID.get(r.id);
      return `<li class="photo-row${r.use ? '' : ' off'}" style="--c:${c ? c.color : WARP_COLOR}">
        <select class="month-sel${!r.sureNum || dupMonth.has(r.month) ? ' warn' : ''}" data-i="${r.i}" aria-label="月">${Array.from({ length: 12 }, (_, k) => `<option value="${k + 1}" ${r.month === k + 1 ? 'selected' : ''}>${k + 1}月</option>`).join('')}</select>
        <img class="photo-crop" src="${r.crop}" alt="写真のカード">
        <span class="photo-arrow" aria-hidden="true">→</span>
        ${c ? art(c, 'photo-tpl') : '<span class="photo-tpl"></span>'}
        <label class="photo-use"><input type="checkbox" data-i="${r.i}" ${r.use ? 'checked' : ''}><span>入れる</span></label>
      </li>`;
    }).join('')}</ol>
    ${dupMonth.size ? `<p class="note">${R('{同|おな}じ{月|つき}がかさなっているよ。たしかめてね。')}<br>${dupMonthMsg.join('<br>')}</p>` : ''}
    ${dupCard.size ? `<p class="note">${R('{同|おな}じカードがかさなっているよ。たしかめてね。')}<br>${dupCardMsg.join('<br>')}</p>` : ''}
    ${okCount ? tabiBox(mine.filter(r => r.use && r.id !== 'warp').map(r => ({ card: BYID.get(r.id), month: r.month })), true) : ''}
    <button class="btn primary" data-act="photoToRoute" ${okCount ? '' : 'disabled'} style="margin-top:12px"><span class="ico">🗺️</span>${R('この{順|じゅん}でルートにする')}（${okCount}か所）</button>`;
  out.querySelectorAll('.month-sel').forEach(el => el.addEventListener('change', () => { photoState.rows[+el.dataset.i].month = +el.value; photoState.rows[+el.dataset.i].sureNum = true; renderPhotoResult(); }));
  out.querySelectorAll('.photo-use input').forEach(el => el.addEventListener('change', () => { photoState.rows[+el.dataset.i].use = el.checked; renderPhotoResult(); }));
}
ACT.photoColor = el => { photoState.color = el.dataset.v; renderPhotoResult(); };
ACT.photoToRoute = () => {
  const mine = photoState.rows.filter(r => r.color === photoState.color && r.use && r.id !== 'warp').sort((a, b) => a.month - b.month);
  const ids = [], months = {};
  for (const r of mine) if (!ids.includes(r.id)) { ids.push(r.id); months[r.id] = r.month; }
  if (!ids.length) return;
  if (S.cur.length && !confirm('いまのルートを、この写真のルートで置きかえますか？')) return;
  S.cur = ids; saveCur(); S.months = months; saveMonths();
  photoState.res = null; photoState.rows = [];
  toast(`${ids.length}か所のルートができたよ`);
  location.hash = '#/route';
};

/* ---------- 点数の計算（ゲームのおわりに・1台のスマホで全員分） ---------- */
// 人ごとに「何点のカードを何枚持っているか」を入れる（数字を打つか、－／＋）。ボーナスは自動で足す
// ボーナスは、ボタンをおすと足す（もう一度おすと取り消し）
//  ・いちばん多く重なった建物の持ち主：+3点
//  ・1点の建物をいちばん多く持つ人：1点が2点に（1点の枚数だけ増える）。ワープは1点だが建物ではないので数えない
const LS_SCORE = 'tatemono.score.v3';
const SC_COLORS = ['black', 'white', 'pink', 'blue'];
const SC_CSS = { black: '#222', white: '#8a8a8a', pink: '#d0559b', blue: '#2f9fbe' };
const SC_LABEL = { black: 'くろ', white: 'しろ', pink: 'ピンク', blue: 'みずいろ' };
const scBlank = () => ({ c: [0, 0, 0, 0, 0, 0], warp: 0, most: false, one: false });   // c[i]：(i+1)点のカードの枚数
const SC = Object.assign({ players: [...SC_COLORS], sel: 'black', n: {} }, load(LS_SCORE, {}));
SC_COLORS.forEach(k => { SC.n[k] = Object.assign(scBlank(), SC.n[k]); });
const saveScore = () => save(LS_SCORE, SC);
const scMax = i => i === 'warp' ? 2 : CARDS.filter(c => c.points === i + 1).length;   // その点数のカードは全部で何枚あるか

function scoreCalc() {
  return SC.players.map(k => {
    const d = SC.n[k];
    const base = d.c.reduce((a, n, i) => a + n * (i + 1), 0) + d.warp;
    const b1 = d.one ? d.c[0] : 0;   // 1点が2点に＝1点の枚数だけ増える
    const b3 = d.most ? 3 : 0;
    return { k, base, b1, b3, total: base + b1 + b3 };
  });
}

VIEWS.score = () => {
  if (!SC.players.includes(SC.sel)) SC.sel = SC.players[0];
  return {
    title: R('{点数|てんすう}の{計算|けいさん}'), back: false,
    html: `
  <p class="muted" style="margin:0 0 8px">${R('ゲームのおわりに、{人|ひと}ごとに「{何点|なんてん}のカードを{何枚|なんまい}」{持|も}っているかを{入|い}れてね。いちばん{上|うえ}が{自分|じぶん}のスタンプのカードだけ{数|かぞ}えるよ。ボーナスは、ボタンをおすと{足|た}されるよ。')}</p>
  <div class="chips by" style="padding-top:0"><span class="by-label">${R('あそぶ{人|ひと}')}</span>${SC_COLORS.map(k => `<button class="chip" data-act="scPlayer" data-v="${k}" aria-pressed="${SC.players.includes(k)}" style="--c:${SC_CSS[k]}">${SC_LABEL[k]}</button>`).join('')}</div>
  <div class="sc-tabs" id="scTabs" role="tablist"></div>
  <section class="panel sc-edit" id="scEdit"></section>
  <section class="panel sc-result" id="scResult" aria-live="polite"></section>
  <button class="btn ghost" data-act="scReset" style="width:100%">${R('ぜんぶ0にもどす')}</button>`,
    after() { renderScore(true); },
  };
};

/** edit: 入力の欄も作り直すか（人を切りかえたとき）。打っている途中は結果だけ書きかえる */
function renderScore(edit) {
  const res = scoreCalc(), by = Object.fromEntries(res.map(r => [r.k, r]));
  const tabs = $('#scTabs'); if (!tabs) return;
  tabs.innerHTML = SC.players.map(k => `<button role="tab" class="sc-tab" data-act="scSel" data-v="${k}" aria-selected="${k === SC.sel}" style="--c:${SC_CSS[k]}"><span>${SC_LABEL[k]}</span><b>${by[k].total}</b><small>${R('{点|てん}')}</small></button>`).join('');
  if (edit) {
    const d = SC.n[SC.sel], row = (key, label, pts, color) => {
      const v = key === 'warp' ? d.warp : d.c[key];
      return `<div class="sc-row"><span class="rpt" style="background:${color}">${label}</span>
        <button class="sc-step" data-act="scStep" data-key="${key}" data-d="-1" aria-label="${label}を1まいへらす">－</button>
        <input class="sc-num" type="number" inputmode="numeric" min="0" max="${scMax(key)}" value="${v}" data-key="${key}" aria-label="${label}の枚数">
        <button class="sc-step" data-act="scStep" data-key="${key}" data-d="1" aria-label="${label}を1まいふやす">＋</button>
        <span class="sc-sub" data-sub="${key}">${v * pts}${R('{点|てん}')}</span></div>`;
    };
    $('#scEdit').style.setProperty('--c', SC_CSS[SC.sel]);
    $('#scEdit').innerHTML = `<h3>${R(`${SC_LABEL[SC.sel]}の{人|ひと}のカード`)}</h3>
      ${[5, 4, 3, 2, 1, 0].map(i => row(i, `${i + 1}点`, i + 1, POINT_COLOR[i + 1])).join('')}
      ${row('warp', 'ワープ', 1, WARP_COLOR)}
      <h4 class="sc-bh">${R('ボーナス')}</h4>
      <div class="sc-bonus">
        <button class="sc-bbtn" data-act="scBonus" data-v="most" aria-pressed="${d.most}"><span class="sc-chk" aria-hidden="true"></span><span class="sc-bt"><b>${R('+3{点|てん}')}</b>${R('いちばん{多|おお}くスタンプが{重|かさ}なった{建物|たてもの}の{持|も}ち{主|ぬし}')}</span></button>
        <button class="sc-bbtn" data-act="scBonus" data-v="one" aria-pressed="${d.one}"><span class="sc-chk" aria-hidden="true"></span><span class="sc-bt"><b>${R('1{点|てん}→2{点|てん}')}</b>${R('1{点|てん}の{建物|たてもの}をいちばん{多|おお}く{持|も}っている')}<small class="sc-hint" id="scHint"></small></span></button>
      </div>`;
    $('#scEdit').querySelectorAll('.sc-num').forEach(el => el.addEventListener('input', () => scSet(el.dataset.key, el.value, false)));
    $('#scEdit').querySelectorAll('.sc-num').forEach(el => el.addEventListener('change', () => scSet(el.dataset.key, el.value, true)));
  } else {
    const d = SC.n[SC.sel];
    $('#scEdit').querySelectorAll('[data-sub]').forEach(el => { const k = el.dataset.sub; el.innerHTML = (k === 'warp' ? d.warp : d.c[k] * (+k + 1)) + R('{点|てん}'); });
  }
  // 1点ボーナスの目安：いまの人が、1点のカードをいちばん多く持っているか
  const hint = $('#scHint');
  if (hint) {
    const d = SC.n[SC.sel], max1 = Math.max(0, ...SC.players.map(k => SC.n[k].c[0]));
    hint.innerHTML = d.c[0] > 0 && d.c[0] === max1 ? R(`（いま1{点|てん}がいちばん{多|おお}い・+${d.c[0]}{点|てん}）`) : '';
  }
  // 全員の合計が、カードの枚数より多くなっていないか
  const over = [0, 1, 2, 3, 4, 5].filter(i => SC.players.reduce((a, k) => a + SC.n[k].c[i], 0) > scMax(i)).map(i => `${i + 1}点`);
  if (SC.players.reduce((a, k) => a + SC.n[k].warp, 0) > 2) over.push('ワープ');
  const sorted = [...res].sort((a, b) => b.total - a.total), top = sorted[0].total;
  const winners = sorted.filter(r => r.total === top && top > 0);
  $('#scResult').innerHTML = `<h3>${R('{結果|けっか}')}</h3>
    ${winners.length ? `<p class="sc-win">${R(`🏆 ${winners.map(r => SC_LABEL[r.k]).join('と')}の{勝|か}ち！`)}</p>` : `<p class="muted">${R('カードの{枚数|まいすう}を{入|い}れると、ここに{結果|けっか}が{出|で}るよ。')}</p>`}
    <ol class="sc-rank">${sorted.map((r, i) => `<li style="--c:${SC_CSS[r.k]}"><span class="sc-no">${sorted.findIndex(x => x.total === r.total) + 1}</span><span class="sc-nm">${SC_LABEL[r.k]}</span>
      <span class="sc-bd">${R(`カード ${r.base}{点|てん}`)}${r.b1 ? R(` ＋ 1{点|てん}ボーナス ${r.b1}`) : ''}${r.b3 ? R(' ＋ ボーナス 3') : ''}</span><b>${r.total}<small>${R('{点|てん}')}</small></b></li>`).join('')}</ol>
    ${over.length ? `<p class="note">${R(`${over.join('・')}のカードが、{全部|ぜんぶ}で{入|はい}っている{枚数|まいすう}より{多|おお}いよ。たしかめてね。`)}</p>` : ''}`;
}
function scSet(key, raw, fix) {
  const d = SC.n[SC.sel], max = scMax(key === 'warp' ? 'warp' : +key);
  let v = parseInt(raw, 10); if (!Number.isFinite(v) || v < 0) v = 0; if (v > max) v = max;
  if (key === 'warp') d.warp = v; else d.c[+key] = v;
  saveScore();
  if (fix) { const el = $(`.sc-num[data-key="${key}"]`); if (el) el.value = v; }
  renderScore(false);
}
ACT.scStep = el => {
  const key = el.dataset.key, d = SC.n[SC.sel], cur = key === 'warp' ? d.warp : d.c[+key];
  scSet(key, cur + Number(el.dataset.d), true);
};
ACT.scBonus = el => {
  const d = SC.n[SC.sel], v = el.dataset.v; d[v] = !d[v]; saveScore();
  el.setAttribute('aria-pressed', d[v]); renderScore(false);
  toast(d[v] ? 'ボーナスを足したよ' : 'ボーナスを取り消したよ');
};
ACT.scSel = el => { SC.sel = el.dataset.v; saveScore(); renderScore(true); };
ACT.scPlayer = el => {
  const k = el.dataset.v, on = SC.players.includes(k);
  if (on && SC.players.length <= 2) { toast('2人より少なくはできないよ'); return; }
  SC.players = on ? SC.players.filter(x => x !== k) : SC_COLORS.filter(x => x === k || SC.players.includes(x));
  saveScore(); rerender();
};
ACT.scReset = () => {
  if (!confirm('全員の点数を0にもどしますか？')) return;
  SC_COLORS.forEach(k => { SC.n[k] = scBlank(); }); saveScore(); rerender();
};

/* ---------- はじまり ---------- */
async function init() {
  // 3つのデータは、順番を待たずにいっしょに読みこむ
  const json = url => fetch(url).then(r => r.json());
  const [cards, trip, more] = await Promise.allSettled([json('data/cards.json'), json('data/trip_text.json'), json('data/card_more.json')]);
  TRIP = trip.status === 'fulfilled' ? trip.value : null;                         // 旅の文（なくてもアプリは動く）
  MORE = more.status === 'fulfilled' ? more.value.cards || {} : {};              // 図鑑のくわしい情報（なくても動く）
  if (cards.status === 'fulfilled') CARDS = cards.value.cards;
  else {
    $('#main').innerHTML = `<div class="empty"><p>データを読みこめませんでした。電波を確かめて、もう一度開いてください。</p></div>`; return;
  }
  // 一覧・図鑑・スライドの順番は、よみの50音順
  CARDS.sort((a, b) => a.name_kana.localeCompare(b.name_kana, 'ja') || a.id - b.id);
  CARDS.forEach(c => { c.color = POINT_COLOR[c.points] || WARP_COLOR; BYID.set(c.id, c); });
  S.cur = parseIds(S.cur.join(','));

  // QR（?card=）や共有リンク（?route=）から開いたとき
  const p = new URLSearchParams(location.search);
  if (p.has('card') || p.has('route')) {
    history.replaceState(null, '', location.pathname + location.hash);
    if (p.has('card')) {
      const id = Number(p.get('card'));
      if (BYID.has(id)) { addCard(id); location.hash = '#/route'; }
    } else {
      const ids = parseIds(p.get('route'));
      if (ids.length) location.hash = `#/route/x/${ids.join(',')}`;
    }
  }
  router();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
init();
