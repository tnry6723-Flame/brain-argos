// games/sumaksae-workshop/sumaksae_workshop.js — 수막새 공방 (공용 코어 연동)
const core = window.BrainArgosCore;

const REWARD_DATE_KEY = 'brain_argos_sw_challenge_reward_date';
const SAVE_KEY = 'brain_argos_sw_100_save_v2';
const BEST_KEY = 'brain_argos_sw_100_best';
const NO_HINT_KEY = 'brain_argos_sw_100_no_hint';

const STAGE_COUNTS = {
  easy: 100,
  normal: 100,
  hard: 100,
  hex_special: 100,
};

const AVG_TIMES_MS = {};
const GAME_ID = 'sumaksae-workshop';

async function fetchStageAvg(diff, stageNum, forceRefresh = false) {
  const rec = window.BrainArgosRecords;
  if (!rec) return;
  const stageKey = getStageKey(diff, stageNum);
  const stageAvgKey = `${diff}_${stageNum}`;
  let res = null;
  if (typeof rec.getDiffAvgCached === 'function') {
    res = await rec.getDiffAvgCached(GAME_ID, stageAvgKey, forceRefresh);
  } else if (typeof rec.getStageAvg === 'function') {
    res = await rec.getStageAvg(GAME_ID, stageKey);
  }
  if (res && res.avgMs > 0) {
    AVG_TIMES_MS[stageKey] = res.avgMs;
    if (currentDiff === diff && currentStageNum === stageNum) {
      renderOverviewCard();
    }
  }
}

async function submitStageClear(diff, stageNum, clearMs) {
  const rec = window.BrainArgosRecords;
  if (!rec) return;
  const stageKey = getStageKey(diff, stageNum);
  const stageAvgKey = `${diff}_${stageNum}`;
  try {
    if (typeof rec.recordStageClear === 'function') {
      await rec.recordStageClear(GAME_ID, diff, Number(stageNum));
    }

    let res = null;
    if (typeof rec.submitStageAvg === 'function') {
      res = await rec.submitStageAvg(GAME_ID, stageAvgKey, clearMs);
    }
    if (res && res.avgMs > 0) {
      AVG_TIMES_MS[stageKey] = res.avgMs;
      renderOverviewCard();
    } else {
      await fetchStageAvg(diff, stageNum, true);
    }
  } catch (err) {
    console.warn('[sumaksae-workshop] submitStageClear 예외:', err);
  }
}

// ===== 시드 기반 난수 생성기 (Mulberry32) =====
function createSeededRandom(seedStr) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const saveGameState = (key, data) => core.saveJson(key, data);
const loadGameState = (key) => core.loadJson(key);
const clearGameState = (key) => core.removeJson(key);

function getBestRecords() { return loadGameState(BEST_KEY) || {}; }
function getStageKey(diff, stageNum) { return `${diff}:${stageNum}`; }
function getBestTime(diff, stageNum) {
  const val = getBestRecords()[getStageKey(diff, stageNum)];
  return typeof val === 'number' ? val : null;
}
function saveBestTime(diff, stageNum, ms) {
  const recs = getBestRecords();
  const k = getStageKey(diff, stageNum);
  const prev = recs[k];
  if (typeof prev !== 'number' || ms < prev) {
    recs[k] = ms;
    saveGameState(BEST_KEY, recs);
    return ms;
  }
  return prev;
}
function getNoHintMaps() {
  const saved = loadGameState(NO_HINT_KEY);
  return saved && Array.isArray(saved.items) ? saved.items : [];
}
function markNoHintMap(diff, stageNum) {
  const list = new Set(getNoHintMaps());
  list.add(getStageKey(diff, stageNum));
  saveGameState(NO_HINT_KEY, { items: Array.from(list) });
}
function getNextUnclearedStage(diff, fromStage = 1) {
  const total = STAGE_COUNTS[diff] || 100;
  const recs = getBestRecords();
  for (let i = 0; i < total; i++) {
    const s = ((fromStage - 1 + i) % total) + 1;
    if (typeof recs[getStageKey(diff, s)] !== 'number') return s;
  }
  return (fromStage % total) + 1;
}
const getTokens = () => core.getTokens();
function updateTokenDisplays() {
  const t = getTokens();
  const tokenEl = document.getElementById('tokenCount');
  const selectTokenEl = document.getElementById('selectTokenCount');
  if (tokenEl) tokenEl.textContent = t;
  if (selectTokenEl) selectTokenEl.textContent = t;
  core.updateTokenUI();
}
function setTokens(val) {
  core.setTokens(val);
  updateTokenDisplays();
}

// ===== 난이도 선택 화면 진행률 갱신 =====
function updateDiffProgress() {
  const recs = getBestRecords();
  Object.keys(STAGE_COUNTS).forEach(diff => {
    const total = STAGE_COUNTS[diff] || 100;
    let cleared = 0;
    for (let s = 1; s <= total; s++) {
      if (typeof recs[getStageKey(diff, s)] === 'number') cleared++;
    }
    const pct = total > 0 ? Math.round((cleared / total) * 100) : 0;
    const fillEl = document.getElementById(`progFill-${diff}`);
    const textEl = document.getElementById(`progText-${diff}`);
    if (fillEl) fillEl.style.width = `${pct}%`;
    if (textEl) textEl.textContent = `${cleared} / ${total}`;
  });
}

// ===== 효과음(Web Audio) + 배경음악 공용 코어 연결 =====
let audioCtx = null;
function ensureAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
}
function playTone(freq, dur, type = 'triangle', gainVal = 0.08) {
  try {
    ensureAudio();
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    g.gain.setValueAtTime(gainVal, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    osc.connect(g); g.connect(audioCtx.destination);
    osc.start(); osc.stop(audioCtx.currentTime + dur);
  } catch { }
}
function playRotateSound() {
  playTone(460, 0.045, 'triangle', 0.09);
  setTimeout(() => playTone(680, 0.035, 'sine', 0.06), 35);
}

const bgmController = core.initBgm({
  audioId: 'bgmAudio',
  btnId: 'bgmBtn',
  volume: 0.35,
  errorMsg: '같은 폴더에 bgm.mp3 음원 파일을 넣으면 배경음악이 재생됩니다.'
});
function stopBgm() { bgmController.stop(); }
function startBgmAuto() { bgmController.startAuto(); }

// ===== 전통 오방색 + 양각 문양(모든 칸 은은하게) =====
const TILE_THEMES = [
  { fill: '#2e6b5e', dark: '#183d35', hi: 'rgba(190,245,230,0.34)', motif: 'lotus' },
  { fill: '#b85042', dark: '#75291f', hi: 'rgba(255,210,198,0.32)', motif: 'cloud' },
  { fill: '#c9943d', dark: '#805a1b', hi: 'rgba(255,240,190,0.38)', motif: 'crane' },
  { fill: '#2b4560', dark: '#162536', hi: 'rgba(190,220,255,0.3)', motif: 'taegeuk' },
  { fill: '#3b3736', dark: '#1c1a19', hi: 'rgba(230,222,218,0.24)', motif: 'flower' },
];

function appendMotifSVG(parent, motif, cx, cy, size, strokeColor, opacity = 0.42) {
  const g = createSvgEl('g', {
    transform: `translate(${cx.toFixed(1)}, ${cy.toFixed(1)})`,
    fill: 'none', stroke: strokeColor, 'stroke-width': Math.max(0.8, size * 0.03),
    'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    'pointer-events': 'none', opacity: String(opacity)
  });
  const s = size * 0.25;
  if (motif === 'lotus') {
    for (let i = 0; i < 6; i++) g.appendChild(createSvgEl('ellipse', { cx: 0, cy: -s * 0.5, rx: s * 0.22, ry: s * 0.46, transform: `rotate(${i * 60})` }));
    g.appendChild(createSvgEl('circle', { cx: 0, cy: 0, r: s * 0.2, fill: strokeColor, stroke: 'none', opacity: '0.78' }));
  } else if (motif === 'cloud') {
    g.appendChild(createSvgEl('path', {
      d: `M ${-s * 0.85} ${s * 0.2} C ${-s * 0.85} ${-s * 0.35}, ${-s * 0.25} ${-s * 0.45}, ${-s * 0.05} ${-s * 0.1} C ${s * 0.15} ${-s * 0.7}, ${s * 0.85} ${-s * 0.45}, ${s * 0.8} ${s * 0.15} C ${s * 0.78} ${s * 0.52}, ${s * 0.25} ${s * 0.55}, ${-s * 0.35} ${s * 0.5} C ${-s * 0.72} ${s * 0.48}, ${-s * 0.85} ${s * 0.36}, ${-s * 0.85} ${s * 0.2} Z`
    }));
  } else if (motif === 'crane') {
    g.appendChild(createSvgEl('path', {
      d: `M ${-s * 0.85} ${-s * 0.2} Q ${-s * 0.25} ${-s * 0.75}, ${s * 0.05} ${-s * 0.05} Q ${s * 0.4} ${-s * 0.7}, ${s * 0.85} ${-s * 0.25} Q ${s * 0.42} ${s * 0.1}, ${s * 0.12} ${s * 0.12} L ${s * 0.35} ${s * 0.65} L ${-s * 0.05} ${s * 0.28} Q ${-s * 0.38} ${s * 0.15}, ${-s * 0.85} ${-s * 0.2} Z`
    }));
  } else if (motif === 'taegeuk') {
    g.appendChild(createSvgEl('circle', { cx: 0, cy: 0, r: s * 0.82 }));
    g.appendChild(createSvgEl('path', { d: `M 0 ${-s * 0.82} A ${s * 0.41} ${s * 0.41} 0 0 1 0 0 A ${s * 0.41} ${s * 0.41} 0 0 0 0 ${s * 0.82}` }));
    g.appendChild(createSvgEl('circle', { cx: 0, cy: -s * 0.41, r: s * 0.13, fill: strokeColor, stroke: 'none' }));
    g.appendChild(createSvgEl('circle', { cx: 0, cy: s * 0.41, r: s * 0.13 }));
  } else {
    g.appendChild(createSvgEl('circle', { cx: 0, cy: 0, r: s * 0.8 }));
    for (let i = 0; i < 8; i++) g.appendChild(createSvgEl('ellipse', { cx: 0, cy: -s * 0.45, rx: s * 0.14, ry: s * 0.32, transform: `rotate(${i * 45})` }));
  }
  parent.appendChild(g);
}

// ===== 공통 좌표 유틸 =====
const SQ_DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const HEX_DIRS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
const SQRT3 = Math.sqrt(3);

let CELL_SIZE = 52;
let HEX_R = 26;

function cellKey(a, b) { return `${a},${b}`; }
function normalizeCells(cells) {
  let minA = Infinity, minB = Infinity;
  cells.forEach(([a, b]) => { if (a < minA) minA = a; if (b < minB) minB = b; });
  return cells.map(([a, b]) => [a - minA, b - minB]).sort((p, q) => p[1] - q[1] || p[0] - q[0]);
}
function rotateCells(cells, times, shape) {
  let res = cells.map(([a, b]) => [a, b]);
  const mod = shape === 'hex' ? 6 : 4;
  const t = ((times % mod) + mod) % mod;
  for (let i = 0; i < t; i++) {
    res = shape === 'hex'
      ? res.map(([q, r]) => [-r, q + r])
      : res.map(([x, y]) => [-y, x]);
  }
  return normalizeCells(res);
}
function getCanonicalShapeKey(cells, shape) {
  const mod = shape === 'hex' ? 6 : 4;
  let best = null;
  for (let r = 0; r < mod; r++) {
    const rot = rotateCells(cells, r, shape);
    const key = rot.map(([a, b]) => `${a},${b}`).join('|');
    if (best === null || key < best) best = key;
  }
  return best;
}
function hasAllUniqueShapes(groups, shape) {
  const seen = new Set();
  for (const gKeys of groups) {
    const coords = gKeys.map(k => k.split(',').map(Number));
    const shapeKey = getCanonicalShapeKey(coords, shape);
    if (seen.has(shapeKey)) return false;
    seen.add(shapeKey);
  }
  return true;
}
function axialToPixel(q, r, size = HEX_R) {
  return [size * SQRT3 * (q + r / 2), size * 1.5 * r];
}
function pixelToAxial(x, y, size = HEX_R) {
  const q = (SQRT3 / 3 * x - 1 / 3 * y) / size;
  const r = (2 / 3 * y) / size;
  const s = -q - r;
  let rq = Math.round(q), rr = Math.round(r), rs = Math.round(s);
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return [rq, rr];
}
function hexPolygonPoints(cx, cy, size = HEX_R) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    pts.push(`${(cx + size * Math.cos(a)).toFixed(1)},${(cy + size * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}
function buildRowsSq(rowsSpec) {
  const out = [];
  rowsSpec.forEach(({ y, xs }) => xs.forEach(x => out.push([x, y])));
  return out;
}
function buildRowsHex(rowsSpec) {
  const out = [];
  rowsSpec.forEach(({ r, qs }) => qs.forEach(q => out.push([q, r])));
  return out;
}
function buildHexRadius(rad) {
  const out = [];
  for (let q = -rad; q <= rad; q++) {
    for (let r = Math.max(-rad, -q - rad); r <= Math.min(rad, -q + rad); r++) out.push([q, r]);
  }
  return out;
}

const TEMPLATES = {
  easy: [
    { name: '사각 귀갑', cells: buildRowsSq([{ y: 0, xs: [0, 1, 2, 3] }, { y: 1, xs: [0, 1, 2, 3] }, { y: 2, xs: [0, 1, 2, 3] }, { y: 3, xs: [0, 1, 2, 3] }]) },
    { name: '십자형', cells: buildRowsSq([{ y: 0, xs: [1, 2, 3] }, { y: 1, xs: [0, 1, 2, 3, 4] }, { y: 2, xs: [0, 1, 2, 3, 4] }, { y: 3, xs: [1, 2, 3] }]) },
    { name: '계단 담장', cells: buildRowsSq([{ y: 0, xs: [0, 1, 2] }, { y: 1, xs: [0, 1, 2, 3] }, { y: 2, xs: [1, 2, 3, 4] }, { y: 3, xs: [1, 2, 3, 4] }]) },
    { name: '디귿(ㄷ)자', cells: buildRowsSq([{ y: 0, xs: [0, 1, 2, 3] }, { y: 1, xs: [0, 1] }, { y: 2, xs: [0, 1] }, { y: 3, xs: [0, 1, 2, 3] }]) },
  ],
  normal: [
    { name: '중정형 (ㅁ자)', cells: buildRowsSq([{ y: 0, xs: [0, 1, 2, 3, 4] }, { y: 1, xs: [0, 1, 3, 4] }, { y: 2, xs: [0, 1, 3, 4] }, { y: 3, xs: [0, 1, 3, 4] }, { y: 4, xs: [0, 1, 2, 3, 4] }]) },
    { name: 'L자 회랑', cells: buildRowsSq([{ y: 0, xs: [0, 1, 2] }, { y: 1, xs: [0, 1, 2] }, { y: 2, xs: [0, 1, 2] }, { y: 3, xs: [0, 1, 2, 3, 4, 5] }, { y: 4, xs: [0, 1, 2, 3, 4, 5] }]) },
    { name: '전각형', cells: buildRowsSq([{ y: 0, xs: [1, 2, 3, 4] }, { y: 1, xs: [0, 1, 2, 3, 4, 5] }, { y: 2, xs: [0, 1, 2, 3, 4, 5] }, { y: 3, xs: [1, 2, 3, 4] }]) },
    { name: '대칭 나비', cells: buildRowsSq([{ y: 0, xs: [0, 1, 4, 5] }, { y: 1, xs: [0, 1, 2, 3, 4, 5] }, { y: 2, xs: [0, 1, 2, 3, 4, 5] }, { y: 3, xs: [0, 1, 4, 5] }]) },
    { name: '티(T)자 누각', cells: buildRowsSq([{ y: 0, xs: [0, 1, 2, 3, 4, 5] }, { y: 1, xs: [0, 1, 2, 3, 4, 5] }, { y: 2, xs: [2, 3] }, { y: 3, xs: [2, 3] }, { y: 4, xs: [1, 2, 3, 4] }]) },
  ],
  hard: [
    { name: '대형 중정형', cells: buildRowsSq([{ y: 0, xs: [0, 1, 2, 3, 4, 5] }, { y: 1, xs: [0, 1, 4, 5] }, { y: 2, xs: [0, 1, 2, 3, 4, 5] }, { y: 3, xs: [0, 1, 4, 5] }, { y: 4, xs: [0, 1, 2, 3, 4, 5] }]) },
    { name: 'S자 담장', cells: buildRowsSq([{ y: 0, xs: [0, 1, 2, 3, 4] }, { y: 1, xs: [0, 1, 2, 3, 4] }, { y: 2, xs: [0, 1] }, { y: 3, xs: [0, 1, 2, 3, 4] }, { y: 4, xs: [3, 4] }, { y: 5, xs: [0, 1, 2, 3, 4] }, { y: 6, xs: [0, 1, 2, 3, 4] }]) },
    { name: '이중 마당', cells: buildRowsSq([{ y: 0, xs: [0, 1, 2, 3, 4, 5, 6] }, { y: 1, xs: [0, 3, 6] }, { y: 2, xs: [0, 1, 2, 3, 4, 5, 6] }, { y: 3, xs: [0, 3, 6] }, { y: 4, xs: [0, 1, 2, 3, 4, 5, 6] }]) },
    { name: '풍차 회랑', cells: buildRowsSq([{ y: 0, xs: [2, 3, 4] }, { y: 1, xs: [2, 3, 4, 5] }, { y: 2, xs: [0, 1, 2, 3, 4, 5] }, { y: 3, xs: [0, 1, 2, 3] }, { y: 4, xs: [1, 2, 3] }]) },
  ],
  hex_special: [
    { name: '귀갑 정육각', cells: buildHexRadius(2) },
    { name: '대형 중정 육각', cells: buildRowsHex([{ r: 0, qs: [0, 1, 2, 3, 4, 5] }, { r: 1, qs: [0, 1, 3, 4, 5] }, { r: 2, qs: [-1, 0, 2, 3, 4] }, { r: 3, qs: [-1, 0, 1, 2, 3, 4] }, { r: 4, qs: [-2, -1, 0, 1, 2, 3] }]) },
    { name: '육각 나비', cells: buildRowsHex([{ r: 0, qs: [0, 1, 3, 4] }, { r: 1, qs: [0, 1, 2, 3, 4] }, { r: 2, qs: [-1, 0, 1, 2, 3] }, { r: 3, qs: [-1, 0, 2, 3] }]) },
    { name: 'S자 육각 담장', cells: buildRowsHex([{ r: 0, qs: [0, 1, 2, 3, 4] }, { r: 1, qs: [0, 1, 2, 3, 4] }, { r: 2, qs: [0, 1] }, { r: 3, qs: [-1, 0, 1, 2, 3] }, { r: 4, qs: [-1, 0, 1, 2, 3] }, { r: 5, qs: [2, 3] }, { r: 6, qs: [-1, 0, 1, 2] }]) },
  ],
};

const DIFF_CONFIG = {
  easy: { label: '입문', shape: 'square', colors: 4, minSize: 3, maxSize: 4, minPieces: 4, maxPieces: 5, unit: 56, allowRotate: false, reward: false },
  normal: { label: '보통', shape: 'square', colors: 4, minSize: 3, maxSize: 5, minPieces: 5, maxPieces: 6, unit: 48, allowRotate: true, reward: false },
  hard: { label: '도전', shape: 'square', colors: 5, minSize: 3, maxSize: 5, minPieces: 7, maxPieces: 8, unit: 42, allowRotate: true, reward: true },
  hex_special: { label: '육각 스페셜', shape: 'hex', colors: 5, minSize: 3, maxSize: 5, minPieces: 5, maxPieces: 7, unit: 26, allowRotate: true, reward: true },
};

function generateStage(diff, stageNum) {
  const cfg = DIFF_CONFIG[diff];
  const dirs = cfg.shape === 'hex' ? HEX_DIRS : SQ_DIRS;
  const list = TEMPLATES[diff];
  const chosenIdx = (stageNum - 1) % list.length;
  const tpl = list[chosenIdx];
  const cells = tpl.cells;
  const cellSet = new Set(cells.map(([a, b]) => cellKey(a, b)));
  const rand = createSeededRandom(`sumaksae-v2:${diff}:${stageNum}`);

  let assigned, groups;
  for (let attempt = 0; attempt < 200; attempt++) {
    assigned = new Map();
    groups = [];
    const unassigned = new Set(cellSet);
    while (unassigned.size > 0) {
      const arr = Array.from(unassigned);
      const startKey = arr[Math.floor(rand() * arr.length)];
      const targetSize = cfg.minSize + Math.floor(rand() * (cfg.maxSize - cfg.minSize + 1));
      const group = [startKey];
      unassigned.delete(startKey);
      assigned.set(startKey, groups.length);
      while (group.length < targetSize) {
        const frontier = [];
        group.forEach(k => {
          const [a, b] = k.split(',').map(Number);
          dirs.forEach(([da, db]) => {
            const nk = cellKey(a + da, b + db);
            if (unassigned.has(nk)) frontier.push(nk);
          });
        });
        if (!frontier.length) break;
        const pick = frontier[Math.floor(rand() * frontier.length)];
        unassigned.delete(pick);
        group.push(pick);
        assigned.set(pick, groups.length);
      }
      if (group.length <= 2 && groups.length > 0) {
        let targetId = -1;
        for (const k of group) {
          const [a, b] = k.split(',').map(Number);
          for (const [da, db] of dirs) {
            const nk = cellKey(a + da, b + db);
            if (assigned.has(nk) && assigned.get(nk) !== groups.length) { targetId = assigned.get(nk); break; }
          }
          if (targetId !== -1) break;
        }
        if (targetId !== -1) {
          group.forEach(k => { groups[targetId].push(k); assigned.set(k, targetId); });
          continue;
        }
      }
      groups.push(group);
    }

    const maxPieceCells = diff === 'easy' ? 5 : cfg.maxSize + 1;
    const sizesOk = groups.every(g => g.length >= 2 && g.length <= maxPieceCells);
    const uniqueShapesOk = typeof hasAllUniqueShapes === 'function'
      ? hasAllUniqueShapes(groups, cfg.shape)
      : true;
    if (
      groups.length >= cfg.minPieces &&
      groups.length <= cfg.maxPieces &&
      sizesOk &&
      uniqueShapesOk
    ) {
      break;
    }
  }

  const adj = groups.map(() => new Set());
  cells.forEach(([a, b]) => {
    const g1 = assigned.get(cellKey(a, b));
    dirs.forEach(([da, db]) => {
      const nk = cellKey(a + da, b + db);
      if (assigned.has(nk)) {
        const g2 = assigned.get(nk);
        if (g1 !== g2) { adj[g1].add(g2); adj[g2].add(g1); }
      }
    });
  });

  const colors = new Array(groups.length).fill(-1);
  const order = groups.map((_, i) => i).sort((a, b) => adj[b].size - adj[a].size);
  function colorize(idx) {
    if (idx === order.length) return true;
    const u = order[idx];
    const used = new Set();
    adj[u].forEach(v => { if (colors[v] !== -1) used.add(colors[v]); });
    const palette = Array.from({ length: cfg.colors }, (_, i) => i).sort(() => rand() - 0.5);
    for (const c of palette) {
      if (!used.has(c)) {
        colors[u] = c;
        if (colorize(idx + 1)) return true;
        colors[u] = -1;
      }
    }
    return false;
  }
  colorize(0);
  for (let i = 0; i < colors.length; i++) if (colors[i] === -1) colors[i] = i % cfg.colors;

  const mod = cfg.shape === 'hex' ? 6 : 4;
  const genPieces = groups.map((gKeys, i) => {
    const rawCoords = gKeys.map(k => k.split(',').map(Number));
    let minA = Infinity, minB = Infinity;
    rawCoords.forEach(([a, b]) => { if (a < minA) minA = a; if (b < minB) minB = b; });
    return {
      id: i,
      color: colors[i],
      baseCells: normalizeCells(rawCoords),
      ansX: minA,
      ansY: minB,
      ansRot: 0,
      rot: cfg.allowRotate ? Math.floor(rand() * mod) : 0,
      placedX: null,
      placedY: null,
      fixed: false
    };
  });

  return { mapName: tpl.name, stageNum, cellSet, genPieces };
}

let currentDiff = 'easy';
let currentShape = 'square';
let currentStageNum = 1;
let currentMapName = '';
let boardCells = new Set();
let pieces = [];
let selectedPieceId = null;
let elapsedMs = 0;
let timerStartPerf = 0;
let timerBaseMs = 0;
let timerInterval = null;
let isCleared = false;
let hintUsedCount = 0;
let dragState = null;
let boardViewBox = { minX: 0, minY: 0, w: 300, h: 300 };

function formatTime(ms) {
  return core.formatTime(ms);
}

function saveCurrentGame() {
  if (isCleared || !pieces.length) return;
  saveGameState(SAVE_KEY, {
    seedVersion: 'sumaksae-v2',
    currentDiff, currentShape, currentStageNum, currentMapName,
    boardCells: Array.from(boardCells),
    pieces, elapsedMs, hintUsedCount
  });
}
function updateResumeUI() {
  const btn = document.getElementById('resumeBtn');
  const saved = loadGameState(SAVE_KEY);
  if (!saved || !saved.pieces || !saved.pieces.length || !DIFF_CONFIG[saved.currentDiff]) {
    btn.classList.add('hidden'); return;
  }
  if (saved.seedVersion && saved.seedVersion !== 'sumaksae-v2') {
    btn.classList.add('hidden'); return;
  }
  const cfg = DIFF_CONFIG[saved.currentDiff];
  const st = saved.currentStageNum || 1;
  document.getElementById('resumeTitle').textContent = `이어하기 · ${cfg.label} #${st} (${saved.currentMapName || ''})`;
  document.getElementById('resumeSub').textContent = `경과 ${formatTime(saved.elapsedMs || 0)} · 힌트 ${saved.hintUsedCount || 0}회`;
  btn.classList.remove('hidden');
}
function resumeSavedGame() {
  const saved = loadGameState(SAVE_KEY);
  if (!saved || !DIFF_CONFIG[saved.currentDiff]) return;
  if (saved.seedVersion && saved.seedVersion !== 'sumaksae-v2') return;
  currentDiff = saved.currentDiff;
  currentShape = DIFF_CONFIG[currentDiff].shape;
  applyHeaderDiffChip();
  document.getElementById('appFrame').classList.add('wide');
  document.getElementById('selectScreen').style.display = 'none';
  document.getElementById('gameScreen').classList.add('active');
  loadPuzzle(currentDiff, saved.currentStageNum || 1, saved);
  startBgmAuto();
}
function applyHeaderDiffChip() {
  const cfg = DIFF_CONFIG[currentDiff];
  const chip = document.getElementById('diffChip');
  chip.textContent = cfg.label;
  chip.classList.toggle('hex-mode', cfg.shape === 'hex');
}
function updateBestDisplay() {
  const el = document.getElementById('bestTimeSub');
  if (!el) return;
  const best = getBestTime(currentDiff, currentStageNum);
  el.textContent = best !== null ? `최고 ${formatTime(best)}` : '최고 -';
}
function renderOverviewCard() {
  const cfg = DIFF_CONFIG[currentDiff];
  const totalStages = STAGE_COUNTS[currentDiff] || 100;
  const recs = getBestRecords();
  let clearedCount = 0;
  for (let s = 1; s <= totalStages; s++) {
    if (typeof recs[getStageKey(currentDiff, s)] === 'number') clearedCount++;
  }
  const pct = totalStages > 0 ? Math.round((clearedCount / totalStages) * 100) : 0;

  document.getElementById('progDiffLabel').textContent = `${cfg.label} 완주`;
  document.getElementById('progCountText').textContent = `${clearedCount} / ${totalStages}`;
  document.getElementById('progFill').style.width = `${pct}%`;

  const best = getBestTime(currentDiff, currentStageNum);
  document.getElementById('ovBestTime').textContent = best !== null ? formatTime(best) : '-';

  const avgKey = getStageKey(currentDiff, currentStageNum);
  const avgEl = document.getElementById('ovAvgTime');
  if (typeof AVG_TIMES_MS[avgKey] === 'number' && AVG_TIMES_MS[avgKey] > 0) {
    avgEl.textContent = formatTime(AVG_TIMES_MS[avgKey]);
    avgEl.classList.remove('muted');
  } else {
    avgEl.textContent = '집계 중';
    avgEl.classList.add('muted');
  }

  const noHintCleared = getNoHintMaps().filter(k => k.startsWith(`${currentDiff}:`)).length;
  document.getElementById('ovNoHintCount').textContent = `${noHintCleared}개`;
}
function applyDiffRuleUI() {
  const cfg = DIFF_CONFIG[currentDiff];
  const rotBtn = document.getElementById('rotateBtn');
  const ruleRot = document.getElementById('ruleRotateText');
  if (cfg.allowRotate) {
    rotBtn.disabled = false;
    const deg = cfg.shape === 'hex' ? '60°' : '90°';
    rotBtn.title = `조각 ${deg} 회전 (R)`;
    ruleRot.innerHTML = `조각을 <strong>짧게 탭(클릭)</strong>하거나 <strong>R 키</strong>를 누르면 ${deg} 회전합니다.`;
  } else {
    rotBtn.disabled = true;
    rotBtn.title = '입문 난이도는 회전이 필요 없습니다.';
    ruleRot.innerHTML = '입문 난이도는 <strong>회전 없이</strong> 모양 그대로 맞춰 바로 시작할 수 있습니다.';
  }
}

function loadPuzzle(diff, stageNum = null, saved = null) {
  stopTimer();
  isCleared = false;
  selectedPieceId = null;
  document.getElementById('clearModal').classList.remove('show');
  document.getElementById('rewardNote').classList.remove('show');
  setToast('');

  const cfg = DIFF_CONFIG[diff];
  currentShape = cfg.shape;
  if (currentShape === 'hex') HEX_R = cfg.unit;
  else CELL_SIZE = cfg.unit;

  if (saved && saved.pieces && saved.boardCells) {
    boardCells = new Set(saved.boardCells);
    pieces = saved.pieces;
    currentStageNum = saved.currentStageNum || 1;
    currentMapName = saved.currentMapName || '';
    elapsedMs = typeof saved.elapsedMs === 'number' ? saved.elapsedMs : 0;
    hintUsedCount = saved.hintUsedCount || 0;
  } else {
    const targetStage = stageNum !== null ? stageNum : getNextUnclearedStage(diff, 1);
    const generated = generateStage(diff, targetStage);
    currentStageNum = generated.stageNum;
    currentMapName = generated.mapName;
    boardCells = generated.cellSet;
    pieces = generated.genPieces;
    elapsedMs = 0;
    hintUsedCount = 0;
  }

  document.getElementById('mapName').textContent = `#${currentStageNum} · ${currentMapName}`;
  document.getElementById('cellCountBadge').textContent = `${boardCells.size}칸`;
  applyDiffRuleUI();
  updateBestDisplay();
  renderOverviewCard();
  fetchStageAvg(currentDiff, currentStageNum);
  computeViewBox();
  renderBoard();
  renderTray();
  updateStatusBadges();

  timerBaseMs = elapsedMs;
  timerStartPerf = performance.now();
  document.getElementById('timer').textContent = formatTime(elapsedMs);
  timerInterval = setInterval(() => {
    if (isCleared) { stopTimer(); return; }
    elapsedMs = timerBaseMs + (performance.now() - timerStartPerf);
    document.getElementById('timer').textContent = formatTime(elapsedMs);
  }, 100);
}

function computeViewBox() {
  const pad = window.innerWidth <= 820 ? 10 : 16;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  if (currentShape === 'hex') {
    boardCells.forEach(k => {
      const [q, r] = k.split(',').map(Number);
      const [x, y] = axialToPixel(q, r, HEX_R);
      minX = Math.min(minX, x - HEX_R - pad);
      maxX = Math.max(maxX, x + HEX_R + pad);
      minY = Math.min(minY, y - HEX_R - pad);
      maxY = Math.max(maxY, y + HEX_R + pad);
    });
  } else {
    boardCells.forEach(k => {
      const [x, y] = k.split(',').map(Number);
      minX = Math.min(minX, x * CELL_SIZE - pad);
      maxX = Math.max(maxX, (x + 1) * CELL_SIZE + pad);
      minY = Math.min(minY, y * CELL_SIZE - pad);
      maxY = Math.max(maxY, (y + 1) * CELL_SIZE + pad);
    });
  }
  boardViewBox = { minX, minY, w: maxX - minX, h: maxY - minY };
  document.getElementById('boardSvg').setAttribute('viewBox', `${minX} ${minY} ${boardViewBox.w} ${boardViewBox.h}`);
}

function getOccupiedMap(excludeId = null) {
  const map = new Map();
  pieces.forEach(p => {
    if (p.id === excludeId || p.placedX === null) return;
    rotateCells(p.baseCells, p.rot, currentShape).forEach(([da, db]) => {
      map.set(cellKey(p.placedX + da, p.placedY + db), p);
    });
  });
  return map;
}

function canPlace(piece, gx, gy) {
  const occ = getOccupiedMap(piece.id);
  const rotated = rotateCells(piece.baseCells, piece.rot, currentShape);
  for (const [da, db] of rotated) {
    const k = cellKey(gx + da, gy + db);
    if (!boardCells.has(k) || occ.has(k)) return false;
  }
  return true;
}

function getEdgeCoords(gx, gy, dirIdx) {
  if (currentShape === 'hex') {
    const [x, y] = axialToPixel(gx, gy, HEX_R);
    const a1 = (Math.PI / 180) * (60 * dirIdx - 30);
    const a2 = (Math.PI / 180) * (60 * (dirIdx + 1) - 30);
    return [x + HEX_R * Math.cos(a1), y + HEX_R * Math.sin(a1), x + HEX_R * Math.cos(a2), y + HEX_R * Math.sin(a2)];
  }
  const x = gx * CELL_SIZE, y = gy * CELL_SIZE;
  if (dirIdx === 0) return [x + CELL_SIZE, y, x + CELL_SIZE, y + CELL_SIZE];
  if (dirIdx === 1) return [x, y + CELL_SIZE, x + CELL_SIZE, y + CELL_SIZE];
  if (dirIdx === 2) return [x, y, x, y + CELL_SIZE];
  return [x, y, x + CELL_SIZE, y];
}

function getPreviewConflictEdges(piece, gx, gy) {
  const dirs = currentShape === 'hex' ? HEX_DIRS : SQ_DIRS;
  const occ = getOccupiedMap(piece.id);
  const rotated = rotateCells(piece.baseCells, piece.rot, currentShape);
  const edges = [];
  rotated.forEach(([da, db]) => {
    const cx = gx + da, cy = gy + db;
    dirs.forEach(([nda, ndb], dirIdx) => {
      const np = occ.get(cellKey(cx + nda, cy + ndb));
      if (np && np.color === piece.color) edges.push(getEdgeCoords(cx, cy, dirIdx));
    });
  });
  return edges;
}

function getBestSnapAnchor(piece, px, py) {
  const rotated = rotateCells(piece.baseCells, piece.rot, currentShape);
  const dirs = currentShape === 'hex' ? HEX_DIRS : SQ_DIRS;
  let sumX = 0, sumY = 0;
  rotated.forEach(([da, db]) => {
    if (currentShape === 'hex') {
      const [x, y] = axialToPixel(da, db, HEX_R);
      sumX += x; sumY += y;
    } else {
      sumX += (da + 0.5) * CELL_SIZE;
      sumY += (db + 0.5) * CELL_SIZE;
    }
  });
  const originX = px - sumX / rotated.length;
  const originY = py - sumY / rotated.length;
  const [bx, by] = currentShape === 'hex'
    ? pixelToAxial(originX, originY, HEX_R)
    : [Math.round(originX / CELL_SIZE), Math.round(originY / CELL_SIZE)];
  if (canPlace(piece, bx, by)) return [bx, by];

  const maxD = currentShape === 'hex' ? HEX_R * 1.65 : CELL_SIZE * 0.9;
  let best = null, bestDist = Infinity;
  for (const [da, db] of dirs) {
    const cx = bx + da, cy = by + db;
    if (!canPlace(piece, cx, cy)) continue;
    const [tx, ty] = currentShape === 'hex' ? axialToPixel(cx, cy, HEX_R) : [cx * CELL_SIZE, cy * CELL_SIZE];
    const d = Math.hypot(tx - originX, ty - originY);
    if (d < bestDist && d <= maxD) { bestDist = d; best = [cx, cy]; }
  }
  return best || [bx, by];
}

function findConflictEdges() {
  const dirs = currentShape === 'hex' ? HEX_DIRS : SQ_DIRS;
  const occ = getOccupiedMap();
  const edges = [];
  const seen = new Set();
  occ.forEach((p, k) => {
    const [a, b] = k.split(',').map(Number);
    dirs.forEach(([da, db], dirIdx) => {
      const np = occ.get(cellKey(a + da, b + db));
      if (np && np.id !== p.id && np.color === p.color) {
        const pair = [Math.min(a, a + da), Math.min(b, b + db), Math.max(a, a + da), Math.max(b, b + db)].join(':');
        if (!seen.has(pair)) {
          seen.add(pair);
          edges.push(getEdgeCoords(a, b, dirIdx));
        }
      }
    });
  });
  return edges;
}

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  return el;
}

function renderPieceGroup(parent, rotated, baseX, baseY, unit, theme, shape, isFixed = false) {
  if (shape === 'square') {
    const cellSet = new Set(rotated.map(([dx, dy]) => cellKey(baseX + dx, baseY + dy)));
    const inset = unit * 0.06;

    rotated.forEach(([dx, dy]) => {
      const cx = baseX + dx, cy = baseY + dy;
      const px = cx * unit, py = cy * unit;
      if (cellSet.has(cellKey(cx + 1, cy))) {
        parent.appendChild(createSvgEl('rect', {
          x: px + unit * 0.5, y: py + unit * 0.24, width: unit, height: unit * 0.52,
          fill: theme.fill, 'pointer-events': 'none'
        }));
      }
      if (cellSet.has(cellKey(cx, cy + 1))) {
        parent.appendChild(createSvgEl('rect', {
          x: px + unit * 0.24, y: py + unit * 0.5, width: unit * 0.52, height: unit,
          fill: theme.fill, 'pointer-events': 'none'
        }));
      }
    });

    rotated.forEach(([dx, dy], idx) => {
      const cx = baseX + dx, cy = baseY + dy;
      const px = cx * unit + inset, py = cy * unit + inset;
      const w = unit - inset * 2;
      parent.appendChild(createSvgEl('rect', {
        x: px, y: py + Math.max(1.2, unit * 0.04), width: w, height: w,
        rx: w * 0.26, ry: w * 0.26, fill: theme.dark, 'pointer-events': 'none'
      }));
      parent.appendChild(createSvgEl('rect', {
        x: px, y: py, width: w, height: w, rx: w * 0.26, ry: w * 0.26,
        fill: theme.fill, stroke: theme.dark, 'stroke-width': Math.max(1.4, unit * 0.036)
      }));
      parent.appendChild(createSvgEl('rect', {
        x: px + w * 0.12, y: py + w * 0.05, width: w * 0.76, height: Math.max(2, w * 0.11),
        rx: w * 0.06, ry: w * 0.06, fill: theme.hi, 'pointer-events': 'none', opacity: '0.65'
      }));
      parent.appendChild(createSvgEl('rect', {
        x: px + w * 0.1, y: py + w * 0.1, width: w * 0.8, height: w * 0.8,
        rx: w * 0.19, ry: w * 0.19, fill: 'none',
        stroke: 'rgba(255,248,230,0.52)', 'stroke-width': Math.max(0.9, unit * 0.022),
        'stroke-dasharray': `${unit * 0.07} ${unit * 0.05}`, 'pointer-events': 'none'
      }));

      const mx = (cx + 0.5) * unit, my = (cy + 0.5) * unit;
      if (isFixed && idx === 0) {
        const txt = createSvgEl('text', {
          x: mx, y: my + 1, 'text-anchor': 'middle', 'dominant-baseline': 'central',
          fill: '#fff8ea', 'font-size': Math.max(12, unit * 0.4), 'pointer-events': 'none'
        });
        txt.textContent = '🔒';
        parent.appendChild(txt);
      } else {
        appendMotifSVG(parent, theme.motif, mx, my, unit, '#fff8ea', idx === 0 ? 0.62 : 0.36);
      }
    });
  } else {
    const cellSet = new Set(rotated.map(([dq, dr]) => cellKey(baseX + dq, baseY + dr)));
    rotated.forEach(([dq, dr], idx) => {
      const cq = baseX + dq, cr = baseY + dr;
      const [x, y] = axialToPixel(cq, cr, unit);
      parent.appendChild(createSvgEl('polygon', {
        points: hexPolygonPoints(x, y + Math.max(1.2, unit * 0.07), unit - 0.6),
        fill: theme.dark, 'pointer-events': 'none'
      }));
      parent.appendChild(createSvgEl('polygon', {
        points: hexPolygonPoints(x, y, unit - 0.6),
        fill: theme.fill, stroke: 'none'
      }));
      parent.appendChild(createSvgEl('ellipse', {
        cx: x, cy: y - unit * 0.42, rx: unit * 0.42, ry: unit * 0.1,
        fill: theme.hi, 'pointer-events': 'none', opacity: '0.6'
      }));
      HEX_DIRS.forEach(([ndq, ndr], dirIdx) => {
        if (!cellSet.has(cellKey(cq + ndq, cr + ndr))) {
          const a1 = (Math.PI / 180) * (60 * dirIdx - 30);
          const a2 = (Math.PI / 180) * (60 * (dirIdx + 1) - 30);
          parent.appendChild(createSvgEl('line', {
            x1: x + (unit - 0.8) * Math.cos(a1), y1: y + (unit - 0.8) * Math.sin(a1),
            x2: x + (unit - 0.8) * Math.cos(a2), y2: y + (unit - 0.8) * Math.sin(a2),
            stroke: theme.dark, 'stroke-width': 2.5, 'stroke-linecap': 'round'
          }));
          parent.appendChild(createSvgEl('line', {
            x1: x + (unit - 3.6) * Math.cos(a1), y1: y + (unit - 3.6) * Math.sin(a1),
            x2: x + (unit - 3.6) * Math.cos(a2), y2: y + (unit - 3.6) * Math.sin(a2),
            stroke: 'rgba(255,248,230,0.68)', 'stroke-width': 1.2, 'stroke-dasharray': '3 2.2', 'pointer-events': 'none'
          }));
        }
      });
      if (isFixed && idx === 0) {
        const txt = createSvgEl('text', {
          x, y: y + 1, 'text-anchor': 'middle', 'dominant-baseline': 'central',
          fill: '#fff8ea', 'font-size': Math.max(10, unit * 0.5), 'pointer-events': 'none'
        });
        txt.textContent = '🔒';
        parent.appendChild(txt);
      } else {
        appendMotifSVG(parent, theme.motif, x, y, unit * 1.75, '#fff8ea', idx === 0 ? 0.62 : 0.36);
      }
    });
  }
}

function renderBoard() {
  const svg = document.getElementById('boardSvg');
  svg.innerHTML = '';

  boardCells.forEach(k => {
    const [a, b] = k.split(',').map(Number);
    if (currentShape === 'hex') {
      const [x, y] = axialToPixel(a, b, HEX_R);
      svg.appendChild(createSvgEl('polygon', { points: hexPolygonPoints(x, y, HEX_R - 0.4), class: 'cell-empty' }));
      svg.appendChild(createSvgEl('polygon', { points: hexPolygonPoints(x, y, HEX_R * 0.54), class: 'cell-inner-motif' }));
    } else {
      const px = a * CELL_SIZE, py = b * CELL_SIZE;
      svg.appendChild(createSvgEl('rect', { x: px + 1.5, y: py + 1.5, width: CELL_SIZE - 3, height: CELL_SIZE - 3, rx: CELL_SIZE * 0.18, class: 'cell-empty' }));
      svg.appendChild(createSvgEl('rect', { x: px + CELL_SIZE * 0.28, y: py + CELL_SIZE * 0.28, width: CELL_SIZE * 0.44, height: CELL_SIZE * 0.44, rx: CELL_SIZE * 0.1, class: 'cell-inner-motif' }));
    }
  });

  let previewConflicts = [];
  if (dragState && dragState.moved && dragState.hoverX !== null) {
    const p = pieces.find(x => x.id === dragState.id);
    if (canPlace(p, dragState.hoverX, dragState.hoverY)) {
      previewConflicts = getPreviewConflictEdges(p, dragState.hoverX, dragState.hoverY);
      const gClass = previewConflicts.length > 0 ? 'ghost-conflict' : 'ghost-ok';
      rotateCells(p.baseCells, p.rot, currentShape).forEach(([da, db]) => {
        if (currentShape === 'hex') {
          const [x, y] = axialToPixel(dragState.hoverX + da, dragState.hoverY + db, HEX_R);
          svg.appendChild(createSvgEl('polygon', { points: hexPolygonPoints(x, y, HEX_R - 1.5), class: gClass }));
        } else {
          const px = (dragState.hoverX + da) * CELL_SIZE, py = (dragState.hoverY + db) * CELL_SIZE;
          svg.appendChild(createSvgEl('rect', { x: px + 2, y: py + 2, width: CELL_SIZE - 4, height: CELL_SIZE - 4, rx: CELL_SIZE * 0.2, class: gClass }));
        }
      });
    }
  }

  const unit = currentShape === 'hex' ? HEX_R : CELL_SIZE;
  pieces.forEach(p => {
    if (p.placedX === null) return;
    if (dragState && dragState.id === p.id && dragState.moved) return;
    const g = createSvgEl('g', { style: p.fixed ? 'cursor:not-allowed;' : 'cursor:grab;' });
    const theme = TILE_THEMES[p.color % TILE_THEMES.length];
    const rotated = rotateCells(p.baseCells, p.rot, currentShape);
    renderPieceGroup(g, rotated, p.placedX, p.placedY, unit, theme, currentShape, p.fixed);
    if (!p.fixed) g.addEventListener('pointerdown', (e) => startDrag(e, p.id));
    svg.appendChild(g);
  });

  const dirs = currentShape === 'hex' ? HEX_DIRS : SQ_DIRS;
  const outerEdges = [];
  boardCells.forEach(k => {
    const [a, b] = k.split(',').map(Number);
    dirs.forEach(([da, db], dirIdx) => {
      if (!boardCells.has(cellKey(a + da, b + db))) outerEdges.push(getEdgeCoords(a, b, dirIdx));
    });
  });
  outerEdges.forEach(([x1, y1, x2, y2]) => svg.appendChild(createSvgEl('line', { x1, y1: y1 + 1.5, x2, y2: y2 + 1.5, class: 'board-outer-frame-shadow' })));
  outerEdges.forEach(([x1, y1, x2, y2]) => svg.appendChild(createSvgEl('line', { x1, y1, x2, y2, class: 'board-outer-frame' })));
  outerEdges.forEach(([x1, y1, x2, y2]) => svg.appendChild(createSvgEl('line', { x1, y1, x2, y2, class: 'board-outer-frame-inlay' })));

  findConflictEdges().forEach(([x1, y1, x2, y2]) => svg.appendChild(createSvgEl('line', { x1, y1, x2, y2, class: 'conflict-edge' })));
  previewConflicts.forEach(([x1, y1, x2, y2]) => svg.appendChild(createSvgEl('line', { x1, y1, x2, y2, class: 'conflict-edge' })));
}

function renderTray() {
  const tray = document.getElementById('tray');
  tray.innerHTML = '';
  const unplaced = pieces.filter(p => p.placedX === null);
  if (!unplaced.length) {
    const msg = document.createElement('div');
    msg.className = 'tray-empty-msg';
    msg.textContent = '모든 조각을 보드에 배치했습니다!';
    tray.appendChild(msg);
    return;
  }

  const miniUnit = currentShape === 'hex'
    ? (window.innerWidth <= 820 ? 10.5 : 12)
    : (window.innerWidth <= 820 ? 18 : 21);

  unplaced.forEach(p => {
    const slot = document.createElement('div');
    slot.className = 'tray-slot' + (selectedPieceId === p.id ? ' selected' : '');
    const theme = TILE_THEMES[p.color % TILE_THEMES.length];
    const rotated = rotateCells(p.baseCells, p.rot, currentShape);

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    if (currentShape === 'hex') {
      rotated.forEach(([dq, dr]) => {
        const [x, y] = axialToPixel(dq, dr, miniUnit);
        minX = Math.min(minX, x - miniUnit - 2.5); maxX = Math.max(maxX, x + miniUnit + 2.5);
        minY = Math.min(minY, y - miniUnit - 2.5); maxY = Math.max(maxY, y + miniUnit + 3);
      });
    } else {
      rotated.forEach(([dx, dy]) => {
        minX = Math.min(minX, dx * miniUnit - 2); maxX = Math.max(maxX, (dx + 1) * miniUnit + 2);
        minY = Math.min(minY, dy * miniUnit - 2); maxY = Math.max(maxY, (dy + 1) * miniUnit + 3);
      });
    }
    const w = maxX - minX, h = maxY - minY;
    const svg = createSvgEl('svg', { width: w, height: h, viewBox: `${minX} ${minY} ${w} ${h}` });
    renderPieceGroup(svg, rotated, 0, 0, miniUnit, theme, currentShape, false);
    slot.appendChild(svg);
    slot.addEventListener('pointerdown', (e) => startDrag(e, p.id));
    tray.appendChild(slot);
  });
}

function updateStatusBadges() {
  const placed = pieces.filter(p => p.placedX !== null).length;
  document.getElementById('placedBadge').textContent = `${placed} / ${pieces.length}`;
  const cCount = findConflictEdges().length;
  const cBadge = document.getElementById('conflictBadge');
  cBadge.classList.toggle('hidden', cCount === 0);
  cBadge.textContent = `충돌 ${cCount}`;
}

function getBoardScale() {
  const rect = document.getElementById('boardSvg').getBoundingClientRect();
  return Math.min(rect.width / boardViewBox.w, rect.height / boardViewBox.h);
}

function startDrag(e, id) {
  if (isCleared) return;
  const p = pieces.find(x => x.id === id);
  if (!p || p.fixed) return;
  e.preventDefault();
  selectedPieceId = id;
  dragState = {
    id, startX: e.clientX, startY: e.clientY,
    moved: false, hoverX: null, hoverY: null,
    isTouch: e.pointerType === 'touch',
    scale: getBoardScale()
  };
  renderTray();
  window.addEventListener('pointermove', onDragMove);
  window.addEventListener('pointerup', onDragEnd);
}

function onDragMove(e) {
  if (!dragState) return;
  if (!dragState.moved && Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY) > 6) {
    dragState.moved = true;
    playTone(300, 0.04, 'sine', 0.05);
  }
  if (!dragState.moved) return;

  const offsetY = dragState.isTouch ? -52 : 0;
  const rect = document.getElementById('boardSvg').getBoundingClientRect();
  const scale = dragState.scale || getBoardScale();
  const padX = (rect.width - boardViewBox.w * scale) / 2;
  const padY = (rect.height - boardViewBox.h * scale) / 2;
  const px = (e.clientX - rect.left - padX) / scale + boardViewBox.minX;
  const py = (e.clientY + offsetY - rect.top - padY) / scale + boardViewBox.minY;

  const p = pieces.find(x => x.id === dragState.id);
  const [hx, hy] = getBestSnapAnchor(p, px, py);
  dragState.hoverX = hx;
  dragState.hoverY = hy;

  renderDragGhost(e.clientX, e.clientY + offsetY, p, scale);
  renderBoard();
}

function renderDragGhost(cx, cy, piece, scale = 1) {
  const layer = document.getElementById('dragLayer');
  layer.innerHTML = '';
  const theme = TILE_THEMES[piece.color % TILE_THEMES.length];
  const rotated = rotateCells(piece.baseCells, piece.rot, currentShape);
  const gUnit = (currentShape === 'hex' ? HEX_R : CELL_SIZE) * scale;

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  if (currentShape === 'hex') {
    rotated.forEach(([dq, dr]) => {
      const [x, y] = axialToPixel(dq, dr, gUnit);
      minX = Math.min(minX, x - gUnit - 4); maxX = Math.max(maxX, x + gUnit + 4);
      minY = Math.min(minY, y - gUnit - 4); maxY = Math.max(maxY, y + gUnit + 5);
    });
  } else {
    rotated.forEach(([dx, dy]) => {
      minX = Math.min(minX, dx * gUnit - 3); maxX = Math.max(maxX, (dx + 1) * gUnit + 3);
      minY = Math.min(minY, dy * gUnit - 3); maxY = Math.max(maxY, (dy + 1) * gUnit + 4);
    });
  }
  const w = maxX - minX, h = maxY - minY;
  const svg = createSvgEl('svg', {
    style: `position:fixed; left:${cx - w / 2}px; top:${cy - h / 2}px; width:${w}px; height:${h}px; overflow:visible; filter:drop-shadow(0 10px 16px rgba(25,18,12,0.36));`,
    viewBox: `${minX} ${minY} ${w} ${h}`
  });
  renderPieceGroup(svg, rotated, 0, 0, gUnit, theme, currentShape, false);
  layer.appendChild(svg);
}

function onDragEnd() {
  window.removeEventListener('pointermove', onDragMove);
  window.removeEventListener('pointerup', onDragEnd);
  document.getElementById('dragLayer').innerHTML = '';
  if (!dragState) return;

  const p = pieces.find(x => x.id === dragState.id);
  const cfg = DIFF_CONFIG[currentDiff];
  const mod = cfg.shape === 'hex' ? 6 : 4;
  if (!dragState.moved) {
    if (cfg.allowRotate) {
      p.rot = (p.rot + 1) % mod;
      playRotateSound();
      if (p.placedX !== null && !canPlace(p, p.placedX, p.placedY)) { p.placedX = null; p.placedY = null; }
    }
  } else if (dragState.hoverX !== null && canPlace(p, dragState.hoverX, dragState.hoverY)) {
    p.placedX = dragState.hoverX;
    p.placedY = dragState.hoverY;
    playTone(220, 0.08, 'triangle', 0.12);
    if (navigator.vibrate) navigator.vibrate(12);
    setToast('');
  } else {
    p.placedX = null; p.placedY = null;
  }

  dragState = null;
  saveCurrentGame();
  renderBoard();
  renderTray();
  updateStatusBadges();
  checkClear();
}

function useHint() {
  if (isCleared) return;
  const tokens = getTokens();
  if (tokens <= 0) { setToast('보유한 토큰이 부족합니다.'); return; }

  let target = pieces.find(p => !p.fixed && p.placedX === null);
  if (!target) {
    target = pieces.find(p => !p.fixed && (p.placedX !== p.ansX || p.placedY !== p.ansY || p.rot !== p.ansRot));
  }
  if (!target) return;

  const targetAnsCells = new Set(
    rotateCells(target.baseCells, target.ansRot, currentShape).map(([da, db]) => cellKey(target.ansX + da, target.ansY + db))
  );
  let ejectedCount = 0;
  pieces.forEach(p => {
    if (p.id === target.id || p.fixed || p.placedX === null) return;
    const pCells = rotateCells(p.baseCells, p.rot, currentShape).map(([da, db]) => cellKey(p.placedX + da, p.placedY + db));
    if (pCells.some(k => targetAnsCells.has(k))) { p.placedX = null; p.placedY = null; ejectedCount++; }
  });

  target.rot = target.ansRot;
  target.placedX = target.ansX;
  target.placedY = target.ansY;
  target.fixed = true;
  hintUsedCount++;
  setTokens(tokens - 1);
  playTone(660, 0.12, 'sine', 0.09);
  setToast(
    ejectedCount > 0
      ? `힌트 조각을 고정하고, 겹친 조각 ${ejectedCount}개를 보관함으로 되돌렸습니다. (토큰 -1)`
      : '힌트 조각을 정답 위치에 고정했습니다. (토큰 -1)',
    true
  );
  saveCurrentGame();
  renderBoard();
  renderTray();
  updateStatusBadges();
  checkClear();
}

function checkClear() {
  if (!pieces.every(p => p.placedX !== null)) return;
  if (findConflictEdges().length > 0) {
    setToast('같은 색·문양 조각이 서로 맞닿아 있습니다. 확인해 주세요!');
    return;
  }
  isCleared = true;
  elapsedMs = timerBaseMs + (performance.now() - timerStartPerf);
  stopTimer();
  clearGameState(SAVE_KEY);
  updateResumeUI();
  playTone(523, 0.12); setTimeout(() => playTone(659, 0.12), 110); setTimeout(() => playTone(784, 0.2), 220);

  if (hintUsedCount === 0) markNoHintMap(currentDiff, currentStageNum);

  const rewardEl = document.getElementById('rewardNote');
  rewardEl.classList.remove('show');
  if (DIFF_CONFIG[currentDiff].reward && hintUsedCount === 0) {
    const gotReward = core.grantDailyReward(REWARD_DATE_KEY, 1, '도전 무힌트 클리어! 토큰 ◈1개가 지급되었습니다.');
    if (gotReward) {
      updateTokenDisplays();
      rewardEl.classList.add('show');
    }
  }

  const clearMs = Math.floor(elapsedMs / 100) * 100;
  const bestMs = saveBestTime(currentDiff, currentStageNum, clearMs);
  submitStageClear(currentDiff, currentStageNum, clearMs);
  updateBestDisplay();
  renderOverviewCard();
  updateDiffProgress();
  document.getElementById('clearMapText').textContent = `${DIFF_CONFIG[currentDiff].label} #${currentStageNum} · ${currentMapName} 담장을 완성했습니다.`;
  document.getElementById('clearTimeText').textContent = formatTime(elapsedMs);
  document.getElementById('clearPieceText').textContent = `${pieces.length}개`;
  document.getElementById('clearBestText').textContent = formatTime(bestMs);
  document.getElementById('clearModal').classList.add('show');
}

function stopTimer() { if (timerInterval !== null) { clearInterval(timerInterval); timerInterval = null; } }

function setToast(msg, isHint = false) {
  if (typeof window.baShareToast === 'function' && msg) {
    window.baShareToast(msg);
  }
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('hint-active', isHint);
}

function showSelectScreen() {
  stopTimer();
  stopBgm();
  if (!isCleared && pieces.length && document.getElementById('gameScreen').classList.contains('active')) saveCurrentGame();
  document.getElementById('clearModal').classList.remove('show');
  document.getElementById('gameScreen').classList.remove('active');
  document.getElementById('appFrame').classList.remove('wide');
  document.getElementById('selectScreen').style.display = 'flex';
  updateTokenDisplays();
  updateResumeUI();
  updateDiffProgress();
}

document.querySelectorAll('.diff-row').forEach(btn => {
  btn.addEventListener('click', () => {
    currentDiff = btn.dataset.diff;
    currentShape = DIFF_CONFIG[currentDiff].shape;
    applyHeaderDiffChip();
    document.getElementById('appFrame').classList.add('wide');
    document.getElementById('selectScreen').style.display = 'none';
    document.getElementById('gameScreen').classList.add('active');
    loadPuzzle(currentDiff, null);
    startBgmAuto();
  });
});

document.getElementById('resumeBtn').addEventListener('click', resumeSavedGame);
document.getElementById('backBtn').addEventListener('click', showSelectScreen);
document.getElementById('modalDiffBtn').addEventListener('click', showSelectScreen);
document.getElementById('hintBtn').addEventListener('click', useHint);
document.getElementById('newBtn').addEventListener('click', () => loadPuzzle(currentDiff, getNextUnclearedStage(currentDiff, currentStageNum + 1)));
document.getElementById('nextPuzzleBtn').addEventListener('click', () => loadPuzzle(currentDiff, getNextUnclearedStage(currentDiff, currentStageNum + 1)));
document.getElementById('resetBtn').addEventListener('click', () => {
  if (isCleared) return;
  pieces.forEach(p => { if (!p.fixed) { p.placedX = null; p.placedY = null; } });
  setToast('');
  saveCurrentGame();
  renderBoard();
  renderTray();
  updateStatusBadges();
});
document.getElementById('rotateBtn').addEventListener('click', () => {
  const cfg = DIFF_CONFIG[currentDiff];
  if (!cfg.allowRotate) return;
  const p = pieces.find(x => x.id === selectedPieceId && !x.fixed) || pieces.find(x => x.placedX === null && !x.fixed);
  if (!p) return;
  p.rot = (p.rot + 1) % (cfg.shape === 'hex' ? 6 : 4);
  playRotateSound();
  if (p.placedX !== null && !canPlace(p, p.placedX, p.placedY)) { p.placedX = null; p.placedY = null; }
  saveCurrentGame();
  renderBoard();
  renderTray();
  updateStatusBadges();
});
document.addEventListener('keydown', (e) => { if (e.key === 'r' || e.key === 'R') document.getElementById('rotateBtn').click(); });
document.getElementById('shareResultBtn').addEventListener('click', () => {
  const cfg = DIFF_CONFIG[currentDiff] || DIFF_CONFIG.easy;
  if (typeof baShare === 'function') {
    baShare({
      title: '수막새 공방 클리어!',
      text: `난이도: ${cfg.label} #${currentStageNum} (${currentMapName}) · 기록: ${document.getElementById('clearTimeText').textContent} · 힌트: ${hintUsedCount}회`
    });
  }
});

window.addEventListener('resize', () => {
  if (!document.getElementById('gameScreen').classList.contains('active')) return;
  computeViewBox();
  renderBoard();
  renderTray();
});
window.addEventListener('beforeunload', () => {
  stopBgm();
  if (!isCleared && document.getElementById('gameScreen').classList.contains('active')) saveCurrentGame();
});

updateTokenDisplays();
updateResumeUI();
updateDiffProgress();
renderOverviewCard();