// games/ripening_orchard/ripening_orchard.js — 후숙의 정원 (공용 코어 연동)
const core = window.BrainArgosCore;

const GAME_ID = "ripening_orchard";
const PROGRESS_RECORD_KEY = "ripening_orchard_progress";
const SEED_VERSION = "garden-v2";
const STAGE_COUNTS = { easy: 100, normal: 100, hard: 100 };
const STATES = [
  { emoji: "🟢", label: "0" },
  { emoji: "🟡", label: "1" },
  { emoji: "🔴", label: "2" },
  { emoji: "⚫", label: "3" }
];
const DIFF_CONFIG = {
  easy: { label: "입문", size: 3, days: 1, minLocked: 1, maxLocked: 2, minBlack: 0, maxBlack: 4, minRedBlack: 2, badgeClass: "easy" },
  normal: { label: "보통", size: 4, days: 2, minLocked: 3, maxLocked: 4, minBlack: 2, maxBlack: 5, minRedBlack: 5, badgeClass: "normal" },
  hard: { label: "도전", size: 4, days: 2, minLocked: 0, maxLocked: 1, minBlack: 4, maxBlack: 7, minRedBlack: 8, badgeClass: "hard" }
};

const DAILY_BONUS_KEY = "brain_argos_ro_challenge_reward_date";
const SAVE_KEY = "brain_argos_ro_save_v2";
const BEST_KEY = "brain_argos_ro_100_best_ms";
const NO_HINT_KEY = "brain_argos_ro_100_no_hint";
const AVG_TIMES_MS = {};

// 공용 BGM 컨트롤러 연결 (클릭 이벤트 및 페이지 이탈 정지 자동 포함)
const bgmController = core.initBgm({
  audioId: "bgmAudio",
  btnId: "bgmBtn",
  volume: 0.35,
  errorMsg: "같은 폴더에 bgm.mp3 음원 파일을 넣으면 배경음악이 재생됩니다."
});
function stopBgm() { bgmController.stop(); }
function startBgmAuto() { bgmController.startAuto(); }

let currentDiff = "normal";
let currentStageNum = 1;
let gridSize = 4;
let targetDays = 2;
let hintsUsedCount = 0;
let hintMode = false;
let solvedInRound = false;
let elapsedMs = 0;
let timerBaseMs = 0;
let timerStartPerf = 0;
let timerInterval = null;

let solutionDay0 = [];
let targetBoard = [];
let playerDay0 = [];
let lockedCells = [];
let hintedCells = [];
let targetCounts = [0, 0, 0];
let lockedCount = 0;
let undoStack = [];
let lastCheckDiffs = null;
let cloudSyncInFlight = false;

const introScreen = document.getElementById("introScreen");
const gameScreen = document.getElementById("gameScreen");
const clearOverlay = document.getElementById("clearOverlay");
const modeBadge = document.getElementById("modeBadge");
const timerDisplay = document.getElementById("timerDisplay");
const playerGridEl = document.getElementById("playerGrid");
const targetGridEl = document.getElementById("targetGrid");
const playerTitleEl = document.getElementById("playerTitle");
const targetTitleEl = document.getElementById("targetTitle");
const statusMsgEl = document.getElementById("statusMsg");

function loadJson(key, fallback) {
  const data = core.loadJson(key);
  return data === null ? fallback : data;
}
function saveJson(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch { }
}
function getStageKey(diff, s) { return `${diff}:${s}`; }
function getTodayStr() { return core.getTodayStr(); }
function getTokens() { return core.getTokens(); }
function setTokens(v) {
  core.setTokens(v);
  return core.getTokens();
}
function formatTimeMs(ms) {
  const t = Math.floor(ms / 100);
  const sec = Math.floor(t / 10);
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return min > 0 ? `${min}분 ${String(rem).padStart(2, "0")}.${t % 10}초` : `${sec}.${t % 10}초`;
}

async function getAuthedSupabaseContext() {
  const rec = window.BrainArgosRecords;
  if (!rec) return null;
  try {
    if (typeof rec.init === "function") {
      await rec.init();
    }
    const sb = typeof rec.getClient === "function" ? await rec.getClient() : null;
    if (!sb?.auth) return null;
    const { data, error } = await sb.auth.getUser();
    if (error || !data?.user?.id) return null;
    return { sb, userId: data.user.id };
  } catch (err) {
    console.warn("[ripening_orchard] 인증 컨텍스트 확인 실패:", err);
    return null;
  }
}

async function recordClearedStageToCloud(diff, stageNum, clearMs) {
  const rec = window.BrainArgosRecords;
  if (!rec) return;
  try {
    if (typeof rec.recordStageClear === "function") {
      await rec.recordStageClear(GAME_ID, diff, Number(stageNum), Number(clearMs) || 0);
      return;
    }
    const ctx = await getAuthedSupabaseContext();
    if (!ctx) return;
    const { error } = await ctx.sb
      .from("user_cleared_stages")
      .upsert(
        {
          user_id: ctx.userId,
          game_id: GAME_ID,
          difficulty: diff,
          stage_no: Number(stageNum),
          cleared_at: new Date().toISOString()
        },
        { onConflict: "user_id,game_id,difficulty,stage_no" }
      );
    if (error) console.warn("[ripening_orchard] user_cleared_stages 저장 실패:", error.message);
  } catch (err) {
    console.warn("[ripening_orchard] recordClearedStageToCloud 예외:", err);
  }
}

async function loadCloudClearedStages() {
  const rec = window.BrainArgosRecords;
  if (!rec) return;
  try {
    const recs = getBestRecords();
    let changed = false;
    const diffs = Object.keys(STAGE_COUNTS);

    if (typeof rec.getClearedStages === "function") {
      for (const diff of diffs) {
        const stages = await rec.getClearedStages(GAME_ID, diff);
        if (!Array.isArray(stages)) continue;
        stages.forEach((stageNo) => {
          const num = Number(stageNo);
          if (!Number.isFinite(num) || num <= 0) return;
          const key = getStageKey(diff, num);
          if (typeof recs[key] !== "number") {
            recs[key] = 0;
            changed = true;
          }
        });
      }
      if (changed) saveJson(BEST_KEY, recs);
      return;
    }

    const ctx = await getAuthedSupabaseContext();
    if (!ctx) return;
    const { data, error } = await ctx.sb
      .from("user_cleared_stages")
      .select("difficulty, stage_no")
      .eq("user_id", ctx.userId)
      .eq("game_id", GAME_ID);
    if (error || !Array.isArray(data)) return;
    data.forEach((row) => {
      if (!DIFF_CONFIG[row.difficulty]) return;
      const key = getStageKey(row.difficulty, Number(row.stage_no));
      if (typeof recs[key] !== "number") {
        recs[key] = 0;
        changed = true;
      }
    });
    if (changed) saveJson(BEST_KEY, recs);
  } catch (err) {
    console.warn("[ripening_orchard] loadCloudClearedStages 예외:", err);
  }
}

async function syncProgressToUserSyncState(savePayloadOrNull) {
  const ctx = await getAuthedSupabaseContext();
  if (!ctx) return;
  try {
    const { data: existing, error: selErr } = await ctx.sb
      .from("user_sync_state")
      .select("sense_records, tokens, last_checkin")
      .eq("user_id", ctx.userId)
      .maybeSingle();
    if (selErr) return;

    const baseRecords = (existing?.sense_records && typeof existing.sense_records === "object")
      ? { ...existing.sense_records }
      : {};
    const localBest = getBestRecords();
    Object.keys(localBest).forEach((k) => {
      if (typeof localBest[k] === "number" && localBest[k] > 0) {
        const prev = Number(baseRecords[`ba_ro_best_${k}`] || 0);
        baseRecords[`ba_ro_best_${k}`] = prev > 0 ? Math.min(prev, localBest[k]) : localBest[k];
      }
    });

    if (savePayloadOrNull) {
      baseRecords[PROGRESS_RECORD_KEY] = savePayloadOrNull;
    } else {
      delete baseRecords[PROGRESS_RECORD_KEY];
    }

    const mergedTokens = Math.max(Number(existing?.tokens || 0), getTokens());
    setTokens(mergedTokens);

    const { error: upErr } = await ctx.sb
      .from("user_sync_state")
      .upsert(
        {
          user_id: ctx.userId,
          sense_records: baseRecords,
          tokens: mergedTokens,
          last_checkin: existing?.last_checkin || getTodayStr(),
          updated_at: new Date().toISOString()
        },
        { onConflict: "user_id" }
      );
    if (upErr) {
      console.warn("[ripening_orchard] user_sync_state 저장 실패:", upErr.message);
    }
  } catch (err) {
    console.warn("[ripening_orchard] syncProgressToUserSyncState 예외:", err);
  }
}

async function pullAndMergeCloudState() {
  if (cloudSyncInFlight) return;
  cloudSyncInFlight = true;
  try {
    await loadCloudClearedStages();

    const ctx = await getAuthedSupabaseContext();
    if (!ctx) return;
    const { data, error } = await ctx.sb
      .from("user_sync_state")
      .select("sense_records, tokens")
      .eq("user_id", ctx.userId)
      .maybeSingle();
    if (error || !data) return;

    if (typeof data.tokens === "number") {
      const cloudTokens = Math.max(0, Number(data.tokens));
      if (cloudTokens > getTokens()) setTokens(cloudTokens);
    }

    const recs = getBestRecords();
    const sr = (data.sense_records && typeof data.sense_records === "object") ? data.sense_records : {};
    let bestChanged = false;
    Object.keys(sr).forEach((k) => {
      if (!k.startsWith("ba_ro_best_")) return;
      const stageKey = k.replace("ba_ro_best_", "");
      const val = Number(sr[k]);
      if (!Number.isFinite(val) || val <= 0) return;
      if (typeof recs[stageKey] !== "number" || recs[stageKey] === 0 || val < recs[stageKey]) {
        recs[stageKey] = val;
        bestChanged = true;
      }
    });
    if (bestChanged) saveJson(BEST_KEY, recs);

    const cloudSave = sr[PROGRESS_RECORD_KEY];
    let localSave = loadJson(SAVE_KEY, null);
    if (cloudSave && (cloudSave.seedVersion === SEED_VERSION || cloudSave.currentDiff) && DIFF_CONFIG[cloudSave.currentDiff]) {
      const cloudTs = Number(cloudSave.updatedAt || 0);
      const localTs = Number(localSave?.updatedAt || 0);
      const sameDiff = localSave && localSave.currentDiff === cloudSave.currentDiff;
      const cloudAhead = sameDiff && Number(cloudSave.currentStageNum || 0) > Number(localSave.currentStageNum || 0);
      if (!localSave || cloudTs > localTs || cloudAhead) {
        saveJson(SAVE_KEY, cloudSave);
        localSave = cloudSave;
      }
    }

    if (localSave && DIFF_CONFIG[localSave.currentDiff]) {
      const stageKey = getStageKey(localSave.currentDiff, localSave.currentStageNum);
      const bestMap = getBestRecords();
      const alreadyClearedInBest = typeof bestMap?.[stageKey] === "number" && bestMap[stageKey] > 0;
      if (!cloudSave && alreadyClearedInBest) {
        core.removeJson(SAVE_KEY);
        localSave = null;
      }
    }

    updateTokenUI();
    updateResumeUI();
    updateDiffProgress();
    if (!gameScreen.classList.contains("hidden")) renderOverviewCard();
  } finally {
    cloudSyncInFlight = false;
  }
}

function createSeededRandom(seedStr) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getBestRecords() { return loadJson(BEST_KEY, {}); }
function getNoHintSet() { return new Set(loadJson(NO_HINT_KEY, { items: [] }).items || []); }
function getNextUnclearedStage(diff, fromStage = 1) {
  const recs = getBestRecords();
  for (let i = 0; i < STAGE_COUNTS[diff]; i++) {
    const s = ((fromStage - 1 + i) % STAGE_COUNTS[diff]) + 1;
    if (typeof recs[getStageKey(diff, s)] !== "number") return s;
  }
  return (fromStage % STAGE_COUNTS[diff]) + 1;
}

function updateDiffProgress() {
  const recs = getBestRecords();
  Object.keys(STAGE_COUNTS).forEach(diff => {
    let cleared = 0;
    for (let s = 1; s <= STAGE_COUNTS[diff]; s++) {
      if (typeof recs[getStageKey(diff, s)] === "number") cleared++;
    }
    document.getElementById(`progFill-${diff}`).style.width = `${cleared}%`;
    document.getElementById(`progText-${diff}`).textContent = `${cleared} / ${STAGE_COUNTS[diff]}`;
  });
}

function renderOverviewCard() {
  const cfg = DIFF_CONFIG[currentDiff];
  const recs = getBestRecords();
  let cleared = 0;
  for (let s = 1; s <= STAGE_COUNTS[currentDiff]; s++) {
    if (typeof recs[getStageKey(currentDiff, s)] === "number") cleared++;
  }
  document.getElementById("progDiffLabel").textContent = `${cfg.label} 완주`;
  document.getElementById("progCountText").textContent = `${cleared} / ${STAGE_COUNTS[currentDiff]}`;
  document.getElementById("progFill").style.width = `${cleared}%`;

  const bestMs = recs[getStageKey(currentDiff, currentStageNum)];
  document.getElementById("ovBestTime").textContent = (typeof bestMs === "number" && bestMs > 0) ? formatTimeMs(bestMs) : "-";
  document.getElementById("bestTimeSub").textContent = (typeof bestMs === "number" && bestMs > 0) ? `최고 ${formatTimeMs(bestMs)}` : "최고 -";

  const avgMs = AVG_TIMES_MS[getStageKey(currentDiff, currentStageNum)];
  const avgEl = document.getElementById("ovAvgTime");
  if (typeof avgMs === "number" && avgMs > 0) {
    avgEl.textContent = formatTimeMs(avgMs);
    avgEl.classList.remove("muted");
  } else {
    avgEl.textContent = "집계 중";
    avgEl.classList.add("muted");
  }

  const noHintCount = Array.from(getNoHintSet()).filter(k => k.startsWith(`${currentDiff}:`)).length;
  document.getElementById("ovNoHintCount").textContent = `${noHintCount}개`;
}

async function fetchStageAvg(diff, stageNum, forceRefresh = false) {
  const rec = window.BrainArgosRecords;
  if (!rec) return;
  const key = getStageKey(diff, stageNum);
  const stageAvgKey = `${diff}_${stageNum}`;
  let res = null;
  if (typeof rec.getDiffAvgCached === "function") {
    res = await rec.getDiffAvgCached(GAME_ID, stageAvgKey, forceRefresh);
  } else if (typeof rec.getStageAvg === "function") {
    res = await rec.getStageAvg(GAME_ID, key);
  }
  if (res && res.avgMs > 0) {
    AVG_TIMES_MS[key] = res.avgMs;
    if (currentDiff === diff && currentStageNum === stageNum) renderOverviewCard();
  }
}

async function submitStageClear(diff, stageNum, clearMs) {
  const rec = window.BrainArgosRecords;
  if (!rec) return;
  const key = getStageKey(diff, stageNum);
  const stageAvgKey = `${diff}_${stageNum}`;
  try {
    let res = null;
    if (typeof rec.submitStageAvg === "function") {
      res = await rec.submitStageAvg(GAME_ID, stageAvgKey, clearMs);
    }
    if (res && res.avgMs > 0) {
      AVG_TIMES_MS[key] = res.avgMs;
      if (!gameScreen.classList.contains("hidden") && currentDiff === diff && currentStageNum === stageNum) {
        renderOverviewCard();
      }
    } else {
      await fetchStageAvg(diff, stageNum, true);
    }
  } catch (err) {
    console.warn("[ripening_orchard] submitStageClear 예외:", err);
  }
}

function cloneGrid(g) { return g.map(r => r.slice()); }
function stepDay(grid) {
  const n = grid.length;
  const next = Array.from({ length: n }, () => Array(n).fill(0));
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const val = grid[r][c];
      if (val >= 3) { next[r][c] = 3; continue; }
      if (val === 2) { next[r][c] = 3; continue; }
      let redCount = 0;
      for (const [dr, dc] of dirs) {
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < n && nc >= 0 && nc < n && grid[nr][nc] === 2) redCount++;
      }
      next[r][c] = redCount === 0 ? val : Math.min(3, val + (redCount >= 2 ? 2 : 1));
    }
  }
  return next;
}
function simulateDays(grid, days) {
  let cur = cloneGrid(grid);
  for (let d = 0; d < days; d++) cur = stepDay(cur);
  return cur;
}
function countStates(grid) {
  const cnt = [0, 0, 0];
  for (const row of grid) for (const v of row) if (v >= 0 && v <= 2) cnt[v]++;
  return cnt;
}
function getPossibleDay0Values(targetVal, days) {
  if (targetVal === 0) return [0];
  if (targetVal === 1 || targetVal === 2) return [0, 1];
  return days === 1 ? [1, 2] : [0, 1, 2];
}

function findSolutionsCount(size, target, targetCnt, lockedMask, lockedValues, days, limit = 2, timeLimitMs = 150) {
  const startTime = Date.now();
  let count = 0, timedOut = false;
  const grid = Array.from({ length: size }, () => Array(size).fill(0));
  const remCounts = targetCnt.slice();
  const order = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (lockedMask[r][c]) order.push({ r, c, locked: true, vals: [lockedValues[r][c]] });
      else order.push({ r, c, locked: false, vals: getPossibleDay0Values(target[r][c], days) });
    }
  }
  order.sort((a, b) => (a.locked === b.locked ? a.vals.length - b.vals.length : (a.locked ? -1 : 1)));
  const totalCells = size * size;
  function backtrack(idx) {
    if (count >= limit || timedOut) return;
    if ((idx & 3) === 0 && Date.now() - startTime > timeLimitMs) { timedOut = true; return; }
    if (idx === totalCells) {
      const res = simulateDays(grid, days);
      for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (res[r][c] !== target[r][c]) return;
      count++;
      return;
    }
    const { r, c, vals } = order[idx];
    for (const v of vals) {
      if (remCounts[v] > 0) {
        grid[r][c] = v; remCounts[v]--;
        backtrack(idx + 1);
        remCounts[v]++;
        if (count >= limit || timedOut) return;
      }
    }
  }
  backtrack(0);
  return timedOut ? null : count;
}

function tryGenerate(size, days, minLocked, maxLocked, minBlack, maxBlack, minRedBlack, maxAttempts, timeLimitMs, seedBase) {
  const rand = createSeededRandom(seedBase);
  for (let attempts = 0; attempts < maxAttempts; attempts++) {
    const candSol = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => {
        const r = rand();
        return r < 0.42 ? 0 : (r < 0.72 ? 1 : 2);
      })
    );
    const candTarget = simulateDays(candSol, days);
    const flat = candTarget.flat();
    const blackCount = flat.filter(v => v === 3).length;
    const redCount = flat.filter(v => v === 2).length;
    if (blackCount < minBlack || blackCount > maxBlack || blackCount + redCount < minRedBlack) continue;

    const candCounts = countStates(candSol);
    const coords = [];
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) coords.push([r, c]);
    for (let i = coords.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [coords[i], coords[j]] = [coords[j], coords[i]];
    }
    const candLocked = Array.from({ length: size }, () => Array(size).fill(false));
    let candLockCnt = 0;
    for (let i = 0; i < minLocked; i++) { const [r, c] = coords[i]; candLocked[r][c] = true; candLockCnt++; }
    for (let i = minLocked; i <= maxLocked; i++) {
      const solCount = findSolutionsCount(size, candTarget, candCounts, candLocked, candSol, days, 2, timeLimitMs);
      if (solCount === 1) return { solutionDay0: candSol, targetBoard: candTarget, targetCounts: candCounts, lockedCells: candLocked, lockedCount: candLockCnt };
      if (solCount === null) break;
      if (i < maxLocked) { const [r, c] = coords[i]; candLocked[r][c] = true; candLockCnt++; }
    }
  }
  return null;
}

function stopTimer() { if (timerInterval) { clearInterval(timerInterval); timerInterval = null; } }
function startTimer() {
  stopTimer();
  timerBaseMs = elapsedMs;
  timerStartPerf = performance.now();
  timerDisplay.textContent = formatTimeMs(elapsedMs);
  timerInterval = setInterval(() => {
    if (solvedInRound) { stopTimer(); return; }
    elapsedMs = timerBaseMs + (performance.now() - timerStartPerf);
    timerDisplay.textContent = formatTimeMs(elapsedMs);
  }, 100);
}

function setHintMode(active) {
  hintMode = active;
  document.getElementById("hintModeToggleBtn").classList.toggle("active", active);
  playerGridEl.classList.toggle("hint-mode", active);
  playerTitleEl.textContent = active ? "❖ 힌트를 열 칸을 탭하세요" : "0일차 배치 (탭해서 변경)";
}

function updateTokenUI() {
  core.updateTokenUI();
  const tokens = getTokens();
  const hasOpenCell = lockedCells.some((row, r) => row.some((l, c) => !l && !hintedCells[r][c]));
  if (hintMode && (tokens <= 0 || !hasOpenCell || solvedInRound)) setHintMode(false);
  document.getElementById("hintBtn").disabled = tokens <= 0 || !hasOpenCell || solvedInRound;
}

function saveCurrentGame(syncCloud = false) {
  if (solvedInRound || !solutionDay0.length) return;
  const nowElapsed = timerInterval
    ? timerBaseMs + (performance.now() - timerStartPerf)
    : elapsedMs;
  const payload = {
    seedVersion: SEED_VERSION,
    currentDiff,
    currentStageNum,
    gridSize,
    targetDays,
    solutionDay0,
    targetBoard,
    playerDay0,
    lockedCells,
    hintedCells,
    targetCounts,
    lockedCount,
    hintsUsedCount,
    undoStack,
    elapsedMs: Math.max(0, nowElapsed),
    updatedAt: Date.now()
  };
  saveJson(SAVE_KEY, payload);
  if (syncCloud) {
    void syncProgressToUserSyncState(payload);
  }
}

function updateResumeUI() {
  const btn = document.getElementById("resumeBtn");
  if (!btn) return;
  const saved = loadJson(SAVE_KEY, null);
  if (!saved || saved.seedVersion !== SEED_VERSION || !DIFF_CONFIG[saved.currentDiff]) {
    btn.classList.add("hidden");
    return;
  }
  const titleEl = document.getElementById("resumeTitle");
  const subEl = document.getElementById("resumeSub");
  if (titleEl) {
    titleEl.textContent = `이어하기 · ${DIFF_CONFIG[saved.currentDiff].label} #${saved.currentStageNum}`;
  }
  if (subEl) {
    subEl.textContent = `경과 ${formatTimeMs(saved.elapsedMs || 0)} · 힌트 ${saved.hintsUsedCount || 0}회`;
  }
  btn.classList.remove("hidden");
}

function refreshResumeCardOnRestore() {
  const btn = document.getElementById("resumeBtn");
  if (btn) btn.classList.add("hidden");
  updateTokenUI();
  updateResumeUI();
  updateDiffProgress();
}

window.addEventListener("pageshow", (event) => {
  if (event.persisted) refreshResumeCardOnRestore();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") refreshResumeCardOnRestore();
});

function generatePuzzle(stageNum = null, saved = null) {
  clearOverlay.classList.add("hidden");
  setHintMode(false);
  const cfg = DIFF_CONFIG[currentDiff];
  gridSize = cfg.size;
  targetDays = cfg.days;
  modeBadge.textContent = `${gridSize}×${gridSize} ${cfg.label}`;
  modeBadge.className = `diff-badge ${cfg.badgeClass}`;
  targetTitleEl.textContent = `목표: ${targetDays}일차 보드`;

  if (saved) {
    currentStageNum = saved.currentStageNum || 1;
    solutionDay0 = saved.solutionDay0; targetBoard = saved.targetBoard;
    playerDay0 = saved.playerDay0; lockedCells = saved.lockedCells;
    hintedCells = saved.hintedCells; targetCounts = saved.targetCounts;
    lockedCount = saved.lockedCount; hintsUsedCount = saved.hintsUsedCount || 0;
    elapsedMs = saved.elapsedMs || 0; undoStack = saved.undoStack || [];
  } else {
    currentStageNum = stageNum || getNextUnclearedStage(currentDiff, 1);
    const seedBase = `${SEED_VERSION}:${currentDiff}:${currentStageNum}`;
    const result =
      tryGenerate(gridSize, targetDays, cfg.minLocked, cfg.maxLocked, cfg.minBlack, cfg.maxBlack, cfg.minRedBlack, 300, 150, seedBase) ||
      tryGenerate(gridSize, targetDays, cfg.minLocked, cfg.maxLocked + 1, Math.max(0, cfg.minBlack - 1), cfg.maxBlack + 1, Math.max(0, cfg.minRedBlack - 1), 250, 200, seedBase + ":f1") ||
      tryGenerate(gridSize, targetDays, cfg.minLocked, cfg.maxLocked + 2, 0, cfg.maxBlack + 2, 0, 250, 250, seedBase + ":f2");
    if (result) {
      solutionDay0 = result.solutionDay0; targetBoard = result.targetBoard;
      targetCounts = result.targetCounts; lockedCells = result.lockedCells; lockedCount = result.lockedCount;
    }
    hintedCells = Array.from({ length: gridSize }, () => Array(gridSize).fill(false));
    playerDay0 = Array.from({ length: gridSize }, (_, r) =>
      Array.from({ length: gridSize }, (_, c) => lockedCells[r][c] ? solutionDay0[r][c] : 0)
    );
    hintsUsedCount = 0; elapsedMs = 0; undoStack = [];
  }

  solvedInRound = false;
  lastCheckDiffs = null;
  statusMsgEl.textContent = "";
  document.getElementById("mapName").textContent = `#${currentStageNum} · ${cfg.days}일차 후숙`;
  document.getElementById("lockBadge").textContent = `🔒 ${lockedCount}칸`;
  render();
  renderOverviewCard();
  fetchStageAvg(currentDiff, currentStageNum);
  startTimer();
  saveCurrentGame(true);
}

function renderCountBadges() {
  const cur = countStates(playerDay0);
  const wrap = document.getElementById("countBadges");
  wrap.innerHTML = "";
  for (let s = 0; s <= 2; s++) {
    const b = document.createElement("span");
    b.className = "count-badge " + (cur[s] === targetCounts[s] ? "match" : "mismatch");
    b.textContent = `${STATES[s].emoji} ${cur[s]} / ${targetCounts[s]}`;
    wrap.appendChild(b);
  }
}

function renderGrid(el, grid, options = {}) {
  const { editable = false, diffMask = null } = options;
  el.style.gridTemplateColumns = `repeat(${gridSize}, 1fr)`;
  el.innerHTML = "";
  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      const val = grid[r][c];
      const cell = document.createElement("div");
      cell.className = "cell";
      if (editable) {
        if (lockedCells[r][c]) { cell.classList.add("locked"); cell.innerHTML += `<span class="lock-icon">🔒</span>`; }
        else if (hintedCells[r][c]) { cell.classList.add("locked", "hinted"); cell.innerHTML += `<span class="lock-icon">❖</span>`; }
        else {
          cell.classList.add("editable");
          cell.addEventListener("click", () => {
            if (solvedInRound) return;
            if (hintMode) {
              if (getTokens() <= 0) return;
              setTokens(getTokens() - 1);
              hintsUsedCount++;
              hintedCells[r][c] = true;
              playerDay0[r][c] = solutionDay0[r][c];
              lastCheckDiffs = null;
              setHintMode(false);
              statusMsgEl.textContent = `(${r + 1}, ${c + 1}) 칸을 공개했습니다.`;
              saveCurrentGame(true); render(); return;
            }
            undoStack.push({ r, c, prevVal: playerDay0[r][c] });
            playerDay0[r][c] = (playerDay0[r][c] + 1) % 3;
            lastCheckDiffs = null; statusMsgEl.textContent = "";
            saveCurrentGame(false); render();
          });
        }
      }
      if (diffMask) cell.classList.add(diffMask[r][c] ? "ok" : "diff");
      cell.innerHTML += `<span class="emoji-glyph">${STATES[val].emoji}</span><span class="num-label">${STATES[val].label}</span>`;
      el.appendChild(cell);
    }
  }
}

function render() {
  updateTokenUI();
  document.getElementById("undoBtn").disabled = undoStack.length === 0 || solvedInRound;
  renderCountBadges();
  renderGrid(playerGridEl, playerDay0, { editable: true });
  renderGrid(targetGridEl, targetBoard, { diffMask: lastCheckDiffs });
}

async function checkAnswer() {
  setHintMode(false);
  const sim = simulateDays(playerDay0, targetDays);
  const cur = countStates(playerDay0);
  const diffMask = sim.map((row, r) => row.map((v, c) => v === targetBoard[r][c]));
  const boardMatch = diffMask.every(row => row.every(Boolean));
  const countMatch = cur.every((v, i) => v === targetCounts[i]);
  lastCheckDiffs = diffMask;

  if (boardMatch && countMatch) {
    solvedInRound = true;
    elapsedMs = timerBaseMs + (performance.now() - timerStartPerf);
    stopTimer();
    core.removeJson(SAVE_KEY);
    updateResumeUI();

    const key = getStageKey(currentDiff, currentStageNum);
    const recs = getBestRecords();
    const clearMs = Math.floor(elapsedMs / 100) * 100;
    const prevBest = recs[key];
    const bestMs = (typeof prevBest === "number" && prevBest > 0) ? Math.min(prevBest, clearMs) : clearMs;
    recs[key] = bestMs;
    saveJson(BEST_KEY, recs);

    if (hintsUsedCount === 0) {
      const s = getNoHintSet(); s.add(key); saveJson(NO_HINT_KEY, { items: Array.from(s) });
    }

    let gotBonus = false;
    if (currentDiff === "hard" && hintsUsedCount === 0) {
      gotBonus = core.grantDailyReward(DAILY_BONUS_KEY, 1, "도전 무힌트 클리어! 토큰 ❖1개가 지급되었습니다.");
    }

    void recordClearedStageToCloud(currentDiff, currentStageNum, clearMs);
    void syncProgressToUserSyncState(null);
    void submitStageClear(currentDiff, currentStageNum, clearMs);

    renderOverviewCard();
    updateDiffProgress();
    render();

    document.getElementById("clearSubText").textContent = `${DIFF_CONFIG[currentDiff].label} #${currentStageNum} · 0일차 과일 배치를 정확히 추리했습니다.`;
    document.getElementById("clearTimeVal").textContent = formatTimeMs(clearMs);
    document.getElementById("clearHintVal").textContent = `${hintsUsedCount}회`;
    document.getElementById("clearBonusBadge").classList.toggle("hidden", !gotBonus);
    clearOverlay.classList.remove("hidden");
  } else {
    statusMsgEl.textContent = boardMatch ? "⚠️ 0일차 과일 개수 조건을 맞춰주세요." : "❌ 목표 보드와 다른 칸(빨간 테두리)이 있습니다.";
    render();
  }
}

function goToMenu() {
  stopBgm();
  stopTimer(); setHintMode(false); clearOverlay.classList.add("hidden");
  if (!solvedInRound && solutionDay0.length && !gameScreen.classList.contains("hidden")) saveCurrentGame(true);
  gameScreen.classList.add("hidden"); introScreen.classList.remove("hidden");
  updateTokenUI(); updateResumeUI(); updateDiffProgress();
}

document.querySelectorAll(".diff-card").forEach(btn => {
  btn.addEventListener("click", () => {
    currentDiff = btn.dataset.diff;
    introScreen.classList.add("hidden"); gameScreen.classList.remove("hidden");
    generatePuzzle(null);
    startBgmAuto();
  });
});
document.getElementById("resumeBtn").addEventListener("click", () => {
  const saved = loadJson(SAVE_KEY, null);
  if (!saved || saved.seedVersion !== SEED_VERSION) return;
  currentDiff = saved.currentDiff;
  introScreen.classList.add("hidden"); gameScreen.classList.remove("hidden");
  generatePuzzle(saved.currentStageNum, saved);
  startBgmAuto();
});
document.getElementById("backBtn").addEventListener("click", goToMenu);
document.getElementById("toMenuBtn").addEventListener("click", goToMenu);
document.getElementById("checkBtn").addEventListener("click", checkAnswer);
document.getElementById("hintBtn").addEventListener("click", () => { if (getTokens() > 0 && !solvedInRound) setHintMode(!hintMode); });
document.getElementById("hintModeToggleBtn").addEventListener("click", () => { if (getTokens() > 0 && !solvedInRound) setHintMode(!hintMode); });

window.addEventListener("beforeunload", () => {
  stopBgm();
  if (!solvedInRound && solutionDay0.length && !gameScreen.classList.contains("hidden")) {
    saveCurrentGame(false);
  }
});

document.getElementById("undoBtn").addEventListener("click", () => {
  if (!undoStack.length || solvedInRound) return;
  const last = undoStack.pop();
  playerDay0[last.r][last.c] = last.prevVal;
  lastCheckDiffs = null; saveCurrentGame(false); render();
});
document.getElementById("resetBtn").addEventListener("click", () => {
  if (solvedInRound) return;
  playerDay0 = Array.from({ length: gridSize }, (_, r) =>
    Array.from({ length: gridSize }, (_, c) => (lockedCells[r][c] || hintedCells[r][c]) ? solutionDay0[r][c] : 0)
  );
  undoStack = []; lastCheckDiffs = null; saveCurrentGame(true); render();
});

const nextStage = () => generatePuzzle(getNextUnclearedStage(currentDiff, currentStageNum + 1));
document.getElementById("nextPuzzleBtn").addEventListener("click", nextStage);
document.getElementById("shareResultBtn").addEventListener("click", () => {
  if (typeof baShare === "function") {
    baShare({
      title: "후숙의 정원 클리어!",
      text: `${DIFF_CONFIG[currentDiff].label} #${currentStageNum} · 기록: ${document.getElementById("clearTimeVal").textContent} · 힌트: ${hintsUsedCount}회`
    });
  }
});

updateTokenUI();
updateResumeUI();
updateDiffProgress();
pullAndMergeCloudState();