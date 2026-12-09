/* カードの四すみの点（ver18 のカードから）を読む。
 * 左上は点数のマーク。右上に1〜2個、左下に1〜2個、右下に1〜3個の点がある（白い丸の中に点数の色の点）。
 * 点数（色）と、3か所の点の数の組み合わせで、カードが1枚に決まる。
 * どのすみにも「1個目」の点は必ずあるので、点のない左上の向きから、カードの向きも決まる。
 * 位置は cards/<id>.jpg（印刷データの切り出し）の中の割合（0〜1）。 */
'use strict';

const Dots = (() => {
  // すみごとの点の位置（1個目, 2個目, 3個目）
  const SLOTS = {
    TR: [[0.920, 0.0776], [0.8865, 0.0776]],                   // ver18 色わく版（65mm）の実測
    BL: [[0.0776, 0.920], [0.1113, 0.920]],
    BR: [[0.920, 0.920], [0.8865, 0.920], [0.920, 0.8865]],
  };
  const CORNERS = ['TR', 'BL', 'BR'];
  const OUT = { TR: [1, -1], BL: [-1, 1], BR: [1, 1] };          // すみの方向（u, v）
  const R_DOT = 0.0062, R_RING0 = 0.0108, R_RING1 = 0.0130;   // 点の半径・まわりの白い丸（細い輪：半径 1.03〜1.36%）
  const DOT_R = 0.0087;                                         // 点の半径（実測）
  let SEARCH = 0.045;                                           // 位置合わせで探す広さ（カードに対して）
  const MIN_PX = 1.6;                                           // 点がこれより小さく写っていたら読まない（半径 px）

  let codes = new Map();
  /** list: [{id, dots:[右上,左下,右下]}] */
  function setCodes(list) {
    codes = new Map();
    for (const c of list) if (Array.isArray(c.dots)) codes.set(c.id, c.dots);
  }
  const codeOf = id => codes.get(id);

  const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
  const t = [0, 0, 0];

  /** 左上の点数マークの色（白い数字をさけて、暗い方から6割の平均） */
  function badgeColor(get) {
    const vals = [];
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      get(0.075 + (i + 0.5) / 8 * 0.13, 0.075 + (j + 0.5) / 8 * 0.13, t);   // 色わく版のマーク（6.3〜21.8%）の内側
      vals.push([t[0], t[1], t[2], t[0] + t[1] + t[2]]);
    }
    vals.sort((a, b) => a[3] - b[3]);
    const keep = vals.slice(0, 38), m = [0, 0, 0];
    keep.forEach(v => { m[0] += v[0]; m[1] += v[1]; m[2] += v[2]; });
    return m.map(x => x / keep.length);
  }
  const chroma = ([r, g, b]) => { const s = r + g + b + 1; return [r / s, g / s]; };
  const isGray = c => Math.max(...c) - Math.min(...c) < 40;

  /** 1つの位置の「点らしさ」：まわりの細い白い輪の明るさ − 中の点の明るさ。
   * 中の色が点数マークの色（ref）とちがえば点ではない */
  // 調べる位置（中の点・まわりの輪）は毎回同じなので、はじめに一度だけ計算しておく（とても多く呼ばれるため）
  const IN_OFS = [], RING_OFS = [];
  for (let k = 0; k < 12; k++) {
    const a = k / 12 * Math.PI * 2;
    for (const rr of [0, R_DOT * 0.5, R_DOT]) { if (rr === 0 && k) continue; IN_OFS.push(Math.cos(a) * rr, Math.sin(a) * rr); }
    for (const rr of [R_RING0, R_RING1]) RING_OFS.push(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  function slotScore(get, u, v, ref) {
    let cr = 0, cg = 0, cb = 0, ring = 0;
    for (let i = 0; i < IN_OFS.length; i += 2) { get(u + IN_OFS[i], v + IN_OFS[i + 1], t); cr += t[0]; cg += t[1]; cb += t[2]; }
    for (let i = 0; i < RING_OFS.length; i += 2) { get(u + RING_OFS[i], v + RING_OFS[i + 1], t); ring += lum(t[0], t[1], t[2]); }
    const cn = IN_OFS.length / 2, rn = RING_OFS.length / 2;
    const c = [cr / cn, cg / cn, cb / cn];
    let d = ring / rn - lum(c[0], c[1], c[2]);
    if (ref) {
      if (isGray(ref)) d *= isGray(c) ? Math.max(0, Math.min(1, (150 - lum(c[0], c[1], c[2])) / 60)) : 0.3;
      else { const a = chroma(c), b = chroma(ref); d *= Math.max(0, 1 - Math.hypot(a[0] - b[0], a[1] - b[1]) / 0.12); }
    }
    return { d };
  }

  /** すみ1つを読む。1個目の点を基準に、少しずれていても合わせる */
  function readCorner(get, name, ref) {
    const slots = SLOTS[name];
    // 位置合わせ：見本との重ね合わせが数%ずれていても合うように、広く粗く探してから細かく
    // 1個目の点は、いちばんすみ寄りの点。はっきりした点のうち、すみにいちばん近い位置を選ぶ（2個目の点と取りちがえない）
    let best = null;
    const tryAt = (dx, dy) => { const s0 = slotScore(get, slots[0][0] + dx, slots[0][1] + dy, ref); if (!best || s0.d > best.s[0].d) best = { dx, dy, s: [s0] }; };
    const coarse = [];
    const [su, sv] = OUT[name];
    for (let dy = -SEARCH; dy <= SEARCH + 1e-9; dy += 0.003) for (let dx = -SEARCH; dx <= SEARCH + 1e-9; dx += 0.003) {
      coarse.push({ dx, dy, d: slotScore(get, slots[0][0] + dx, slots[0][1] + dy, ref).d });
    }
    const top = Math.max(...coarse.map(c => c.d));
    const pick = coarse.filter(c => c.d >= top - Math.abs(top) * 0.35).sort((a, b) => (su * b.dx + sv * b.dy) - (su * a.dx + sv * a.dy))[0];
    const cx = pick.dx, cy = pick.dy;
    for (let dy = -0.0045; dy <= 0.0046; dy += 0.0015) for (let dx = -0.0045; dx <= 0.0046; dx += 0.0015) tryAt(cx + dx, cy + dy);
    const { dx, dy } = best;
    // 2個目・3個目も、すこしだけ位置を合わせて、いちばん点らしい所で判断する
    for (let k = 1; k < slots.length; k++) {
      let m = null;
      for (let ey = -0.0045; ey <= 0.0046; ey += 0.0015) for (let ex = -0.0045; ex <= 0.0046; ex += 0.0015) {
        const r = slotScore(get, slots[k][0] + dx + ex, slots[k][1] + dy + ey, ref); if (!m || r.d > m.d) m = r;
      }
      best.s.push(m);
    }
    const s = best.s.map(x => x.d), first = s[0];
    if (first < 25) return { count: 0, conf: 0, first };
    // 点がある位置は、1個目と同じくらいの明暗差になる
    let count = 1;
    for (let k = 1; k < s.length; k++) { if (s[k] > first * 0.5) count = k + 1; else break; }
    let conf = Math.min(1, (first - 25) / 60 + 0.4);
    for (let k = 1; k < s.length; k++) conf = Math.min(conf, Math.abs(s[k] - first * 0.5) / (first * 0.5));
    return { count, conf: Math.max(0, Math.min(1, conf)), first, dx, dy, s };
  }

  /** get(u,v,out): カード座標の色。cardPx: カード1枚が写っている大きさ（px） */
  function read(get, cardPx) {
    if (cardPx * DOT_R < MIN_PX) return { code: null, conf: 0, quality: 0, small: true };
    const ref = badgeColor(get);
    const r = CORNERS.map(n => readCorner(get, n, ref));
    return { code: r.map(x => x.count), conf: Math.min(...r.map(x => x.conf)), quality: Math.min(...r.map(x => x.first)) };
  }

  /** 4つの向きを試す。rot(k) は k×90° 回したカード座標の読み方。いちばん点がはっきりした向きを返す */
  function readAnyOrientation(getFor, cardPx, ks = [0, 1, 2, 3]) {
    let best = null;
    for (const k of ks) {
      const r = read(getFor(k), cardPx); r.k = k;
      if (!best || r.conf * 100 + r.quality > best.conf * 100 + best.quality) best = r;
    }
    return best;
  }

  /** RGBA配列 px（N×N）をカード座標で読む関数にする */
  function getter(px, N) {
    return (u, v, out) => {
      let x = u * N - 0.5, y = v * N - 0.5;
      x = Math.max(0, Math.min(N - 1.001, x)); y = Math.max(0, Math.min(N - 1.001, y));
      const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi;
      const i00 = (yi * N + xi) * 4, i10 = i00 + 4, i01 = i00 + N * 4, i11 = i01 + 4;
      for (let c = 0; c < 3; c++) out[c] = (px[i00 + c] * (1 - fx) + px[i10 + c] * fx) * (1 - fy) + (px[i01 + c] * (1 - fx) + px[i11 + c] * fx) * fy;
    };
  }
  /** カード座標を k×90°（時計回り）回して読む */
  const rotate = (get, k) => (u, v, out) => {
    for (let i = 0; i < k; i++) { const nu = 1 - v, nv = u; u = nu; v = nv; }
    get(u, v, out);
  };

  /* ---- カメラ用：色わく版のカードの「白い線（3.3〜4.1%）と、その外の色わく」を見つけて、位置・大きさ・傾きを合わせ直す ---- */
  const LINE = 0.0345, FRAME_OFS = [0.008, 0.019];             // 白い線（2.9〜3.9%）の中心と、そこから外の色わくまでの距離（カードに対して・実測）
  const minch = c => Math.min(c[0], c[1], c[2]);               // 白は大きく、色わく（どの点数の色でも）は小さい
  /** 4点の対応から、射影変換（カード座標 → 画像座標）を作る */
  function homography(src, dst) {
    const A = [], b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [X, Y] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]); b.push(X);
      A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]); b.push(Y);
    }
    for (let c = 0; c < 8; c++) {                              // ガウスの消去法
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      if (Math.abs(A[c][c]) < 1e-12) return null;
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
    }
    const h = b.map((v, i) => v / A[i][i]);
    return (u, v) => { const w = h[6] * u + h[7] * v + 1; return [(h[0] * u + h[1] * v + h[2]) / w, (h[3] * u + h[4] * v + h[5]) / w]; };
  }
  /** raw(x,y,out): 画像（0〜1）の色。guess: {x0,y0,size}（rank の結果）。
   * 見つかれば map(u,v)→[x,y]（0〜1）を返す。ワープカード（わくがない）や、見つからないときは null */
  function fitFrame(raw, guess) {
    const { x0, y0, size } = guess;
    const g = (u, v, out) => raw(x0 + u * size, y0 + v * size, out);
    const a = [0, 0, 0], f = [0, 0, 0], f2 = [0, 0, 0], TS = [];
    for (let i = 0; i < 18; i++) TS.push(0.14 + i / 17 * 0.72);
    // 辺ごとに：線 = c + m*(t-.5)。horiz なら v、そうでなければ u。out: 外がわの向き（±1）
    const sideScore = (c, m, horiz, out) => {
      let s = 0, good = 0;
      for (const t of TS) {
        const q = c + m * (t - 0.5), q1 = q + out * FRAME_OFS[0], q2 = q + out * FRAME_OFS[1];
        if (horiz) { g(t, q, a); g(t, q1, f); g(t, q2, f2); } else { g(q, t, a); g(q1, t, f); g(q2, t, f2); }
        const d = minch(a) - Math.max(minch(f), minch(f2));   // 白い線のすぐ外も、少し外も、色わくであること
        s += Math.max(-40, d); if (d > 30) good++;
      }
      return { s: s / TS.length, good: good / TS.length };
    };
    const fitSide = (c0, horiz, out) => {
      let best = null;
      for (let m = -0.15; m <= 0.1501; m += 0.025) for (let c = c0 - 0.075; c <= c0 + 0.0751; c += 0.0035) {
        const r = sideScore(c, m, horiz, out); if (!best || r.s > best.s) best = { c, m, ...r };
      }
      for (const [dc, dm] of [[0.0012, 0.008], [0.0004, 0.003]]) {
        const b0 = best;
        for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
          const c = b0.c + i * dc, m = b0.m + j * dm, r = sideScore(c, m, horiz, out); if (r.s > best.s) best = { c, m, ...r };
        }
      }
      return best;
    };
    const T = fitSide(LINE, true, -1), B = fitSide(1 - LINE, true, 1), L = fitSide(LINE, false, -1), Rr = fitSide(1 - LINE, false, 1);
    const sides = [T, B, L, Rr];
    const score = Math.min(...sides.map(x => x.s)), good = Math.min(...sides.map(x => x.good));
    if (score < 28 || good < 0.6) return null;
    // 交点：横の線 v = ch + mh(u-.5)、縦の線 u = cv + mv(v-.5)
    const cross = (H, V) => {
      const u = (V.c + V.m * (H.c - 0.5 * H.m - 0.5)) / (1 - V.m * H.m);
      return [u, H.c + H.m * (u - 0.5)];
    };
    const q = [cross(T, L), cross(T, Rr), cross(B, Rr), cross(B, L)];
    const len = (p, r) => Math.hypot(p[0] - r[0], p[1] - r[1]), Ls = [len(q[0], q[1]), len(q[1], q[2]), len(q[2], q[3]), len(q[3], q[0])];
    if (Math.max(...Ls) / Math.min(...Ls) > 1.25 || Ls[0] < 0.7 || Ls[0] > 1.3) return null;   // 四角にならない（まちがった線）
    const src = [[LINE, LINE], [1 - LINE, LINE], [1 - LINE, 1 - LINE], [LINE, 1 - LINE]];
    const H = homography(src, q.map(([u, v]) => [x0 + u * size, y0 + v * size]));
    if (!H) return null;
    return { map: H, score, good, size: size * (Ls[0] + Ls[2]) / 2 / (1 - 2 * LINE) };
  }

  /** 候補の並びを、点の数で並べかえる。数が合わない候補を後ろへ */
  function rerank(cands, st, weight = 1.5) {
    if (!st || !st.code || !(st.conf > 0.55) || !(st.quality >= 35)) return cands;   // 自信があるときだけ使う（テストで、まちがいはどれも自信が低かった）
    const out = cands.map(c => {
      const code = codeOf(c.id);
      if (!code) return c.id === 'warp' ? { ...c, d: c.d + weight * st.conf, dotMiss: 3 } : c;   // ワープには点がない
      const miss = code.reduce((a, n, i) => a + (n !== st.code[i]), 0);
      return { ...c, d: c.d + miss * weight * st.conf, dotMiss: miss };
    });
    return out.sort((a, b) => a.d - b.d);
  }

  return { setSearch: v => { SEARCH = v; }, get search() { return SEARCH; }, fitFrame, homography, read, readAnyOrientation, readCorner, getter, rotate, rerank, setCodes, codeOf, SLOTS, DOT_R, MIN_PX };
})();
