// js/ba-puzzle-core.js — 브레인 아르고스 퍼즐 공용 코어 (토큰 · 저장소 · 100스테이지 · BGM · 타이머 · 사이드바)
(() => {
  const TOKEN_KEY = 'brain_argos_tokens';
  let toastTimer = null;

  // ====== 1) 저장소 & 기본 유틸 ======
  function saveJson(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify({ ...data, updatedAt: Date.now() }));
    } catch { }
  }

  function loadJson(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function removeJson(key) {
    try {
      localStorage.removeItem(key);
    } catch { }
  }

  function getTodayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function getTokens() {
    const raw = localStorage.getItem(TOKEN_KEY);
    return raw === null ? 0 : Math.max(0, Number(raw));
  }

  function updateTokenUI() {
    const val = String(getTokens());
    document.querySelectorAll('.token-value').forEach((el) => {
      el.textContent = val;
    });
  }

  function setTokens(n) {
    localStorage.setItem(TOKEN_KEY, String(Math.max(0, Number(n) || 0)));
    updateTokenUI();
  }

  function showToast(msg) {
    if (typeof window.baShareToast === 'function') {
      window.baShareToast(msg);
      return;
    }
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
      toastTimer = null;
    }, 2800);
  }

  function formatTime(ms) {
    const totalSec = Math.floor(Math.max(0, Number(ms) || 0) / 1000);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }

  function grantDailyReward(rewardKey, amount = 1, toastMsg = '') {
    const today = getTodayStr();
    try {
      if (localStorage.getItem(rewardKey) === today) return false;
      localStorage.setItem(rewardKey, today);
    } catch {
      return false;
    }
    setTokens(getTokens() + amount);
    if (toastMsg) showToast(toastMsg);
    return true;
  }

  // ====== 2) 100스테이지 순차 해금 시스템 ======
  function createStageSystem({ gameId, storageKey, fallbackDiffs }) {
    function getMeta() {
      const h = window.BrainArgosHelpers;
      if (h && typeof h.getGameMeta === 'function') return h.getGameMeta(gameId);
      return (window.BrainArgosGamesMeta && window.BrainArgosGamesMeta[gameId]) || null;
    }

    function getDiffConfig() {
      const meta = getMeta();
      if (!meta || !meta.diffs) return fallbackDiffs;
      const out = {};
      for (const [key, base] of Object.entries(fallbackDiffs)) {
        const m = meta.diffs[key] || {};
        out[key] = {
          ...base,
          label: m.label || base.label,
          size: Number(m.size) || base.size,
          totalStages: Number(m.totalStages) || base.totalStages,
          rewardOnNoHint: typeof m.rewardOnNoHint === 'boolean' ? m.rewardOnNoHint : base.rewardOnNoHint
        };
      }
      return out;
    }

    function createDefaultProgress(diffConfig) {
      const diffs = {};
      for (const key of Object.keys(diffConfig)) {
        diffs[key] = { maxUnlocked: 1, cleared: [] };
      }
      return { version: 1, diffs };
    }

    function loadProgress() {
      const diffConfig = getDiffConfig();
      const base = createDefaultProgress(diffConfig);
      const h = window.BrainArgosHelpers;
      const saved = h && typeof h.readJson === 'function'
        ? h.readJson(storageKey)
        : loadJson(storageKey);

      if (!saved || typeof saved !== 'object' || !saved.diffs) return base;

      const diffs = {};
      for (const [key, cfg] of Object.entries(diffConfig)) {
        const entry = saved.diffs[key] || {};
        const cleared = Array.isArray(entry.cleared)
          ? [...new Set(entry.cleared.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= cfg.totalStages))].sort((a, b) => a - b)
          : [];
        const maxCleared = cleared.length ? cleared[cleared.length - 1] : 0;
        const rawUnlocked = Number(entry.maxUnlocked) || 1;
        const maxUnlocked = Math.min(cfg.totalStages, Math.max(1, rawUnlocked, maxCleared + 1));
        diffs[key] = { maxUnlocked, cleared };
      }
      return { version: 1, diffs };
    }

    function saveProgress(progress) {
      const h = window.BrainArgosHelpers;
      if (h && typeof h.writeJson === 'function') {
        h.writeJson(storageKey, progress);
      } else {
        saveJson(storageKey, progress);
      }
    }

    function normalizeStage(saveObj, diffKey) {
      const cfg = getDiffConfig()[diffKey] || { totalStages: 100 };
      const num = Number(saveObj && (saveObj.stage ?? saveObj.currentStage ?? 1));
      if (!Number.isFinite(num) || num < 1) return 1;
      return Math.min(cfg.totalStages, Math.floor(num));
    }

    function recordStageClear(diffKey, stageNum) {
      const cfg = getDiffConfig()[diffKey];
      if (!cfg) return loadProgress();
      const progress = loadProgress();
      const entry = progress.diffs[diffKey] || { maxUnlocked: 1, cleared: [] };
      const safeStage = Math.min(cfg.totalStages, Math.max(1, Number(stageNum) || 1));
      if (!entry.cleared.includes(safeStage)) {
        entry.cleared.push(safeStage);
        entry.cleared.sort((a, b) => a - b);
      }
      entry.maxUnlocked = Math.min(cfg.totalStages, Math.max(entry.maxUnlocked, safeStage + 1));
      progress.diffs[diffKey] = entry;
      saveProgress(progress);

      // 클라우드(Supabase) 스테이지 클리어 기록 및 아르고스 단계 자동 승급 연동
      if (gameId && window.BrainArgosRecords && typeof window.BrainArgosRecords.recordStageClear === 'function') {
        window.BrainArgosRecords.recordStageClear(gameId, diffKey, safeStage).catch((err) => {
          console.warn(`[${gameId}] 클라우드 클리어 기록 실패:`, err);
        });
      }

      return progress;
    }

    function getTotalStages(diffKey) {
      const cfg = getDiffConfig()[diffKey];
      return (cfg && Number(cfg.totalStages)) || 100;
    }

    function updateDifficultyStageUI() {
      const progress = loadProgress();
      document.querySelectorAll('[data-diff-stage]').forEach((el) => {
        const diffKey = el.dataset.diffStage;
        const total = getTotalStages(diffKey);
        const clearedCount = Array.isArray(progress?.diffs?.[diffKey]?.cleared)
          ? progress.diffs[diffKey].cleared.length
          : 0;
        const safeCount = Math.min(total, Math.max(0, clearedCount));
        el.textContent = `${safeCount} / ${total}`;

        const bar = document.querySelector(`[data-diff-bar="${diffKey}"]`);
        if (bar) {
          const pct = total > 0 ? Math.round((safeCount / total) * 100) : 0;
          bar.style.width = `${pct}%`;
        }
      });
    }

    return {
      getDiffConfig,
      loadProgress,
      saveProgress,
      normalizeStage,
      recordStageClear,
      getTotalStages,
      updateDifficultyStageUI
    };
  }

  // ====== 3) 공용 BGM 컨트롤러 ======
  function initBgm({
    audioId = 'bgmAudio',
    btnId = 'bgmBtn',
    volume = 0.35,
    errorMsg = '같은 폴더에 bgm.mp3 음원 파일을 넣으면 배경음악이 재생됩니다.'
  } = {}) {
    const audio = document.getElementById(audioId);
    const btn = document.getElementById(btnId);
    let playing = false;

    function syncUi(isOn) {
      playing = Boolean(isOn);
      if (btn) {
        btn.classList.toggle('bgm-on', playing);
        btn.textContent = playing ? '♫' : '♪';
      }
    }

    function stop() {
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
      syncUi(false);
    }

    function startAuto() {
      if (!audio) return;
      audio.volume = volume;
      audio.play().then(() => syncUi(true)).catch(() => { });
    }

    function toggle() {
      if (!audio) return;
      if (!audio.paused || playing) {
        stop();
      } else {
        audio.volume = volume;
        audio.play().then(() => syncUi(true)).catch(() => showToast(errorMsg));
      }
    }

    if (btn && !btn.dataset.baBgmBound) {
      btn.dataset.baBgmBound = '1';
      btn.addEventListener('click', toggle);
    }

    window.addEventListener('pagehide', stop);

    return {
      toggle,
      stop,
      startAuto,
      isPlaying: () => playing
    };
  }

  // ====== 4) 공용 타이머 모듈 ======
  function createTimer({ displayId = 'timerEl', intervalMs = 250 } = {}) {
    let startTime = 0;
    let timerId = null;

    function getElapsedMs() {
      return startTime ? Math.max(0, performance.now() - startTime) : 0;
    }

    function render() {
      const el = document.getElementById(displayId);
      if (el) el.textContent = formatTime(getElapsedMs());
    }

    function start(initialElapsedMs = 0) {
      stop();
      startTime = performance.now() - Math.max(0, Number(initialElapsedMs) || 0);
      render();
      timerId = setInterval(render, intervalMs);
    }

    function stop() {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    }

    return {
      start,
      stop,
      render,
      getElapsedMs,
      getFormatted: () => formatTime(getElapsedMs())
    };
  }

  // ====== 5) 공용 우측 사이드바 & 스테이지별 유저 평균 렌더러 ======
  function createSidebarController({
    gameId,
    diffNameMap = { easy: '입문 완주', normal: '보통 완주', hard: '도전 완주' }
  }) {
    let avgSeq = 0;

    async function refreshAvg(diffKey, stageNum, forceRefresh = false) {
      const avgEl = document.getElementById('sideAvgTime');
      if (!avgEl) return;
      if (!window.BrainArgosRecords || typeof window.BrainArgosRecords.getDiffAvgCached !== 'function') {
        avgEl.textContent = '집계 중';
        avgEl.classList.add('is-pending');
        return;
      }

      const stageKey = `${diffKey}_${stageNum}`;
      const seq = ++avgSeq;
      const res = await window.BrainArgosRecords.getDiffAvgCached(gameId, stageKey, forceRefresh);
      if (seq !== avgSeq) return;

      if (res && typeof res.avgMs === 'number' && res.avgMs > 0) {
        avgEl.textContent = formatTime(res.avgMs);
        avgEl.classList.remove('is-pending');
      } else {
        avgEl.textContent = '집계 중';
        avgEl.classList.add('is-pending');
      }
    }

    function render({ isPlaying, diffKey, stageNum, totalStages, clearedCount, maxUnlocked, stats }) {
      const appEl = document.querySelector('.app');
      if (appEl) appEl.classList.toggle('is-playing', Boolean(isPlaying));

      const stageHashEl = document.getElementById('stageHash');
      if (stageHashEl) stageHashEl.textContent = `#${stageNum}`;

      const sideDiffLabel = document.getElementById('sideDiffLabel');
      if (sideDiffLabel) sideDiffLabel.textContent = diffNameMap[diffKey] || '완주 현황';

      const sideProgressText = document.getElementById('sideProgressText');
      const sideProgressBar = document.getElementById('sideProgressBar');
      if (sideProgressText) sideProgressText.textContent = `${clearedCount} / ${totalStages}`;
      if (sideProgressBar) {
        const pct = totalStages > 0 ? Math.round((clearedCount / totalStages) * 100) : 0;
        sideProgressBar.style.width = `${pct}%`;
      }

      const prevBtn = document.getElementById('prevStageBtn');
      const nextBtn = document.getElementById('nextStageBtn');
      if (prevBtn) prevBtn.disabled = stageNum <= 1;
      if (nextBtn) nextBtn.disabled = stageNum >= maxUnlocked || stageNum >= totalStages;

      const bestMs = stats && stats.bestMsByDiff && stats.bestMsByDiff[diffKey];
      const bestText = typeof bestMs === 'number' && Number.isFinite(bestMs) ? formatTime(bestMs) : '-';
      const bestTimeEl = document.getElementById('bestTimeEl');
      const sideBestTime = document.getElementById('sideBestTime');
      const sideNoHintCount = document.getElementById('sideNoHintCount');
      if (bestTimeEl) bestTimeEl.textContent = `최고 ${bestText}`;
      if (sideBestTime) sideBestTime.textContent = bestText;
      if (sideNoHintCount) sideNoHintCount.textContent = `${(stats && stats.noHintClears) || 0}개`;

      if (isPlaying) {
        void refreshAvg(diffKey, stageNum, false);
      }
    }

    return {
      render,
      refreshAvg
    };
  }

  window.BrainArgosCore = {
    TOKEN_KEY,
    saveJson,
    loadJson,
    removeJson,
    getTodayStr,
    getTokens,
    setTokens,
    updateTokenUI,
    showToast,
    formatTime,
    grantDailyReward,
    createStageSystem,
    initBgm,
    createTimer,
    createSidebarController
  };
})();