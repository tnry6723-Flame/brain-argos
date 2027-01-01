// js/ba-puzzle-core.js — 브레인 아르고스 퍼즐 공용 코어 (토큰 · 저장소 · 100스테이지 · 유틸)
(() => {
  const TOKEN_KEY = 'brain_argos_tokens';
  let toastTimer = null;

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
    return `${min}분 ${String(sec).padStart(2, '0')}초`;
  }

  function grantDailyReward(rewardKey, amount = 1, toastMsg = '') {
    const today = getTodayStr();
    if (localStorage.getItem(rewardKey) === today) return false;
    setTokens(getTokens() + amount);
    localStorage.setItem(rewardKey, today);
    if (toastMsg) showToast(toastMsg);
    return true;
  }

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
    createStageSystem
  };
})();