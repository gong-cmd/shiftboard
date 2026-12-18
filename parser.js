/* ShiftParser: 표 격자(엑셀/이미지 공통) → 월별 개인 근무표. 브라우저(window.ShiftParser)와 Node 공용 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShiftParser = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const WD = '일월화수목금토';
  // OCR이 자주 헷갈리는 요일 글자
  const WD_ALIAS = { '급': '금', '도': '토', '몰': '목', '묵': '목', '읠': '일', '얼': '월', '윌': '월', '촤': '화', '회': '화', '룰': '월' };
  const SUMMARY_NAME = /^(합\s*계|소\s*계|총\s*계|계|총|인\s*원|근무\s*인원|주간\s*인원|야간\s*인원|비\s*고|확\s*인|결\s*재|서\s*명|담\s*당|팀\s*장|평\s*균)$/;
  const HEADER_NAME = /^(구\s*분|성\s*명|이\s*름|근무자|직\s*원|직\s*급|직\s*위|번\s*호|no\.?|순\s*번|연번|날짜|일자|요일)$/i;

  const half = s => String(s == null ? '' : s).replace(/[！-～]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)).replace(/　/g, ' ');
  const norm = s => half(s).replace(/\s+/g, ' ').trim();

  function daysIn(y, m) { return new Date(y, m, 0).getDate(); }
  function weekday(y, m, d) { return new Date(y, m - 1, d).getDay(); }

  // 셀 → 날짜 숫자 해석
  function parseDay(t) {
    t = norm(t);
    if (!t) return null;
    let m;
    if ((m = t.match(/^(\d{1,2})$/))) return { d: +m[1] };
    if ((m = t.match(/^(\d{1,2})\s*일$/))) return { d: +m[1] };
    if ((m = t.match(/^(\d{1,2})\s*[(\[]?\s*[월화수목금토일]\s*[)\]]?$/))) return { d: +m[1] };
    if ((m = t.match(/^(\d{4})[\/.\-]\s*(\d{1,2})[\/.\-]\s*(\d{1,2})\.?$/))) return { y: +m[1], m: +m[2], d: +m[3] };
    if ((m = t.match(/^(\d{1,2})\s*월\s*(\d{1,2})\s*일/))) return { m: +m[1], d: +m[2] };
    if ((m = t.match(/^(\d{1,2})[\/.\-](\d{1,2})\.?$/))) return { m: +m[1], d: +m[2] };
    return null;
  }
  function parseWeekday(t) {
    t = norm(t).replace(/[()\[\]요일\s]/g, '');
    if (t.length !== 1) return -1;
    const c = WD_ALIAS[t] || t;
    return WD.indexOf(c);
  }
  const isDash = t => /^[-–—−‐·ㆍ•.~_=]+$/.test(t);

  // 근무 코드 정규화
  function normCode(t) {
    t = norm(t);
    if (!t || isDash(t)) return '';
    t = t.replace(/\s+/g, ' ');
    if (/^[a-z]+\d*$/i.test(t)) t = t.toUpperCase();
    return t;
  }

  // 병합 셀 값 채우기
  function fillMerges(grid, merges) {
    for (const mg of merges || []) {
      const v = (grid[mg.s.r] || [])[mg.s.c];
      if (v == null || v === '') continue;
      for (let r = mg.s.r; r <= mg.e.r; r++) for (let c = mg.s.c; c <= mg.e.c; c++) {
        if (!grid[r]) continue;
        if (r === mg.s.r && c === mg.s.c) continue;
        if (grid[r][c] == null || grid[r][c] === '') grid[r][c] = v;
      }
    }
    return grid;
  }

  // 한 행에서 1,2,3… 이어지는 날짜 열 찾기 (오인식 1칸은 보정)
  function dayChain(row, wdRow) {
    const cells = row.map((v, c) => ({ c, p: parseDay(v), t: norm(v) }));
    let best = null;
    for (let i = 0; i < cells.length; i++) {
      const st = cells[i].p;
      if (!st || st.d < 1 || st.d > 31) continue;
      const chain = [{ c: cells[i].c, d: st.d, p: st }];
      let last = st.d, j = i + 1, gapCells = [];
      while (j < cells.length) {
        const p = cells[j].p;
        if (p && p.d === last + 1) {
          // 사이에 날짜 1개를 건너뛴 경우(오인식) 보정
          chain.push({ c: cells[j].c, d: p.d, p }); last = p.d; gapCells = [];
        } else if (p && p.d === last + 2 && gapCells.length >= 1) {
          // 건너뛴 칸 중 요일 칸이 있는 열을 날짜로
          const fix = gapCells.find(g => wdRow && parseWeekday(wdRow[g.c]) >= 0) || (gapCells.length === 1 ? gapCells[0] : null);
          if (!fix) break;
          chain.push({ c: fix.c, d: last + 1, fixed: true });
          chain.push({ c: cells[j].c, d: p.d, p }); last = p.d; gapCells = [];
        } else if (p && p.d <= last) {
          break;
        } else {
          gapCells.push(cells[j]);
          if (gapCells.length > 3) break;
        }
        j++;
      }
      // 앞쪽 1칸 보정: 첫 값이 2이고 바로 앞 칸이 요일 열이면 1
      if (chain[0].d === 2 && i > 0 && wdRow && parseWeekday(wdRow[cells[i - 1].c]) >= 0 && !cells[i - 1].p) chain.unshift({ c: cells[i - 1].c, d: 1, fixed: true });
      // 끝쪽 보정: 마지막 다음 칸들이 요일 열이면(숫자를 잘못 읽었어도) 하루씩 더
      while (wdRow && last < 31) {
        const nc = chain[chain.length - 1].c + 1;
        if (nc >= row.length || parseWeekday(wdRow[nc]) < 0) break;
        chain.push({ c: nc, d: ++last, fixed: true });
      }
      if (!best || chain.length > best.length) best = chain;
    }
    return best && best.length >= 14 ? best : null;
  }

  // 요일 행이 있으면 요일이 적힌 열을 날짜 열로 보고, 읽힌 숫자들로 시작 날짜를 맞춤 (숫자 오인식에 강함)
  function weekdayChain(row, wdRow) {
    if (!wdRow) return null;
    const cols = [];
    // 요일 칸이거나, 요일이 한 글자로 잘못 읽혔어도 날짜 숫자가 읽힌 칸
    for (let c = 0; c < Math.max(wdRow.length, row.length); c++) {
      const w = norm(wdRow[c]);
      if (parseWeekday(w) >= 0 || (w.length <= 1 && parseDay(row[c]))) cols.push(c);
    }
    if (cols.length < 14) return null;
    const votes = {};
    cols.forEach((c, i) => { const p = parseDay(row[c]); if (p && p.d >= 1 && p.d <= 31) { const off = p.d - i; votes[off] = (votes[off] || 0) + 1; } });
    const best = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
    if (!best) return null;
    const off = +best[0], n = best[1];
    const parsed = Object.values(votes).reduce((a, b) => a + b, 0);
    if (n < Math.max(5, parsed * 0.6) || off + cols.length - 1 > 31 || off < 1) return null;
    // 요일 순서도 하루씩 이어져야 함
    let ok = 0; for (let i = 1; i < cols.length; i++) { const a = parseWeekday(wdRow[cols[i - 1]]), b = parseWeekday(wdRow[cols[i]]); if (a < 0 || b < 0 || (a + 1) % 7 === b) ok++; }
    if (ok < (cols.length - 1) * 0.8) return null;
    return cols.map((c, i) => { const p = parseDay(row[c]); return { c, d: i + off, p: p && p.d === i + off ? p : null, fixed: !(p && p.d === i + off) }; });
  }

  // 표 영역 위쪽 문구/파일명에서 연·월 찾기
  function findYM(texts) {
    let y = null, m = null;
    for (const t0 of texts) {
      const t = norm(t0);
      let k;
      if ((k = t.match(/(20\d{2})\s*년\s*(\d{1,2})\s*월/)) || (k = t.match(/(20\d{2})\s*[.\-\/_]\s*(\d{1,2})(?!\d)/))) {
        const mm = +k[2]; if (mm >= 1 && mm <= 12) return { y: +k[1], m: mm };
      }
      if (!m && (k = t.match(/(?:^|[^\d])(\d{1,2})\s*월/))) { const mm = +k[1]; if (mm >= 1 && mm <= 12) m = mm; }
      if (!y && (k = t.match(/(20\d{2})\s*년/))) y = +k[1];
    }
    return { y, m };
  }

  // 요일 행으로 연·월 추정 (기준일 근처)
  function inferYM(wdByDay, maxDay, ref, onlyMonth) {
    const cands = [];
    for (let k = -14; k <= 14; k++) {
      const dt = new Date(ref.getFullYear(), ref.getMonth() + k, 1);
      const y = dt.getFullYear(), m = dt.getMonth() + 1;
      if (onlyMonth && m !== onlyMonth) continue;
      if (daysIn(y, m) < maxDay) continue;
      let ok = 0, tot = 0;
      for (const [d, w] of Object.entries(wdByDay)) { tot++; if (weekday(y, m, +d) === w) ok++; }
      if (tot && ok / tot >= 0.8) cands.push({ y, m, score: ok / tot, dist: Math.abs(k) });
    }
    cands.sort((a, b) => b.score - a.score || a.dist - b.dist);
    return cands[0] || null;
  }

  function colLabel(grid, rows, c) {
    const parts = [];
    for (const r of rows) {
      const t = norm((grid[r] || [])[c]);
      if (!t || parseDay(t) || parseWeekday(t) >= 0) continue;
      if (!parts.includes(t)) parts.push(t);
    }
    return parts.join(' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s*\+\s*/g, '+');
  }

  function nameScore(t) {
    t = norm(t);
    if (!t || SUMMARY_NAME.test(t) || HEADER_NAME.test(t)) return 0;
    if (/^[가-힣]{2,4}$/.test(t)) return 3;
    if (/^[가-힣][가-힣 ()·A-Za-z0-9]{1,15}$/.test(t)) return 2;
    if (/^[A-Za-z][A-Za-z .'\-]{1,24}$/.test(t)) return 2;
    if (/^\d+(\.\d+)?$/.test(t)) return 0;
    return 0.5;
  }

  /**
   * grid: string[][] (병합 정보 merges 선택), meta: {fileName, sheetName, source, today}
   * 반환: { ok, schedules:[...], warnings:[...] }
   */
  function parseGrid(grid0, merges, meta) {
    meta = meta || {};
    const grid = fillMerges(grid0.map(r => (r || []).map(v => (v == null ? '' : String(v)))), merges);
    const nR = grid.length;
    const warnings = [];
    // 1) 날짜 머리행 찾기
    const heads = [];
    for (let r = 0; r < nR; r++) {
      const wdRow = [grid[r + 1], grid[r - 1]].find(rw => rw && rw.filter(v => parseWeekday(v) >= 0).length >= 10);
      const ch = dayChain(grid[r], wdRow);
      const wch = weekdayChain(grid[r], wdRow);
      const pick = wch && (!ch || wch.length > ch.length) ? wch : ch;
      if (pick) heads.push({ r, chain: pick });
    }
    // 같은 표의 중복 머리행(예: 날짜가 두 줄) 제거: 바로 아래 행이 또 머리행이면 하나만
    const blocks = [];
    for (const h of heads) {
      const prev = blocks[blocks.length - 1];
      if (prev && h.r - prev.r <= 1) continue;
      blocks.push(h);
    }
    if (!blocks.length) return { ok: false, schedules: [], warnings: ['날짜(1, 2, 3 …)가 적힌 머리행을 찾지 못했어요.'] };

    // 2) 각 블록: 요일행, 머리 띠, 데이터 행
    for (let bi = 0; bi < blocks.length; bi++) {
      const b = blocks[bi];
      const dayCols = b.chain;
      b.firstCol = Math.min(...dayCols.map(x => x.c));
      b.lastCol = Math.max(...dayCols.map(x => x.c));
      b.wdRow = null;
      for (const rr of [b.r + 1, b.r - 1, b.r + 2, b.r - 2]) {
        if (rr < 0 || rr >= nR) continue;
        const hit = dayCols.filter(x => parseWeekday(grid[rr][x.c]) >= 0).length;
        if (hit >= dayCols.length * 0.6) { b.wdRow = rr; break; }
      }
      b.band = [b.r, b.wdRow == null ? b.r : b.wdRow].sort((a, c) => a - c);
      b.dataStart = b.band[1] + 1;
    }
    for (let bi = 0; bi < blocks.length; bi++) blocks[bi].dataEnd = bi + 1 < blocks.length ? blocks[bi + 1].band[0] - 1 : nR - 1;

    // 3) 연·월
    const ref = meta.today ? new Date(meta.today) : new Date();
    const topTexts = [];
    for (let r = 0; r < blocks[0].band[0]; r++) for (const v of grid[r]) if (norm(v)) topTexts.push(v);
    const ymTitle = findYM(topTexts);
    const ymMeta = findYM([meta.sheetName || '', meta.fileName || '']);
    let explicit = null;
    for (const b of blocks) for (const x of b.chain) if (x.p && x.p.y && x.p.m) { explicit = { y: x.p.y, m: x.p.m }; break; }
    const wdByDay = {};
    const b0 = blocks[0];
    if (b0.wdRow != null) for (const x of b0.chain) { const w = parseWeekday(grid[b0.wdRow][x.c]); if (w >= 0) wdByDay[x.d] = w; }
    const maxDay = Math.max(...b0.chain.map(x => x.d));
    let y = null, m = null, ymSource = '';
    const fits = (yy, mm) => { const ks = Object.keys(wdByDay); if (!ks.length) return true; let ok = 0; for (const k of ks) if (weekday(yy, mm, +k) === wdByDay[k]) ok++; return ok / ks.length >= 0.8; };
    const pick = [explicit, ymTitle.y && ymTitle.m ? ymTitle : null, ymMeta.y && ymMeta.m ? ymMeta : null].find(Boolean);
    if (pick) {
      y = pick.y; m = pick.m; ymSource = '제목';
      if (!fits(y, m)) {
        const alt = inferYM(wdByDay, maxDay, ref, m);
        if (alt) { warnings.push(`${y}년 ${m}월은 요일이 맞지 않아 ${alt.y}년으로 바꿨어요.`); y = alt.y; }
        else warnings.push(`${y}년 ${m}월 요일과 표의 요일이 달라요. 연·월을 확인해 주세요.`);
      }
    } else {
      const onlyM = ymTitle.m || ymMeta.m || null;
      const inf = Object.keys(wdByDay).length ? inferYM(wdByDay, maxDay, ref, onlyM) : null;
      if (inf) { y = inf.y; m = inf.m; ymSource = '요일'; }
      else if (onlyM) { m = onlyM; y = ref.getFullYear(); if (m < ref.getMonth() - 5) y++; ymSource = '월'; warnings.push('연도를 찾지 못해 올해로 정했어요.'); }
      else { y = ref.getFullYear(); m = ref.getMonth() + 1; ymSource = '오늘'; warnings.push('연·월을 찾지 못했어요. 맞는지 확인해 주세요.'); }
    }
    const nDays = daysIn(y, m);

    // 4) 사람 행
    const people = [];
    const byKey = new Map();
    blocks.forEach((b, bi) => {
      // 이름 열 고르기
      let nameCol = -1, bestScore = 0;
      for (let c = 0; c < b.firstCol; c++) {
        let s = 0;
        for (let r = b.dataStart; r <= b.dataEnd; r++) s += nameScore(grid[r][c]);
        const hdr = b.band.map(r => norm(grid[r][c])).join(' ');
        if (/(성\s*명|이\s*름|근무자)/.test(hdr)) s += 5;
        if (s > bestScore || (s === bestScore && s > 0)) { bestScore = s; nameCol = c; }
      }
      if (nameCol < 0) { warnings.push(`${bi + 1}번째 표에서 이름 열을 찾지 못했어요.`); return; }
      // 날짜 외 열(주계, 시간외 등)
      const dayColSet = new Set(b.chain.map(x => x.c));
      const rowW = Math.max(...grid.slice(b.band[0], b.dataEnd + 1).map(r => r.length));
      const extra = [];
      for (let c = nameCol + 1; c < rowW; c++) {
        if (dayColSet.has(c)) continue;
        const label = colLabel(grid, b.band, c);
        if (!label) continue;
        const before = b.chain.filter(x => x.c < c);
        extra.push({ c, label, lastDay: before.length ? Math.max(...before.map(x => x.d)) : 0 });
      }
      const labelCount = {};
      extra.forEach(e => { labelCount[e.label] = (labelCount[e.label] || 0) + 1; });
      const seen = {};
      let prevDay = 0;
      extra.forEach(e => {
        if (labelCount[e.label] > 1) {
          seen[e.label] = (seen[e.label] || 0) + 1;
          e.week = seen[e.label]; e.from = prevDay + 1; e.to = e.lastDay;
          prevDay = e.lastDay;
        }
      });
      // 앞쪽 정보 열(직급 등)
      const infoCols = [];
      for (let c = 0; c < b.firstCol; c++) {
        if (c === nameCol) continue;
        const label = colLabel(grid, b.band, c) || '';
        infoCols.push({ c, label });
      }
      const codesInBlock = {};
      let lastPerson = null;
      for (let r = b.dataStart; r <= b.dataEnd; r++) {
        const row = grid[r] || [];
        const nm = norm(row[nameCol]);
        const shifts = {};
        let cnt = 0, numeric = 0;
        for (const x of b.chain) {
          if (x.d > nDays) continue;
          const v = normCode(row[x.c]);
          if (v) { shifts[x.d] = v; cnt++; if (/^\d+(\.\d+)?$/.test(v)) numeric++; }
        }
        if (!nm) {
          // 이름 없는 줄: 앞 사람의 둘째 줄(시간 등)로 붙임
          if (lastPerson && cnt) for (const [d, v] of Object.entries(shifts)) { if (!lastPerson.shifts[d]) lastPerson.shifts[d] = v; else lastPerson.notes[d] = v; }
          continue;
        }
        if (SUMMARY_NAME.test(nm) || HEADER_NAME.test(nm)) { lastPerson = null; continue; }
        if (nameScore(nm) < 1 && !cnt) continue;
        if (cnt && numeric === cnt && nameScore(nm) < 2) continue;
        const stats = [];
        for (const e of extra) {
          const v = norm(row[e.c]);
          if (!v || isDash(v)) continue;
          stats.push(Object.assign({ label: e.label, value: v }, e.week ? { week: e.week, from: e.from, to: e.to } : {}));
        }
        const info = {};
        for (const ic of infoCols) { const v = norm(row[ic.c]); if (v && !/^\d+$/.test(v)) info[ic.label || '정보'] = v; }
        const key = nm.replace(/\s+/g, '');
        const same = byKey.get(key);
        if (same && same === lastPerson) {
          for (const [d, v] of Object.entries(shifts)) { if (!same.shifts[d]) same.shifts[d] = v; else if (same.shifts[d] !== v) same.notes[d] = v; }
          continue;
        }
        if (same) {
          for (const [d, v] of Object.entries(shifts)) if (!same.shifts[d]) same.shifts[d] = v;
          same.stats.push(...stats);
          lastPerson = same; continue;
        }
        const p = { name: nm, key, group: bi, shifts, notes: {}, stats, info };
        if (meta.keepCells) { p.cells = {}; for (const x of b.chain) if (x.d <= nDays) p.cells[x.d] = [r, x.c]; p.nameCell = [r, nameCol]; }
        for (const v of Object.values(shifts)) codesInBlock[v] = (codesInBlock[v] || 0) + 1;
        people.push(p); byKey.set(key, p); lastPerson = p;
      }
      b.codes = codesInBlock;
    });
    if (!people.length) return { ok: false, schedules: [], warnings: warnings.concat('근무자 이름을 찾지 못했어요.') };

    // 그룹 이름: 많이 쓰인 근무 코드로
    const groups = blocks.map((b, i) => {
      const top = Object.entries(b.codes || {}).sort((a, c) => c[1] - a[1]).slice(0, 3).map(e => e[0]);
      return { label: top.length ? top.join('·') : `표 ${i + 1}` };
    });
    const usedGroups = [...new Set(people.map(p => p.group))];
    const title = norm(topTexts.find(t => /근무|당직|교대|스케줄|일정/.test(t)) || topTexts[0] || '') || `${y}년 ${m}월 근무표`;
    // 원본 표(보기용): 병합 전 값 + 병합 범위, 머리행의 날짜·요일은 해석한 값으로 정리
    const raw = grid0.map(r => (r || []).map(v => norm(v)));
    for (const bk of blocks) {
      for (const x of bk.chain) if (raw[bk.r]) raw[bk.r][x.c] = String(x.d);
      if (bk.wdRow != null) for (const x of bk.chain) { const w = parseWeekday(raw[bk.wdRow][x.c]); if (w >= 0) raw[bk.wdRow][x.c] = WD[w]; }
    }
    let maxC = 0, maxR = -1;
    raw.forEach((r, ri) => { for (let c = r.length - 1; c >= 0; c--) if (r[c]) { maxC = Math.max(maxC, c); maxR = ri; break; } });
    const view = raw.slice(0, maxR + 1).map(r => Array.from({ length: maxC + 1 }, (_, c) => r[c] || ''));
    const viewMerges = (merges || []).filter(mg => mg.s.r <= maxR && mg.s.c <= maxC).map(mg => [mg.s.r, mg.s.c, Math.min(mg.e.r, maxR), Math.min(mg.e.c, maxC)]);
    const fixedDays = blocks.flatMap(b => b.chain.filter(x => x.fixed).map(x => x.d));
    if (fixedDays.length) warnings.push(`날짜 칸 ${[...new Set(fixedDays)].join(', ')}일은 글자를 못 읽어 위치로 맞췄어요.`);
    const schedule = {
      key: `${y}-${String(m).padStart(2, '0')}`, year: y, month: m, days: nDays, title,
      ymSource, source: meta.source || 'excel', fileName: meta.fileName || '', sheetName: meta.sheetName || '',
      people, groups: groups.map((g, i) => usedGroups.includes(i) ? g : null).map((g, i) => g || { label: `표 ${i + 1}` }),
      view, viewMerges
    };
    return { ok: true, schedules: [schedule], warnings };
  }

  /** AI가 돌려준 구조(JSON) → 일정 */
  function fromAI(js, meta) {
    meta = meta || {};
    const warnings = [];
    const ref = meta.today ? new Date(meta.today) : new Date();
    let y = +js.year || null, m = +js.month || null;
    if (!(m >= 1 && m <= 12)) { m = ref.getMonth() + 1; warnings.push('월을 찾지 못했어요.'); }
    if (!(y >= 2000 && y <= 2100)) { y = ref.getFullYear(); warnings.push('연도를 찾지 못해 올해로 정했어요.'); }
    const nDays = daysIn(y, m);
    const people = [], byKey = new Map();
    const groups = [];
    (js.groups || [{ people: js.people || [] }]).forEach((g, gi) => {
      const codes = {};
      for (const pp of g.people || []) {
        const nm = norm(pp.name);
        if (!nm || SUMMARY_NAME.test(nm) || HEADER_NAME.test(nm)) continue;
        const shifts = {};
        const src = pp.shifts || pp.days || {};
        for (const [d, v] of Object.entries(src)) { const dd = +d; const c = normCode(v); if (dd >= 1 && dd <= nDays && c) { shifts[dd] = c; codes[c] = (codes[c] || 0) + 1; } }
        const stats = (pp.stats || []).filter(s => s && norm(s.value) && !isDash(norm(s.value))).map(s => {
          const o = { label: norm(s.label) || '합계', value: norm(s.value) };
          if (s.week) { o.week = +s.week; if (s.from) o.from = +s.from; if (s.to) o.to = +s.to; }
          return o;
        });
        const key = nm.replace(/\s+/g, '');
        if (byKey.has(key)) { const p = byKey.get(key); for (const [d, v] of Object.entries(shifts)) if (!p.shifts[d]) p.shifts[d] = v; continue; }
        const p = { name: nm, key, group: gi, shifts, notes: {}, stats, info: {} };
        people.push(p); byKey.set(key, p);
      }
      const top = Object.entries(codes).sort((a, c) => c[1] - a[1]).slice(0, 3).map(e => e[0]);
      groups.push({ label: top.length ? top.join('·') : `표 ${gi + 1}` });
    });
    // 주차 통계에 날짜 범위가 없으면 월~일 주 기준으로 채움
    const weeks = weekRanges(y, m);
    for (const p of people) for (const s of p.stats) if (s.week && !s.to && weeks[s.week - 1]) { s.from = weeks[s.week - 1][0]; s.to = weeks[s.week - 1][1]; }
    if (!people.length) return { ok: false, schedules: [], warnings: warnings.concat('근무자를 찾지 못했어요.') };
    return {
      ok: true, warnings,
      schedules: [{ key: `${y}-${String(m).padStart(2, '0')}`, year: y, month: m, days: nDays, title: norm(js.title) || `${y}년 ${m}월 근무표`, ymSource: 'AI', source: 'ai', fileName: meta.fileName || '', people, groups, view: null }]
    };
  }

  // 월요일 시작 주 범위
  function weekRanges(y, m) {
    const n = daysIn(y, m), out = [];
    let s = 1;
    for (let d = 1; d <= n; d++) { if (weekday(y, m, d) === 0 || d === n) { out.push([s, d]); s = d + 1; } }
    return out;
  }

  return { parseGrid, fromAI, parseDay, parseWeekday, normCode, daysIn, weekday, weekRanges, findYM, norm };
});
