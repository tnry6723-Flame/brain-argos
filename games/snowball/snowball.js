// snowball.js — 스노우볼 (ba-puzzle-core.js 100% 연동)
const core = window.BrainArgosCore;

const GAME_ID = 'snowball';
const DAILY_REWARD_KEY = 'brain_argos_sb2_hard_reward_date';
const SAVE_KEY = 'brain_argos_sb2_save';
const STATS_KEY = 'brain_argos_sb2_stats';
const STAGE_STORAGE_KEY = 'brain_argos_sb2_stage_progress_v1';

const FALLBACK_DIFFS = {
  easy: { label: '5×5 입문', size: 5, totalStages: 100, rewardOnNoHint: false, minTurns: 2, maxTurns: 3, fireCount: 0, extraSnow: 4, rockCount: 0 },
  normal: { label: '6×6 보통', size: 6, totalStages: 100, rewardOnNoHint: false, minTurns: 4, maxTurns: 5, fireCount: 2, extraSnow: 7, rockCount: 3 },
  hard: { label: '7×7 도전', size: 7, totalStages: 100, rewardOnNoHint: true, minTurns: 6, maxTurns: 8, fireCount: 4, extraSnow: 11, rockCount: 6 }
};

// 공동주방 모듈 연결
const stageSystem = core.createStageSystem({
  gameId: GAME_ID,
  storageKey: STAGE_STORAGE_KEY,
  fallbackDiffs: FALLBACK_DIFFS
});
const timer = core.createTimer({ displayId: 'timerEl', intervalMs: 250 });
const sidebar = core.createSidebarController({
  gameId: GAME_ID,
  diffNameMap: { easy: '입문 완주', normal: '보통 완주', hard: '도전 완주' }
});
const bgmController = core.initBgm({
  audioId: 'bgmAudio',
  btnId: 'bgmBtn',
  volume: 0.35,
  errorMsg: '같은 폴더에 bgm.mp3 음원 파일을 넣으면 배경음악이 재생됩니다.'
});

const getTokens = () => core.getTokens();
function setTokens(n) {
  core.setTokens(n);
  updateTokenUI();
}
function showToast(msg) { core.showToast(msg); }
function saveGameState(data) { core.saveJson(SAVE_KEY, data); }
function loadGameState() { return core.loadJson(SAVE_KEY); }
function clearGameState() { core.removeJson(SAVE_KEY); }
function stopBgm() { bgmController.stop(); }
function startBgmAuto() { bgmController.startAuto(); }

function getNextUnclearedStage(diff, fromStage = 1) {
  const total = stageSystem.getTotalStages(diff);
  const prog = stageSystem.loadProgress();
  const clearedSet = new Set(prog?.diffs?.[diff]?.cleared || []);
  for (let i = 0; i < total; i++) {
    const s = ((fromStage - 1 + i) % total) + 1;
    if (!clearedSet.has(s)) return s;
  }
  return ((fromStage - 1) % total) + 1;
}

// ====== 시드 기반 결정적 난수 (스테이지 번호별 고정 맵) ======
function createSeededRng(seedStr) {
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

function randIntRng(rng, min, max) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function shuffleWithRng(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// 방향 상수: 0=위, 1=오른쪽, 2=아래, 3=왼쪽
const DR = [-1, 0, 1, 0];
const DC = [0, 1, 0, -1];
const DIR_ARROW = ['↑', '→', '↓', '←'];

function reflectSlash(dir) { return [1, 0, 3, 2][dir]; }     // '/'
function reflectBackslash(dir) { return [3, 2, 1, 0][dir]; } // '\'
function getRampType(inDir, outDir) {
  if (reflectSlash(inDir) === outDir) return '/';
  if (reflectBackslash(inDir) === outDir) return '\\';
  return null;
}

const SVG_SLASH = `
  <svg class="ramp-svg" viewBox="0 0 64 64" aria-label="/ 경사판">
    <rect x="4" y="4" width="56" height="56" rx="10" fill="rgba(59,130,246,0.12)" stroke="rgba(96,165,250,0.35)" stroke-width="1.5"/>
    <line x1="12" y1="52" x2="52" y2="12" stroke="#1e3a8a" stroke-width="12" stroke-linecap="round"/>
    <line x1="12" y1="52" x2="52" y2="12" stroke="#60a5fa" stroke-width="7" stroke-linecap="round"/>
    <line x1="14" y1="50" x2="50" y2="14" stroke="#dbeafe" stroke-width="2" stroke-linecap="round"/>
  </svg>`;

const SVG_BACKSLASH = `
  <svg class="ramp-svg" viewBox="0 0 64 64" aria-label="\\ 경사판">
    <rect x="4" y="4" width="56" height="56" rx="10" fill="rgba(245,158,11,0.12)" stroke="rgba(251,191,36,0.35)" stroke-width="1.5"/>
    <line x1="12" y1="12" x2="52" y2="52" stroke="#78350f" stroke-width="12" stroke-linecap="round"/>
    <line x1="12" y1="12" x2="52" y2="52" stroke="#f59e0b" stroke-width="7" stroke-linecap="round"/>
    <line x1="14" y1="14" x2="50" y2="50" stroke="#fef3c7" stroke-width="2" stroke-linecap="round"/>
  </svg>`;

const SVG_ROCK = `
  <svg class="rock-svg" viewBox="0 0 64 64" aria-label="바위 장애물">
    <polygon points="8,46 15,21 33,10 51,19 57,44 39,54 18,53" fill="#475569" stroke="#94a3b8" stroke-width="2.5" stroke-linejoin="round"/>
    <polygon points="15,21 33,10 38,32 18,39" fill="#64748b"/>
    <polygon points="33,10 51,19 46,35 38,32" fill="#334155"/>
    <polygon points="18,39 38,32 39,54 18,53" fill="#1e293b"/>
  </svg>`;

const SVG_SNOWMAN = `
  <svg class="snowman-sprite" viewBox="0 0 64 64" aria-label="완성된 눈사람">
    <circle cx="32" cy="45" r="15" fill="#f8fafc" stroke="#93c5fd" stroke-width="2"/>
    <circle cx="32" cy="25" r="10.5" fill="#ffffff" stroke="#93c5fd" stroke-width="2"/>
    <rect x="22" y="32" width="20" height="5" rx="2.5" fill="#ef4444"/>
    <rect x="35" y="34" width="5" height="10" rx="2" fill="#dc2626"/>
    <rect x="20" y="14" width="24" height="3.5" rx="1.5" fill="#1e293b"/>
    <rect x="24" y="5" width="16" height="10" rx="2" fill="#334155"/>
    <rect x="24" y="11.5" width="16" height="2.5" fill="#f59e0b"/>
    <circle cx="28.5" cy="23.5" r="1.5" fill="#0f172a"/>
    <circle cx="35.5" cy="23.5" r="1.5" fill="#0f172a"/>
    <polygon points="32,26 40,27.5 32,29" fill="#f97316"/>
    <circle cx="32" cy="42" r="1.8" fill="#1e293b"/>
    <circle cx="32" cy="48" r="1.8" fill="#1e293b"/>
  </svg>`;

document.getElementById('modalSnowman').innerHTML = SVG_SNOWMAN;

function generatePuzzle(diff, stageNum) {
  const cfg = stageSystem.getDiffConfig()[diff] || FALLBACK_DIFFS[diff];
  const n = cfg.size;
  const rng = createSeededRng(`snowball-v3-${diff}-${stageNum}`);

  for (let attempt = 0; attempt < 3000; attempt++) {
    const targetTurns = randIntRng(rng, cfg.minTurns, cfg.maxTurns);
    const startDir = randIntRng(rng, 0, 3);
    const start = [randIntRng(rng, 0, n - 1), randIntRng(rng, 0, n - 1)];

    const visited = Array.from({ length: n }, () => Array(n).fill(false));
    const solutionRamps = {};
    const pathCells = [start];
    visited[start[0]][start[1]] = true;

    let curR = start[0], curC = start[1], curDir = startDir;
    let turns = 0;
    let ok = true;

    for (let t = 0; t <= targetTurns; t++) {
      const isLast = (t === targetTurns);
      const validSteps = [];
      for (let step = 1; step <= n - 1; step++) {
        const nr = curR + DR[curDir] * step;
        const nc = curC + DC[curDir] * step;
        if (nr < 0 || nr >= n || nc < 0 || nc >= n) break;
        if (visited[nr][nc]) break;
        validSteps.push(step);
      }
      if (!validSteps.length) { ok = false; break; }

      const stepLen = validSteps[randIntRng(rng, 0, validSteps.length - 1)];
      for (let s = 1; s <= stepLen; s++) {
        curR += DR[curDir];
        curC += DC[curDir];
        visited[curR][curC] = true;
        pathCells.push([curR, curC]);
      }

      if (!isLast) {
        const nextDirs = [curDir === 0 || curDir === 2 ? 1 : 0, curDir === 0 || curDir === 2 ? 3 : 2];
        const usable = nextDirs.filter(d => {
          const nr = curR + DR[d];
          const nc = curC + DC[d];
          return nr >= 0 && nr < n && nc >= 0 && nc < n && !visited[nr][nc];
        });
        if (!usable.length) { ok = false; break; }
        const nextDir = usable[randIntRng(rng, 0, usable.length - 1)];
        solutionRamps[`${curR},${curC}`] = getRampType(curDir, nextDir);
        curDir = nextDir;
        turns++;
      }
    }

    if (!ok || turns < cfg.minTurns || pathCells.length < 4) continue;

    const goal = [curR, curC];
    const tiles = Array.from({ length: n }, () => Array(n).fill('empty'));
    const straightCells = pathCells.slice(1, -1).filter(([r, c]) => !solutionRamps[`${r},${c}`]);

    let ballSizeSim = 1;
    let firesPlaced = 0;

    for (const [r, c] of straightCells) {
      if (firesPlaced < cfg.fireCount && ballSizeSim >= 2 && rng() < 0.32) {
        tiles[r][c] = 'fire';
        ballSizeSim--;
        firesPlaced++;
      } else {
        tiles[r][c] = 'snow';
        ballSizeSim++;
      }
    }

    if (ballSizeSim < 1) continue;
    const targetSize = ballSizeSim;

    const unvisited = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!visited[r][c]) unvisited.push([r, c]);
      }
    }
    shuffleWithRng(unvisited, rng);

    let rocks = 0;
    let extra = 0;
    for (const [r, c] of unvisited) {
      if (rocks < cfg.rockCount) {
        tiles[r][c] = 'rock';
        rocks++;
      } else if (extra < cfg.extraSnow) {
        tiles[r][c] = (cfg.fireCount > 0 && rng() < 0.35) ? 'fire' : 'snow';
        extra++;
      } else {
        break;
      }
    }

    return {
      diff,
      stageNum,
      label: cfg.label,
      size: n,
      start,
      startDir,
      goal,
      targetSize,
      tiles,
      solutionRamps,
      maxRamps: Object.keys(solutionRamps).length
    };
  }

  return {
    diff,
    stageNum,
    label: cfg.label,
    size: n,
    start: [0, 0],
    startDir: 1,
    goal: [n - 1, n - 1],
    targetSize: 3,
    tiles: Array.from({ length: n }, (_, r) =>
      Array.from({ length: n }, (_, c) => ((r === 0 && c === 1) || (r === 2 && c === n - 2) ? 'snow' : 'empty'))
    ),
    solutionRamps: { [`0,${n - 1}`]: '\\', [`2,${n - 1}`]: '/', [`2,2`]: '\\', [`${n - 1},2`]: '/' },
    maxRamps: 4
  };
}

// ====== 게임 상태 ======
let currentDiff = 'easy';
let currentStage = 1;
let puzzle = null;
let size = 5;
let ramps = {};
let lockedHints = {};
let isRolling = false;
let hasFailed = false;
let rollTimer = null;
let ballPos = null;
let ballSize = 1;
let trailSet = new Set();
let meltedSet = new Set();
let hintsUsed = 0;
let cleared = false;

const introView = document.getElementById('introView');
const gameView = document.getElementById('gameView');
const gridEl = document.getElementById('grid');
const modePill = document.getElementById('modePill');
const rampsUsedEl = document.getElementById('rampsUsedEl');
const rampsMaxEl = document.getElementById('rampsMaxEl');
const targetSizeEl = document.getElementById('targetSizeEl');
const curSizeEl = document.getElementById('curSizeEl');
const rollBtn = document.getElementById('rollBtn');
const hintBtn = document.getElementById('hintBtn');
const clearModal = document.getElementById('clearModal');

function loadStats() {
  const saved = core.loadJson(STATS_KEY);
  const bestMsByDiff = (saved && saved.bestMsByDiff && typeof saved.bestMsByDiff === 'object')
    ? saved.bestMsByDiff
    : { easy: null, normal: null, hard: null };
  return {
    bestMsByDiff: {
      easy: typeof bestMsByDiff.easy === 'number' ? bestMsByDiff.easy : null,
      normal: typeof bestMsByDiff.normal === 'number' ? bestMsByDiff.normal : null,
      hard: typeof bestMsByDiff.hard === 'number' ? bestMsByDiff.hard : null
    },
    noHintClears: Number(saved && saved.noHintClears) || 0
  };
}

function recordClearStat(diff, elapsedMs, usedHints) {
  const stats = loadStats();
  const prevBest = stats.bestMsByDiff[diff];
  if (prevBest === null || elapsedMs < prevBest) {
    stats.bestMsByDiff[diff] = Math.floor(elapsedMs);
  }
  if (usedHints === 0) {
    stats.noHintClears += 1;
  }
  core.saveJson(STATS_KEY, stats);
}

function syncSidebar(isPlaying) {
  const prog = stageSystem.loadProgress();
  const entry = prog?.diffs?.[currentDiff] || { maxUnlocked: 1, cleared: [] };
  sidebar.render({
    isPlaying,
    diffKey: currentDiff,
    stageNum: currentStage,
    totalStages: stageSystem.getTotalStages(currentDiff),
    clearedCount: entry.cleared.length,
    maxUnlocked: entry.maxUnlocked,
    stats: loadStats()
  });
}

function updateTokenUI() {
  core.updateTokenUI();
  if (hintBtn) hintBtn.disabled = cleared || isRolling || getTokens() <= 0;
}

function updateRollButton() {
  if (hasFailed) {
    rollBtn.textContent = '다시하기 ↺';
    rollBtn.classList.add('retry-mode');
  } else {
    rollBtn.textContent = '굴리기 ▶';
    rollBtn.classList.remove('retry-mode');
  }
  rollBtn.disabled = isRolling || cleared;
}

function resetBallPosition() {
  stopRolling();
  hasFailed = false;
  ballPos = null;
  ballSize = 1;
  trailSet.clear();
  meltedSet.clear();
  updateRollButton();
  updateTokenUI();
  render();
}

function saveCurrentGame() {
  if (cleared || !puzzle) return;
  saveGameState({
    seedVersion: 'snowball-v3',
    currentDiff, currentStage, puzzle, size, ramps, lockedHints, hintsUsed,
    elapsedMs: timer.getElapsedMs()
  });
}

function updateResumeUI() {
  const btn = document.getElementById('resumeBtn');
  const saved = loadGameState();
  if (!saved || !saved.puzzle || saved.seedVersion !== 'snowball-v3') {
    btn.classList.add('hidden');
    return;
  }
  const st = stageSystem.normalizeStage(saved, saved.currentDiff);
  document.getElementById('resumeTitle').textContent = `이어하기 · ${saved.puzzle.label} #${st}`;
  document.getElementById('resumeSub').textContent =
    `경과 ${core.formatTime(saved.elapsedMs || 0)} · 배치 ${Object.keys(saved.ramps || {}).length}/${saved.puzzle.maxRamps}`;
  btn.classList.remove('hidden');
}

function resumeSavedGame() {
  const saved = loadGameState();
  if (!saved || !saved.puzzle || saved.seedVersion !== 'snowball-v3') {
    updateResumeUI();
    return;
  }
  stopRolling();
  timer.stop();
  cleared = false;
  hasFailed = false;
  clearModal.classList.remove('show');

  currentDiff = saved.currentDiff;
  currentStage = stageSystem.normalizeStage(saved, currentDiff);
  puzzle = saved.puzzle;
  size = saved.size;
  ramps = saved.ramps || {};
  lockedHints = saved.lockedHints || {};
  hintsUsed = saved.hintsUsed || 0;
  ballPos = null;
  ballSize = 1;
  trailSet.clear();
  meltedSet.clear();

  modePill.textContent = puzzle.label;
  modePill.className = `mode-pill ${currentDiff}`;
  introView.classList.add('hidden');
  gameView.classList.remove('hidden');
  syncSidebar(true);
  updateRollButton();
  updateTokenUI();

  timer.start(saved.elapsedMs || 0);
  render();
  startBgmAuto();
}

function startNewPuzzle(diff, stageNum = null) {
  stopRolling();
  timer.stop();
  currentDiff = diff;
  currentStage = stageNum !== null ? stageNum : getNextUnclearedStage(diff, 1);
  puzzle = generatePuzzle(diff, currentStage);
  size = puzzle.size;
  ramps = {};
  lockedHints = {};
  hintsUsed = 0;
  cleared = false;
  hasFailed = false;
  ballPos = null;
  ballSize = 1;
  trailSet.clear();
  meltedSet.clear();
  clearModal.classList.remove('show');

  modePill.textContent = puzzle.label;
  modePill.className = `mode-pill ${currentDiff}`;
  introView.classList.add('hidden');
  gameView.classList.remove('hidden');
  syncSidebar(true);
  updateRollButton();
  updateTokenUI();

  timer.start(0);
  render();
  saveCurrentGame();
  startBgmAuto();
}

function stopRolling() {
  isRolling = false;
  if (rollTimer) { clearTimeout(rollTimer); rollTimer = null; }
  updateRollButton();
}

function failRun(message) {
  hasFailed = true;
  stopRolling();
  updateTokenUI();
  render();
  showToast(message);
}

function toggleRamp(r, c) {
  if (cleared || isRolling) return;
  const key = `${r},${c}`;
  if (lockedHints[key]) return;
  if (r === puzzle.start[0] && c === puzzle.start[1]) return;
  if (r === puzzle.goal[0] && c === puzzle.goal[1]) return;
  if (puzzle.tiles[r][c] !== 'empty') return;

  hasFailed = false;
  trailSet.clear();
  meltedSet.clear();
  ballPos = null;
  ballSize = 1;

  const cur = ramps[key];
  if (!cur) {
    if (Object.keys(ramps).length >= puzzle.maxRamps) {
      showToast(`경사판은 최대 ${puzzle.maxRamps}개까지 놓을 수 있습니다!`);
      return;
    }
    ramps[key] = '/';
  } else if (cur === '/') {
    ramps[key] = '\\';
  } else {
    delete ramps[key];
  }

  updateRollButton();
  saveCurrentGame();
  render();
}

function handleRollButtonClick() {
  if (cleared || isRolling) return;
  if (hasFailed) {
    resetBallPosition();
    return;
  }
  runSimulation();
}

function runSimulation() {
  if (cleared || isRolling) return;
  isRolling = true;
  hasFailed = false;
  updateRollButton();
  hintBtn.disabled = true;
  trailSet.clear();
  meltedSet.clear();

  let r = puzzle.start[0];
  let c = puzzle.start[1];
  let dir = puzzle.startDir;
  ballSize = 1;
  ballPos = [r, c];
  trailSet.add(`${r},${c}`);
  const hitRamps = new Set();
  render();

  let steps = 0;
  const maxSteps = size * size * 2;

  function tick() {
    if (!isRolling) return;
    steps++;
    const nr = r + DR[dir];
    const nc = c + DC[dir];

    if (nr < 0 || nr >= size || nc < 0 || nc >= size || steps > maxSteps) {
      failRun('보드 밖으로 벗어났습니다! 다시하기를 눌러 조정해 보세요.');
      return;
    }

    r = nr;
    c = nc;
    ballPos = [r, c];
    const key = `${r},${c}`;
    trailSet.add(key);

    if (r === puzzle.goal[0] && c === puzzle.goal[1]) {
      const placedCount = Object.keys(ramps).length;
      if (ballSize !== puzzle.targetSize) {
        failRun(`도착했지만 크기가 다릅니다! (현재 ${ballSize} / 목표 ${puzzle.targetSize})`);
        return;
      }
      if (placedCount < puzzle.maxRamps) {
        failRun(`크기는 맞았지만 경사판을 모두 사용해야 합니다! (${placedCount} / ${puzzle.maxRamps})`);
        return;
      }
      if (hitRamps.size < puzzle.maxRamps) {
        failRun(`배치한 모든 경사판을 통과해야 합니다! (통과 ${hitRamps.size} / ${puzzle.maxRamps})`);
        return;
      }

      cleared = true;
      hasFailed = false;
      stopRolling();
      timer.stop();
      const elapsedMs = timer.getElapsedMs();
      const elapsed = core.formatTime(elapsedMs);

      clearGameState();
      stageSystem.recordStageClear(currentDiff, currentStage);
      stageSystem.updateDifficultyStageUI();
      recordClearStat(currentDiff, elapsedMs, hintsUsed);
      syncSidebar(true);
      updateResumeUI();
      render();

      if (window.BrainArgosRecords) {
        const clearedStageKey = `${currentDiff}_${currentStage}`;
        if (typeof window.BrainArgosRecords.submitDiffAvg === 'function') {
          window.BrainArgosRecords.submitDiffAvg(GAME_ID, clearedStageKey, elapsedMs)
            .then(() => sidebar.refreshAvg(currentDiff, currentStage, true))
            .catch(() => { });
        }
        if (typeof window.BrainArgosRecords.syncPuzzleStats === 'function') {
          window.BrainArgosRecords.syncPuzzleStats(GAME_ID, loadStats())
            .then((syncRes) => {
              if (syncRes && syncRes.ok && syncRes.stats) {
                core.saveJson(STATS_KEY, syncRes.stats);
                syncSidebar(true);
              }
            })
            .catch(() => { });
        }
      }

      let rewardMsg = '';
      if (currentDiff === 'hard' && hintsUsed === 0) {
        const gotReward = core.grantDailyReward(
          DAILY_REWARD_KEY,
          1,
          '7×7 도전 무힌트 보상! 토큰 ◈1개가 지급되었습니다.'
        );
        if (gotReward) {
          updateTokenUI();
          rewardMsg = ' (+토큰 ◈1 획득!)';
        }
      }
      document.getElementById('modalSub').textContent = `#${currentStage} · 정확한 크기(${puzzle.targetSize})로 눈사람이 완성되었습니다.${rewardMsg}`;
      document.getElementById('modalTime').textContent = elapsed;
      document.getElementById('modalHints').textContent = `${hintsUsed}회`;
      setTimeout(() => clearModal.classList.add('show'), 450);
      return;
    }

    const tile = puzzle.tiles[r][c];
    if (tile === 'snow' && !meltedSet.has(key)) {
      ballSize += 1;
      meltedSet.add(key);
    } else if (tile === 'fire') {
      ballSize -= 1;
      if (ballSize <= 0) {
        failRun('화덕에서 눈덩이가 모두 녹아버렸습니다! 다시하기를 눌러 보세요.');
        return;
      }
    } else if (tile === 'rock') {
      failRun('바위에 부딪혔습니다! 다시하기를 눌러 경사판을 조정해 보세요.');
      return;
    }

    if (ramps[key] === '/') {
      hitRamps.add(key);
      dir = reflectSlash(dir);
    } else if (ramps[key] === '\\') {
      hitRamps.add(key);
      dir = reflectBackslash(dir);
    }

    render();
    rollTimer = setTimeout(tick, 180);
  }

  rollTimer = setTimeout(tick, 180);
}

function useHint() {
  if (cleared || isRolling || !puzzle) return;
  const tokens = getTokens();
  if (tokens <= 0) {
    showToast('토큰이 부족합니다.');
    return;
  }

  if (hasFailed) {
    resetBallPosition();
  }

  const entries = Object.entries(puzzle.solutionRamps);
  for (const [key, correctType] of entries) {
    if (ramps[key] !== correctType) {
      if (!ramps[key] && Object.keys(ramps).length >= puzzle.maxRamps) {
        const removable = Object.keys(ramps).find(k => !lockedHints[k] && puzzle.solutionRamps[k] !== ramps[k]);
        if (removable) delete ramps[removable];
      }
      ramps[key] = correctType;
      lockedHints[key] = true;
      hintsUsed++;
      setTokens(tokens - 1);
      saveCurrentGame();
      render();
      showToast('정답 경사판 1개가 금빛으로 고정되었습니다!');
      return;
    }
  }
  showToast('모든 경사판이 이미 올바르게 배치되어 있습니다! [굴리기 ▶]를 눌러보세요.');
}

function render() {
  gridEl.innerHTML = '';
  gridEl.style.gridTemplateColumns = `repeat(${size}, 1fr)`;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const key = `${r},${c}`;
      const isStart = r === puzzle.start[0] && c === puzzle.start[1];
      const isGoal = r === puzzle.goal[0] && c === puzzle.goal[1];
      const tile = puzzle.tiles[r][c];
      const ramp = ramps[key];

      const cell = document.createElement('div');
      cell.className = 'cell';

      if (trailSet.has(key)) cell.classList.add('trail');

      if (isStart) {
        cell.classList.add('start');
        cell.innerHTML = `<span class="start-dir-badge">${DIR_ARROW[puzzle.startDir]}</span>`;
        if (!ballPos && !isRolling && !cleared) {
          const ball = document.createElement('div');
          ball.className = 'snowball-sprite';
          ball.style.width = '50%';
          ball.style.height = '50%';
          ball.style.fontSize = '13px';
          ball.textContent = '1';
          cell.appendChild(ball);
        }
      } else if (isGoal) {
        cell.classList.add('goal');
        if (cleared) {
          cell.classList.add('snowman-done');
          cell.innerHTML = SVG_SNOWMAN;
        } else {
          cell.innerHTML = `<div class="goal-wrap"><span class="goal-flag">🚩</span><span class="goal-num">${puzzle.targetSize}</span></div>`;
        }
      } else if (tile === 'snow') {
        cell.classList.add('snow');
        if (meltedSet.has(key)) cell.classList.add('melted');
        else cell.innerHTML = `<span class="snow-flake">❄️</span>`;
      } else if (tile === 'fire') {
        cell.classList.add('fire');
        cell.innerHTML = `<span style="font-size:19px;">🔥</span>`;
      } else if (tile === 'rock') {
        cell.classList.add('rock');
        cell.innerHTML = SVG_ROCK;
      } else {
        cell.classList.add('placeable');
        if (lockedHints[key]) cell.classList.add('locked-hint');
        if (ramp === '/') cell.innerHTML = SVG_SLASH;
        else if (ramp === '\\') cell.innerHTML = SVG_BACKSLASH;
        cell.addEventListener('click', () => toggleRamp(r, c));
      }

      if (ballPos && ballPos[0] === r && ballPos[1] === c && !cleared) {
        const ball = document.createElement('div');
        ball.className = 'snowball-sprite';
        const pct = Math.min(82, 42 + ballSize * 7);
        ball.style.width = `${pct}%`;
        ball.style.height = `${pct}%`;
        ball.style.fontSize = `${Math.min(18, 12 + ballSize)}px`;
        ball.textContent = ballSize;
        cell.appendChild(ball);
      }

      gridEl.appendChild(cell);
    }
  }

  const used = Object.keys(ramps).length;
  rampsUsedEl.textContent = used;
  rampsMaxEl.textContent = puzzle.maxRamps;
  rampsUsedEl.className = used === puzzle.maxRamps ? 'match' : '';
  targetSizeEl.textContent = puzzle.targetSize;
  curSizeEl.textContent = ballSize;
  curSizeEl.className = ballSize === puzzle.targetSize ? 'match' : '';
}

function showIntro() {
  stopRolling();
  stopBgm();
  timer.stop();
  clearModal.classList.remove('show');
  if (!cleared && puzzle && !gameView.classList.contains('hidden')) saveCurrentGame();
  gameView.classList.add('hidden');
  introView.classList.remove('hidden');
  syncSidebar(false);
  updateTokenUI();
  stageSystem.updateDifficultyStageUI();
  updateResumeUI();
}

document.querySelectorAll('.diff-card').forEach(card => {
  card.addEventListener('click', () => startNewPuzzle(card.dataset.diff));
});
document.getElementById('resumeBtn').addEventListener('click', resumeSavedGame);
document.getElementById('backBtn').addEventListener('click', showIntro);
document.getElementById('modalBackBtn').addEventListener('click', showIntro);
document.getElementById('newBtn').addEventListener('click', () => {
  const nextStage = getNextUnclearedStage(currentDiff, currentStage + 1);
  startNewPuzzle(currentDiff, nextStage);
});
document.getElementById('nextBtn').addEventListener('click', () => {
  const nextStage = getNextUnclearedStage(currentDiff, currentStage + 1);
  startNewPuzzle(currentDiff, nextStage);
});
document.getElementById('clearRampsBtn').addEventListener('click', () => {
  if (cleared || isRolling) return;
  ramps = Object.fromEntries(Object.entries(ramps).filter(([k]) => lockedHints[k]));
  resetBallPosition();
  saveCurrentGame();
});
rollBtn.addEventListener('click', handleRollButtonClick);
hintBtn.addEventListener('click', useHint);
document.getElementById('shareResultBtn').addEventListener('click', () => {
  if (typeof baShare === 'function') {
    baShare({
      title: '스노우볼 클리어!',
      text: `난이도: ${puzzle.label} #${currentStage} · 기록: ${document.getElementById('modalTime').textContent} · 힌트: ${hintsUsed}회`
    });
  }
});

window.addEventListener('beforeunload', () => {
  stopBgm();
  if (!cleared && !gameView.classList.contains('hidden')) saveCurrentGame();
});

updateTokenUI();
stageSystem.updateDifficultyStageUI();
updateResumeUI();