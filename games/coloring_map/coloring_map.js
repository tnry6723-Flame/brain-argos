// games/coloring_map/coloring_map.js — 컬러링맵 (공용 코어 연동)
const core = window.BrainArgosCore;

const REWARD_DATE_KEY = 'brain_argos_cm_challenge_reward_date';
const SAVE_KEY = 'brain_argos_cm_100_save';
const BEST_KEY = 'brain_argos_cm_100_best';
const NO_HINT_KEY = 'brain_argos_cm_100_no_hint';

const STAGE_COUNTS = {
  easy: 100,
  normal: 100,
  hard: 100,
};

const AVG_TIMES_MS = {};
const GAME_ID = 'coloring-map';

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
    console.warn('[coloring-map] submitStageClear 예외:', err);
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

// ===== 효과음(Web Audio API) 제어 =====
const SFX_KEY = 'brain_argos_cm_sfx_on';
let sfxOn = localStorage.getItem(SFX_KEY) !== 'false';
let audioCtx = null;

function ensureAudioCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
}

function playTone(freq, dur, type = 'sine', gainVal = 0.08, slideTo = null) {
  if (!sfxOn) return;
  try {
    ensureAudioCtx();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    }
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  } catch { }
}

const COLOR_NOTES = [523.25, 659.25, 783.99, 880.0];

function playPaintSound(colorId) {
  if (colorId === -1) {
    playTone(320, 0.09, 'sine', 0.06, 200);
    return;
  }
  const base = COLOR_NOTES[colorId % COLOR_NOTES.length];
  playTone(base, 0.14, 'triangle', 0.09, base * 1.03);
}

function playClearSound() {
  if (!sfxOn) return;
  playTone(523.25, 0.14, 'triangle', 0.09);
  setTimeout(() => playTone(659.25, 0.14, 'triangle', 0.09), 110);
  setTimeout(() => playTone(783.99, 0.24, 'sine', 0.1), 220);
}

const sfxBtn = document.getElementById('sfxBtn');
function updateSfxBtn() {
  sfxBtn.textContent = sfxOn ? '🔊' : '🔇';
  sfxBtn.classList.toggle('bgm-on', sfxOn);
}
function toggleSfx() {
  sfxOn = !sfxOn;
  localStorage.setItem(SFX_KEY, String(sfxOn));
  updateSfxBtn();
  if (sfxOn) playPaintSound(selectedColor);
}

// ===== 배경음악(bgm.mp3) 공용 코어 연결 =====
const bgmController = core.initBgm({
  audioId: 'bgmAudio',
  btnId: 'bgmBtn',
  volume: 0.35,
  errorMsg: '같은 폴더에 bgm.mp3 음원 파일을 넣으면 배경음악이 재생됩니다.'
});
function stopBgm() { bgmController.stop(); }
function startBgmAuto() { bgmController.startAuto(); }

// ===== 게임 설정 =====
const SIZE = 500;
const COLORS = [
  { id: 0, name: '빨강', hex: '#ef4444' },
  { id: 1, name: '파랑', hex: '#3b82f6' },
  { id: 2, name: '노랑', hex: '#f59e0b' },
  { id: 3, name: '초록', hex: '#10b981' },
];
const DIFF_CONFIG = {
  easy: { label: '9구역 입문', shortLabel: '입문', regions: 9, maxClues: 3 },
  normal: { label: '14구역 보통', shortLabel: '보통', regions: 14, maxClues: 5 },
  hard: { label: '20구역 도전', shortLabel: '도전', regions: 20, maxClues: 7 },
};

// ===== 상태 변수 =====
let currentDiff = 'easy';
let currentStageNum = 1;
let selectedColor = 0;
let polygons = [];
let centroids = [];
let neighbors = [];
let solution = [];
let targetCounts = [0, 0, 0, 0];
let fixed = [];
let playerBoard = [];
let history = [];
let elapsedMs = 0;
let timerStartPerf = 0;
let timerBaseMs = 0;
let timerInterval = null;
let isCleared = false;
let hintMode = false;
let hintUsedCount = 0;

function formatTime(ms) {
  return core.formatTime(ms);
}

function saveCurrentGame() {
  if (isCleared || !polygons.length) return;
  saveGameState(SAVE_KEY, {
    currentDiff,
    currentStageNum,
    polygons,
    centroids,
    neighbors,
    solution,
    targetCounts,
    fixed,
    playerBoard,
    history,
    elapsedMs,
    hintUsedCount
  });
}

function updateResumeUI() {
  const btn = document.getElementById('resumeBtn');
  const saved = loadGameState(SAVE_KEY);
  if (!saved || !saved.polygons || !saved.polygons.length || !DIFF_CONFIG[saved.currentDiff]) {
    btn.classList.add('hidden');
    return;
  }
  const cfg = DIFF_CONFIG[saved.currentDiff];
  const st = saved.currentStageNum || 1;
  document.getElementById('resumeTitle').textContent = `이어하기 · ${cfg.label} #${st}`;
  document.getElementById('resumeSub').textContent =
    `경과 ${formatTime(saved.elapsedMs || 0)} · 힌트 ${saved.hintUsedCount || 0}회`;
  btn.classList.remove('hidden');
}

function resumeSavedGame() {
  const saved = loadGameState(SAVE_KEY);
  if (!saved || !saved.polygons || !saved.polygons.length || !DIFF_CONFIG[saved.currentDiff]) {
    updateResumeUI();
    return;
  }
  stopTimer();
  isCleared = false;
  setHintMode(false);
  document.getElementById('clearModal').classList.remove('show');
  document.getElementById('rewardNote').classList.remove('show');
  setToast('');

  currentDiff = saved.currentDiff;
  currentStageNum = saved.currentStageNum || 1;
  polygons = saved.polygons;
  centroids = saved.centroids;
  neighbors = saved.neighbors;
  solution = saved.solution;
  targetCounts = saved.targetCounts;
  fixed = saved.fixed;
  playerBoard = saved.playerBoard;
  history = saved.history || [];
  elapsedMs = typeof saved.elapsedMs === 'number' ? saved.elapsedMs : 0;
  hintUsedCount = saved.hintUsedCount || 0;

  document.getElementById('diffChip').textContent = DIFF_CONFIG[currentDiff].label;
  document.getElementById('stageTitle').textContent = `#${currentStageNum}`;
  document.getElementById('uniqueBadge').textContent = '단일해';
  document.getElementById('appFrame').classList.add('wide');
  document.getElementById('selectScreen').style.display = 'none';
  document.getElementById('gameScreen').classList.add('active');

  renderBoard();
  renderCounts();
  renderPalette();
  updateFixedBadge();
  updateBestDisplay();
  renderOverviewCard();
  fetchStageAvg(currentDiff, currentStageNum);
  startTimer(elapsedMs);
  startBgmAuto();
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

  document.getElementById('progDiffLabel').textContent = `${cfg.shortLabel} 완주`;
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

// ===== 유틸: 다각형 무게중심 계산 =====
function getCentroid(poly) {
  let x = 0, y = 0, area = 0;
  for (let i = 0; i < poly.length - 1; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[i + 1];
    const f = x0 * y1 - x1 * y0;
    area += f;
    x += (x0 + x1) * f;
    y += (y0 + y1) * f;
  }
  area *= 0.5;
  if (Math.abs(area) < 1e-5) return [poly[0][0], poly[0][1]];
  return [x / (6 * area), y / (6 * area)];
}

function pointsClose(p1, p2, eps = 0.5) {
  return Math.hypot(p1[0] - p2[0], p1[1] - p2[1]) < eps;
}

function sharesEdge(polyA, polyB, minLen = 5) {
  for (let i = 0; i < polyA.length - 1; i++) {
    const a1 = polyA[i];
    const a2 = polyA[i + 1];
    if (Math.hypot(a1[0] - a2[0], a1[1] - a2[1]) < minLen) continue;
    for (let j = 0; j < polyB.length - 1; j++) {
      const b1 = polyB[j];
      const b2 = polyB[j + 1];
      if ((pointsClose(a1, b1) && pointsClose(a2, b2)) || (pointsClose(a1, b2) && pointsClose(a2, b1))) {
        return true;
      }
    }
  }
  return false;
}

// ===== 시드 기반 보로노이 맵 생성 =====
function generateVoronoiMap(n, rand) {
  let points = Array.from({ length: n }, () => [
    45 + rand() * (SIZE - 90),
    45 + rand() * (SIZE - 90),
  ]);

  let delaunay, voronoi;
  for (let iter = 0; iter < 3; iter++) {
    delaunay = d3.Delaunay.from(points);
    voronoi = delaunay.voronoi([0, 0, SIZE, SIZE]);
    points = points.map((_, i) => {
      const cell = voronoi.cellPolygon(i);
      return cell ? getCentroid(cell) : points[i];
    });
  }

  delaunay = d3.Delaunay.from(points);
  voronoi = delaunay.voronoi([0, 0, SIZE, SIZE]);

  polygons = [];
  centroids = [];
  for (let i = 0; i < n; i++) {
    const cell = voronoi.cellPolygon(i);
    polygons.push(cell);
    centroids.push(getCentroid(cell));
  }

  neighbors = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (sharesEdge(polygons[i], polygons[j], 5)) {
        neighbors[i].push(j);
        neighbors[j].push(i);
      }
    }
  }
}

function generateSolution(n, rand) {
  const sol = new Array(n).fill(-1);
  const maxPerColor = Math.ceil(n / 4);
  const counts = [0, 0, 0, 0];

  function isValid(idx, color) {
    if (counts[color] >= maxPerColor) return false;
    return neighbors[idx].every(nb => sol[nb] !== color);
  }

  function backtrack(idx) {
    if (idx === n) return true;
    const order = [0, 1, 2, 3].sort((a, b) => {
      if (counts[a] !== counts[b]) return counts[a] - counts[b];
      return rand() - 0.5;
    });
    for (const c of order) {
      if (isValid(idx, c)) {
        sol[idx] = c;
        counts[c]++;
        if (backtrack(idx + 1)) return true;
        sol[idx] = -1;
        counts[c]--;
      }
    }
    return false;
  }

  return backtrack(0) ? sol : null;
}

function countSolutions(boardState, countsLeft, limit = 2) {
  const n = boardState.length;
  let solutionsFound = 0;

  function pickNext() {
    let best = -1;
    let maxAdj = -1;
    for (let i = 0; i < n; i++) {
      if (boardState[i] !== -1) continue;
      const adjFilled = neighbors[i].filter(nb => boardState[nb] !== -1).length;
      if (adjFilled > maxAdj) {
        maxAdj = adjFilled;
        best = i;
      }
    }
    return best;
  }

  function dfs() {
    if (solutionsFound >= limit) return;
    const idx = pickNext();
    if (idx === -1) { solutionsFound++; return; }
    for (let c = 0; c < 4; c++) {
      if (countsLeft[c] <= 0) continue;
      if (neighbors[idx].some(nb => boardState[nb] === c)) continue;
      boardState[idx] = c;
      countsLeft[c]--;
      dfs();
      boardState[idx] = -1;
      countsLeft[c]++;
    }
  }

  dfs();
  return solutionsFound;
}

function updateFixedBadge() {
  const count = fixed.filter(Boolean).length;
  document.getElementById('fixedBadge').textContent = `🔒 고정 ${count}칸`;
}

// ===== 힌트 모드 제어 =====
function setHintMode(on) {
  hintMode = on;
  const hintBtn = document.getElementById('hintBtn');
  const boardSvg = document.getElementById('board');
  if (hintMode) {
    hintBtn.classList.add('active');
    boardSvg.classList.add('hint-cursor');
    setToast('힌트를 확인할 구역을 클릭하세요. (취소하려면 힌트 버튼 다시 클릭)', true);
  } else {
    hintBtn.classList.remove('active');
    boardSvg.classList.remove('hint-cursor');
  }
}

function toggleHintMode() {
  if (isCleared) return;
  if (!hintMode && getTokens() <= 0) {
    setToast('보유한 토큰이 부족합니다.');
    return;
  }
  if (hintMode) {
    setHintMode(false);
    setToast('');
  } else {
    setHintMode(true);
  }
}

function applyHintToCell(idx) {
  const tokens = getTokens();
  if (tokens <= 0) {
    setHintMode(false);
    setToast('보유한 토큰이 부족합니다.');
    return;
  }
  if (fixed[idx]) { setToast('이미 고정된 구역입니다.'); return; }
  if (playerBoard[idx] === solution[idx]) { setToast('이미 정답 색으로 칠해진 구역입니다.'); return; }

  playerBoard[idx] = solution[idx];
  fixed[idx] = true;
  hintUsedCount++;
  setTokens(tokens - 1);
  setHintMode(false);
  setToast('선택한 구역에 힌트를 적용해 고정했습니다. (토큰 -1)', true);
  updateFixedBadge();
  saveCurrentGame();
  renderBoard();
  renderCounts();
  checkClear();
}

// ===== 화면 전환 =====
function showSelectScreen() {
  stopTimer();
  stopBgm();
  setHintMode(false);
  if (!isCleared && polygons.length && document.getElementById('gameScreen').classList.contains('active')) {
    saveCurrentGame();
  }
  document.getElementById('clearModal').classList.remove('show');
  document.getElementById('gameScreen').classList.remove('active');
  document.getElementById('appFrame').classList.remove('wide');
  document.getElementById('selectScreen').style.display = 'flex';
  updateTokenDisplays();
  updateResumeUI();
  updateDiffProgress();
}

function startGame(diff) {
  currentDiff = diff;
  document.getElementById('diffChip').textContent = DIFF_CONFIG[diff].label;
  document.getElementById('appFrame').classList.add('wide');
  document.getElementById('selectScreen').style.display = 'none';
  document.getElementById('gameScreen').classList.add('active');
  loadStage(getNextUnclearedStage(diff, 1));
  startBgmAuto();
}

// ===== 시드 기반 스테이지 생성 =====
function loadStage(stageNum) {
  stopTimer();
  isCleared = false;
  hintUsedCount = 0;
  currentStageNum = stageNum;
  setHintMode(false);
  document.getElementById('clearModal').classList.remove('show');
  document.getElementById('rewardNote').classList.remove('show');
  setToast('');

  const { regions, maxClues } = DIFF_CONFIG[currentDiff];
  const rand = createSeededRandom(`coloring-map-v1:${currentDiff}:${stageNum}`);
  let bestResult = null;

  for (let attempt = 0; attempt < 30; attempt++) {
    generateVoronoiMap(regions, rand);
    const sol = generateSolution(regions, rand);
    if (!sol) continue;

    const counts = [0, 0, 0, 0];
    sol.forEach(c => counts[c]++);

    const board = [...sol];
    const isFixed = new Array(regions).fill(true);
    const left = [0, 0, 0, 0];

    const indices = Array.from({ length: regions }, (_, i) => i).sort(() => rand() - 0.5);
    for (const idx of indices) {
      const origColor = board[idx];
      board[idx] = -1;
      isFixed[idx] = false;
      left[origColor]++;

      if (countSolutions([...board], [...left], 2) > 1) {
        board[idx] = origColor;
        isFixed[idx] = true;
        left[origColor]--;
      }
    }

    const fixedCount = isFixed.filter(Boolean).length;
    if (!bestResult || fixedCount < bestResult.fixedCount) {
      bestResult = {
        polygons: [...polygons],
        centroids: [...centroids],
        neighbors: neighbors.map(arr => [...arr]),
        solution: sol,
        targetCounts: counts,
        fixed: isFixed,
        playerBoard: board,
        fixedCount,
      };
    }

    if (fixedCount <= maxClues) break;
  }

  polygons = bestResult.polygons;
  centroids = bestResult.centroids;
  neighbors = bestResult.neighbors;
  solution = bestResult.solution;
  targetCounts = bestResult.targetCounts;
  fixed = bestResult.fixed;
  playerBoard = bestResult.playerBoard;
  history = [];

  document.getElementById('stageTitle').textContent = `#${currentStageNum}`;
  document.getElementById('uniqueBadge').textContent = '단일해';

  renderBoard();
  renderCounts();
  renderPalette();
  updateFixedBadge();
  updateBestDisplay();
  renderOverviewCard();
  fetchStageAvg(currentDiff, currentStageNum);
  startTimer(0);
  saveCurrentGame();
}

// ===== 렌더링 =====
function renderBoard() {
  const svg = document.getElementById('board');
  svg.innerHTML = '';

  const conflicts = new Set();
  for (let i = 0; i < playerBoard.length; i++) {
    if (playerBoard[i] === -1) continue;
    for (const nb of neighbors[i]) {
      if (playerBoard[nb] === playerBoard[i]) {
        conflicts.add(i);
        conflicts.add(nb);
      }
    }
  }

  polygons.forEach((poly, i) => {
    const pointsStr = poly.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    el.setAttribute('points', pointsStr);
    el.setAttribute('fill', playerBoard[i] === -1 ? '#1e293b' : COLORS[playerBoard[i]].hex);
    el.setAttribute('class', fixed[i] ? 'cell-poly fixed' : 'cell-poly');
    el.addEventListener('click', () => onCellClick(i));
    svg.appendChild(el);
  });

  conflicts.forEach(i => {
    const pointsStr = polygons[i].map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    const overlay = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    overlay.setAttribute('points', pointsStr);
    overlay.setAttribute('class', 'conflict-overlay');
    svg.appendChild(overlay);
  });

  polygons.forEach((_, i) => {
    if (!fixed[i]) return;
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', centroids[i][0]);
    text.setAttribute('y', centroids[i][1]);
    text.setAttribute('class', 'lock-icon');
    text.textContent = '🔒';
    svg.appendChild(text);
  });
}

function renderCounts() {
  const bar = document.getElementById('countsBar');
  const used = [0, 0, 0, 0];
  playerBoard.forEach(c => { if (c !== -1) used[c]++; });

  bar.innerHTML = '';
  COLORS.forEach(c => {
    const left = targetCounts[c.id] - used[c.id];
    const pill = document.createElement('div');
    pill.className = 'count-pill';
    if (left === 0) pill.classList.add('zero');
    if (left < 0) pill.classList.add('over');
    pill.innerHTML = `<span class="dot" style="background:${c.hex}"></span><span>${left}</span>`;
    bar.appendChild(pill);
  });
}

function renderPalette() {
  const pal = document.getElementById('palette');
  pal.innerHTML = '';
  COLORS.forEach(c => {
    const btn = document.createElement('button');
    btn.className = 'swatch' + (selectedColor === c.id ? ' active' : '');
    btn.style.background = c.hex;
    btn.textContent = c.name;
    btn.addEventListener('click', () => {
      selectedColor = c.id;
      if (hintMode) setHintMode(false);
      setToast('');
      renderPalette();
    });
    pal.appendChild(btn);
  });
}

// ===== 상호작용 =====
function onCellClick(idx) {
  if (isCleared) return;
  if (hintMode) { applyHintToCell(idx); return; }
  if (fixed[idx]) { setToast('자물쇠 구역은 수정할 수 없습니다.'); return; }
  setToast('');
  const prev = playerBoard[idx];
  const next = prev === selectedColor ? -1 : selectedColor;
  if (prev === next) return;

  history.push({ idx, prev });
  playerBoard[idx] = next;
  playPaintSound(next);
  saveCurrentGame();
  renderBoard();
  renderCounts();
  checkClear();
}

function undo() {
  if (isCleared || history.length === 0) return;
  if (hintMode) setHintMode(false);
  const last = history.pop();
  playerBoard[last.idx] = last.prev;
  setToast('');
  saveCurrentGame();
  renderBoard();
  renderCounts();
}

function resetBoard() {
  if (isCleared) return;
  if (hintMode) setHintMode(false);
  for (let i = 0; i < playerBoard.length; i++) {
    if (!fixed[i]) playerBoard[i] = -1;
  }
  history = [];
  setToast('');
  saveCurrentGame();
  renderBoard();
  renderCounts();
}

// ===== 클리어 판정 + 기록 저장 + 도전 무힌트 일일 보상 =====
function checkClear() {
  if (playerBoard.some(c => c === -1)) return;
  for (let i = 0; i < playerBoard.length; i++) {
    if (neighbors[i].some(nb => playerBoard[nb] === playerBoard[i])) return;
  }
  const used = [0, 0, 0, 0];
  playerBoard.forEach(c => used[c]++);
  if (!used.every((u, i) => u === targetCounts[i])) return;

  isCleared = true;
  elapsedMs = timerBaseMs + (performance.now() - timerStartPerf);
  stopTimer();
  clearGameState(SAVE_KEY);
  updateResumeUI();
  setHintMode(false);
  playClearSound();

  if (hintUsedCount === 0) markNoHintMap(currentDiff, currentStageNum);

  const rewardEl = document.getElementById('rewardNote');
  rewardEl.classList.remove('show');
  if (currentDiff === 'hard' && hintUsedCount === 0) {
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

  document.getElementById('clearMapText').textContent = `${DIFF_CONFIG[currentDiff].label} #${currentStageNum} 구역을 완성했습니다.`;
  document.getElementById('clearTimeText').textContent = formatTime(elapsedMs);
  document.getElementById('clearHintText').textContent = `${hintUsedCount}회`;
  document.getElementById('clearBestText').textContent = formatTime(bestMs);
  document.getElementById('clearModal').classList.add('show');
}

// ===== 0.1초 타이머 =====
function startTimer(baseMs = 0) {
  stopTimer();
  elapsedMs = baseMs;
  timerBaseMs = baseMs;
  timerStartPerf = performance.now();
  document.getElementById('timer').textContent = formatTime(elapsedMs);

  timerInterval = setInterval(() => {
    if (isCleared) { stopTimer(); return; }
    elapsedMs = timerBaseMs + (performance.now() - timerStartPerf);
    document.getElementById('timer').textContent = formatTime(elapsedMs);
  }, 100);
}

function stopTimer() {
  if (timerInterval !== null) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function setToast(msg, isHint = false) {
  if (typeof window.baShareToast === 'function' && msg) {
    window.baShareToast(msg);
  }
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('hint-active', isHint);
}

// ===== 이벤트 연결 =====
document.querySelectorAll('.diff-row').forEach(card => {
  card.addEventListener('click', () => startGame(card.dataset.diff));
});

sfxBtn.addEventListener('click', toggleSfx);
updateSfxBtn();
document.getElementById('resumeBtn').addEventListener('click', resumeSavedGame);
document.getElementById('backBtn').addEventListener('click', showSelectScreen);
document.getElementById('modalDiffBtn').addEventListener('click', showSelectScreen);
document.getElementById('undoBtn').addEventListener('click', undo);
document.getElementById('resetBtn').addEventListener('click', resetBoard);
document.getElementById('hintBtn').addEventListener('click', toggleHintMode);
document.getElementById('newBtn').addEventListener('click', () => loadStage(getNextUnclearedStage(currentDiff, currentStageNum + 1)));
document.getElementById('nextPuzzleBtn').addEventListener('click', () => loadStage(getNextUnclearedStage(currentDiff, currentStageNum + 1)));
document.getElementById('shareResultBtn').addEventListener('click', () => {
  const cfg = DIFF_CONFIG[currentDiff] || DIFF_CONFIG.easy;
  if (typeof baShare === 'function') {
    baShare({
      title: '컬러링맵 클리어!',
      text: `난이도: ${cfg.label} #${currentStageNum} · 기록: ${document.getElementById('clearTimeText').textContent} · 힌트: ${hintUsedCount}회`
    });
  }
});

window.addEventListener('beforeunload', () => {
  stopBgm();
  if (!isCleared && document.getElementById('gameScreen').classList.contains('active')) {
    saveCurrentGame();
  }
});

// ===== 초기화 =====
updateTokenDisplays();
updateResumeUI();
updateDiffProgress();
renderOverviewCard();