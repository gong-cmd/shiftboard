/* 근무표 앱 — 개인별 근무 달력 (설치형 웹앱 / Claude 아티팩트 공용) */
{
'use strict';
const VERSION = '1.0.4';
const P = window.ShiftParser, IT = window.ImgTable;
const IS_ARTIFACT = !!(window.claude && typeof window.claude.use === 'function');
const IS_NATIVE = !!window.ShiftboardAndroid;   // 안드로이드 설치 앱(APK) 안에서 실행 중

// ───────── 도구 ─────────
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad2 = n => String(n).padStart(2, '0');
const WDK = '일월화수목금토';
const keyOf = (y, m) => `${y}-${pad2(m)}`;
const now = () => new Date();
const T0 = () => { const d = now(); return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }; };
const ymdKey = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;
const clone = o => JSON.parse(JSON.stringify(o));
const sleep = ms => new Promise(r => setTimeout(r, ms));
function hashStr(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

// 관공서 공휴일 (우주항공청 월력요항·인사혁신처 기준, 2026–2027)
const HOLI = {
  '2026-01-01': '신정', '2026-02-16': '설날 연휴', '2026-02-17': '설날', '2026-02-18': '설날 연휴', '2026-03-01': '삼일절', '2026-03-02': '대체공휴일',
  '2026-05-01': '노동절', '2026-05-05': '어린이날', '2026-05-24': '부처님오신날', '2026-05-25': '대체공휴일', '2026-06-03': '지방선거', '2026-06-06': '현충일',
  '2026-07-17': '제헌절', '2026-08-15': '광복절', '2026-08-17': '대체공휴일', '2026-09-24': '추석 연휴', '2026-09-25': '추석', '2026-09-26': '추석 연휴',
  '2026-10-03': '개천절', '2026-10-05': '대체공휴일', '2026-10-09': '한글날', '2026-12-25': '성탄절',
  '2027-01-01': '신정', '2027-02-06': '설날 연휴', '2027-02-07': '설날', '2027-02-08': '설날 연휴', '2027-02-09': '대체공휴일', '2027-03-01': '삼일절',
  '2027-05-01': '노동절', '2027-05-03': '대체공휴일', '2027-05-05': '어린이날', '2027-05-13': '부처님오신날', '2027-06-06': '현충일', '2027-07-17': '제헌절',
  '2027-07-19': '대체공휴일', '2027-08-15': '광복절', '2027-08-16': '대체공휴일', '2027-09-14': '추석 연휴', '2027-09-15': '추석', '2027-09-16': '추석 연휴',
  '2027-10-03': '개천절', '2027-10-04': '대체공휴일', '2027-10-09': '한글날', '2027-10-11': '대체공휴일', '2027-12-25': '성탄절', '2027-12-27': '대체공휴일'
};
const holiday = (y, m, d) => HOLI[ymdKey(y, m, d)] || '';
function dayClass(y, m, d) { const w = P.weekday(y, m, d); return holiday(y, m, d) ? 'ho' : w === 0 ? 'su' : w === 6 ? 'sa' : ''; }

// ───────── 근무 코드 색·이름 ─────────
const SWATCH = ['#2E9E5B', '#1F8A7A', '#E0506E', '#B23A7A', '#D9A400', '#3B7DD8', '#E07B2E', '#64748B', '#8B5CF6', '#0E9AA7', '#8A5A2B', '#DB2777'];
const FAMILY = [
  [/^(주|주간|D|DAY|데이|오전|일근|낮|상)$/i, '#2E9E5B'], [/^(주|D)\d$/i, '#1F8A7A'],
  [/^(야|야간|N|NIGHT|나이트|밤|당직|당|하)$/i, '#E0506E'], [/^(야|N)\d$/i, '#B23A7A'],
  [/^(휴|휴무|휴일|OFF|O|비|비번|쉼|휴가|연차|연|반차|반|공휴|대휴|대체휴무|월차|병가|경조)$/i, '#D9A400', true],
  [/^F\d?$/i, '#3B7DD8'], [/^(E|EVE|이브닝|오후|석|중|중간|M)\d?$/i, '#E07B2E'],
  [/^A조$/i, '#E07B2E'], [/^B조$/i, '#64748B'], [/^C조$/i, '#8B5CF6'], [/^D조$/i, '#0E9AA7'],
  [/^(교|교육|출|출장|연수|훈련)$/, '#8B5CF6']
];
const SHORT = { '주': '주간', '야': '야간', '휴': '휴무', 'D': '주간', 'N': '야간', 'E': '오후', 'O': '휴무', 'OFF': '휴무', '비': '비번', '연': '연차', '반': '반차', '교': '교육', '출': '출장', '당': '당직' };
function hex2rgb(h) { h = String(h).replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
const rgb2hex = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const A = hex2rgb(a), B = hex2rgb(b); return rgb2hex(A.map((v, i) => v * t + B[i] * (1 - t))); };
const codeCache = new Map();
function codeInfo(code) {
  const ov = (S.settings.codes || {})[code] || {};
  const ck = code + '|' + JSON.stringify(ov);
  if (codeCache.has(ck)) return codeCache.get(ck);
  let fam = FAMILY.find(f => f[0].test(code));
  let label = SHORT[code] || code;
  const m = code.match(/^(주|야|D|N|E)(\d)$/); if (m) label = SHORT[m[1]] + m[2];
  const color = ov.color || (fam ? fam[1] : SWATCH[hashStr(code) % SWATCH.length]);
  const info = {
    code, label: ov.label || label, color, off: ov.off != null ? !!ov.off : !!(fam && fam[2]), start: ov.start || '', end: ov.end || '',
    bl: mix(color, '#ffffff', .22), tl: mix(color, '#17161d', .55), bd: mix(color, '#111115', .32), td: mix(color, '#f0eff5', .45),
    band: mix(color, '#ffffff', .3), bandD: mix(color, '#111115', .36)
  };
  codeCache.set(ck, info);
  return info;
}
// 코드 순서: 주간 → 오후 → 야간 → F → 조 → 기타 → 쉬는 날
function codeRank(c) {
  const ci = codeInfo(c);
  if (ci.off) return 9;
  const fi = FAMILY.findIndex(f => f[0].test(c));
  return fi < 0 ? 6 : [0, 0.5, 2, 2.5, 9, 3, 1, 4, 4.1, 4.2, 4.3, 5][fi];
}
const byRank = (a, b) => codeRank(a) - codeRank(b) || a.localeCompare(b, 'ko');
const vars = ci => `--bl:${ci.bl};--tl:${ci.tl};--bd:${ci.bd};--td:${ci.td}`;
function badge(code, small) {
  if (!code) return '';
  const ci = codeInfo(code), len = [...code].length;
  return `<span class="bdg${small ? ' s' : ''}${len >= 3 ? ' l3' : ''}" style="${vars(ci)}" title="${esc(ci.label)}">${esc(code)}</span>`;
}

// ───────── 저장소 ─────────
const LS_KEY = 'shiftboard.v1';
const memStore = {};
const Local = {
  load() { try { const t = localStorage.getItem(LS_KEY); return t ? JSON.parse(t) : (memStore.v || null); } catch (e) { return memStore.v || null; } },
  save(v) { memStore.v = v; try { localStorage.setItem(LS_KEY, JSON.stringify(v)); return true; } catch (e) { return false; } }
};
const S = {
  local: {}, cloud: {}, schedules: {},
  settings: { myName: '', codes: {}, glyphs: [], seen: {}, installHidden: false, updatedAt: 0 },
  ui: { tab: 'me', person: '', month: '', teamDay: 0, review: null, busy: null, aiReady: null }
};
function loadLocal() {
  const v = Local.load();
  if (v) { S.local = v.schedules || {}; Object.assign(S.settings, v.settings || {}); }
  mergeSchedules();
}
function saveLocal() { Local.save({ v: 1, schedules: S.local, settings: S.settings }); }
function mergeSchedules() {
  const all = Object.assign({}, S.local);
  for (const [k, v] of Object.entries(S.cloud)) if (!all[k] || (v.updatedAt || 0) >= (all[k].updatedAt || 0)) all[k] = v;
  S.schedules = all;
}
const Cloud = {
  db: null, user: null, uid: null, canWrite: null, ok: false, busy: Promise.resolve(),
  async init() {
    if (!IS_ARTIFACT) return;
    try {
      const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      if (!db) return;
      this.db = db; this.user = user;
      if (user) { this.uid = await user.id(); this.canWrite = await user.can('data.write'); }
      const timer = setTimeout(() => { if (!this.ok) toast('공유 저장소 연결이 늦어요. 이 기기에 저장된 내용을 보여 드려요.'); }, 10000);
      db.collection('schedules').onSnapshot(snap => {
        clearTimeout(timer); this.ok = true;
        const cl = {};
        for (const d of snap.docs) { const v = d.data(); if (v && v.key && Array.isArray(v.people)) cl[d.id] = clone(v); }
        S.cloud = cl; mergeSchedules(); render();
      }, () => clearTimeout(timer));
      if (this.uid) {
        const doc = await db.doc(`data/users/${this.uid}/prefs`).get();
        if (doc.exists) { const v = doc.data() || {}; if ((v.updatedAt || 0) > (S.settings.updatedAt || 0)) { Object.assign(S.settings, clone(v)); codeCache.clear(); saveLocal(); render(); } }
      }
    } catch (e) { console.warn('cloud', e); }
  },
  put(fn) { this.busy = this.busy.then(fn).catch(e => { console.warn(e); return false; }); return this.busy; },
  async saveSchedule(s) {
    if (!this.db || this.canWrite === false) return false;
    return this.put(async () => { try { await this.db.collection('schedules').doc(s.key).set(clone(s)); return true; } catch (e) { if (e && e.code === 'invalid_argument') this.canWrite = false; return false; } });
  },
  async deleteSchedule(key) {
    if (!this.db || this.canWrite === false) return false;
    return this.put(async () => { try { await this.db.collection('schedules').doc(key).delete(); return true; } catch (e) { return false; } });
  },
  saveSettingsSoon() {
    if (!this.db || !this.uid) return;
    clearTimeout(this.t);
    this.t = setTimeout(() => this.put(async () => { const v = clone(S.settings); delete v.glyphs; await this.db.doc(`data/users/${this.uid}/prefs`).set(v); }), 800);
  }
};
function saveSettings() { S.settings.updatedAt = Date.now(); codeCache.clear(); saveLocal(); Cloud.saveSettingsSoon(); }

async function storeSchedule(s) {
  const old = S.schedules[s.key];
  s.updatedAt = Date.now();
  s.prev = old && !old.sample ? { updatedAt: old.updatedAt || 0, title: old.title, people: old.people.map(p => ({ key: p.key, name: p.name, shifts: p.shifts })) } : null;
  for (const p of s.people) { delete p.cells; delete p.nameCell; delete p.unsure; }
  for (const [k, v] of Object.entries(S.local)) if (v.sample) delete S.local[k];
  S.local[s.key] = s; mergeSchedules(); saveLocal();
  const ok = await Cloud.saveSchedule(s);
  return { cloud: ok };
}
async function removeSchedule(key) {
  delete S.local[key]; delete S.cloud[key]; mergeSchedules(); saveLocal();
  await Cloud.deleteSchedule(key);
}

// ───────── 링크로 근무표 보내기 ─────────
// 근무표를 링크(#s=…) 안에 담아 보냄 → 받은 사람은 로그인·설치 없이 바로 봄. 링크의 # 뒤는 서버로 가지 않음.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/;
const canShareLink = () => !IS_ARTIFACT && !IS_NATIVE && /^https?:$/.test(location.protocol) && !LOCAL_HOST.test(location.hostname);
const inKakao = () => /KAKAOTALK/i.test(navigator.userAgent);
function b64urlEncode(bytes) {
  let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(str) {
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4));
  const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out;
}
async function packSchedule(s) {
  const o = { v: 1, title: s.title || '', year: s.year, month: s.month, groups: (s.groups || []).map(g => ({ label: (g && g.label) || '' })),
    people: s.people.map(p => { const q = { name: p.name, group: p.group || 0, shifts: p.shifts }; if (p.stats && p.stats.length) q.stats = p.stats; if (p.notes && Object.keys(p.notes).length) q.notes = p.notes; return q; }) };
  const raw = new TextEncoder().encode(JSON.stringify(o));
  if (window.CompressionStream) {
    try { return 'z' + b64urlEncode(new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())); } catch (e) { }
  }
  return 'j' + b64urlEncode(raw);
}
async function unpackSchedule(packed) {
  const kind = packed[0], bytes = b64urlDecode(packed.slice(1));
  let raw = bytes;
  if (kind === 'z') {
    if (!window.DecompressionStream) throw new Error('old-browser');
    raw = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  } else if (kind !== 'j') throw new Error('bad-link');
  const o = JSON.parse(new TextDecoder().decode(raw));
  // 누구나 링크를 만들 수 있으니 받은 값은 정해진 모양·길이의 글자만 남김
  const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : typeof v === 'number' && isFinite(v) ? String(v).slice(0, n) : '';
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi ? v : null;
  const y = int(o && o.year, 2000, 2100), m = int(o && o.month, 1, 12);
  if (!y || !m || !Array.isArray(o.people) || !o.people.length) throw new Error('bad-link');
  const days = P.daysIn(y, m);
  const dayMap = (src, n) => { const r = {}; if (src && typeof src === 'object') for (const [d, v] of Object.entries(src)) { const di = +d; const t = str(v, n).trim(); if (Number.isInteger(di) && di >= 1 && di <= days && t) r[di] = t; } return r; };
  const people = o.people.slice(0, 300).map(p => {
    const name = str(p && p.name, 40).trim(); if (!name) return null;
    const stats = Array.isArray(p.stats) ? p.stats.slice(0, 20).map(st => { const r = { label: str(st && st.label, 60), value: str(st && st.value, 20) }; for (const f of ['week', 'from', 'to']) { const v = int(st && st[f], 1, 31); if (v) r[f] = v; } return r; }).filter(st => st.label || st.value) : [];
    return { name, key: name.replace(/\s+/g, ''), group: int(p.group, 0, 20) || 0, shifts: dayMap(p.shifts, 12), stats, notes: dayMap(p.notes, 200), info: {} };
  }).filter(Boolean);
  if (!people.length) throw new Error('bad-link');
  const groups = (Array.isArray(o.groups) ? o.groups : []).slice(0, 21).map(g => ({ label: str(g && g.label, 40) }));
  return { title: str(o.title, 120) || `${y}년 ${m}월 근무표`, year: y, month: m, days, key: keyOf(y, m), groups, people, source: 'link', fileName: '' };
}
async function shareURL(s) {
  const stamp = `${s.key}:${s.updatedAt || 0}`;
  if (!S.ui.shareUrl || S.ui.shareUrl.stamp !== stamp) S.ui.shareUrl = { stamp, url: location.origin + location.pathname + '#s=' + await packSchedule(s) };
  return S.ui.shareUrl.url;
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) { }
  try { const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:-100px;opacity:0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch (e) { return false; }
}
async function shareSchedule(s) {
  if (!s) return;
  let url;
  try { url = await shareURL(s); } catch (e) { toast('링크를 만들지 못했어요.'); return; }
  const text = `${s.year}년 ${s.month}월 근무표예요. 링크를 누르고 내 이름을 고르면 내 근무가 보여요.`;
  if (navigator.share) {
    try { await navigator.share({ title: `${s.month}월 근무표`, text, url }); closeSheet(); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  if (await copyText(url)) { closeSheet(); toast('링크를 복사했어요. 단톡방에 붙여 넣으세요.', 4000); return; }
  openSheet(`<h4>이 링크를 복사해 보내세요</h4><p class="note">글자 칸을 길게 눌러 전체 선택 → 복사</p><textarea readonly rows="4" style="width:100%;font:13px/1.4 ui-monospace,monospace;margin-top:8px">${esc(url)}</textarea>`);
}
function shareOfferSheet(s) {
  if (!s || !canShareLink()) return;
  shareURL(s).catch(() => { });
  clearTimeout(toast.t); $('#toast-root').innerHTML = ''; // 저장 알림이 버튼을 가리지 않게 시트 안에서 알림
  openSheet(`<h4>${s.month}월 근무표를 저장했어요</h4>
    <p class="note" style="margin:6px 0 14px">팀원에게도 보낼까요? 링크를 받은 사람은 로그인이나 설치 없이 바로 보고, 자기 이름을 골라 자기 근무를 볼 수 있어요.</p>
    <button class="btn pri wide" data-act="share-link" data-k="${esc(s.key)}">링크 보내기</button>
    <button class="btn wide" style="margin-top:8px" data-act="sheet-x">나중에</button>`);
}
// 받은 링크(#s=…)를 열면 근무표를 이 휴대폰에 저장
async function importFromHash() {
  if (!location.hash.startsWith('#s=')) return false;
  const packed = location.hash.slice(3);
  S.ui.inbound = location.href;
  history.replaceState(null, '', location.pathname + location.search + '#me');
  try {
    const s = await unpackSchedule(packed);
    await storeSchedule(s);
    S.ui.month = s.key;
    const known = S.settings.myName && findPerson(s, S.settings.myName);
    if (!known) S.ui.person = '';
    toast(`${s.year}년 ${s.month}월 근무표를 받았어요.${known ? '' : ' 내 이름을 고르세요.'}`, 4000);
  } catch (e) {
    S.ui.inbound = null;
    toast(e && e.message === 'old-browser' ? '이 브라우저에서는 링크를 열 수 없어요. 휴대폰 업데이트 뒤 다시 열어 주세요.' : '링크를 열지 못했어요. 링크가 잘리지 않았는지 확인해 주세요.', 5000);
  }
  route();
  return true;
}

// ───────── 선택 상태 ─────────
const keys = () => Object.keys(S.schedules).sort();
function curKey() {
  const ks = keys(); if (!ks.length) return '';
  if (S.ui.month && S.schedules[S.ui.month]) return S.ui.month;
  const t = T0(), tk = keyOf(t.y, t.m);
  if (S.schedules[tk]) return tk;
  const after = ks.filter(k => k > tk); return after[0] || ks[ks.length - 1];
}
const cur = () => S.schedules[curKey()] || null;
function findPerson(s, key) {
  if (!s || !key) return null;
  let p = s.people.find(x => x.key === key);
  if (p || !/^(image|ai)$/.test(s.source || '')) return p || null;
  // 이미지에서 읽은 표만: 이름 오인식 대비, 자모 거리 1~2 이내면 같은 사람으로
  let best = null, bd = 99; const jk = IT.jamo(key);
  for (const x of s.people) { const d = IT.editDist(jk, IT.jamo(x.key)); if (d < bd) { bd = d; best = x; } }
  return bd <= Math.min(2, Math.floor(jk.length / 3)) ? best : null;
}
const personKey = () => S.ui.person || S.settings.myName || '';
function changesFor(s, p) {
  if (!s || !p || !s.prev) return {};
  const pp = s.prev.people.find(x => x.key === p.key); if (!pp) return {};
  const ch = {};
  for (let d = 1; d <= s.days; d++) { const a = pp.shifts[d] || '', b = p.shifts[d] || ''; if (a !== b) ch[d] = { from: a, to: b }; }
  return ch;
}
function shiftOn(pKey, y, m, d) {
  const s = S.schedules[keyOf(y, m)]; if (!s) return null;
  const p = findPerson(s, pKey); if (!p) return null;
  return { code: p.shifts[d] || '', s, p };
}

// ───────── 화면 공통 ─────────
const ICON = {
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 6-6 6 6 6"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15.5V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4 14.5v3a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-3"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M12 13.5v4M10 15.5h4"/></svg>'
};
function toast(msg, ms) {
  const r = $('#toast-root'); r.innerHTML = `<div class="toast" role="status">${esc(msg)}</div>`;
  clearTimeout(toast.t); toast.t = setTimeout(() => { r.innerHTML = ''; }, ms || 3200);
}
function openSheet(html) {
  $('#sheet-root').innerHTML = `<div class="sheet-bg" data-act="close-sheet"><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div></div>`;
  const f = $('#sheet-root [autofocus]'); if (f) setTimeout(() => f.focus(), 60);
}
const closeSheet = () => { $('#sheet-root').innerHTML = ''; };
function wdName(y, m, d) { return WDK[P.weekday(y, m, d)]; }
function fmtDay(y, m, d) { return `${m}월 ${d}일 (${wdName(y, m, d)})`; }

function render() {
  const tab = S.ui.tab;
  for (const sec of document.querySelectorAll('[data-view]')) sec.hidden = sec.dataset.view !== tab;
  for (const a of document.querySelectorAll('.tabbar a')) a.classList.toggle('on', a.dataset.tab === tab);
  if (tab === 'me') renderMe(); else if (tab === 'team') renderTeam(); else if (tab === 'upload') renderUpload(); else renderPrefs();
}

// ───────── 내 근무 ─────────
function renderMe() {
  const el = $('#v-me');
  const s = cur();
  if (!s) { el.innerHTML = emptyHTML(); return; }
  const pk = personKey();
  const p = findPerson(s, pk);
  if (!p) { el.innerHTML = pickNameHTML(s); return; }
  const t = T0();
  const tdy = shiftOn(p.key, t.y, t.m, t.d);
  const tCode = tdy ? tdy.code : null;
  const ci = tCode ? codeInfo(tCode) : null;
  const bandStyle = ci ? `--band-bg:${ci.band};--band-bg-d:${ci.bandD}` : '';
  const isMe = S.settings.myName && (S.settings.myName === p.key);
  // 다음 날들
  const nexts = [];
  for (let i = 1; i <= 6; i++) {
    const dt = new Date(t.y, t.m - 1, t.d + i), y = dt.getFullYear(), m = dt.getMonth() + 1, d = dt.getDate();
    const r = shiftOn(p.key, y, m, d); if (!r) continue;
    const lab = i === 1 ? '내일' : i === 2 ? '모레' : `${m}/${d} ${wdName(y, m, d)}`;
    nexts.push(`<span class="nd">${r.code ? badge(r.code, true) : '<span class="bdg s" style="--bl:transparent;--bd:transparent;--tl:inherit;--td:inherit">–</span>'}<b>${esc(lab)}</b></span>`);
  }
  let todayHTML;
  if (tdy) {
    todayHTML = `<div><div class="when">오늘 · ${t.m}월 ${t.d}일 ${wdName(t.y, t.m, t.d)}요일${holiday(t.y, t.m, t.d) ? ' · ' + esc(holiday(t.y, t.m, t.d)) : ''}</div>
      <h1 class="what disp">${tCode ? esc(ci.label) : '근무 없음'}</h1>
      <div class="sub">${tCode && ci.start ? `${esc(ci.start)}–${esc(ci.end)} · ` : ''}${tCode && ci.off ? '쉬는 날이에요' : tCode ? '오늘 근무예요' : '표에 적힌 근무가 없어요'}</div></div>
      ${tCode ? `<div class="big-badge disp" style="${vars(ci)}">${esc(tCode)}</div>` : ''}`;
  } else {
    todayHTML = `<div><div class="when">오늘 · ${t.m}월 ${t.d}일 ${wdName(t.y, t.m, t.d)}요일</div><h1 class="what disp" style="font-size:clamp(30px,8vw,40px)">이달 근무표 없음</h1><div class="sub">${s.month}월 근무표를 보고 있어요</div></div>`;
  }
  const ch = changesFor(s, p);
  const chN = Object.keys(ch).length;
  const seen = (S.settings.seen || {})[s.key] || 0;
  const showBanner = chN && seen < (s.updatedAt || 0);
  el.innerHTML = `
  <div class="band" style="${bandStyle}"><div class="wrap">
    <div class="top">
      <button class="chip-btn" data-act="pick-person" aria-label="사람 바꾸기">${esc(p.name)}${isMe ? '' : ' <span class="muted" style="font-weight:500">님</span>'} ${ICON.down}</button>
      <a class="iconbtn" href="#upload" aria-label="근무표 올리기" title="근무표 올리기">${ICON.up}</a>
    </div>
    <div class="today">${todayHTML}</div>
    ${nexts.length ? `<div class="next" aria-label="다가오는 근무">${nexts.join('')}</div>` : ''}
  </div></div>
  <div class="wrap">
    ${s.sample ? `<p class="note" style="margin:12px 0 0">예시 근무표예요. 내 근무표를 올리면 바뀌어요.</p>` : ''}
    ${showBanner ? `<div class="banner sec" role="status"><div><p><b>근무표가 새로 바뀌었어요</b> · 달라진 날 ${chN}일</p><p class="note">${Object.entries(ch).slice(0, 4).map(([d, c]) => `${s.month}/${d} ${esc(c.from || '없음')}→${esc(c.to || '없음')}`).join(', ')}${chN > 4 ? ' …' : ''}</p></div><button class="btn sm x" data-act="seen" data-k="${esc(s.key)}">확인</button></div>` : ''}
    <section class="sec">${calendarHTML(s, p, ch)}</section>
    ${summaryHTML(s, p)}
    ${installHintHTML()}
  </div>`;
}
function emptyHTML() {
  return `<div class="band"><div class="wrap">
    <div class="top"><span class="disp" style="font-size:18px">근무표</span><span></span></div>
    <div class="pickname"><h2 class="disp">근무표를 올려 주세요</h2><p style="margin:0">엑셀 파일이나 근무표를 캡처한 이미지를 올리면 사람마다 달력으로 보여 드려요.</p></div>
    <div class="row" style="margin-top:18px;flex-wrap:wrap"><a class="btn pri" href="#upload">${ICON.up} 근무표 올리기</a><button class="btn" data-act="sample">예시로 둘러보기</button></div>
  </div></div>
  <div class="wrap">
    <section class="sec how">${[['근무표 올리기', '엑셀 파일이나 표를 캡처한 사진을 골라요.'], ['내 이름 고르기', '표에서 읽은 이름 중 나를 골라요.'], ['내 달력 보기', '오늘·내일 근무와 한 달 달력이 바로 보여요.']].map(([h, t], i) => `<div class="st"><span class="disp n">${i + 1}</span><div><b>${h}</b><p class="note" style="margin:2px 0 0">${t}</p></div></div>`).join('')}</section>
    ${installHintHTML(true)}
  </div>`;
}
function groupedPeople(s) {
  const by = new Map();
  for (const p of s.people) { if (!by.has(p.group)) by.set(p.group, []); by.get(p.group).push(p); }
  return [...by.entries()].map(([g, list]) => ({ label: (s.groups[g] || {}).label || '', list }));
}
function pickNameHTML(s) {
  const groups = groupedPeople(s);
  return `<div class="band"><div class="wrap">
    <div class="top"><span class="disp" style="font-size:18px">${esc(s.title)}</span><a class="iconbtn" href="#upload" aria-label="근무표 올리기">${ICON.up}</a></div>
    <div class="pickname"><h2 class="disp">누구의 근무를 볼까요?</h2><p style="margin:0" class="muted">내 이름을 고르면 다음에도 바로 내 달력이 열려요.</p>
    <div class="namegrid">${groups.map(g => `${groups.length > 1 ? `<span class="gl">${esc(g.label)}</span>` : ''}${g.list.map(p => `<button data-act="set-me" data-k="${esc(p.key)}">${esc(p.name)}</button>`).join('')}`).join('')}</div></div>
  </div></div>
  <div class="wrap"><p class="note sec">${s.year}년 ${s.month}월 · ${s.people.length}명</p></div>`;
}
function calendarHTML(s, p, ch) {
  const t = T0(), ks = keys(), i = ks.indexOf(s.key);
  const weekly = {}; let wkLabel = '';
  for (const st of p.stats || []) if (st.week && st.to) { weekly[st.to] = st.value; if (!wkLabel) wkLabel = st.label.replace(/주계|시간외|근무|시수/g, ' ').replace(/\s+/g, ' ').trim() || '합계'; }
  const hasWk = Object.keys(weekly).length > 0;
  const first = P.weekday(s.year, s.month, 1), lead = (first + 6) % 7;
  let cells = '';
  ['월', '화', '수', '목', '금', '토', '일'].forEach((w, k) => { cells += `<div class="h ${k === 5 ? 'sa' : k === 6 ? 'su' : ''}">${w}</div>`; });
  if (hasWk) cells += `<div class="h" title="주별 합계">${esc(wkLabel.slice(0, 4))}</div>`;
  let col = 0, pendingWk = null;
  const flushWeek = () => { if (hasWk) { cells += `<div class="wk num">${pendingWk != null ? esc(pendingWk) : ''}</div>`; } pendingWk = null; };
  for (let k = 0; k < lead; k++) { cells += '<div class="d empty"></div>'; col++; }
  for (let d = 1; d <= s.days; d++) {
    const code = p.shifts[d] || '';
    const isT = s.year === t.y && s.month === t.m && d === t.d;
    const past = new Date(s.year, s.month - 1, d) < new Date(t.y, t.m - 1, t.d);
    const cls = ['d', dayClass(s.year, s.month, d), isT ? 'today' : '', past ? 'past' : '', ch[d] ? 'chg' : ''].join(' ');
    const hol = holiday(s.year, s.month, d);
    const aria = `${s.month}월 ${d}일 ${wdName(s.year, s.month, d)}요일${hol ? ' ' + hol : ''}, ${code ? codeInfo(code).label : '근무 없음'}${ch[d] ? ', 바뀜' : ''}`;
    cells += `<button class="${cls}" data-act="day" data-d="${d}" aria-label="${esc(aria)}"><span class="n num">${d}</span>${code ? badge(code) : ''}</button>`;
    if (weekly[d] != null) pendingWk = weekly[d];
    col++;
    if (col % 7 === 0) flushWeek();
  }
  if (col % 7) { while (col % 7) { cells += '<div class="d empty"></div>'; col++; } flushWeek(); }
  const used = [...new Set(Object.values(p.shifts))].sort(byRank);
  return `<div class="calhead">
      <button class="iconbtn" data-act="month" data-dir="-1" aria-label="이전 달" ${i <= 0 ? 'disabled style="opacity:.3"' : ''}>${ICON.left}</button>
      <h3 class="disp">${s.year}년 ${s.month}월</h3>
      <button class="iconbtn" data-act="month" data-dir="1" aria-label="다음 달" ${i >= ks.length - 1 ? 'disabled style="opacity:.3"' : ''}>${ICON.right}</button>
    </div>
    <div class="cal" style="${hasWk ? '--wk:34px' : ''}">${cells}</div>
    <div class="legend">${used.map(c => `<span>${badge(c, true)} ${esc(codeInfo(c).label)}</span>`).join('')}${Object.keys(ch).length ? '<span><i class="dot" style="--sw:var(--chg)"></i> 바뀐 날</span>' : ''}</div>`;
}
const countOf = (p, c) => Object.values(p.shifts).filter(v => v === c).length;
function summaryHTML(s, p) {
  const counts = {}; let work = 0, off = 0;
  for (let d = 1; d <= s.days; d++) { const c = p.shifts[d]; if (!c) continue; counts[c] = (counts[c] || 0) + 1; if (codeInfo(c).off) off++; else work++; }
  const rest = s.days - work - off;
  const figs = (p.stats || []).filter(st => !st.week);
  const wk = (p.stats || []).filter(st => st.week);
  const wkSum = wk.reduce((a, st) => a + (parseFloat(st.value) || 0), 0);
  const items = [
    `<div class="fig"><div class="v disp num">${work}<small style="font-size:16px">일</small></div><div class="k">근무</div></div>`,
    `<div class="fig"><div class="v disp num">${off + rest}<small style="font-size:16px">일</small></div><div class="k">쉬는 날${rest ? ` (빈칸 ${rest})` : ''}</div></div>`,
    ...figs.map(st => `<div class="fig"><div class="v disp num">${esc(st.value)}</div><div class="k">${esc(st.label)}</div></div>`)
  ];
  if (wk.length && !figs.length) items.push(`<div class="fig"><div class="v disp num">${Math.round(wkSum * 10) / 10}</div><div class="k">${esc(wk[0].label)} 합</div></div>`);
  return `<section class="sec"><h3>${s.month}월 합계</h3>
    <div class="counts">${Object.entries(counts).sort((a, b) => byRank(a[0], b[0])).map(([c, n]) => `<span class="c">${badge(c, true)}<span>${esc(codeInfo(c).label)}</span><b class="num">${n}</b></span>`).join('')}</div>
    <div class="figs" style="margin-top:12px">${items.join('')}</div>
    <div class="row" style="margin-top:12px;flex-wrap:wrap"><button class="btn sm" data-act="ics">${ICON.cal} 내 캘린더용 파일(.ics)</button></div>
  </section>`;
}
function installHintHTML(force) {
  if (IS_ARTIFACT || IS_NATIVE || isStandalone() || S.settings.installHidden) return '';
  if (inKakao()) return `<div class="card sec"><b>카카오톡 안에서 열려 있어요</b><p class="note" style="margin:4px 0 8px">여기서도 볼 수 있어요. 홈 화면에 앱으로 두려면 ${isIOS() ? 'Safari' : '기본 브라우저'}로 연 뒤 설치하세요.</p><a class="btn sm pri" href="kakaotalk://web/openExternal?url=${encodeURIComponent(S.ui.inbound || location.href.split('#')[0])}">${isIOS() ? 'Safari로 열기' : '브라우저로 열기'}</a></div>`;
  if (!force && !isMobile()) return '';
  return `<div class="card sec row" style="align-items:flex-start"><div style="flex:1"><b>홈 화면에 설치하기</b><p class="note" style="margin:4px 0 0">${isIOS() ? 'Safari 아래 공유 버튼 → ‘홈 화면에 추가’를 누르면 앱처럼 열려요.' : deferredPrompt ? '아래 버튼으로 바로 설치할 수 있어요.' : '브라우저 메뉴(⋮) → ‘앱 설치’ 또는 ‘홈 화면에 추가’.'}</p><div class="row" style="margin-top:8px;flex-wrap:wrap">${deferredPrompt ? '<button class="btn sm pri" data-act="install">앱 설치</button>' : ''}<a class="btn sm" href="install.html">설치 방법 자세히</a></div></div><button class="iconbtn" data-act="hide-install" aria-label="닫기">${ICON.x}</button></div>`;
}

// ───────── 팀 근무 ─────────
function renderTeam() {
  const el = $('#v-team');
  const s = cur();
  const head = `<div class="wrap" style="padding-top:calc(env(safe-area-inset-top,0px) + 16px)"><div class="row sp"><h1 class="disp" style="font-size:32px;margin:0">팀 근무</h1>${s ? monthSelect(s) : ''}</div></div>`;
  if (!s) { el.innerHTML = head + `<div class="wrap"><p class="sec">아직 근무표가 없어요.</p><a class="btn pri" href="#upload">${ICON.up} 근무표 올리기</a></div>`; return; }
  const t = T0();
  let day = S.ui.teamDay;
  if (!day || day > s.days) day = (s.year === t.y && s.month === t.m) ? t.d : 1;
  S.ui.teamDay = day;
  const me = findPerson(s, personKey());
  let strip = '';
  for (let d = 1; d <= s.days; d++) {
    const isT = s.year === t.y && s.month === t.m && d === t.d;
    strip += `<button class="${dayClass(s.year, s.month, d)} ${d === day ? 'on' : ''} ${isT ? 'td' : ''}" data-act="tday" data-d="${d}" aria-pressed="${d === day}" aria-label="${s.month}월 ${d}일"><small>${wdName(s.year, s.month, d)}</small><b class="num">${d}</b></button>`;
  }
  el.innerHTML = head + `<div class="wrap">
    ${s.sample ? '<p class="note">예시 근무표예요.</p>' : ''}
    <div class="days sec" id="daystrip" role="toolbar" aria-label="날짜">${strip}</div>
    <h3 style="margin:10px 0 10px;font-size:20px">${fmtDay(s.year, s.month, day)}${holiday(s.year, s.month, day) ? ` <span style="color:var(--sun);font-size:15px">${esc(holiday(s.year, s.month, day))}</span>` : ''}</h3>
    ${whoHTML(s, day, me)}
    <section class="sec"><h3>전체 근무표 <span class="note">${s.people.length}명</span></h3>${tableHTML(s, me, day)}</section>
    ${canShareLink() ? `<section class="card sec"><b>팀원에게 보내기</b><p class="note" style="margin:4px 0 10px">링크를 받은 사람은 로그인이나 설치 없이 바로 이 근무표를 봐요.</p><button class="btn pri wide" data-act="share-link" data-k="${esc(s.key)}">${s.month}월 근무표 링크 보내기</button></section>` : ''}
    ${s.view ? `<details class="sec"><summary style="min-height:44px;display:flex;align-items:center;font-weight:600">원본 표 보기</summary><div class="scroll" style="margin-top:8px">${rawHTML(s.view, s.viewMerges)}</div></details>` : ''}
    <p class="note sec">${esc(s.title)} · ${s.source === 'image' ? '이미지 인식' : s.source === 'ai' ? 'Claude 인식' : s.source === 'sample' ? '예시' : s.source === 'link' ? '받은 링크' : '엑셀'}${s.fileName ? ' · ' + esc(s.fileName) : ''}${s.updatedAt ? ' · ' + new Date(s.updatedAt).toLocaleDateString('ko-KR') + ' 올림' : ''}</p>
  </div>`;
  const on = $('#daystrip .on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' });
  if (canShareLink()) shareURL(s).catch(() => { }); // 미리 만들어 두면 '보내기'를 누르자마자 공유 창이 열림
}
function monthSelect(s) {
  const ks = keys(); if (ks.length < 2) return `<span class="muted">${s.year}년 ${s.month}월</span>`;
  return `<select id="msel" data-act="msel" aria-label="달 고르기" style="width:auto">${ks.map(k => { const [y, m] = k.split('-'); return `<option value="${k}" ${k === s.key ? 'selected' : ''}>${y}년 ${+m}월</option>`; }).join('')}</select>`;
}
function whoHTML(s, d, me) {
  const by = new Map(); const none = [];
  for (const p of s.people) { const c = p.shifts[d]; if (!c) { none.push(p); continue; } if (!by.has(c)) by.set(c, []); by.get(c).push(p); }
  const order = [...by.keys()].sort(byRank);
  const nameBtns = list => list.map(p => `<button data-act="view-person" data-k="${esc(p.key)}" class="${me && p.key === me.key ? 'me' : ''}">${esc(p.name)}</button>`).join('');
  return `<div class="who">${order.map(c => `<div class="grp">${badge(c)}<div class="nm"><span class="lab">${esc(codeInfo(c).label)} · ${by.get(c).length}명</span>${nameBtns(by.get(c))}</div></div>`).join('')}
    ${none.length ? `<div class="grp"><span class="bdg" style="--bl:var(--line);--bd:var(--line);--tl:var(--mute);--td:var(--mute)">–</span><div class="nm"><span class="lab">근무 없음 · ${none.length}명</span>${nameBtns(none)}</div></div>` : ''}</div>`;
}
function tableHTML(s, me, day) {
  let h = '<thead><tr><th class="nm">이름</th>';
  for (let d = 1; d <= s.days; d++) h += `<th class="${dayClass(s.year, s.month, d)}"><div class="num">${d}</div><div style="font-weight:500">${wdName(s.year, s.month, d)}</div></th>`;
  h += '</tr></thead><tbody>';
  const groups = groupedPeople(s);
  for (const g of groups) {
    if (groups.length > 1) h += `<tr class="gsep"><th colspan="${s.days + 1}">${esc(g.label)}</th></tr>`;
    for (const p of g.list) {
      h += `<tr class="${me && p.key === me.key ? 'me' : ''}"><th class="nm"><button data-act="view-person" data-k="${esc(p.key)}" style="border:0;background:none;padding:0;min-height:36px;font-weight:inherit">${esc(p.name)}</button></th>`;
      for (let d = 1; d <= s.days; d++) h += `<td class="${d === day ? 'tday' : ''}">${badge(p.shifts[d] || '', true)}</td>`;
      h += '</tr>';
    }
  }
  return `<div class="scroll"><table class="grid">${h}</tbody></table></div>`;
}
function rawHTML(view, merges) {
  // 병합 칸은 colspan/rowspan 으로 원래 모양대로
  const top = new Map(), hide = new Set();
  for (const [r0, c0, r1, c1] of merges || []) {
    top.set(r0 + ',' + c0, [r1 - r0 + 1, c1 - c0 + 1]);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (r !== r0 || c !== c0) hide.add(r + ',' + c);
  }
  return `<table class="raw"><tbody>${view.map((row, r) => `<tr>${row.map((v, c) => {
    const k = r + ',' + c; if (hide.has(k)) return '';
    const sp = top.get(k);
    return `<td${sp ? ` rowspan="${sp[0]}" colspan="${sp[1]}"` : ''}${sp && sp[1] > 6 ? ' style="text-align:left;font-weight:600"' : ''}>${esc(v)}</td>`;
  }).join('')}</tr>`).join('')}</tbody></table>`;
}

// ───────── 올리기 ─────────
function renderUpload() {
  const el = $('#v-upload');
  const head = `<div class="wrap" style="padding-top:calc(env(safe-area-inset-top,0px) + 16px)"><h1 class="disp" style="font-size:32px;margin:0 0 4px">근무표 올리기</h1></div>`;
  if (S.ui.review) { el.innerHTML = head + reviewHTML(); return; }
  if (S.ui.busy) {
    const b = S.ui.busy;
    el.innerHTML = head + `<div class="wrap"><div class="card sec stack" aria-live="polite">
      <b>${esc(b.label)}</b>
      <div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round((b.p || 0) * 100)}"><i style="width:${Math.round((b.p || 0) * 100)}%"></i></div>
      <p class="note" id="busy-detail">${esc(b.detail || '')}</p>
      ${b.cancel ? '<button class="btn" data-act="cancel-busy">그만하기</button>' : ''}
    </div></div>`;
    return;
  }
  const imgNote = IS_ARTIFACT
    ? '캡처 이미지는 이 휴대폰 안에서 글자를 인식해요(처음 한 번 인식 도구 약 9MB를 받아요).' + (S.ui.aiReady === false ? '' : ' 표를 못 읽으면 Claude가 대신 읽어요.')
    : IS_NATIVE ? '캡처 이미지는 이 휴대폰 안에서 바로 글자를 인식해요(인터넷 필요 없음).'
    : FILE_MODE ? '지금은 PC에서 index.html을 바로 열었어요. 이미지 인식은 인터넷으로 도구를 받아 와서 해요(엑셀은 그냥 돼요). 휴대폰 설치는 웹에 올린 주소로 하세요.'
    : '캡처 이미지는 이 기기 안에서 글자를 인식해요. 처음 한 번 인식 도구(약 9MB)를 내려받아요.';
  el.innerHTML = head + `<div class="wrap">
    <div class="drop sec" id="drop">
      <svg class="ill" viewBox="0 0 120 84" aria-hidden="true"><rect x="8" y="10" width="104" height="66" rx="10" fill="var(--card)" stroke="var(--line)" stroke-width="2"/>${[0, 1, 2, 3, 4, 5].map(c => [0, 1, 2].map(r => `<rect x="${18 + c * 15}" y="${24 + r * 15}" width="11" height="11" rx="3" fill="${['#2E9E5B', '#E0506E', '#D9A400', '#3B7DD8', '#2E9E5B', '#E0506E'][(c + r * 2) % 6]}" opacity="${(c + r) % 3 ? .9 : .45}"/>`).join('')).join('')}<rect x="8" y="10" width="104" height="10" rx="5" fill="var(--ink)" opacity=".85"/></svg>
      <h2 class="disp">파일을 고르세요</h2>
      <p style="margin:0 0 14px" class="muted">엑셀(xlsx·xls·csv) 또는 근무표를 캡처한 이미지(png·jpg)</p>
      <button class="btn pri" data-act="choose">${ICON.up} 파일 선택</button>
    </div>
    <div class="sec stack note">
      <p style="margin:0">• 날짜(1, 2, 3 …)가 한 줄로 적히고 왼쪽에 이름이 있는 표면 자동으로 읽어요. 표가 여러 개여도 돼요.</p>
      <p style="margin:0">• ${esc(imgNote)}</p>
      <p style="margin:0">• 같은 달을 다시 올리면 새 내용으로 바뀌고, 달라진 날을 달력에 표시해 드려요.</p>
    </div>
  </div>`;
}
function reviewHTML() {
  const R = S.ui.review, s = R.list[R.idx];
  const existing = S.schedules[s.key];
  let diffN = 0;
  if (existing && !existing.sample) for (const p of s.people) { const o = existing.people.find(x => x.key === p.key); for (let d = 1; d <= s.days; d++) if ((o ? o.shifts[d] || '' : '') !== (p.shifts[d] || '')) diffN++; }
  const codes = {};
  for (const p of s.people) for (let d = 1; d <= s.days; d++) { const c = p.shifts[d]; if (c) codes[c] = (codes[c] || 0) + 1; }
  const t = T0();
  const ys = [t.y - 1, t.y, t.y + 1]; if (!ys.includes(s.year)) ys.push(s.year);
  let tbl = '<thead><tr><th class="nm">이름</th>';
  for (let d = 1; d <= s.days; d++) tbl += `<th class="${dayClass(s.year, s.month, d)}"><div class="num">${d}</div><div style="font-weight:500">${wdName(s.year, s.month, d)}</div></th>`;
  tbl += '</tr></thead><tbody>';
  s.people.forEach((p, pi) => {
    tbl += `<tr><th class="nm"><button data-act="edit-name" data-i="${pi}" style="border:0;background:none;padding:0 2px;min-height:36px;font-weight:700;text-decoration:underline dotted">${esc(p.name)}</button></th>`;
    for (let d = 1; d <= s.days; d++) tbl += `<td class="${p.unsure && p.unsure[d] ? 'chk' : ''}"><button data-act="edit-cell" data-i="${pi}" data-d="${d}" aria-label="${esc(p.name)} ${d}일${p.unsure && p.unsure[d] ? ' 확인 필요' : ''}">${p.shifts[d] ? badge(p.shifts[d], true) : '<span class="muted">·</span>'}</button></td>`;
    tbl += '</tr>';
  });
  tbl += '</tbody>';
  return `<div class="wrap">
    ${R.list.length > 1 ? `<div class="tabs2 sec">${R.list.map((x, i) => `<button data-act="rv-tab" data-i="${i}" class="${i === R.idx ? 'on' : ''}">${x.year}년 ${x.month}월${x.sheetName ? ' · ' + esc(x.sheetName) : ''}</button>`).join('')}</div>` : ''}
    <div class="card sec stack">
      <div class="row sp"><b style="font-size:18px">확인 후 저장</b><span class="note">${R.sourceLabel}</span></div>
      <p style="margin:0">${esc(s.title)}</p>
      <div class="row" style="gap:8px">
        <select id="rv-y" data-act="rv-ym" aria-label="연도" style="flex:1">${ys.sort().map(y => `<option ${y === s.year ? 'selected' : ''} value="${y}">${y}년</option>`).join('')}</select>
        <select id="rv-m" data-act="rv-ym" aria-label="월" style="flex:1">${Array.from({ length: 12 }, (_, i) => `<option ${i + 1 === s.month ? 'selected' : ''} value="${i + 1}">${i + 1}월</option>`).join('')}</select>
      </div>
      <p class="note" style="margin:0">${s.people.length}명 · 근무 코드 ${Object.keys(codes).length}종${s.ymSource ? ` · 연·월은 ${esc(s.ymSource)}에서 찾음` : ''}</p>
      ${(R.warnings || []).map(w => `<div class="warn">${esc(w)}</div>`).join('')}
      ${existing && !existing.sample ? `<div class="warn">${s.year}년 ${s.month}월 근무표가 이미 있어요. 저장하면 새 내용으로 바뀌고 달라진 칸 ${diffN}개를 달력에 표시해요.</div>` : ''}
    </div>
    <section class="sec"><h3>근무 코드 확인 <span class="note">잘못 읽었으면 고치세요</span></h3>
      <div class="codes">${Object.entries(codes).sort((a, b) => b[1] - a[1]).map(([c, n]) => `<div class="cr">${R.codeImgs && R.codeImgs[c] ? `<img src="${R.codeImgs[c]}" alt="원본 글자">` : `<span class="ph">${badge(c)}</span>`}<input type="text" value="${esc(c)}" data-act="rename-code" data-code="${esc(c)}" aria-label="${esc(c)} 고치기"><span class="num muted">${n}칸</span></div>`).join('')}</div>
    </section>
    <section class="sec"><h3>사람별 근무 <span class="note">칸을 눌러 고치기</span></h3><div class="scroll"><table class="grid">${tbl}</table></div></section>
    <div class="actionbar"><button class="btn" data-act="rv-cancel">취소</button><button class="btn pri" data-act="rv-save">${R.list.length > 1 ? `${R.list.length}개 모두 저장` : '저장하고 보기'}</button></div>
  </div>`;
}

async function handleFile(file) {
  if (!file) return;
  S.ui.review = null; S.ui.tab = 'upload';
  if (location.hash !== '#upload') history.replaceState(null, '', '#upload');
  const name = file.name || '';
  const ext = (name.split('.').pop() || '').toLowerCase();
  const isImg = /^image\//.test(file.type) || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'heic', 'heif'].includes(ext);
  try {
    let res;
    if (isImg) res = await readImage(file);
    else if (ext === 'csv' || file.type === 'text/csv') res = await readCSV(file);
    else res = await readExcel(file);
    S.ui.busy = null;
    if (!res || !res.schedules.length) { render(); toast((res && res.warnings[0]) || '근무표를 읽지 못했어요. 날짜와 이름이 있는 표인지 확인해 주세요.', 6000); return; }
    S.ui.review = Object.assign({ idx: 0 }, res, { list: res.schedules });
    render(); window.scrollTo(0, 0);
  } catch (e) {
    console.error(e);
    S.ui.busy = null; render();
    if (e && e.code === 'cancelled') return;
    toast(e && e.message ? e.message : '파일을 읽지 못했어요.', 6000);
  }
}
function setBusy(label, p, detail, cancel) {
  S.ui.busy = { label, p, detail, cancel };
  if (S.ui.tab === 'upload' && $('#v-upload .prog')) {
    $('#v-upload .prog i').style.width = Math.round((p || 0) * 100) + '%';
    $('#v-upload .card b').textContent = label;
    const dd = $('#busy-detail'); if (dd) dd.textContent = detail || '';
  } else render();
}
let xlsxP = null;
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); });
}
const XLSX_CDN = ['https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'];
function loadXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (xlsxP) return xlsxP;
  // 설치용: 함께 든 파일(오프라인) → 인터넷. 아티팩트: 같은 판을 CDN에서
  const srcs = IS_ARTIFACT ? XLSX_CDN : ['vendor/xlsx.full.min.js', XLSX_CDN[1]];
  xlsxP = srcs.reduce((pr, src) => pr.catch(() => loadScript(src)), Promise.reject())
    .then(() => { if (!window.XLSX) throw new Error('no XLSX'); return window.XLSX; })
    .catch(() => { xlsxP = null; throw new Error('엑셀 읽기 도구를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'); });
  return xlsxP;
}
function sheetsToSchedules(X, wb, fileName) {
  const out = [], warnings = [];
  for (const sn of wb.SheetNames) {
    const ws = wb.Sheets[sn]; if (!ws || !ws['!ref']) continue;
    const rng = X.utils.decode_range(ws['!ref']);
    const rows = X.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '', blankrows: true });
    const merges = (ws['!merges'] || []).map(m => ({ s: { r: m.s.r - rng.s.r, c: m.s.c - rng.s.c }, e: { r: m.e.r - rng.s.r, c: m.e.c - rng.s.c } }));
    const r = P.parseGrid(rows, merges, { fileName, sheetName: wb.SheetNames.length > 1 ? sn : '', source: 'excel' });
    if (r.ok) { out.push(...r.schedules); warnings.push(...r.warnings.map(w => (wb.SheetNames.length > 1 ? `[${sn}] ` : '') + w)); }
    else if (wb.SheetNames.length === 1) warnings.push(...r.warnings);
  }
  // 같은 달이 여러 시트에 있으면 마지막 것만
  const byKey = {}; for (const s of out) byKey[s.key] = s;
  return { schedules: Object.values(byKey), warnings, sourceLabel: '엑셀' };
}
async function readExcel(file) {
  setBusy('엑셀을 읽는 중', 0.2, file.name);
  const X = await loadXLSX();
  setBusy('표를 분석하는 중', 0.6, file.name);
  const wb = X.read(await file.arrayBuffer(), { type: 'array' });
  return sheetsToSchedules(X, wb, file.name);
}
async function readCSV(file) {
  setBusy('CSV를 읽는 중', 0.3, file.name);
  const X = await loadXLSX();
  const buf = await file.arrayBuffer();
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { text = new TextDecoder('euc-kr').decode(buf); }
  const wb = X.read(text.replace(/^﻿/, ''), { type: 'string', raw: true });
  return sheetsToSchedules(X, wb, file.name);
}

// 이미지 → 캔버스 픽셀
async function imageData(file, maxDim) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('이미지를 열 수 없어요.')); i.src = url; });
    let w = img.naturalWidth, h = img.naturalHeight; const k = Math.min(1, (maxDim || 3200) / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
    return { canvas: cv, data: ctx.getImageData(0, 0, w, h) };
  } finally { URL.revokeObjectURL(url); }
}
async function readImage(file) {
  if (!IS_ARTIFACT) return readImageOCR(file);
  // 이 기기에서 먼저 인식(이미지가 밖으로 나가지 않음) → 표를 못 읽으면 Claude에게
  let res = null, err = null;
  try { res = await readImageOCR(file); } catch (e) { if (e && e.code === 'cancelled') throw e; err = e; }
  if (res && res.schedules.length) return res;
  if (S.ui.aiReady === false) { if (err) throw err; return res; }
  console.warn('기기 인식으로 표를 못 읽어 Claude에게 넘김:', err && err.message);
  try { return await readImageAI(file); }
  catch (e2) {
    if (e2 && e2.fallback) { if (err) throw err; return res; } // Claude를 못 쓰는 화면이면 기기 인식 결과(또는 오류) 그대로
    throw e2;
  }
}
const aiUnavailable = msg => Object.assign(new Error(msg), { fallback: true });
let ocrP = null;
const FILE_MODE = location.protocol === 'file:';
const TESS_CDN = 'https://cdn.jsdelivr.net/npm/';
// 함께 든 인식 도구(같은 주소에서) → 안 되면 같은 판을 CDN에서. PC에서 index.html을 바로 연(file://) 경우는 CDN만 가능
async function makeOCRWorkers(local, onStatus) {
  const logger = m => { if (m && /loading|initializ/.test(m.status || '') && onStatus) onStatus(m); };
  const cdn = window.__TESS_CDN || TESS_CDN;
  const opt = lang => local
    ? { workerPath: new URL(IS_ARTIFACT ? 'vendor/tesseract/worker-artifact.js' : 'vendor/tesseract/worker.min.js', location.href).href, corePath: new URL('vendor/tesseract/', location.href).href, langPath: new URL('vendor/tesseract/lang', location.href).href, gzip: true, workerBlobURL: false, logger }
    : { workerPath: cdn + 'tesseract.js@v5.1.1/dist/worker.min.js', corePath: cdn + 'tesseract.js-core@v5.1.1', langPath: cdn + '@tesseract.js-data/' + lang + '/4.0.0_best_int', gzip: true, workerBlobURL: true, cacheMethod: FILE_MODE ? 'none' : 'write', logger };
  const made = [];
  try {
    for (const lang of ['kor', 'eng']) made.push(await window.Tesseract.createWorker(lang, 1, opt(lang)));
    return { kor: made[0], eng: made[1], psm: {}, wl: {} };
  } catch (e) {
    for (const w of made) { try { await w.terminate(); } catch (x) { } }
    throw e;
  }
}
function loadOCR() {
  if (ocrP) return ocrP;
  const status = m => { if (S.ui.busy) setBusy('글자 인식 도구 준비 중', 0.05 + (m.progress || 0) * 0.2, m.status === 'loading language traineddata' ? '한글·영문 글자 모양 내려받는 중' : '처음 한 번만 걸려요'); };
  ocrP = (async () => {
    const cdnMain = TESS_CDN + 'tesseract.js@5.1.1/dist/tesseract.min.js';
    if (!window.Tesseract) await loadScript('vendor/tesseract/tesseract.min.js').catch(() => loadScript(cdnMain));
    if (!FILE_MODE) {
      try {
        return await Promise.race([makeOCRWorkers(true, status), new Promise((_, rej) => setTimeout(() => rej(new Error('bundled OCR timeout')), 30000))]);
      } catch (e) { if (IS_ARTIFACT) throw e; console.warn('bundled OCR failed, using CDN', e); } // 아티팩트는 CDN에서 언어 데이터를 받을 수 없음
    }
    return await makeOCRWorkers(false, status);
  })().catch(e => {
    console.warn(e); ocrP = null;
    throw new Error(FILE_MODE
      ? 'PC에서 index.html을 바로 연 상태에서는 인터넷으로 인식 도구를 받아야 해요. 인터넷 연결을 확인하거나, 웹에 올린 주소로 열거나, 엑셀 파일을 올려 주세요.'
      : '글자 인식 도구를 불러오지 못했어요. 인터넷 연결을 확인하거나 엑셀 파일을 올려 주세요.');
  });
  return ocrP;
}
async function readImageOCR(file) {
  setBusy('이미지를 여는 중', 0.02, file.name);
  const { canvas, data } = await imageData(file, 3200);
  setBusy('글자 인식 도구 준비 중', 0.06, '처음 한 번만 걸려요');
  const o = await loadOCR();
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  const ocr = async (lang, im, psm, white) => {
    const w = o[lang];
    if (o.psm[lang] !== psm) { await w.setParameters({ tessedit_pageseg_mode: String(psm) }); o.psm[lang] = psm; }
    if ((o.wl[lang] || '') !== (white || '')) { await w.setParameters({ tessedit_char_whitelist: white || '' }); o.wl[lang] = white || ''; }
    cv.width = im.width; cv.height = im.height; ctx.putImageData(new ImageData(im.data, im.width, im.height), 0, 0);
    const r = await w.recognize(cv);
    return { text: r.data.text, conf: r.data.confidence };
  };
  setBusy('표 칸을 찾는 중', 0.28, '');
  await sleep(30);
  let res;
  try {
    res = await IT.imageToGrid({ width: data.width, height: data.height, data: data.data }, ocr, {
      memory: S.settings.glyphs || [],
      onProgress: f => setBusy('글자를 읽는 중', 0.3 + f * 0.65, `${Math.round(f * 100)}%`)
    });
  } catch (e) {
    if (e && e.code === 'no_table') throw new Error('표의 선을 찾지 못했어요. 표만 보이게 캡처한 이미지나 엑셀 파일을 올려 주세요.');
    throw e;
  }
  const r = P.parseGrid(res.grid, res.merges, { fileName: file.name, source: 'image', keepCells: true });
  if (!r.ok) return { schedules: [], warnings: r.warnings };
  // 코드별 원본 글자 이미지
  const s = r.schedules[0], codeImgs = {};
  const sc = res.scale || 1;
  const crop = g => { const pd = 4, c2 = document.createElement('canvas'); const w = (g.w + pd * 2) / sc, h = (g.h + pd * 2) / sc, k = Math.min(3, 72 / h); c2.width = Math.round(w * k); c2.height = Math.round(h * k); const x2 = c2.getContext('2d'); x2.imageSmoothingQuality = 'high'; x2.drawImage(canvas, (g.ox - pd) / sc, (g.oy - pd) / sc, w, h, 0, 0, c2.width, c2.height); return c2.toDataURL('image/png'); };
  for (const p of s.people) for (const [d, rc] of Object.entries(p.cells || {})) {
    const c = p.shifts[d]; if (!c || codeImgs[c]) continue;
    const gi = res.cellGroup[rc[0]] && res.cellGroup[rc[0]][rc[1]];
    if (gi >= 0) codeImgs[c] = crop(res.groups[gi].rep);
  }
  let nUnsure = 0;
  for (const p of s.people) { p.unsure = {}; for (const [d, rc] of Object.entries(p.cells || {})) if (res.unsure[rc[0]] && res.unsure[rc[0]][rc[1]]) { p.unsure[d] = 1; nUnsure++; } }
  const warnings = r.warnings.slice();
  if (res.srcTextH && res.srcTextH < 12) warnings.push('이미지가 작거나 많이 압축돼 몇 칸을 잘못 읽었을 수 있어요. 원본 크기 이미지(카톡은 ‘원본’으로 보내기)나 엑셀이 더 정확해요.');
  if (nUnsure) warnings.push(`흐릿하게 읽은 칸 ${nUnsure}개를 주황 점선으로 표시했어요. 원본과 한 번 비교해 주세요.`);
  const remembered = res.groups.filter(g => g.remembered).length;
  if (remembered) warnings.push(`이전에 확인한 글자 모양 ${remembered}개를 그대로 적용했어요.`);
  return { schedules: [s], warnings, codeImgs, sourceLabel: '이미지 인식', ocr: { groups: res.groups, cellGroup: res.cellGroup } };
}
const AI_PROMPT = `이 이미지는 한국 직장의 월간 근무표(근무조 현황표)입니다. 표를 아주 정확히 읽어 JSON 하나만 출력하세요.
형식: {"title": 표 제목, "year": 연도 숫자, "month": 월 숫자, "groups": [{"people": [{"name": 이름, "shifts": {"날짜": "근무코드"}, "stats": [{"label": 머리글, "value": 값, "week": 주차(주별 합계 열일 때만 1부터)}]}]}]}
규칙:
- 날짜 머리행(1, 2, 3 … 31)의 숫자 열과 세로로 정확히 맞춰 읽으세요. 한 칸씩 밀려 읽지 않도록 주의.
- shifts에는 그 날짜 칸에 적힌 글자를 그대로(예: 주, 야, 휴, F, 주2, 야2, A조, B조). 빈 칸이나 "-"는 넣지 마세요.
- 날짜가 아닌 열(주계, 연장, 시간외, 합계, 시수 등)의 값은 stats에. 주마다 반복되는 합계 열은 week에 1,2,3… 주차를 적으세요.
- 표가 위아래로 여러 개면 groups에 위에서부터 순서대로.
- 셀 색은 무시하고 글자만 읽으세요. 연·월은 제목에서, 없으면 요일 배치로 정하세요.
예: {"title":"2026년 12월 근무표","year":2026,"month":12,"groups":[{"people":[{"name":"홍길동","shifts":{"1":"주","2":"야","4":"휴"},"stats":[{"label":"주계 연장","value":"8","week":1},{"label":"시간외 연장","value":"34"}]}]}]}`;
let aiCtl = null;
async function readImageAI(file) {
  const sample = await window.claude.use('sample');
  if (!sample) throw aiUnavailable('이 화면에서는 Claude 이미지 인식을 쓸 수 없어요.');
  let blob = file;
  const lim = await sample.limits().catch(() => null);
  if (!lim || !lim.images) throw aiUnavailable('이 화면에서는 이미지를 보낼 수 없어요.');
  if (file.size > (lim.images.maxInputBytes || 5e6) || !lim.images.mediaTypes.includes(file.type)) {
    const { canvas } = await imageData(file, 2400);
    blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  }
  aiCtl = new AbortController();
  const t0 = Date.now();
  setBusy('Claude가 표를 읽는 중', 0.1, '처음이면 허용 창이 떠요', true);
  const tick = setInterval(() => { if (S.ui.busy && !S.ui.busy.streamed) setBusy('Claude가 표를 읽는 중', Math.min(0.5, 0.1 + (Date.now() - t0) / 120000), `${Math.round((Date.now() - t0) / 1000)}초 지남 · 표가 크면 1분쯤 걸려요`, true); }, 1000);
  try {
    const js = await sample.json(AI_PROMPT, {
      images: [blob], modelTier: 'complex', signal: aiCtl.signal,
      onText: ({ text }) => { const n = (text.match(/"name"/g) || []).length; S.ui.busy.streamed = true; setBusy('Claude가 표를 읽는 중', Math.min(0.95, 0.5 + n * 0.04), `${n}명 읽음`, true); }
    });
    const r = P.fromAI(js || {}, { fileName: file.name });
    return { schedules: r.schedules, warnings: r.warnings.concat(r.ok ? ['Claude가 읽은 결과예요. 칸이 밀리지 않았는지 한 번 확인해 주세요.'] : []), sourceLabel: 'Claude 인식' };
  } catch (e) {
    if (e && e.code === 'cancelled') throw e;
    if (e && (e.code === 'not_granted' || e.code === 'rate_limited')) throw aiUnavailable(e.code);
    const map = { not_granted: 'Claude 사용을 허용하지 않아 이미지를 읽지 못했어요. 엑셀 파일을 올려 주세요.', rate_limited: '잠시 뒤에 다시 해 주세요(사용량 제한).', invalid_json: '결과를 정리하지 못했어요. 다시 해 보거나 엑셀 파일을 올려 주세요.', image_rejected: '이 이미지는 보낼 수 없어요. 다른 형식(png·jpg)으로 올려 주세요.' };
    throw new Error(map[e && e.code] || '이미지를 읽지 못했어요. 다시 해 보거나 엑셀 파일을 올려 주세요.');
  } finally { clearInterval(tick); aiCtl = null; }
}

// 검토 화면 편집
function renameCode(from, to) {
  const R = S.ui.review, s = R.list[R.idx];
  to = P.normCode(to);
  if (from === to) return;
  for (const p of s.people) for (const d of Object.keys(p.shifts)) if (p.shifts[d] === from) { if (to) p.shifts[d] = to; else delete p.shifts[d]; }
  if (R.codeImgs && R.codeImgs[from]) { if (to && !R.codeImgs[to]) R.codeImgs[to] = R.codeImgs[from]; delete R.codeImgs[from]; }
  render();
}
function editCellSheet(pi, d) {
  const R = S.ui.review, s = R.list[R.idx], p = s.people[pi];
  const curC = p.shifts[d] || '';
  const codes = [...new Set(s.people.flatMap(x => Object.values(x.shifts)))].sort();
  openSheet(`<h4>${esc(p.name)} · ${fmtDay(s.year, s.month, d)}</h4>
    <div class="opts">${codes.map(c => `<button data-act="cell-set" data-i="${pi}" data-d="${d}" data-v="${esc(c)}" class="${c === curC ? 'on' : ''}">${badge(c, true)} ${esc(codeInfo(c).label)}</button>`).join('')}<button data-act="cell-set" data-i="${pi}" data-d="${d}" data-v="">비우기</button></div>
    <div class="row sec"><input type="text" id="cell-custom" placeholder="직접 입력 (예: 연차)" value="" aria-label="직접 입력"><button class="btn" data-act="cell-custom" data-i="${pi}" data-d="${d}">적용</button></div>`);
}
function editNameSheet(pi) {
  const R = S.ui.review, s = R.list[R.idx], p = s.people[pi];
  openSheet(`<h4>이름 고치기</h4><input type="text" id="name-in" value="${esc(p.name)}" aria-label="이름" autofocus>
    <div class="row sec"><button class="btn danger" data-act="name-del" data-i="${pi}">이 줄 빼기</button><span style="flex:1"></span><button class="btn pri" data-act="name-ok" data-i="${pi}">확인</button></div>`);
}
async function saveReview() {
  const R = S.ui.review;
  let cloudOk = true;
  for (const s of R.list) {
    s.days = P.daysIn(s.year, s.month); s.key = keyOf(s.year, s.month);
    for (const p of s.people) { p.key = p.name.replace(/\s+/g, ''); for (const d of Object.keys(p.shifts)) if (+d > s.days) delete p.shifts[d]; }
    if (R.ocr) rememberGlyphs(R, s);
    const r = await storeSchedule(s);
    if (!r.cloud && IS_ARTIFACT && Cloud.db) cloudOk = false;
  }
  const last = R.list[R.list.length - 1];
  S.ui.review = null; S.ui.month = last.key;
  if (!S.settings.myName || !findPerson(last, S.settings.myName)) S.ui.person = '';
  saveSettings();
  S.ui.offerShare = canShareLink() ? last.key : null;
  if (location.hash === '#me') route(); else location.hash = '#me';
  toast(`${last.year}년 ${last.month}월 근무표를 저장했어요${IS_ARTIFACT && Cloud.db && !cloudOk ? ' (이 기기에만)' : ''}.`);
}
function rememberGlyphs(R, s) {
  // 사람이 확인한 결과를 글자 모양과 함께 기억 → 다음 달 같은 모양은 바로 적용
  const votes = new Map();
  const add = (gi, text) => { if (gi < 0 || !text) return; const m = votes.get(gi) || {}; m[text] = (m[text] || 0) + 1; votes.set(gi, m); };
  for (const p of s.people) {
    if (p.nameCell) add(R.ocr.cellGroup[p.nameCell[0]][p.nameCell[1]], p.name);
    for (const [d, rc] of Object.entries(p.cells || {})) add(R.ocr.cellGroup[rc[0]][rc[1]], p.shifts[d] || '');
  }
  const mem = (S.settings.glyphs || []).slice();
  for (const [gi, m] of votes) {
    const text = Object.entries(m).sort((a, b) => b[1] - a[1])[0][0];
    const g = R.ocr.groups[gi].rep;
    const entry = { w: g.w, h: g.h, bg: g.bg, bits: IT.bitsToB64(g.bits), text };
    const i = mem.findIndex(x => x.w === entry.w && x.h === entry.h && x.bits === entry.bits);
    if (i >= 0) mem.splice(i, 1);
    mem.push(entry);
  }
  S.settings.glyphs = mem.slice(-160);
}

// ───────── 설정 ─────────
function renderPrefs() {
  const el = $('#v-prefs');
  const s = cur();
  const allCodes = [...new Set(Object.values(S.schedules).flatMap(x => x.people.flatMap(p => Object.values(p.shifts))))].sort(byRank);
  const names = [...new Map(Object.values(S.schedules).flatMap(x => x.people.map(p => [p.key, p.name]))).entries()];
  const ks = keys();
  el.innerHTML = `<div class="wrap" style="padding-top:calc(env(safe-area-inset-top,0px) + 16px)">
    <h1 class="disp" style="font-size:32px;margin:0">설정</h1>
    <section class="sec"><h3>내 이름</h3>
      <select id="me-sel" data-act="me-sel" aria-label="내 이름">${['<option value="">선택 안 함</option>', ...names.map(([k, n]) => `<option value="${esc(k)}" ${k === S.settings.myName ? 'selected' : ''}>${esc(n)}</option>`)].join('')}</select>
      <p class="note">앱을 열면 이 사람의 달력이 먼저 보여요.</p></section>
    <section class="sec"><h3>근무 코드 <span class="note">이름·색·휴무 여부</span></h3>
      ${allCodes.length ? `<div class="lg">${allCodes.map(c => { const ci = codeInfo(c); return `<details class="it" ${S.ui.openCode === c ? 'open' : ''} data-code="${esc(c)}"><summary>${badge(c)}<b>${esc(ci.label)}</b><span class="note">${ci.off ? '쉬는 날' : '근무'}${ci.start ? ` · ${esc(ci.start)}–${esc(ci.end)}` : ''}</span><i class="dot" style="--sw:${ci.color};margin-left:auto"></i></summary>
        <div class="body"><input type="text" value="${esc(ci.label)}" data-act="code-label" data-code="${esc(c)}" aria-label="${esc(c)} 이름" style="grid-column:1/-1">
        <div class="sw">${SWATCH.map(sw => `<button style="--sw:${sw}" class="${sw.toLowerCase() === ci.color.toLowerCase() ? 'on' : ''}" data-act="code-color" data-code="${esc(c)}" data-v="${sw}" aria-label="색 ${sw}"></button>`).join('')}</div>
        <label class="tog"><input type="checkbox" data-act="code-off" data-code="${esc(c)}" ${ci.off ? 'checked' : ''}> 쉬는 날로 셈</label>
        <div class="row" style="grid-column:1/-1;gap:8px"><span class="note" style="flex:none">캘린더 시간</span><input type="time" value="${esc(ci.start)}" data-act="code-time" data-k="start" data-code="${esc(c)}" aria-label="시작"><span>–</span><input type="time" value="${esc(ci.end)}" data-act="code-time" data-k="end" data-code="${esc(c)}" aria-label="끝"></div></div></details>`; }).join('')}</div>` : '<p class="note">근무표를 올리면 코드가 여기 나타나요.</p>'}
    </section>
    <section class="sec"><h3>저장된 근무표</h3>
      ${ks.length ? `<div class="card mlist">${ks.map(k => { const x = S.schedules[k]; return `<div class="mi"><div style="flex:1"><b>${x.year}년 ${x.month}월</b>${x.sample ? ' <span class="note">예시</span>' : ''}<div class="note">${esc(x.title)} · ${x.people.length}명</div></div><button class="btn sm danger" data-act="del-month" data-k="${esc(k)}">지우기</button></div>`; }).join('')}</div>` : '<p class="note">아직 없어요.</p>'}
      <p class="note">${IS_ARTIFACT && Cloud.db ? '근무표는 이 페이지의 저장소에 보관돼요. 페이지를 공유하면 받은 사람도 같은 근무표를 봐요.' : '근무표는 이 휴대폰(브라우저) 안에만 저장돼요. 다른 곳으로 보내지 않아요.'}</p>
    </section>
    ${IS_ARTIFACT || IS_NATIVE ? '' : `<section class="sec"><h3>홈 화면에 설치</h3><div class="card">
      ${isStandalone() ? '<p style="margin:0">설치된 앱으로 열려 있어요.</p>' : `<ol class="steps"><li><b>아이폰</b>: Safari로 이 주소를 열고 아래쪽 <b>공유</b> 버튼 → <b>홈 화면에 추가</b></li><li><b>안드로이드</b>: Chrome 메뉴(⋮) → <b>앱 설치</b> 또는 <b>홈 화면에 추가</b></li></ol>${deferredPrompt ? '<button class="btn pri" style="margin-top:10px" data-act="install">지금 설치</button>' : ''}`}
      <p class="note" style="margin:10px 0 0">설치하면 인터넷 없이도 열리고, 안드로이드에서는 카카오톡 등에서 파일을 ‘공유’로 바로 보낼 수 있어요.</p>
      <a class="btn sm" style="margin-top:10px" href="install.html">설치 안내 페이지 · QR 코드 (팀원에게 보내기)</a></div></section>`}
    <section class="sec"><h3>데이터</h3><div class="row" style="flex-wrap:wrap">
      ${s && !s.sample ? `<button class="btn sm" data-act="ics">${ICON.cal} 캘린더 파일(.ics)</button>` : ''}
      ${(S.settings.glyphs || []).length ? `<button class="btn sm" data-act="forget-glyphs">기억한 글자 모양 지우기 (${S.settings.glyphs.length})</button>` : ''}
      <button class="btn sm danger" data-act="reset">모두 지우기</button></div></section>
    <p class="note sec">근무표 앱 ${VERSION} · 공휴일 2026–2027 반영 · 엑셀 읽기 SheetJS, 글자 인식 Tesseract</p>
  </div>`;
}

// ───────── 캘린더 파일 ─────────
function buildICS(s, p) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//shiftboard//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + icsEsc(`근무 ${p.name}`)];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ymd = dt => `${dt.getFullYear()}${pad2(dt.getMonth() + 1)}${pad2(dt.getDate())}`;
  for (let d = 1; d <= s.days; d++) {
    const c = p.shifts[d]; if (!c) continue;
    const ci = codeInfo(c), day = new Date(s.year, s.month - 1, d);
    L.push('BEGIN:VEVENT', `UID:${s.key}-${pad2(d)}-${hashStr(p.key)}@shiftboard`, `DTSTAMP:${stamp}`);
    if (ci.start && ci.end) {
      const endDay = ci.end <= ci.start ? new Date(s.year, s.month - 1, d + 1) : day;
      L.push(`DTSTART:${ymd(day)}T${ci.start.replace(':', '')}00`, `DTEND:${ymd(endDay)}T${ci.end.replace(':', '')}00`);
    } else L.push(`DTSTART;VALUE=DATE:${ymd(day)}`, `DTEND;VALUE=DATE:${ymd(new Date(s.year, s.month - 1, d + 1))}`);
    L.push('SUMMARY:' + icsEsc(ci.label === c ? c : `${ci.label}(${c})`), ci.off ? 'TRANSP:TRANSPARENT' : 'TRANSP:OPAQUE', 'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.join('\r\n');
}
const icsEsc = t => String(t).replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
async function exportICS() {
  const s = cur(); const p = s && findPerson(s, personKey());
  if (!p) { toast('먼저 사람을 골라 주세요.'); return; }
  const name = `근무_${p.name}_${s.year}-${pad2(s.month)}.ics`, text = buildICS(s, p);
  if (IS_NATIVE) { try { window.ShiftboardAndroid.saveFile(name, 'text/calendar', text); toast('캘린더 앱을 고르면 근무가 추가돼요.'); } catch (e) { toast('파일을 만들지 못했어요.'); } return; }
  if (IS_ARTIFACT) {
    const dl = await window.claude.use('downloads');
    if (!dl) { toast('이 화면에서는 파일을 내려받을 수 없어요.'); return; }
    try { await dl.save({ filename: name, data: text }); toast('저장했어요. 파일을 열면 캘린더에 추가돼요.'); } catch (e) { if (!e || e.code !== 'declined') toast('저장하지 못했어요.'); }
    return;
  }
  const file = new File([text], name, { type: 'text/calendar' });
  if (isMobile() && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 3000);
  toast('파일을 받았어요. 열면 캘린더에 추가돼요.');
}

// ───────── 예시 ─────────
function makeSample() {
  const t = T0(), y = t.y, m = t.m, n = P.daysIn(y, m);
  const names = ['김하늘', '이도윤', '박서연', '최민준', '정유나', '한지우'];
  const pat = ['주', '주', '야', '야', '휴', '휴'];
  const people = names.map((nm, i) => {
    const shifts = {};
    for (let d = 1; d <= n; d++) shifts[d] = pat[(d + i * 2) % 6];
    return { name: nm, key: nm, group: 0, shifts, notes: {}, stats: [{ label: '시간외 연장', value: String(8 + i * 4) }], info: {} };
  });
  return { key: keyOf(y, m), year: y, month: m, days: n, title: `${y}년 ${m}월 예시 근무표`, source: 'sample', fileName: '', people, groups: [{ label: '주·야·휴' }], view: null, sample: true, updatedAt: Date.now() };
}

// ───────── 설치(PWA) ─────────
let deferredPrompt = null;
const isStandalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isMobile = () => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || isIOS();
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; if (S.ui.tab === 'me' || S.ui.tab === 'prefs') render(); });
window.addEventListener('appinstalled', () => { deferredPrompt = null; toast('설치했어요. 홈 화면에서 열어 보세요.'); });
function registerSW() {
  if (IS_ARTIFACT || IS_NATIVE || !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  let shown = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || shown) return;
    shown = true; toast('앱이 새 버전으로 바뀌었어요. 다음에 열 때 적용돼요.');
  });
}
async function checkShareInbox() {
  if (IS_ARTIFACT || !/[?&]shared=/.test(location.search)) return;
  history.replaceState(null, '', location.pathname + '#upload');
  try {
    const c = await caches.open('share-inbox'); const r = await c.match('shared-file');
    if (!r) return;
    const blob = await r.blob(); const name = decodeURIComponent(r.headers.get('x-file-name') || 'shared');
    await c.delete('shared-file');
    handleFile(new File([blob], name, { type: blob.type }));
  } catch (e) { console.warn(e); }
}

// ───────── 사람 고르기 ─────────
function personSheet() {
  const s = cur(); if (!s) return;
  const t = T0();
  const pk = personKey();
  const groups = groupedPeople(s);
  openSheet(`<h4>누구의 근무를 볼까요?</h4>
    ${groups.map(g => `${groups.length > 1 ? `<p class="note" style="margin:12px 0 6px">${esc(g.label)}</p>` : ''}<div class="opts">${g.list.map(p => { const r = shiftOn(p.key, t.y, t.m, t.d); return `<button data-act="view-person" data-k="${esc(p.key)}" class="${p.key === (findPerson(s, pk) || {}).key ? 'on' : ''}">${r && r.code ? badge(r.code, true) : ''}${esc(p.name)}${p.key === S.settings.myName ? ' <span class="muted" style="font-weight:500">(나)</span>' : ''}</button>`; }).join('')}</div>`).join('')}
    ${pk && pk !== S.settings.myName ? `<button class="btn wide sec" data-act="set-me" data-k="${esc((findPerson(s, pk) || {}).key || pk)}">지금 보는 사람을 ‘내 이름’으로</button>` : ''}`);
}
function daySheet(d) {
  const s = cur(), p = findPerson(s, personKey()); if (!s || !p) return;
  const ch = changesFor(s, p)[d];
  const code = p.shifts[d] || '';
  const ci = code ? codeInfo(code) : null;
  openSheet(`<h4>${fmtDay(s.year, s.month, d)} ${holiday(s.year, s.month, d) ? `<span style="color:var(--sun);font-size:16px">${esc(holiday(s.year, s.month, d))}</span>` : ''}</h4>
    <div class="row">${code ? badge(code) : ''}<b>${esc(p.name)}</b><span>${code ? esc(ci.label) + (ci.start ? ` · ${esc(ci.start)}–${esc(ci.end)}` : '') : '근무 없음'}</span></div>
    ${ch ? `<div class="banner" style="margin-top:10px"><p>근무표가 바뀌었어요: <b>${esc(ch.from || '없음')}</b> → <b>${esc(ch.to || '없음')}</b></p></div>` : ''}
    <h4 style="font-size:17px;margin:18px 0 8px">이날 함께</h4>${whoHTML(s, d, p)}
    <button class="btn wide sec" data-act="go-team" data-d="${d}">팀 화면에서 보기</button>`);
}

// ───────── 이벤트 ─────────
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act;
  if (act === 'close-sheet') { if (e.target === t) closeSheet(); return; }
  const k = t.dataset.k, d = +t.dataset.d, i = +t.dataset.i;
  switch (act) {
    case 'choose': $('#file').value = ''; $('#file').click(); break;
    case 'sample': { const sm = makeSample(); S.local[sm.key] = sm; mergeSchedules(); saveLocal(); S.ui.person = ''; render(); break; }
    case 'pick-person': personSheet(); break;
    case 'view-person': S.ui.person = k; closeSheet(); if (S.ui.tab !== 'me') location.hash = '#me'; else render(); window.scrollTo(0, 0); break;
    case 'set-me': S.settings.myName = k; S.ui.person = k; saveSettings(); closeSheet(); render(); toast('내 이름으로 정했어요.'); break;
    case 'month': { const ks = keys(), j = ks.indexOf(curKey()) + (+t.dataset.dir); if (ks[j]) { S.ui.month = ks[j]; render(); } break; }
    case 'day': daySheet(d); break;
    case 'go-team': closeSheet(); S.ui.teamDay = d; location.hash = '#team'; break;
    case 'tday': S.ui.teamDay = d; renderTeam(); break;
    case 'seen': S.settings.seen = Object.assign({}, S.settings.seen, { [k]: Date.now() }); saveSettings(); render(); break;
    case 'ics': exportICS(); break;
    case 'share-link': await shareSchedule(S.schedules[k] || cur()); break;
    case 'sheet-x': closeSheet(); break;
    case 'install': if (deferredPrompt) { deferredPrompt.prompt(); try { await deferredPrompt.userChoice; } catch (x) { } deferredPrompt = null; render(); } break;
    case 'hide-install': S.settings.installHidden = true; saveSettings(); render(); break;
    case 'cancel-busy': if (aiCtl) aiCtl.abort(); break;
    case 'rv-tab': S.ui.review.idx = i; render(); break;
    case 'rv-cancel': S.ui.review = null; render(); break;
    case 'rv-save': t.disabled = true; await saveReview(); break;
    case 'edit-cell': editCellSheet(i, d); break;
    case 'cell-set': case 'cell-custom': {
      const R = S.ui.review, p = R.list[R.idx].people[i];
      const v = act === 'cell-set' ? t.dataset.v : P.normCode($('#cell-custom').value);
      if (v) p.shifts[d] = v; else delete p.shifts[d];
      if (p.unsure) delete p.unsure[d];
      closeSheet(); render(); break;
    }
    case 'edit-name': editNameSheet(i); break;
    case 'name-ok': { const v = P.norm($('#name-in').value); if (v) { const R = S.ui.review; R.list[R.idx].people[i].name = v; } closeSheet(); render(); break; }
    case 'name-del': { const R = S.ui.review; R.list[R.idx].people.splice(i, 1); closeSheet(); render(); break; }
    case 'code-color': { const c = t.dataset.code; S.ui.openCode = c; S.settings.codes[c] = Object.assign({}, S.settings.codes[c], { color: t.dataset.v }); saveSettings(); render(); break; }
    case 'del-month': {
      if (t.dataset.confirm !== '1') { t.dataset.confirm = '1'; t.textContent = '정말 지우기'; setTimeout(() => { if (t.isConnected) { t.dataset.confirm = ''; t.textContent = '지우기'; } }, 4000); break; }
      await removeSchedule(k); if (S.ui.month === k) S.ui.month = ''; render(); toast('지웠어요.'); break;
    }
    case 'forget-glyphs': S.settings.glyphs = []; saveSettings(); render(); toast('기억한 글자 모양을 지웠어요.'); break;
    case 'reset': {
      if (t.dataset.confirm !== '1') { t.dataset.confirm = '1'; t.textContent = '정말 모두 지우기'; setTimeout(() => { if (t.isConnected) { t.dataset.confirm = ''; t.textContent = '모두 지우기'; } }, 4000); break; }
      for (const key of keys()) await removeSchedule(key);
      S.settings = { myName: '', codes: {}, glyphs: [], seen: {}, installHidden: false, updatedAt: 0 }; S.ui.person = ''; S.ui.month = '';
      saveSettings(); render(); toast('모두 지웠어요.'); break;
    }
  }
});
document.addEventListener('change', e => {
  const t = e.target, act = t.dataset && t.dataset.act;
  if (!act) return;
  if (act === 'msel') { S.ui.month = t.value; S.ui.teamDay = 0; render(); }
  else if (act === 'me-sel') { S.settings.myName = t.value; S.ui.person = t.value; saveSettings(); toast(t.value ? '내 이름으로 정했어요.' : '내 이름을 지웠어요.'); }
  else if (act === 'rv-ym') { const R = S.ui.review, s = R.list[R.idx]; s.year = +$('#rv-y').value; s.month = +$('#rv-m').value; s.days = P.daysIn(s.year, s.month); s.key = keyOf(s.year, s.month); R.warnings = (R.warnings || []).filter(w => !/요일|연·월|연도/.test(w)); render(); }
  else if (act === 'rename-code') renameCode(t.dataset.code, t.value);
  else if (act === 'code-label') { const c = t.dataset.code; S.ui.openCode = c; S.settings.codes[c] = Object.assign({}, S.settings.codes[c], { label: t.value.trim() }); saveSettings(); if (S.ui.tab === 'prefs') render(); }
  else if (act === 'code-off') { const c = t.dataset.code; S.ui.openCode = c; S.settings.codes[c] = Object.assign({}, S.settings.codes[c], { off: t.checked }); saveSettings(); }
  else if (act === 'code-time') { const c = t.dataset.code; S.ui.openCode = c; S.settings.codes[c] = Object.assign({}, S.settings.codes[c], { [t.dataset.k]: t.value }); saveSettings(); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('#sheet-root').innerHTML) closeSheet();
  if (e.key === 'Enter' && e.target.id === 'name-in') $('[data-act="name-ok"]').click();
  if (e.key === 'Enter' && e.target.id === 'cell-custom') $('[data-act="cell-custom"]').click();
});
$('#file').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) handleFile(f); });
// 끌어다 놓기
document.addEventListener('dragover', e => { if (S.ui.tab === 'upload') { e.preventDefault(); const dz = $('#drop'); if (dz) dz.classList.add('over'); } });
document.addEventListener('dragleave', e => { const dz = $('#drop'); if (dz && !dz.contains(e.relatedTarget)) dz.classList.remove('over'); });
document.addEventListener('drop', e => { if (S.ui.tab !== 'upload') return; e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) handleFile(f); });

function route() {
  const h = (location.hash || '#me').slice(1);
  S.ui.tab = ['me', 'team', 'upload', 'prefs'].includes(h) ? h : 'me';
  closeSheet(); render(); window.scrollTo(0, 0);
  if (S.ui.offerShare) { const k = S.ui.offerShare; S.ui.offerShare = null; shareOfferSheet(S.schedules[k]); }
}
window.addEventListener('hashchange', () => { if (location.hash.startsWith('#s=')) importFromHash(); else route(); });
// 자정이 지나면 '오늘' 갱신
document.addEventListener('visibilitychange', () => { if (!document.hidden && !S.ui.review && !S.ui.busy) render(); });

// ───────── 안드로이드 앱 연결 ─────────
// 다른 앱(카카오톡 등)에서 '공유'로 받은 파일: 앱이 /www/__shared 로 한 번 내어 줌
window.__shiftboardShared = async () => {
  try {
    const r = await fetch('__shared', { cache: 'no-store' });
    if (!r.ok) return;
    const blob = await r.blob();
    const name = decodeURIComponent(r.headers.get('x-file-name') || 'shared');
    handleFile(new File([blob], name, { type: blob.type }));
  } catch (e) { console.warn(e); }
};
// 휴대폰 '뒤로' 버튼: 열린 창부터 닫기
window.__shiftboardBack = () => {
  if ($('#sheet-root').innerHTML) { closeSheet(); return true; }
  if (S.ui.review) { S.ui.review = null; render(); return true; }
  return false;
};

// ───────── 시작 ─────────
loadLocal();
route();
importFromHash();
registerSW();
checkShareInbox();
if (IS_ARTIFACT) {
  Cloud.init();
  window.claude.use('sample').then(async sm => { if (!sm) { S.ui.aiReady = false; if (S.ui.tab === 'upload') render(); return; } const lim = await sm.limits().catch(() => null); S.ui.aiReady = !!(lim && lim.images); if (S.ui.tab === 'upload') render(); }).catch(() => {});
}
}
