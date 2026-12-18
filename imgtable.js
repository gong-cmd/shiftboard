/* ImgTable: 표 캡처 이미지 → 셀 격자. 브라우저(window.ImgTable)와 Node(module.exports) 공용 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ImgTable = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function luminance(img) {
    const n = img.width * img.height, d = img.data, L = new Uint8Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const a = d[p + 3] / 255, w = 255 * (1 - a);
      L[i] = ((d[p] * a + w) * 299 + (d[p + 1] * a + w) * 587 + (d[p + 2] * a + w) * 114) / 1000;
    }
    return L;
  }

  // 크기 바꾸기: 줄일 때는 면적 평균, 키울 때는 쌍선형
  function resample(img, W2, H2) {
    const W = img.width, H = img.height, d = img.data, out = new Uint8ClampedArray(W2 * H2 * 4);
    const sx = W / W2, sy = H / H2;
    if (sx >= 1 && sy >= 1) {
      for (let y = 0; y < H2; y++) {
        const y0 = Math.floor(y * sy), y1 = Math.min(H, Math.max(y0 + 1, Math.floor((y + 1) * sy)));
        for (let x = 0; x < W2; x++) {
          const x0 = Math.floor(x * sx), x1 = Math.min(W, Math.max(x0 + 1, Math.floor((x + 1) * sx)));
          let r = 0, g = 0, b = 0, a = 0, n = 0;
          for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const p = (yy * W + xx) * 4; r += d[p]; g += d[p + 1]; b += d[p + 2]; a += d[p + 3]; n++; }
          const q = (y * W2 + x) * 4; out[q] = r / n; out[q + 1] = g / n; out[q + 2] = b / n; out[q + 3] = a / n;
        }
      }
    } else {
      for (let y = 0; y < H2; y++) {
        const fy = (y + 0.5) * sy - 0.5, y0 = Math.max(0, Math.min(H - 1, Math.floor(fy))), y1 = Math.min(H - 1, y0 + 1), wy = Math.max(0, Math.min(1, fy - y0));
        for (let x = 0; x < W2; x++) {
          const fx = (x + 0.5) * sx - 0.5, x0 = Math.max(0, Math.min(W - 1, Math.floor(fx))), x1 = Math.min(W - 1, x0 + 1), wx = Math.max(0, Math.min(1, fx - x0));
          const p00 = (y0 * W + x0) * 4, p01 = (y0 * W + x1) * 4, p10 = (y1 * W + x0) * 4, p11 = (y1 * W + x1) * 4, q = (y * W2 + x) * 4;
          for (let c = 0; c < 4; c++) out[q + c] = d[p00 + c] * (1 - wx) * (1 - wy) + d[p01 + c] * wx * (1 - wy) + d[p10 + c] * (1 - wx) * wy + d[p11 + c] * wx * wy;
        }
      }
    }
    return { width: W2, height: H2, data: out };
  }

  // 가로선 후보: 위아래보다 어두운 '능선' 픽셀이 긴 구간으로 이어진 행
  function rowLineScore(L, W, H, k, delta, x0, x1) {
    const minRun = Math.max(16, Math.round((x1 - x0) * 0.012));
    const score = new Float32Array(H);
    for (let y = 0; y < H; y++) {
      const row = y * W, up = Math.max(0, y - k) * W, dn = Math.min(H - 1, y + k) * W;
      let run = 0, total = 0;
      for (let x = x0; x < x1; x++) {
        const v = L[row + x];
        const a = y - k >= 0 ? L[up + x] : 255, b = y + k < H ? L[dn + x] : 255;
        if (v <= Math.min(a, b) - delta) run++;
        else { if (run >= minRun) total += run; run = 0; }
      }
      if (run >= minRun) total += run;
      score[y] = total / (x1 - x0);
    }
    return score;
  }

  function groupIdx(flags, maxGap) {
    const out = [];
    let s = -1, last = -1;
    for (let i = 0; i < flags.length; i++) {
      if (!flags[i]) continue;
      if (s >= 0 && i - last <= maxGap) last = i;
      else { if (s >= 0) out.push([s, last]); s = last = i; }
    }
    if (s >= 0) out.push([s, last]);
    return out;
  }

  function isVLinePx(L, W, x, y, k, delta) {
    const v = L[y * W + x];
    const a = x - k >= 0 ? L[y * W + x - k] : 255, b = x + k < W ? L[y * W + x + k] : 255;
    return v <= Math.min(a, b) - delta;
  }
  function isHLinePx(L, W, H, x, y, k, delta) {
    const v = L[y * W + x];
    const a = y - k >= 0 ? L[(y - k) * W + x] : 255, b = y + k < H ? L[(y + k) * W + x] : 255;
    return v <= Math.min(a, b) - delta;
  }

  /**
   * 표 구조 검출. img = {width,height,data(RGBA)}
   * 반환: { bands:[{y0,y1}], cols:[x...], cells:[{r,c,rs,cs,x0,x1,y0,y1}], L }
   */
  function detect(img, opt) {
    opt = Object.assign({ k: 3, delta: 22, lineFrac: 0.28, vCover: 0.82 }, opt || {});
    const W = img.width, H = img.height, L = luminance(img);
    const score = rowLineScore(L, W, H, opt.k, opt.delta, 0, W);
    const hl = groupIdx(Array.from(score, s => s >= opt.lineFrac), 1).map(([a, b]) => ({ y0: a, y1: b }));
    // 밴드(행) 만들기: 선 사이 공간. 맨 위/아래 여백도 내용이 있으면 밴드로
    const edges = [];
    if (!hl.length || hl[0].y0 > 6) edges.push({ y0: 0, y1: -1 });
    edges.push(...hl);
    if (!hl.length || hl[hl.length - 1].y1 < H - 7) edges.push({ y0: H, y1: H - 1 });
    const bands = [];
    for (let i = 0; i + 1 < edges.length; i++) {
      const top = edges[i].y1 + 1, bot = edges[i + 1].y0 - 1;
      if (bot - top + 1 >= 8) bands.push({ y0: top, y1: bot, topLine: edges[i], botLine: edges[i + 1] });
    }
    // 각 밴드의 세로 구분선
    for (const b of bands) {
      const ys = b.y0 + 1, ye = b.y1 - 1, h = Math.max(1, ye - ys + 1);
      const flags = new Uint8Array(W);
      for (let x = 0; x < W; x++) {
        let c = 0;
        for (let y = ys; y <= ye; y++) if (isVLinePx(L, W, x, y, opt.k, opt.delta)) c++;
        flags[x] = c / h >= opt.vCover ? 1 : 0;
      }
      b.seps = groupIdx(flags, 1).map(([a, c]) => ({ x0: a, x1: c, xc: (a + c) / 2 }));
    }
    // 전역 열 경계: 구분선 x 좌표 군집
    const xs = [];
    for (const b of bands) for (const s of b.seps) xs.push(s.xc);
    xs.sort((a, b) => a - b);
    const cols = [];
    for (const x of xs) {
      const last = cols[cols.length - 1];
      if (last && x - last.x <= 4) { last.sum += x; last.n++; last.x = last.sum / last.n; }
      else cols.push({ x, sum: x, n: 1 });
    }
    let bx = cols.map(c => c.x);
    if (!bx.length || bx[0] > 8) bx.unshift(0);
    if (bx[bx.length - 1] < W - 9) bx.push(W - 1);
    // 너무 좁은 열(테두리 겹침) 제거
    bx = bx.filter((x, i) => i === 0 || x - bx[i - 1] >= 8 || i === bx.length - 1);
    const nearest = x => { let bi = 0, bd = 1e9; bx.forEach((v, i) => { const d = Math.abs(v - x); if (d < bd) { bd = d; bi = i; } }); return bi; };

    // 셀 만들기 (밴드별 구분선 사이 구간) + 세로 병합(윗선 없음) 처리
    const cells = [];
    const open = []; // 직전 밴드의 셀들
    bands.forEach((b, r) => {
      const segX = [0, ...b.seps.map(s => s.xc), W - 1];
      const cur = [];
      for (let i = 0; i + 1 < segX.length; i++) {
        const xa = segX[i], xb = segX[i + 1];
        if (xb - xa < 8) continue;
        const c0 = nearest(xa), c1 = nearest(xb);
        if (c1 <= c0) continue;
        // 윗선 존재 확인
        let merged = null;
        if (r > 0) {
          const line = b.topLine; let on = 0, tot = 0;
          for (let x = Math.round(xa) + 4; x <= Math.round(xb) - 4; x += 1) {
            tot++;
            for (let y = line.y0; y <= line.y1; y++) if (isHLinePx(L, W, H, x, y, opt.k, opt.delta)) { on++; break; }
          }
          if (tot > 0 && on / tot < 0.5) merged = open.find(o => o.c === c0 && o.c + o.cs === c1);
        }
        if (merged) { merged.y1 = b.y1; merged.rs++; cur.push(merged); continue; }
        const cell = { r, c: c0, rs: 1, cs: c1 - c0, x0: Math.round(xa), x1: Math.round(xb), y0: b.y0, y1: b.y1 };
        cells.push(cell); cur.push(cell);
      }
      open.length = 0; open.push(...cur);
    });
    return { W, H, L, bands, cols: bx, cells, hlines: hl };
  }

  // 셀 내부의 글자(잉크) 추출 → 이진 비트맵
  function cellInk(img, L, cell, inset) {
    inset = inset == null ? 3 : inset;
    const W = img.width, d = img.data;
    const x0 = cell.x0 + inset, x1 = cell.x1 - inset, y0 = cell.y0 + inset, y1 = cell.y1 - inset;
    if (x1 - x0 < 3 || y1 - y0 < 3) return null;
    // 배경색 = 양자화 최빈값
    const hist = new Map();
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) {
      const p = (y * W + x) * 4, key = ((d[p] >> 3) << 10) | ((d[p + 1] >> 3) << 5) | (d[p + 2] >> 3);
      hist.set(key, (hist.get(key) || 0) + 1);
    }
    let bk = 0, bn = -1; hist.forEach((n, k) => { if (n > bn) { bn = n; bk = k; } });
    const bg = [((bk >> 10) & 31) * 8 + 4, ((bk >> 5) & 31) * 8 + 4, (bk & 31) * 8 + 4];
    const bgL = (bg[0] * 299 + bg[1] * 587 + bg[2] * 114) / 1000;
    const inverse = bgL < 110;
    const w = x1 - x0 + 1, h = y1 - y0 + 1, bits = new Uint8Array(w * h);
    let n = 0, minx = w, miny = h, maxx = -1, maxy = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = L[(y + y0) * W + x + x0];
      const ink = inverse ? v > bgL + 70 : v < bgL - 70 && v < 160;
      if (ink) { bits[y * w + x] = 1; n++; if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; }
    }
    if (n < 6 || maxx - minx < 1 || maxy - miny < 3) return { empty: true, bg };
    const bw = maxx - minx + 1, bh = maxy - miny + 1, b2 = new Uint8Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) b2[y * bw + x] = bits[(y + miny) * w + x + minx];
    let inkL = inverse ? 0 : 255; for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) { if (!bits[y * w + x]) continue; const v = L[(y + y0) * W + x + x0]; if (inverse ? v > inkL : v < inkL) inkL = v; }
    return { empty: false, bg, bgL, inkL, inverse, w: bw, h: bh, bits: b2, n, ox: x0 + minx, oy: y0 + miny };
  }

  // 같은 모양 글자 묶기
  function sameGlyph(a, b, tol) {
    tol = tol == null ? 0.075 : tol;
    if (Math.abs(a.w - b.w) > 1 || Math.abs(a.h - b.h) > 1) return false;
    if (a.bg && b.bg && (Math.abs(a.bg[0] - b.bg[0]) > 40 || Math.abs(a.bg[1] - b.bg[1]) > 40 || Math.abs(a.bg[2] - b.bg[2]) > 40)) return false;
    const w = Math.min(a.w, b.w), h = Math.min(a.h, b.h);
    const ax = (a.w - w) >> 1, ay = (a.h - h) >> 1, bxo = (b.w - w) >> 1, byo = (b.h - h) >> 1;
    let diff = 0, uni = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = a.bits[(y + ay) * a.w + x + ax], q = b.bits[(y + byo) * b.w + x + bxo];
      if (p || q) uni++;
      if (p !== q) diff++;
    }
    return uni > 0 && diff / uni < tol;
  }

  function cluster(glyphs) {
    const groups = [];
    for (const g of glyphs) {
      let hit = null;
      for (const grp of groups) if (sameGlyph(grp.rep, g)) { hit = grp; break; }
      if (hit) hit.members.push(g); else groups.push({ rep: g, members: [g] });
    }
    return groups;
  }

  // OCR용 이미지(RGBA): 검은 글자/흰 바탕, 목표 높이로 확대 + 여백
  function glyphImage(g, targetH, pad) {
    targetH = targetH || 48; pad = pad == null ? 18 : pad;
    const s = Math.max(1, Math.min(6, targetH / g.h));
    const w = Math.round(g.w * s), h = Math.round(g.h * s), W = w + pad * 2, H = h + pad * 2;
    const data = new Uint8ClampedArray(W * H * 4).fill(255);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      // 면적 평균 샘플링
      const sx = x / s, sy = y / s, x0 = Math.floor(sx), y0 = Math.floor(sy);
      let acc = 0, cnt = 0;
      for (let yy = y0; yy <= Math.min(g.h - 1, Math.floor((y + 1) / s)); yy++)
        for (let xx = x0; xx <= Math.min(g.w - 1, Math.floor((x + 1) / s)); xx++) { acc += g.bits[yy * g.w + xx]; cnt++; }
      const v = 255 - Math.round(255 * (cnt ? acc / cnt : 0));
      const p = ((y + pad) * W + x + pad) * 4;
      data[p] = data[p + 1] = data[p + 2] = v;
    }
    return { width: W, height: H, data };
  }


  // 여러 줄 글자 판정: 표 전체 글자 높이 중앙값(medH)보다 충분히 클 때만.
  // 줄 사이 틈은 셀 안에서 가장 큰 틈들(자모 사이 작은 틈은 무시)
  function lineInfo(g, medH) {
    if (!medH || g.h < medH * 1.55) return { count: 1, lineH: g.h, ranges: [[0, g.h - 1]] };
    const rows = []; for (let y = 0; y < g.h; y++) { let s = 0; for (let x = 0; x < g.w; x++) s += g.bits[y * g.w + x]; rows.push(s); }
    const gaps = []; let gs = -1;
    for (let y = 0; y < g.h; y++) {
      if (rows[y] === 0) { if (gs < 0) gs = y; }
      else if (gs >= 0) { gaps.push([gs, y - 1]); gs = -1; }
    }
    if (!gaps.length) return { count: 1, lineH: g.h, ranges: [[0, g.h - 1]] };
    const maxGap = Math.max(...gaps.map(([a, b]) => b - a + 1));
    const cut = gaps.filter(([a, b]) => b - a + 1 >= Math.max(2, maxGap * 0.6));
    const count = cut.length + 1, ranges = []; let y = 0;
    for (const [a, b] of cut) { ranges.push([y, a - 1]); y = b + 1; }
    ranges.push([y, g.h - 1]);
    return { count, lineH: count > 1 ? (g.h - cut.reduce((s, [a, b]) => s + b - a + 1, 0)) / count : g.h, ranges };
  }

  // 원본 밝기에서 글자 영역을 부드럽게 확대(그레이스케일) — OCR용. sub = {x0,x1} 글자 일부만
  function glyphGray(L, W, g, opt) {
    opt = Object.assign({ lineH: 40, pad: 20, medH: 0 }, opt || {});
    const sub = Object.assign({ x0: 0, x1: g.w - 1, y0: 0, y1: g.h - 1 }, opt.sub || {});
    const subH = sub.y1 - sub.y0 + 1;
    const info = opt.sub ? { count: 1, lineH: subH } : lineInfo(g, opt.medH);
    const s = Math.max(1, Math.min(8, opt.lineH / Math.max(8, info.lineH)));
    const m = 2, ox = g.ox + sub.x0, oy = g.oy + sub.y0, gw = sub.x1 - sub.x0 + 1;
    const sx0 = ox - m, sy0 = oy - m, sw = gw + m * 2, sh = subH + m * 2;
    const w = Math.round(sw * s), h = Math.round(sh * s), OW = w + opt.pad * 2, OH = h + opt.pad * 2;
    const data = new Uint8ClampedArray(OW * OH * 4).fill(255);
    const H = L.length / W, bgL = g.bgL, inkL = g.inkL, inv = g.inverse;
    const xlo = ox, xhi = ox + gw - 1, ylo = oy, yhi = oy + subH - 1;
    const get = (x, y) => {
      if (x < xlo || x > xhi || y < ylo || y > yhi) return 255;
      x = Math.max(0, Math.min(W - 1, x)); y = Math.max(0, Math.min(H - 1, y));
      const v = L[y * W + x];
      let t = inv ? (v - bgL) / Math.max(1, inkL - bgL) : (bgL - v) / Math.max(1, bgL - inkL);
      t = Math.max(0, Math.min(1, t));
      return 255 * (1 - t);
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const fx = (x + 0.5) / s - 0.5 + sx0, fy = (y + 0.5) / s - 0.5 + sy0;
      const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
      const v = get(x0, y0) * (1 - ax) * (1 - ay) + get(x0 + 1, y0) * ax * (1 - ay) + get(x0, y0 + 1) * (1 - ax) * ay + get(x0 + 1, y0 + 1) * ax * ay;
      const p = ((y + opt.pad) * OW + x + opt.pad) * 4;
      data[p] = data[p + 1] = data[p + 2] = v;
    }
    return { width: OW, height: OH, data, lines: info.count, ranges: info.ranges };
  }

  // 글자(문자) 단위로 가로 분할: 한글 음절은 대략 정사각형, 영문/숫자는 좁음
  function splitChars(g) {
    const cols = []; for (let x = 0; x < g.w; x++) { let s = 0; for (let y = 0; y < g.h; y++) s += g.bits[y * g.w + x]; cols.push(s); }
    const segs = []; let s = -1;
    for (let x = 0; x <= g.w; x++) {
      const on = x < g.w && cols[x] > 0;
      if (on && s < 0) s = x; else if (!on && s >= 0) { segs.push([s, x - 1]); s = -1; }
    }
    const out = [];
    for (const sg of segs) {
      const last = out[out.length - 1];
      if (last && sg[1] - last[0] + 1 <= g.h * 1.08) last[1] = sg[1]; else out.push(sg.slice());
    }
    return out.map(([a, b]) => ({ x0: a, x1: b }));
  }

  // 숫자 사이 바닥에 작은 점 하나 → {at: 점 앞 숫자 개수, digits: 숫자 개수}
  function decimalDot(g) {
    const segs = []; let s = -1;
    for (let x = 0; x <= g.w; x++) {
      let on = false; if (x < g.w) for (let y = 0; y < g.h; y++) if (g.bits[y * g.w + x]) { on = true; break; }
      if (on && s < 0) s = x; else if (!on && s >= 0) { segs.push([s, x - 1]); s = -1; }
    }
    if (segs.length < 3 || segs.length > 7) return null;
    const info = segs.map(([a, b]) => { let y0 = g.h, y1 = -1; for (let x = a; x <= b; x++) for (let y = 0; y < g.h; y++) if (g.bits[y * g.w + x]) { if (y < y0) y0 = y; if (y > y1) y1 = y; } return { w: b - a + 1, h: y1 - y0 + 1, y0, y1 }; });
    const isDot = c => c.w <= g.h * 0.3 && c.h <= g.h * 0.3 && c.y0 >= g.h * 0.55;
    const dots = info.map((c, i) => isDot(c) ? i : -1).filter(i => i >= 0);
    if (dots.length !== 1 || dots[0] === 0 || dots[0] === info.length - 1) return null;
    const others = info.filter((c, i) => i !== dots[0]);
    if (others.some(c => c.h < g.h * 0.6 || c.w > g.h * 0.9)) return null;
    return { at: dots[0], digits: others.length, segs: segs.filter((_, i) => i !== dots[0]) };
  }

  // 작은 점(소수점) 위치 찾기 → 숫자 문자열에 '.' 복원
  function restoreDecimal(g, text) {
    if (!/^\d{2,}$/.test(text)) return text;
    const segs = []; let s = -1;
    for (let x = 0; x <= g.w; x++) {
      let on = false; if (x < g.w) for (let y = 0; y < g.h; y++) if (g.bits[y * g.w + x]) { on = true; break; }
      if (on && s < 0) s = x; else if (!on && s >= 0) { segs.push([s, x - 1]); s = -1; }
    }
    const info = segs.map(([a, b]) => { let y0 = g.h, y1 = -1; for (let x = a; x <= b; x++) for (let y = 0; y < g.h; y++) if (g.bits[y * g.w + x]) { if (y < y0) y0 = y; if (y > y1) y1 = y; } return { a, b, y0, y1 }; });
    const dots = info.map((c, i) => ({ c, i })).filter(({ c }) => (c.b - c.a + 1) <= g.h * 0.3 && (c.y1 - c.y0 + 1) <= g.h * 0.3 && c.y0 >= g.h * 0.55);
    if (dots.length !== 1 || info.length - 1 !== text.length) return text;
    const k = dots[0].i; if (k === 0 || k === info.length - 1) return text;
    return text.slice(0, k) + '.' + text.slice(k);
  }

  const HANGUL = /[가-힣]/, JAMO = /[ㄱ-ㆎ]/;
  const clean = t => t.replace(/[！-～]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)).replace(/\s*\n\s*/g, ' ').replace(/[‘’'"“”`]/g, '').trim();

  /**
   * 묶음별 글자 인식. ocr(lang, image, psm) → Promise<{text, conf}>
   * PSM: 7=한 줄, 6=블록, 10=한 글자
   */
  async function recognizeGroups(groups, L, W, ocr, onProgress) {
    const hs = groups.flatMap(g => g.members.map(m => m.h)).sort((a, b) => a - b);
    const medH = hs.length ? hs[hs.length >> 1] : 0;
    let done = 0;
    for (const grp of groups) {
      const g = grp.rep;
      const img = glyphGray(L, W, g, { medH });
      const multi = img.lines > 1;
      let text, conf;
      const dot = !multi && decimalDot(g);
      if (dot) {
        // 소수점이 보이는 숫자(예: 1.5, 33.5): 점을 빼고 숫자를 한 자씩 읽어 점 위치에 끼워 넣음
        let digits = '', cs = 0;
        for (const [x0, x1] of dot.segs) {
          const e = await ocr('eng', glyphGray(L, W, g, { sub: { x0, x1 }, medH }), 10, '0123456789');
          const dd = clean(e.text).replace(/[^0-9]/g, '');
          if (dd.length !== 1) { digits = ''; break; }
          digits += dd; cs += e.conf;
        }
        const e = { conf: dot.segs.length ? cs / dot.segs.length : 0 };
        if (digits.length === dot.digits) {
          grp.text = digits.slice(0, dot.at) + '.' + digits.slice(dot.at); grp.conf = Math.round(e.conf);
          done++; if (onProgress) onProgress(done / groups.length);
          continue;
        }
      }
      if (multi) {
        const parts = [];
        let cs = 0;
        for (const [y0, y1] of img.ranges) {
          const li = glyphGray(L, W, g, { sub: { y0, y1 }, medH });
          const r1 = await ocr('kor', li, 7); parts.push(clean(r1.text)); cs += r1.conf;
        }
        text = parts.filter(Boolean).join(' '); conf = cs / img.ranges.length;
      } else {
        const k = await ocr('kor', img, 7);
        text = clean(k.text); conf = k.conf;
      }
      const hasHangul = HANGUL.test(text);
      const odd = /[^가-힣0-9A-Za-z.\-+()/:~% ]/.test(text) || JAMO.test(text);
      const allHangul = /^[가-힣 ]+$/.test(text);
      if (!multi && !(allHangul && conf >= 60) && !(text.length > 6 && conf >= 80 && !odd)) {
        if (!hasHangul) {
          // 숫자·영문: 영어 모델이 더 정확
          const e = await ocr('eng', img, 7), et = clean(e.text);
          if (/^[0-9A-Za-z.\-+()/:% ]+$/.test(et) && (e.conf >= conf - 5 || !text)) { text = et; conf = e.conf; }
        } else if (odd || conf < 75) {
          // 한글+영숫자 섞임/저신뢰: 글자 단위로 넓은 글자는 한글, 좁은 글자는 영숫자 우선
          const parts = splitChars(g);
          if (parts.length >= 1 && parts.length <= 6) {
            let s = '', cs = 0;
            for (const sub of parts) {
              const im = glyphGray(L, W, g, { sub, medH });
              const narrow = (sub.x1 - sub.x0 + 1) < g.h * 0.72;
              let pick = null;
              if (!narrow) {
                const a = await ocr('kor', im, 10), at = clean(a.text);
                if (/^[가-힣]$/.test(at)) pick = [at, a.conf];
                else { const b = await ocr('eng', im, 10), bt = clean(b.text); pick = /^[0-9A-Za-z]$/.test(bt) ? [bt, b.conf] : [at || bt, Math.max(a.conf, b.conf)]; }
              } else {
                const b = await ocr('eng', im, 10), bt = clean(b.text);
                if (/^[0-9A-Za-z.]$/.test(bt)) pick = [bt, b.conf];
                else { const a = await ocr('kor', im, 10), at = clean(a.text); pick = [at || bt, Math.max(a.conf, b.conf)]; }
              }
              s += pick[0]; cs += pick[1];
            }
            if (s && (odd || cs / parts.length > conf)) { text = s; conf = cs / parts.length; }
          }
        }
      }
      text = restoreDecimal(g, text);
      grp.text = text; grp.conf = Math.round(conf);
      done++; if (onProgress) onProgress(done / groups.length);
    }
    return groups;
  }


  // 한글 자모 분해 + 편집거리 (머리글 단어 보정용)
  function jamo(s) {
    let out = '';
    for (const ch of s) {
      const c = ch.charCodeAt(0) - 0xAC00;
      if (c >= 0 && c < 11172) out += String.fromCharCode(0x1100 + Math.floor(c / 588), 0x1161 + Math.floor((c % 588) / 28)) + (c % 28 ? String.fromCharCode(0x11A7 + c % 28) : '');
      else out += ch;
    }
    return out;
  }
  function editDist(a, b) {
    const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  const VOCAB = ['연장', '주계', '시간외', '합계', '소계', '야간', '주간', '근무', '시수', '구분', '성명', '이름', '비고', '휴무', '휴일', '연차', '교육', '출장', '근무일수', '시간외 근무 시수', '야간 근무 시수', '근무 시수'];
  const SURNAME = '김이박최정강조윤장임한오서신권황안송류전홍고문양손배백허유남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반라왕금옥육인맹제모탁국어은편용예경봉사부탄';
  const nameLike = t => /^[가-힣]{2,4}$/.test(t) && SURNAME.includes(t[0]);
  function fixWord(t) {
    if (!t || VOCAB.includes(t) || nameLike(t) || !/^[가-힣 ]{2,12}$/.test(t)) return t;
    const jt = jamo(t); let best = null, bd = 1e9;
    for (const v of VOCAB) { const dd = editDist(jt, jamo(v)); if (dd < bd) { bd = dd; best = v; } }
    const lim = t.replace(/ /g, '').length <= 2 ? 1 : 2;
    return bd <= lim ? best : t;
  }
  // 인식 결과 후처리: 머리글 단어 보정, 'X조'의 8↔B 혼동
  function postFix(groups) {
    for (const g of groups) g.text = fixWord(g.text);
    const letterTeams = groups.some(g => /^[A-HJ-Z]조$/.test(g.text));
    if (letterTeams) for (const g of groups) if (/^8조$/.test(g.text)) g.text = 'B조';
    return groups;
  }

  // 배경색만 다른 같은 글자(예: 주말 칸의 파란 바탕): 모양이 거의 같으면 확실히 읽은 쪽 글자로 맞춤
  function shapeDiff(a, b) {
    if (Math.abs(a.w - b.w) > 2 || Math.abs(a.h - b.h) > 2) return 9;
    const w = Math.min(a.w, b.w), h = Math.min(a.h, b.h);
    const ax = (a.w - w) >> 1, ay = (a.h - h) >> 1, bx = (b.w - w) >> 1, by = (b.h - h) >> 1;
    let d = 0, u = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = a.bits[(y + ay) * a.w + x + ax], q = b.bits[(y + by) * b.w + x + bx]; if (p || q) u++; if (p !== q) d++; }
    return u ? d / u : 9;
  }
  const isNum = t => /^\d+(\.\d+)?$/.test(t || '');
  // 읽은 결과가 미심쩍은 칸(낮은 신뢰도, 빈칸, 이상한 기호, 글자 수가 모양과 안 맞음, 'X조'인데 X가 한글 등)은
  // 모양이 가장 가까운 '확실히 읽은 칸'의 글자를 따름. 같은 근무 코드는 표에 여러 번 나오므로 다수가 소수를 바로잡음
  function harmonize(groups) {
    const letterTeams = groups.some(g => /^[A-Z]조$/.test(g.text || '') && (g.conf || 0) >= 80);
    const estChars = g => Math.max(1, Math.round(g.rep.w / (g.rep.h * 0.95)));
    const suspicious = g => {
      const t = g.text || '';
      if (g.remembered) return false;
      if (!t || (g.conf || 0) < 75) return true;
      if (!/[\uAC00-\uD7A30-9A-Za-z]/.test(t) && g.rep.h >= 8) return true;          // 큰 글자를 '-'·'.' 로 읽음
      if (/[^가-힣0-9A-Za-z.\-+()/ ]/.test(t) || /[ㄱ-ㆎ]/.test(t)) return true;
      if (/^[A-Za-z]$/.test(t) && g.rep.w >= g.rep.h * 0.8) return true;          // 넓은 한글 모양인데 영문 한 글자
      if ([...t.replace(/\s/g, '')].length < estChars(g) - 0) return estChars(g) >= 2 && [...t].length < estChars(g);
      if (letterTeams && /^[가-힣]조$/.test(t)) return true;               // A조/B조 표에서 'X조'의 X가 한글
      return false;
    };
    const sure = groups.filter(g => g.text && !isNum(g.text) && !suspicious(g) && (g.conf || 0) >= 70);
    for (const g of groups) {
      if (isNum(g.text) || !suspicious(g)) continue;
      let best = null, bd = 1;
      for (const h of sure) {
        if (h === g) continue;
        let d = shapeDiff(g.rep, h.rep);
        if (g.rep.bg && h.rep.bg && Math.abs(g.rep.bg[0] - h.rep.bg[0]) + Math.abs(g.rep.bg[1] - h.rep.bg[1]) + Math.abs(g.rep.bg[2] - h.rep.bg[2]) > 60) d += 0.05;
        if (d < bd) { bd = d; best = h; }
      }
      if (best && bd < 0.26) { g.text = best.text; g.conf = Math.min(best.conf, 75); g.harmonized = true; g.hd = bd; }
    }
    return groups;
  }

  /** 이미지 전체 처리: 셀 검출 → 글자 묶음 → 인식 → 격자(2차원 문자열 배열) */
  async function imageToGrid(img, ocr, opt) {
    opt = opt || {};
    const scan = im => {
      const rr = detect(im), gl = [];
      for (const c of rr.cells) { const g = cellInk(im, rr.L, c); c.ink = g; if (g && !g.empty) { g.cell = c; gl.push(g); } }
      // 한 줄 글자 높이 중앙값
      const hs = gl.filter(g => g.cell.rs === 1 && g.h < (g.cell.y1 - g.cell.y0) * 0.8).map(g => g.h).sort((a, b) => a - b);
      return { r: rr, glyphs: gl, medH: hs.length ? hs[hs.length >> 1] : 0 };
    };
    let cur = scan(img), scale = 1;
    const srcTextH = cur.medH;
    // 글자 높이를 약 16px(인식이 가장 잘 되는 크기)에 맞춰 다시 분석
    const TARGET = 16;
    if (cur.medH && (cur.medH < TARGET * 0.85 || cur.medH > TARGET * 1.25)) {
      scale = Math.max(0.4, Math.min(3, TARGET / cur.medH));
      img = resample(img, Math.round(img.width * scale), Math.round(img.height * scale));
      cur = scan(img);
    }
    const r = cur.r, glyphs = cur.glyphs;
    if (r.bands.length < 3 || r.cols.length < 8) throw Object.assign(new Error('표 선을 찾지 못했습니다'), { code: 'no_table' });
    let groups = cluster(glyphs);
    // 이전에 확인된 글자 모양 기억(memory: [{w,h,bits(base64),text}]) 적용
    const mem = (opt.memory || []).map(m => ({ w: m.w, h: m.h, text: m.text, bits: b64ToBits(m.bits, m.w * m.h) }));
    const todo = [];
    for (const grp of groups) {
      const hit = mem.find(m => sameGlyph(m, grp.rep, 0.06));
      if (hit) { grp.text = hit.text; grp.conf = 100; grp.remembered = true; } else todo.push(grp);
    }
    await recognizeGroups(todo, r.L, r.W, ocr, opt.onProgress);
    postFix(todo);
    harmonize(groups);
    postFix(groups.filter(g => g.harmonized));
    const nR = r.bands.length, nC = r.cols.length - 1;
    const grid = Array.from({ length: nR }, () => Array(nC).fill(''));
    const cellGroup = Array.from({ length: nR }, () => Array(nC).fill(-1));
    const bg = Array.from({ length: nR }, () => Array(nC).fill(null));
    groups.forEach((grp, gi) => { for (const m of grp.members) { grid[m.cell.r][m.cell.c] = grp.text || ''; cellGroup[m.cell.r][m.cell.c] = gi; } });
    for (const c of r.cells) if (c.ink && c.ink.bg) bg[c.r][c.c] = c.ink.bg;
    // 확인이 필요한 칸: 흐릿하게 읽었거나(신뢰도 낮음·모양으로 맞춤) 글자가 있는데 못 읽은 칸
    const unsure = Array.from({ length: nR }, () => Array(nC).fill(0));
    for (const grp of groups) {
      const t = grp.text || '';
      const bad = !/[\uAC00-\uD7A30-9A-Za-z]/.test(t) || (!grp.harmonized && !grp.remembered && (grp.conf || 0) < 50) || (grp.harmonized && grp.hd > 0.2);
      if (bad) for (const m of grp.members) unsure[m.cell.r][m.cell.c] = 1;
    }
    const merges = r.cells.filter(c => c.rs > 1 || c.cs > 1).map(c => ({ s: { r: c.r, c: c.c }, e: { r: c.r + c.rs - 1, c: c.c + c.cs - 1 } }));
    return { grid, merges, groups, cellGroup, bg, unsure, cells: r.cells, size: { w: img.width, h: img.height }, scale, srcTextH };
  }
  function bitsToB64(bits) {
    let s = ''; for (let i = 0; i < bits.length; i += 8) { let v = 0; for (let j = 0; j < 8; j++) v |= (bits[i + j] ? 1 : 0) << j; s += String.fromCharCode(v); }
    return typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'binary').toString('base64');
  }
  function b64ToBits(b64, n) {
    const s = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
    const bits = new Uint8Array(n); for (let i = 0; i < n; i++) bits[i] = (s.charCodeAt(i >> 3) >> (i & 7)) & 1;
    return bits;
  }

  return { imageToGrid, resample, decimalDot, postFix, harmonize, shapeDiff, fixWord, bitsToB64, b64ToBits, jamo, editDist, luminance, detect, cellInk, cluster, sameGlyph, glyphImage, glyphGray, lineInfo, splitChars, restoreDecimal, recognizeGroups };
});
