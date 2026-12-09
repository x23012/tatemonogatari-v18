/* 写真1枚から、並べたカードと、その上の月のスタンプ（新しいスタンプ「11E」）をまとめて読む。
 * 1) 机の色とちがう正方形のまとまり＝カードを探す
 * 2) カードの中で「同じ色の丸い板」を探す（同じ色の所さがし＋円の投票。波の模様で確かめる）
 * 3) 板の彫った模様を SVG の見本と比べ、波の模様で向きを、上半分の数字で月を決める
 * 4) 板で隠れた所をのぞいて、点数の色と写真の模様でカードを見分け、四すみの点の数で確かめる */
'use strict';

const PhotoReader = (() => {
  const WORK = 1600;   // 処理する画像の長い辺(px)
  // ワープ（ほぼ無地）は、写りの悪いカードとまちがえやすいので、少しだけ選ばれにくくする。
  // 0.6 だとワープ自身を読み落とした。0.4 は、試験用写真6枚のワープ6/6・ほかをワープとまちがえ0、実写真3枚でワープとまちがえ1/32（0.6 と同じ）
  const OPT = { warpPenalty: 0.4 };

  /* ---------- 画像の準備 ---------- */
  async function loadImage(file) {
    const url = typeof file === 'string' ? file : URL.createObjectURL(file);
    try {
      if (window.createImageBitmap && typeof file !== 'string') {
        return await createImageBitmap(file, { imageOrientation: 'from-image' });
      }
      return await new Promise((ok, ng) => { const im = new Image(); im.onload = () => ok(im); im.onerror = ng; im.src = url; });
    } finally { if (typeof file !== 'string') setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  function toCanvas(img) {
    const w0 = img.width || img.naturalWidth, h0 = img.height || img.naturalHeight;
    const k = Math.min(1, WORK / Math.max(w0, h0));
    const c = document.createElement('canvas'); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
    const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  /** 連結成分（4近傍）。mask: Uint8Array → ラベル配列と各成分の情報 */
  function components(mask, w, h, minPx, maxPx) {
    const lab = new Int32Array(w * h), out = [], stack = new Int32Array(w * h);
    let id = 0;
    for (let s = 0; s < w * h; s++) {
      if (!mask[s] || lab[s]) continue;
      id++; let sp = 0; stack[sp++] = s; lab[s] = id;
      let n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0, sx = 0, sy = 0;
      while (sp) {
        const p = stack[--sp], x = p % w, y = (p / w) | 0;
        n++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && mask[p - 1] && !lab[p - 1]) { lab[p - 1] = id; stack[sp++] = p - 1; }
        if (x < w - 1 && mask[p + 1] && !lab[p + 1]) { lab[p + 1] = id; stack[sp++] = p + 1; }
        if (y > 0 && mask[p - w] && !lab[p - w]) { lab[p - w] = id; stack[sp++] = p - w; }
        if (y < h - 1 && mask[p + w] && !lab[p + w]) { lab[p + w] = id; stack[sp++] = p + w; }
      }
      if (n >= minPx && n <= maxPx) out.push({ id, n, x0, y0, x1, y1, cx: sx / n, cy: sy / n });
    }
    return { lab, comps: out };
  }

  /** 色の名前（色あいで分ける） */
  function colorName([r, g, b]) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (mx < 115 || d / (mx || 1) < 0.1) return 'black';
    let h = 0;
    if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
    if (h < 20 || h >= 345) return 'red';
    if (h < 70) return 'yellow';
    if (h < 170) return 'green';
    if (h < 255) return 'blue';
    if (h < 275) return 'purple';
    return 'pink';
  }

  /* ---------- 机の色・形の道具 ---------- */
  function tableColor(px, w, h) {
    // いちばん多い色（机）を、粗いヒストグラムで
    const bins = new Map();
    for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) {
      const i = (y * w + x) * 4, k = (px[i] >> 4) << 8 | (px[i + 1] >> 4) << 4 | (px[i + 2] >> 4);
      bins.set(k, (bins.get(k) || 0) + 1);
    }
    let bk = 0, bn = 0; for (const [k, n] of bins) if (n > bn) { bn = n; bk = k; }
    // そのビンに近い色の平均
    const c0 = [((bk >> 8) & 15) * 16 + 8, ((bk >> 4) & 15) * 16 + 8, (bk & 15) * 16 + 8];
    let r = 0, g = 0, b = 0, m = 0;
    for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) {
      const i = (y * w + x) * 4;
      if (Math.abs(px[i] - c0[0]) + Math.abs(px[i + 1] - c0[1]) + Math.abs(px[i + 2] - c0[2]) < 60) { r += px[i]; g += px[i + 1]; b += px[i + 2]; m++; }
    }
    return [r / m, g / m, b / m];
  }

  function dilate(m, w, h) { const o = new Uint8Array(m.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let dy = -1; dy <= 1 && !v; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && m[yy * w + xx]) { v = 1; break; } } o[y * w + x] = v; } return o; }
  function erode(m, w, h) { const o = new Uint8Array(m.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 1; for (let dy = -1; dy <= 1 && v; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h || !m[yy * w + xx]) { v = 0; break; } } o[y * w + x] = v; } return o; }

  /** 点の集まりの、いちばん小さい外接長方形（凸包＋回転） */
  function minAreaRect(pts, ox, oy) {
    const P = [];
    for (let i = 0; i < pts.length; i += 2) P.push([pts[i] + ox, pts[i + 1] + oy]);
    const hull = convexHull(P);
    let best = null;
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i], b = hull[(i + 1) % hull.length];
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(ang), s = Math.sin(ang);
      let mnu = Infinity, mxu = -Infinity, mnv = Infinity, mxv = -Infinity;
      for (const p of hull) { const u = p[0] * c + p[1] * s, v = -p[0] * s + p[1] * c; if (u < mnu) mnu = u; if (u > mxu) mxu = u; if (v < mnv) mnv = v; if (v > mxv) mxv = v; }
      const area = (mxu - mnu) * (mxv - mnv);
      if (!best || area < best.area) {
        const cu = (mnu + mxu) / 2, cv = (mnv + mxv) / 2;
        best = { area, w: mxu - mnu, h: mxv - mnv, angle: ang, cx: cu * c - cv * s, cy: cu * s + cv * c };
      }
    }
    if (!best) return { w: 0, h: 0, angle: 0, cx: 0, cy: 0 };
    // 角度は -45°〜45° にそろえる（向きは見分けるときに4通り試す）
    let a = best.angle; while (a > Math.PI / 4) a -= Math.PI / 2; while (a < -Math.PI / 4) a += Math.PI / 2;
    best.angle = a;
    return best;
  }
  function convexHull(P) {
    if (P.length < 3) return P;
    P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of P) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    up.pop(); lo.pop(); return lo.concat(up);
  }

  /* ---------- 4) カードを見分ける ---------- */
  function identify(px, w, h, card, st, maskR = st.r * 1.95) {
    const results = [], ks = [0, 1, 2, 3];   // ver18 は帯がないので、4つの向きを全部試す
    for (const scale of [0.88, 0.94, 1.0]) for (const k of ks) for (const [dx, dy] of [[0, 0], [0.025, 0], [-0.025, 0], [0, 0.025], [0, -0.025]]) {
      const ang = card.angle + k * Math.PI / 2, side = card.side * scale;
      const c = Math.cos(ang), s = Math.sin(ang);
      const cx = card.cx + (dx * c - dy * s) * card.side, cy = card.cy + (dx * s + dy * c) * card.side;
      // カード座標(u,v) → 画像座標
      const map = (u, v) => [cx + ((u - 0.5) * c - (v - 0.5) * s) * side, cy + ((u - 0.5) * s + (v - 0.5) * c) * side];
      // スタンプの位置をカード座標に
      const ex = st.cx - cx, ey = st.cy - cy;
      const su = 0.5 + (ex * c + ey * s) / side, sv = 0.5 + (-ex * s + ey * c) / side, sr = maskR / side;
      const masked = (u, v) => Math.hypot(u - su, v - sv) < sr;
      const raw = CardMatcher.rawFeatures(px, w, h, map, masked);
      for (const r of CardMatcher.compareRaw(raw)) results.push({ ...r, k, scale, cx, cy, side, angle0: card.angle });
    }
    const best = new Map();
    for (const r of results) { if (r.id === 'warp') r.d += OPT.warpPenalty; const cur = best.get(r.id); if (!cur || r.d < cur.d) best.set(r.id, r); }
    return [...best.values()].sort((a, b) => a.d - b.d);
  }

  /** 四すみの点を読む（dots.js）。見本と重なった位置で、元の大きさの写真から切り出す。
   * 4つの向きを試し、点がはっきり見える向き（点のないすみ＝左上）を選ぶ */
  const SN = 320, sCanvas = document.createElement('canvas');
  sCanvas.width = sCanvas.height = SN;
  const sCtx = sCanvas.getContext('2d', { willReadFrequently: true });
  function readDots(img, f, top) {
    if (typeof Dots === 'undefined') return null;
    const ang = top.angle0 + top.k * Math.PI / 2;
    sCtx.setTransform(1, 0, 0, 1, 0, 0); sCtx.clearRect(0, 0, SN, SN);
    sCtx.translate(SN / 2, SN / 2); sCtx.rotate(-ang); sCtx.scale(SN / (top.side * f), SN / (top.side * f));
    sCtx.imageSmoothingQuality = 'high';
    sCtx.drawImage(img, -top.cx * f, -top.cy * f);
    sCtx.setTransform(1, 0, 0, 1, 0, 0);
    const get = Dots.getter(sCtx.getImageData(0, 0, SN, SN).data, SN);
    const r = Dots.readAnyOrientation(k => Dots.rotate(get, k), top.side * f);
    r.k = (top.k + r.k) % 4;
    return r;
  }

  /** カードの切り抜き（確認画面用） */
  function cropCard(canvas, card, k) {
    const out = document.createElement('canvas'); out.width = out.height = 160;
    const x = out.getContext('2d');
    x.translate(80, 80); x.rotate(-(card.angle + k * Math.PI / 2)); x.scale(160 / card.side, 160 / card.side);
    x.drawImage(canvas, -card.cx, -card.cy);
    return out;
  }


  /* ---------- 新しいスタンプ「11E」：丸い色の板。上に数字、下に波の模様。直径は 1が20mm〜12が31mm ---------- */
  const DISC = { mm0: 20, step: 0.05, card: 65 };                              // 1つ大きい数字ごとに5%大きい。カードは65mm（色わく版）
  const discRatio = n => DISC.mm0 * (1 + DISC.step * (n - 1)) / 2 / DISC.card;  // 板の半径 ÷ カードの1辺
  const RMIN = discRatio(1) * 0.94, RMAX = discRatio(12) * 1.06;   // 探す大きさの範囲（カードの大きさの見積もりのずれを少し見こむ）

  /** 写真全体からカードを探す：机の色とちがう所のまとまりのうち、正方形に近いもの */
  function findCards(px, w, h, table) {
    const m = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < m.length; i++, j += 4) m[i] = Math.abs(px[j] - table[0]) + Math.abs(px[j + 1] - table[1]) + Math.abs(px[j + 2] - table[2]) > 70 ? 1 : 0;
    const m3 = erode(dilate(m, w, h), w, h);
    const side = Math.max(w, h);
    const { lab, comps } = components(m3, w, h, Math.pow(side / 16, 2), Math.pow(side / 2.5, 2));
    const cards = [], rest = [];
    const asCard = (lb, id, bb, grow) => {
      const pts = [];
      for (let y = bb.y0; y <= bb.y1; y += 2) for (let x = bb.x0; x <= bb.x1; x += 2) if (lb[(y - bb.oy) * bb.w + (x - bb.ox)] === id) pts.push(x, y);
      const rect = minAreaRect(pts, 0, 0);
      const big = Math.max(rect.w, rect.h), small = Math.min(rect.w, rect.h);
      if (small < big * 0.75 || bb.n < rect.w * rect.h * 0.55) return null;          // 正方形に近く、中がだいたいつまっている（白っぽい所はぬけることがある）
      return { cx: rect.cx, cy: rect.cy, side: (rect.w + rect.h) / 2 + 2 * grow, angle: rect.angle, guessed: false };
    };
    const first = comps.map(c => ({ c, cd: asCard(lab, c.id, { ...c, ox: 0, oy: 0, w }, 0) }));
    const sides = first.filter(f => f.cd).map(f => f.cd.side).sort((a, b) => a - b);
    const med = sides.length ? sides[sides.length >> 1] : 0;
    // ほかより大きすぎるもの（コマがくっついたカードなど）は、分けるほうへ回す
    for (const { c, cd } of first) { if (cd && cd.side < med * 1.08) cards.push(cd); else rest.push(c); }
    // となりのカードやコマとくっついたまとまりは、けずって細いつながりを切ってから分ける
    for (const c of rest) {
      if (!med || c.n < med * med * 0.8) continue;   // カード＋コマ（1枚分くらい）も、カード2枚以上も
      const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
      let sub = new Uint8Array(bw * bh);
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) sub[y * bw + x] = lab[(y + c.y0) * w + x + c.x0] === c.id ? 1 : 0;
      for (let k = 1; k <= 18; k++) {
        sub = erode(sub, bw, bh);
        if (k < 3) continue;
        const r2 = components(sub, bw, bh, med * med * 0.3, med * med * 1.3);
        const got = r2.comps.map(q => asCard(r2.lab, q.id, { x0: q.x0 + c.x0, y0: q.y0 + c.y0, x1: q.x1 + c.x0, y1: q.y1 + c.y0, n: q.n, ox: c.x0, oy: c.y0, w: bw }, k)).filter(Boolean);
        if (got.length >= 2 || (got.length === 1 && c.n < med * med * 1.6 && Math.abs(got[0].side - med) < med * 0.12)) { cards.push(...got); break; }
      }
    }
    return cards;
  }

  /** カードを起こした色の配列（向きは card.angle にそろえる）。カードの1辺＝N、まわりに 0.25 ずつ机もふくめる（M×M） */
  function cardImage(px, w, h, card, N, m = 0.25) {
    const M = Math.round(N * (1 + 2 * m)), R = new Float32Array(M * M), G = new Float32Array(M * M), B = new Float32Array(M * M), t = [0, 0, 0];
    const c = Math.cos(card.angle), s = Math.sin(card.angle);
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
      const u = (x + 0.5) / N - m - 0.5, v = (y + 0.5) / N - m - 0.5;
      bilinear(px, w, h, card.cx + (u * c - v * s) * card.side, card.cy + (u * s + v * c) * card.side, t);
      const i = y * M + x; R[i] = t[0]; G[i] = t[1]; B[i] = t[2];
    }
    return { R, G, B, N, M, o: m * N };
  }
  function bilinear(px, w, h, x, y, out) {
    x = Math.max(0, Math.min(w - 1.001, x)); y = Math.max(0, Math.min(h - 1.001, y));
    const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi;
    const i00 = (yi * w + xi) * 4, i10 = i00 + 4, i01 = i00 + w * 4, i11 = i01 + 4;
    for (let k = 0; k < 3; k++) out[k] = (px[i00 + k] * (1 - fx) + px[i10 + k] * fx) * (1 - fy) + (px[i01 + k] * (1 - fx) + px[i11 + k] * fx) * fy;
  }
  // 板の中・ふち・外を調べる位置（半径1の円に対して）
  const ringPts = (rr, n, off = 0) => Array.from({ length: n }, (_, k) => { const a = (k + off) / n * Math.PI * 2; return [Math.cos(a) * rr, Math.sin(a) * rr]; });
  const IN_PTS = [[0, 0], ...ringPts(0.2, 8), ...ringPts(0.4, 12, 0.5), ...ringPts(0.6, 16), ...ringPts(0.78, 20, 0.5)];
  const RIM_PTS = ringPts(0.965, 28), OUT_PTS = [...ringPts(1.12, 24), ...ringPts(1.24, 24, 0.5), ...ringPts(1.38, 24)];   // 板のすぐ外（影は片側だけなので、一部が暗くても大丈夫）
  /** カードの中で「同じ色の丸い板」を探す。板の色＝中の色の中央値（模様は板の約24%なので、中央値は板の色になる） */
  function findDisc(px, w, h, card) {
    const N = 160, ci = cardImage(px, w, h, card, N), { R, G, B, M, o } = ci;
    const at = (x, y, out) => {   // x, y はカードの左上を 0 とした座標（カードの外は机）
      x = Math.max(0, Math.min(M - 1.001, x + o)); y = Math.max(0, Math.min(M - 1.001, y + o));
      const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, i = yi * M + xi;
      out[0] = (R[i] * (1 - fx) + R[i + 1] * fx) * (1 - fy) + (R[i + M] * (1 - fx) + R[i + M + 1] * fx) * fy;
      out[1] = (G[i] * (1 - fx) + G[i + 1] * fx) * (1 - fy) + (G[i + M] * (1 - fx) + G[i + M + 1] * fx) * fy;
      out[2] = (B[i] * (1 - fx) + B[i + 1] * fx) * (1 - fy) + (B[i + M] * (1 - fx) + B[i + M + 1] * fx) * fy;
    };
    const t = [0, 0, 0], rs = new Float32Array(IN_PTS.length), gs = new Float32Array(IN_PTS.length), bs = new Float32Array(IN_PTS.length);
    const ord = Array.from(IN_PTS, (_, k) => k), lum = new Float32Array(IN_PTS.length);
    const TAU = 62; let rimW = 0.25;
    const score = (cx, cy, r) => {
      IN_PTS.forEach(([u, v], k) => { at(cx + u * r, cy + v * r, t); rs[k] = t[0]; gs[k] = t[1]; bs[k] = t[2]; });
      // 板の色：明るさが中央の点の色（並べかえは1回だけ）
      for (let k = 0; k < lum.length; k++) lum[k] = rs[k] + gs[k] + bs[k];
      ord.sort((p, q) => lum[p] - lum[q]); const mk = ord[ord.length >> 1];
      const col = [rs[mk], gs[mk], bs[mk]];
      const near = () => Math.abs(t[0] - col[0]) + Math.abs(t[1] - col[1]) + Math.abs(t[2] - col[2]) < TAU;
      let inN = 0; for (let k = 0; k < IN_PTS.length; k++) if (Math.abs(rs[k] - col[0]) + Math.abs(gs[k] - col[1]) + Math.abs(bs[k] - col[2]) < TAU) inN++;
      let rimN = 0; for (const [u, v] of RIM_PTS) { at(cx + u * r, cy + v * r, t); if (near()) rimN++; }
      let outN = 0; for (const [u, v] of OUT_PTS) { at(cx + u * r, cy + v * r, t); if (near()) outN++; }
      // 中は「調べた点の約6割が板の色（残りは彫った模様）」がいちばんよい。空のように全部同じ色の所は点を下げる
      // ふちは彫った輪のすぐ外なので、大きさが少しずれるとはずれる。ふちの重みは rimW（粗く探すときは小さく）
      return { s: 1 - 2 * Math.abs(inN / IN_PTS.length - 0.6) + rimW * rimN / RIM_PTS.length - 1.2 * outN / OUT_PTS.length, col };
    };
    // 1) 粗く全部調べて、よさそうな所を30か所
    const cand = [];
    for (let r = RMIN * N; r <= RMAX * N; r += 2) for (let cy = r * 0.9; cy <= N - r * 0.9; cy += 5) for (let cx = r * 0.9; cx <= N - r * 0.9; cx += 5) {   // 板はカードの上（はみ出しは少しだけ）
      const sc = score(cx, cy, r); if (sc.s > 0.5) cand.push({ ...sc, cx, cy, r });
    }
    cand.sort((p, q) => q.s - p.s);
    const picks = [];
    const add = (c, max) => { if (picks.length < max && picks.every(p => Math.hypot(p.cx - c.cx, p.cy - c.cy) > 6 || Math.abs(p.r - c.r) > 4)) picks.push(c); };
    for (const c of cand) add(c, 50);
    // 1b) 円の投票（ハフ変換）：ふちの点が、こう配の向きに半径ぶん先の「中心」に票を入れる。
    //     板のふちと彫った輪はどちらも同じ中心に票を入れるので、同じ色の所さがしでは見落とす板も拾える
    for (const c of houghCircles(R, G, B, M, o, N)) add({ ...score(c.cx, c.cy, c.r), cx: c.cx, cy: c.cy, r: c.r }, 75);
    // 2) それぞれ少し細かく合わせ、波の模様が見えるかをざっと調べる（空など、模様のない同じ色の所をはぶく）
    const refine = (b0, st) => { let b = b0; for (let dr = -2; dr <= 2; dr++) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const sc = score(b0.cx + dx * st, b0.cy + dy * st, b0.r + dr * st * 0.5); if (sc.s > b.s) b = { ...sc, cx: b0.cx + dx * st, cy: b0.cy + dy * st, r: b0.r + dr * st * 0.5 }; } return b; };
    const wave = (p, a) => corrZ(discPatch(at, { cx: p.cx, cy: p.cy, r: p.r, rgb: p.col }, a), TPL.disc, TPL.waves);
    const waveQ = (p, a) => corrZ(discPatch(at, { cx: p.cx, cy: p.cy, r: p.r, rgb: p.col }, a, 24), TPL.q.disc, TPL.q.waves);
    const waveM = (p, a) => corrZ(discPatch(at, { cx: p.cx, cy: p.cy, r: p.r, rgb: p.col }, a, 32), TPL.m.disc, TPL.m.waves);
    rimW = 0.6;
    const quick = picks.map(p0 => { const p = refine(p0, 2); let wv = -1, wa = 0; for (let deg = 0; deg < 360; deg += 10) { const c = waveQ(p, deg * Math.PI / 180); if (c > wv) { wv = c; wa = deg; } } return { ...p, wv, wa, total: p.s + 2.5 * wv }; });
    quick.sort((p, q) => q.total - p.total);
    // 3) 上位30は、角度・位置・大きさを1つずつ少しずつ動かして、波の模様がいちばん合う所を探す
    let best = null;
    for (const q of quick.slice(0, 30)) {
      let b = { ...q, wv: -1 };
      const tryP = (p, a) => { const c = waveM(p, a * Math.PI / 180); if (c > b.wv) b = { ...b, cx: p.cx, cy: p.cy, r: p.r, wv: c, wa: a }; };
      for (let deg = q.wa - 10; deg <= q.wa + 10; deg += 5) tryP(q, deg);
      for (let pass = 0; pass < 3; pass++) {
        const b0 = b;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) tryP({ cx: b0.cx + dx, cy: b0.cy + dy, r: b0.r, col: b0.col }, b0.wa);
        const b1 = b; for (const k of [0.975, 1.025]) tryP({ cx: b1.cx, cy: b1.cy, r: b1.r * k, col: b1.col }, b1.wa);
        const b2 = b; for (const dd of [-3, 3]) tryP(b2, b2.wa + dd);
        if (b === b0) break;
      }
      const sc = score(b.cx, b.cy, b.r);
      // 数字の部分も見本と合うか（大きさや位置がずれていると、数字の形が合わない）
      const v = discPatch(at, { cx: b.cx, cy: b.cy, r: b.r, rgb: sc.col }, b.wa * Math.PI / 180);
      const dg = Math.max(...TPL.nums.map(tz => corrZ(v, TPL.digit, tz)));
      b = { ...b, s: sc.s, col: sc.col, dg, total: sc.s + 3 * b.wv + 2 * dg };
      if (!best || b.total > best.total) best = b;
    }
    if (!best || best.wv < 0.4) return null;   // 波の模様がはっきりしない＝スタンプではない
    // カード座標 → 写真の座標
    const c = Math.cos(card.angle), s = Math.sin(card.angle), u = best.cx / N - 0.5, v = best.cy / N - 0.5;
    return { cx: card.cx + (u * c - v * s) * card.side, cy: card.cy + (u * s + v * c) * card.side, r: best.r / N * card.side,
      ratio: best.r / N, rgb: best.col, color: discColor(best.col), fit: best.s, wv: best.wv, white: 1, paper: null };
  }
  /** 円の投票（ハフ変換）。カードの画像（M×M、カードの左上は o）から、板らしい円（中心・半径）を票の多い順に返す */
  function houghCircles(R, G, B, M, o, N) {
    const L = new Float32Array(M * M); for (let i = 0; i < L.length; i++) L[i] = R[i] + G[i] + B[i];
    const r0 = Math.floor(RMIN * N), r1 = Math.ceil(RMAX * N), nr = r1 - r0 + 1;
    const acc = new Float32Array(nr * N * N), mag = new Float32Array(M * M), gxs = new Float32Array(M * M), gys = new Float32Array(M * M);
    let mx = 0;
    for (let y = 1; y < M - 1; y++) for (let x = 1; x < M - 1; x++) {
      const i = y * M + x;
      const gx = (L[i - M + 1] + 2 * L[i + 1] + L[i + M + 1]) - (L[i - M - 1] + 2 * L[i - 1] + L[i + M - 1]);
      const gy = (L[i + M - 1] + 2 * L[i + M] + L[i + M + 1]) - (L[i - M - 1] + 2 * L[i - M] + L[i - M + 1]);
      const m = Math.hypot(gx, gy); mag[i] = m; gxs[i] = gx; gys[i] = gy; if (m > mx) mx = m;
    }
    const th = mx * 0.18;
    for (let y = 1; y < M - 1; y++) for (let x = 1; x < M - 1; x++) {
      const i = y * M + x, m = mag[i]; if (m < th) continue;
      const dx = gxs[i] / m, dy = gys[i] / m, px0 = x - o, py0 = y - o;
      for (let k = 0; k < nr; k++) { const r = r0 + k;
        for (const sg of [1, -1]) { const cx = Math.round(px0 + sg * dx * r), cy = Math.round(py0 + sg * dy * r);
          if (cx < 0 || cy < 0 || cx >= N || cy >= N) continue; acc[(k * N + cy) * N + cx] += 1; } }
    }
    // 票を半径で割って（大きい円ほど点が多いので）、まわり3×3の合計で山を探す
    const out = [];
    for (let k = 0; k < nr; k++) { const r = r0 + k;
      for (let cy = 1; cy < N - 1; cy++) for (let cx = 1; cx < N - 1; cx++) {
        let v = 0; for (let yy = -1; yy <= 1; yy++) for (let xx = -1; xx <= 1; xx++) v += acc[(k * N + cy + yy) * N + cx + xx];
        v /= r; if (v > 0.8) out.push({ cx, cy, r, v });
      } }
    out.sort((a, b) => b.v - a.v);
    const keep = [];
    for (const c of out) { if (keep.length >= 25) break; if (keep.every(p => Math.hypot(p.cx - c.cx, p.cy - c.cy) > 5 || Math.abs(p.r - c.r) > 3)) keep.push(c); }
    return keep;
  }
  /** 板の色の名前（これまでの色に、しろを足す） */
  function discColor([r, g, b]) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mn > 165 && (mx - mn) / mx < 0.16) return 'white';
    return colorName([r, g, b]);
  }

  /* 数字（月）を読む：SVG の彫る模様そのもの（img/stamp11e/1〜12.png）を見本にする。
   * 波の模様（どの数字も同じ）で向きを決め、上半分の数字の部分で何月かを決める */
  const TG = 48;
  let TPL = null;
  const HERE = document.currentScript ? new URL('.', document.currentScript.src).href : '';   // このファイルの場所（開発用ページからも見本を読めるように）
  async function loadStampTemplates(base = HERE + 'img/stamp11e/') {
    if (TPL) return TPL;
    const ims = [];
    for (let n = 1; n <= 12; n++) ims.push(await new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ng; i.src = `${base}${n}.png`; }));
    const build = g => {   // g×g のマスにした見本
      const cv = document.createElement('canvas'); cv.width = cv.height = g;
      const cx = cv.getContext('2d', { willReadFrequently: true });
      const raw = ims.map(im => { cx.clearRect(0, 0, g, g); cx.drawImage(im, 0, 0, g, g); const d = cx.getImageData(0, 0, g, g).data; return Float32Array.from({ length: g * g }, (_, i) => d[i * 4 + 3] / 255); });
      const cell = i => [((i % g) + 0.5) / g * 2 - 1, (((i / g) | 0) + 0.5) / g * 2 - 1];
      const disc = [], digit = [];
      for (let i = 0; i < g * g; i++) { const [u, v] = cell(i), rr = Math.hypot(u, v); if (rr < 0.95) disc.push(i); if (rr < 0.82 && v < 0.12 && v > -0.75) digit.push(i); }
      const common = new Float32Array(g * g); for (let i = 0; i < common.length; i++) common[i] = Math.min(...raw.map(r => r[i]));
      const z = (v, idx) => { let s = 0, s2 = 0; for (const i of idx) { s += v[i]; s2 += v[i] * v[i]; } const m = s / idx.length, sd = Math.sqrt(Math.max(s2 / idx.length - m * m, 1e-6)); return Float32Array.from(idx, i => (v[i] - m) / sd); };
      return { g, disc, digit, waves: z(common, disc), nums: raw.map(r => z(r, digit)) };
    };
    TPL = build(TG); TPL.q = build(24); TPL.m = build(32);   // q：ざっと調べる用、m：位置を合わせる用
    return TPL;
  }
  /** 板の中の「彫った所らしさ」（板の色からの離れぐあい）を、角度 a で TG×TG に取り出す */
  function discPatch(get, st, a, g = TG) {
    const v = new Float32Array(g * g), t = [0, 0, 0], c = Math.cos(a), s = Math.sin(a), col = st.rgb;
    for (let y = 0; y < g; y++) for (let x = 0; x < g; x++) {
      const u = (x + 0.5) / g * 2 - 1, q = (y + 0.5) / g * 2 - 1;
      if (u * u + q * q > 0.95 * 0.95) continue;
      get(st.cx + (u * c - q * s) * st.r, st.cy + (u * s + q * c) * st.r, t);
      v[y * g + x] = Math.abs(t[0] - col[0]) + Math.abs(t[1] - col[1]) + Math.abs(t[2] - col[2]);
    }
    return v;
  }
  const corrZ = (v, idx, tz) => { let s = 0, s2 = 0; for (const i of idx) { s += v[i]; s2 += v[i] * v[i]; } const m = s / idx.length, sd = Math.sqrt(Math.max(s2 / idx.length - m * m, 1e-6)); let c = 0; idx.forEach((i, k) => { c += (v[i] - m) / sd * tz[k]; }); return c / idx.length; };
  /** 元の大きさの写真からスタンプを切り出して読む（遠くから撮っても数字の形が残るように） */
  const NS = 144, nCanvas = document.createElement('canvas'); nCanvas.width = nCanvas.height = NS;
  const nCtx = nCanvas.getContext('2d', { willReadFrequently: true });
  function readDiscNumber(img, f, px, w, h, st) {
    let get, S = st;
    if (img && f > 1.05) {
      const R = st.r * 1.15;
      nCtx.imageSmoothingQuality = 'high'; nCtx.clearRect(0, 0, NS, NS);
      nCtx.drawImage(img, (st.cx - R) * f, (st.cy - R) * f, 2 * R * f, 2 * R * f, 0, 0, NS, NS);
      const d = nCtx.getImageData(0, 0, NS, NS).data;
      get = (x, y, out) => bilinear(d, NS, NS, x, y, out);
      S = { ...st, cx: NS / 2, cy: NS / 2, r: st.r * NS / (2 * R) };
    } else get = (x, y, out) => bilinear(px, w, h, x, y, out);
    // 向き：波の模様がいちばん合う角度（5°ずつ、ぐるっと1周）
    let bestA = 0, bestW = -9;
    for (let deg = 0; deg < 360; deg += 5) { const a = deg * Math.PI / 180, c = corrZ(discPatch(get, S, a), TPL.disc, TPL.waves); if (c > bestW) { bestW = c; bestA = a; } }
    // 数字：その向きのまわり（±5°）で、上半分を12の見本と比べる。大きさ（板の半径 ÷ カード）も少し参考にする
    const all = {};
    for (const da of [-5, 0, 5]) {
      const v = discPatch(get, S, bestA + da * Math.PI / 180);
      TPL.nums.forEach((tz, k) => { const c = corrZ(v, TPL.digit, tz); if (all[k + 1] === undefined || c > all[k + 1]) all[k + 1] = c; });
    }
    if (st.ratio) for (let n = 1; n <= 12; n++) all[n] -= 0.04 * Math.min(9, Math.pow((st.ratio - discRatio(n)) / 0.008, 2));
    const list = Object.entries(all).map(([n, sc]) => ({ num: +n, score: sc })).sort((a, b) => b.score - a.score);
    return { all, num: list[0].num, score: list[0].score, alts: list.slice(1, 4).map(e => e.num), margin: list[0].score - list[1].score, waves: bestW, angle: bestA };
  }

  /* ---------- まとめ ---------- */
  async function read(file, onStep = () => {}) {
    onStep('写真を準備しているよ');
    await loadStampTemplates();
    const img = await loadImage(file);
    const canvas = toCanvas(img), w = canvas.width, h = canvas.height;
    const f = (img.width || img.naturalWidth) / w;   // 元の写真は何倍か
    const px = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    await tick(); onStep('カードを探しているよ');
    const table = tableColor(px, w, h);
    const cards = findCards(px, w, h, table);
    // カードはどれも同じ大きさ（65mm）。板の大きさは、写真の中のふつうのカードの大きさとくらべる（コマがくっついて大きく見えるカードもあるので）
    const sides = cards.map(c => c.side).sort((a, b) => a - b), med = sides[sides.length >> 1];
    await tick(); onStep('スタンプと数字とカードを読んでいるよ');
    const items = [];
    for (const card of cards) {
      const st = findDisc(px, w, h, card);
      if (!st) continue;                                   // スタンプがのっていないカード
      st.ratio = st.r / med;                               // 板の大きさ ÷ カードの大きさ（数字を決める手がかり）
      let num = readDiscNumber(img, f, px, w, h, st);                       // 元の大きさの写真から
      if (num.waves < 0.4 || num.score < 0.5) {                               // はっきりしないときは、縮めた写真からも読んで、よいほう
        const n2 = readDiscNumber(null, 1, px, w, h, st); if (n2.score + n2.waves > num.score + num.waves) num = n2;
      }
      if (num.waves < 0.25 || num.score < 0.35) continue;  // 波の模様も数字もはっきりしない＝スタンプではない（試験では、正しく読めた数字は 0.75 以上）
      let cands = identify(px, w, h, card, st, st.r * 1.08);
      // 四すみの点の数（元の大きさの写真から読む）で、候補を並べかえる
      const dots = cands[0] ? readDots(img, f, cands[0]) : null;
      // 模様の見分けが接戦のときだけ使う（点は小さく、写真ではたまに読みまちがえるので）
      if (dots && cands[1] && cands[1].d - cands[0].d < 1.0) cands = Dots.rerank(cands, dots);
      const top = cands[0];
      const k = top ? (dots && dots.conf > 0.55 ? dots.k : top.k) : 0;
      items.push({ stamp: st, number: num, card, dots, cands: cands.slice(0, 5), id: top ? top.id : null, d: top ? top.d : 99, margin: cands[1] ? cands[1].d - top.d : 1, crop: cropCard(canvas, card, k) });
      await tick();
    }
    assignNumbers(items);
    return { canvas, items, table };
  }
  const tick = () => new Promise(r => setTimeout(r, 0));
  /** 1人が持つ数字は1〜12が1枚ずつ。色ごとに、合計の確からしさが最大になるように数字を割り当てる */
  function assignNumbers(items) {
    const groups = new Map();
    for (const it of items) { const k = it.stamp.color; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
    for (const list of groups.values()) {
      if (list.length > 12) continue;
      const cost = list.map(it => Array.from({ length: 12 }, (_, j) => -(it.number.all[j + 1] ?? -1)));
      const pick = hungarian(cost);
      list.forEach((it, i) => {
        const n = pick[i] + 1;
        if (n !== it.number.num) { it.number.fixedFrom = it.number.num; it.number.num = n; }
      });
    }
  }
  /** ハンガリアン法（行 ≤ 列）。cost[i][j] を最小にする各行の列番号 */
  function hungarian(cost) {
    const n = cost.length, m = cost[0].length, INF = 1e9;
    const u = new Array(n + 1).fill(0), v = new Array(m + 1).fill(0), p = new Array(m + 1).fill(0), way = new Array(m + 1).fill(0);
    for (let i = 1; i <= n; i++) {
      p[0] = i; let j0 = 0; const minv = new Array(m + 1).fill(INF), used = new Array(m + 1).fill(false);
      do {
        used[j0] = true; const i0 = p[j0]; let delta = INF, j1 = 0;
        for (let j = 1; j <= m; j++) if (!used[j]) {
          const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
          if (minv[j] < delta) { delta = minv[j]; j1 = j; }
        }
        for (let j = 0; j <= m; j++) { if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta; }
        j0 = j1;
      } while (p[j0] !== 0);
      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
    }
    const res = new Array(n);
    for (let j = 1; j <= m; j++) if (p[j]) res[p[j] - 1] = j - 1;
    return res;
  }

  return { OPT, read, readDots, findCards, findDisc, readDiscNumber, loadStampTemplates, identify, loadImage, toCanvas, tableColor, cropCard };
})();
