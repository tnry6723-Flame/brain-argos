// ====== 공통 토큰 관리 (출석 보상은 index.html에서만 처리) ======
    const TOKEN_KEY = 'brain_argos_tokens';
    const DAILY_CHALLENGE_KEY = 'brain_argos_zs_6x6_reward_date';
    // ====== 공통 이어하기 저장소 ======
    const SAVE_KEY = 'brain_argos_zs_save';
    const ZS_PROGRESS_KEY = 'brain_argos_zs_progress_v1';

    const saveGameState = (key, data) => window.BrainArgosCore.saveJson(key, data);
    const loadGameState = (key) => window.BrainArgosCore.loadJson(key);
    const clearGameState = (key) => window.BrainArgosCore.removeJson(key);

    const bgmController = window.BrainArgosCore.initBgm();
    function toggleBgm() { bgmController.toggle(); }
    function stopBgm() { bgmController.stop(); }
    function startBgmAuto() { bgmController.startAuto(); }

    function saveCurrentGame() {
      if (cleared || !board.length) return;
      saveGameState(SAVE_KEY, {
        currentDiff,
        stage,
        size,
        modeLabel,
        targetRemoveCount,
        hintsUsed,
        board,
        removed,
        locked,
        solutionRemove,
        elapsedMs: Math.max(0, performance.now() - startTime)
      });
    }

    function updateResumeUI() {
      const btn = document.getElementById('resumeBtn');
      if (typeof zsSync !== 'undefined' && zsSync && typeof zsSync.refreshUI === 'function') {
        zsSync.refreshUI();
        return;
      }
      const saved = loadGameState(SAVE_KEY);
      if (!btn) return;
      if (!saved || !saved.board || !saved.board.length) {
        btn.classList.add('hidden');
        return;
      }
      const titleEl = document.getElementById('resumeTitle');
      const subEl = document.getElementById('resumeSub');
      const diffKey = saved.currentDiff || saved.diff || (saved.size === 6 ? "hard" : saved.size === 5 ? "normal" : "easy");
      const stageNum = window.ZeroSumStageSystem ? window.ZeroSumStageSystem.normalizeLegacyStage(saved, diffKey) : (Number(saved.stage) || 1);
      const label = `이어하기 · ${sanitizeZeroSumLabel(saved.modeLabel, diffKey, stageNum)}`;
      if (titleEl) titleEl.textContent = label;
      if (subEl) {
        subEl.textContent = `경과 ${formatTime(saved.elapsedMs || 0)} · 힌트 ${saved.hintsUsed || 0}회`;
      }
      btn.classList.remove('hidden');
    }

    function resumeSavedGame() {
      const saved = loadGameState(SAVE_KEY);
      if (!saved || !Array.isArray(saved.board) || !saved.board.length) {
        updateResumeUI();
        return;
      }
      clearInterval(timerInterval);
      cleared = false;
      lastHintCell = null;
      clearModal.classList.remove('show');

      const sys = window.ZeroSumStageSystem;
      const cfgMap = sys ? sys.getZeroSumDiffConfig() : null;
      const rawDiff = saved.currentDiff || saved.diff || (saved.size === 6 ? 'hard' : saved.size === 5 ? 'normal' : 'easy');
      currentDiff = (cfgMap && cfgMap[rawDiff]) ? rawDiff : 'easy';
      stage = sys ? sys.normalizeLegacyStage(saved, currentDiff) : (Number(saved.stage) || 1);

      size = saved.size || saved.board.length;
      board = saved.board;
      removed = Array.isArray(saved.removed)
        ? saved.removed
        : Array.from({ length: size }, () => Array(size).fill(false));
      locked = Array.isArray(saved.locked)
        ? saved.locked
        : Array.from({ length: size }, () => Array(size).fill(false));
      if (typeof saved.targetRemoveCount === 'number') {
        targetRemoveCount = saved.targetRemoveCount;
      }
      if (saved.modeLabel) {
        modeLabel = saved.modeLabel;
      }
      if (Array.isArray(saved.solutionRemove)) {
        solutionRemove = saved.solutionRemove;
      }
      hintsUsed = saved.hintsUsed || 0;
      startTime = performance.now() - (saved.elapsedMs || 0);

      if (modePill) {
        modePill.textContent = sanitizeZeroSumLabel(modeLabel, currentDiff, null);
      }
      if (targetRemoveEl) targetRemoveEl.textContent = targetRemoveCount;
      if (totalLinesEl) totalLinesEl.textContent = size * 2;

      if (typeof introView !== 'undefined' && introView) {
        introView.classList.add('hidden');
      }
      if (typeof gameView !== 'undefined' && gameView) {
        gameView.classList.remove('hidden');
      }

      updateTimer();
      timerInterval = setInterval(updateTimer, 250);

      render();
      updateTokenUI();
      updateResumeUI();
      const appEl = document.querySelector('.app');
      if (appEl) appEl.classList.add('is-playing');
      syncZeroSumSidebar();
    }

    const getTodayStr = () => window.BrainArgosCore.getTodayStr();
    const getTokens = () => window.BrainArgosCore.getTokens();
    const setTokens = (n) => window.BrainArgosCore.setTokens(n);
    const showToast = (msg) => window.BrainArgosCore.showToast(msg);
    const updateTokenUI = () => window.BrainArgosCore.updateTokenUI();
    const checkDailyToken = () => window.BrainArgosCore.updateTokenUI();

    const zsMeta = window.BrainArgosGamesMeta && window.BrainArgosGamesMeta.zero_sum;
    const zsSync = (window.BrainArgosResumeSync && zsMeta)
      ? window.BrainArgosResumeSync.createResumeSync({
        meta: zsMeta,
        storageKey: SAVE_KEY,
        isClearedFn: () => Boolean(cleared),
        getClientFn: () =>
          window.BrainArgosRecords && typeof window.BrainArgosRecords.getClient === "function"
            ? window.BrainArgosRecords.getClient()
            : null,
        onRenderResume: (save) => {
          const titleEl = document.getElementById("resumeTitle");
          const subEl = document.getElementById("resumeSub");
          const diffKey = save.currentDiff || save.diff || (save.size === 6 ? "hard" : save.size === 5 ? "normal" : "easy");
          const stageNum = window.ZeroSumStageSystem ? window.ZeroSumStageSystem.normalizeLegacyStage(save, diffKey) : (Number(save.stage) || 1);
          const text = `이어하기 · ${sanitizeZeroSumLabel(save.modeLabel, diffKey, stageNum)}`;
          if (titleEl) titleEl.textContent = text;
          if (subEl) {
            subEl.textContent = `경과 ${formatTime(save.elapsedMs || 0)} · 힌트 ${save.hintsUsed || 0}회`;
          }
        }
      })
      : null;

    // ====== 메타 기반 100스테이지 순차 해금 시스템 (공용 코어 연결) ======
    (() => {
      const coreStage = window.BrainArgosCore.createStageSystem({
        gameId: "zero_sum",
        storageKey: ZS_PROGRESS_KEY,
        fallbackDiffs: {
          easy: { label: "4×4 입문", size: 4, removeCount: 4, maxAbs: 3, maxInitialSolved: 8, totalStages: 100, rewardOnNoHint: false },
          normal: { label: "5×5 보통", size: 5, removeCount: 7, maxAbs: 4, maxInitialSolved: 1, totalStages: 100, rewardOnNoHint: false },
          hard: { label: "6×6 도전", size: 6, removeCount: 13, maxAbs: 6, maxInitialSolved: 0, totalStages: 100, rewardOnNoHint: true }
        }
      });

      window.ZeroSumStageSystem = {
        getZeroSumDiffConfig: coreStage.getDiffConfig,
        loadZeroSumProgress: coreStage.loadProgress,
        saveZeroSumProgress: coreStage.saveProgress,
        normalizeLegacyStage: coreStage.normalizeStage,
        recordStageClear: coreStage.recordStageClear,
        getTotalStages: coreStage.getTotalStages,
        updateDifficultyStageUI: coreStage.updateDifficultyStageUI,
        formatResumeLabel(saveObj) {
          const cfgMap = coreStage.getDiffConfig();
          const rawDiff = saveObj?.currentDiff || saveObj?.diff || (saveObj?.size === 6 ? "hard" : saveObj?.size === 5 ? "normal" : "easy");
          const diffKey = cfgMap[rawDiff] ? rawDiff : "easy";
          const cfg = cfgMap[diffKey];
          const stageNum = coreStage.normalizeStage(saveObj, diffKey);
          return `이어하기 · ${saveObj?.modeLabel || cfg.label} (${stageNum}/${cfg.totalStages})`;
        }
      };
    })();

    function sanitizeZeroSumLabel(rawLabel, diffKey, stageNum) {
      const total = window.ZeroSumStageSystem?.getTotalStages?.(diffKey) ?? 100;
      const cleaned = String(rawLabel || "")
        .replace(/\s*·?\s*\d+\s*\/\s*\d+\s*/g, " ")
        .trim();
      const baseLabel = cleaned || "4×4 입문";
      return stageNum ? `${baseLabel} (${stageNum}/${total})` : baseLabel;
    }

    const getZeroSumTotalStages = (diffKey) => window.ZeroSumStageSystem.getTotalStages(diffKey);
    const updateDifficultyStageUI = () => window.ZeroSumStageSystem.updateDifficultyStageUI();

    const ZS_STATS_KEY = 'brain_argos_zs_stats_v1';

    function loadZeroSumStats() {
      try {
        const raw = localStorage.getItem(ZS_STATS_KEY);
        return raw ? JSON.parse(raw) : { bestMsByDiff: {}, noHintClears: 0 };
      } catch {
        return { bestMsByDiff: {}, noHintClears: 0 };
      }
    }

    function saveZeroSumStats(stats) {
      try {
        localStorage.setItem(ZS_STATS_KEY, JSON.stringify(stats));
      } catch {}
    }

    const zeroSumSidebar = window.BrainArgosCore.createSidebarController({
      gameId: 'zero_sum',
      diffNameMap: { easy: '입문 완주', normal: '보통 완주', hard: '도전 완주' }
    });

    function refreshZeroSumAvgUI(diffKey, stageNum, forceRefresh = false) {
      return zeroSumSidebar.refreshAvg(diffKey, stageNum, forceRefresh);
    }

    function syncZeroSumSidebar() {
      const isPlaying = Boolean(gameView && !gameView.classList.contains('hidden'));
      const cfg = window.ZeroSumStageSystem ? window.ZeroSumStageSystem.getZeroSumDiffConfig()[currentDiff] : null;
      const rangeChip = document.getElementById('rangeChip');
      if (rangeChip) rangeChip.textContent = `범위 ±1~±${(cfg && cfg.maxAbs) || 3}`;

      const total = getZeroSumTotalStages(currentDiff);
      const progress = window.ZeroSumStageSystem ? window.ZeroSumStageSystem.loadZeroSumProgress() : null;
      const clearedCount = Array.isArray(progress?.diffs?.[currentDiff]?.cleared)
        ? progress.diffs[currentDiff].cleared.length
        : 0;
      const maxUnlocked = total;

      zeroSumSidebar.render({
        isPlaying,
        diffKey: currentDiff,
        stageNum: stage,
        totalStages: total,
        clearedCount,
        maxUnlocked,
        stats: loadZeroSumStats()
      });

      const nextStageBtnEl = document.getElementById('nextStageBtn');
      if (nextStageBtnEl) nextStageBtnEl.disabled = false;
    }

    // ====== 게임 상태 & DOM ======
    let currentDiff = 'easy';
    let stage = 1;
    let size = 4;
    let modeLabel = '4×4 입문';
    let targetRemoveCount = 4;
    let hintsUsed = 0;

    let board = [];
    let removed = [];
    let locked = []; // 힌트로 고정된 칸
    let solutionRemove = [];
    let cleared = false;
    let startTime = 0;
    let timerInterval = null;
    let lastHintCell = null;

    const introView = document.getElementById('introView');
    const gameView = document.getElementById('gameView');
    const modePill = document.getElementById('modePill');
    const timerEl = document.getElementById('timerEl');
    const gridEl = document.getElementById('grid');
    const removedCountEl = document.getElementById('removedCount');
    const targetRemoveEl = document.getElementById('targetRemove');
    const solvedLinesEl = document.getElementById('solvedLines');
    const totalLinesEl = document.getElementById('totalLines');
    const hintBtn = document.getElementById('hintBtn');

    const clearModal = document.getElementById('clearModal');
    const modalSub = document.getElementById('modalSub');
    const modalTime = document.getElementById('modalTime');
    const modalHints = document.getElementById('modalHints');
    const perfectTag = document.getElementById('perfectTag');

    function randInt(min, max) {
      return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    function nonZeroRand(limit = 4) {
      let n = 0;
      while (n === 0) n = randInt(-limit, limit);
      return n;
    }

    function formatTime(ms) {
      return window.BrainArgosCore.formatTime(ms);
    }

    function updateTimer() {
      if (cleared) return;
      timerEl.textContent = formatTime(performance.now() - startTime);
    }

    function showIntro() {
      clearInterval(timerInterval);
      clearModal.classList.remove('show');
      stopBgm();
      if (!cleared && board.length && !gameView.classList.contains('hidden')) {
        saveCurrentGame();
      }
      gameView.classList.add('hidden');
      introView.classList.remove('hidden');
      const appEl = document.querySelector('.app');
      if (appEl) appEl.classList.remove('is-playing');
      syncZeroSumSidebar();
      updateTokenUI();
      updateResumeUI();
      updateDifficultyStageUI();
    }

    function selectDifficulty(card) {
      const rawSize = Number(card.dataset.size);
      currentDiff = card.dataset.diff || (rawSize === 6 ? 'hard' : rawSize === 5 ? 'normal' : 'easy');
      const cfg = window.ZeroSumStageSystem ? window.ZeroSumStageSystem.getZeroSumDiffConfig()[currentDiff] : null;
      const progress = window.ZeroSumStageSystem ? window.ZeroSumStageSystem.loadZeroSumProgress() : null;

      size = (cfg && cfg.size) || rawSize;
      modeLabel = card.dataset.label || (cfg && cfg.label) || `${size}×${size}`;
      targetRemoveCount = (cfg && cfg.removeCount) || Number(card.dataset.remove);
      stage = (progress && progress.diffs && progress.diffs[currentDiff] && progress.diffs[currentDiff].maxUnlocked) || 1;

      const total = (cfg && cfg.totalStages) || 100;
      modePill.textContent = `${modeLabel} · ${stage}/${total}`;
      introView.classList.add('hidden');
      gameView.classList.remove('hidden');
      startNewGame();
      const appEl = document.querySelector('.app');
      if (appEl) appEl.classList.add('is-playing');
      syncZeroSumSidebar();
    }

    function startNewGame() {
      clearInterval(timerInterval);
      cleared = false;
      hintsUsed = 0;
      lastHintCell = null;
      clearModal.classList.remove('show');

      if (modePill) {
        modePill.textContent = sanitizeZeroSumLabel(modeLabel, currentDiff, null);
      }

      function createSeededRng(seedStr) {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < seedStr.length; i++) {
          h ^= seedStr.charCodeAt(i);
          h = Math.imul(h, 16777619);
        }
        let state = h >>> 0;
        return function nextRand() {
          state = (state + 0x6d2b79f5) >>> 0;
          let t = Math.imul(state ^ (state >>> 15), 1 | state);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      }

      function seededInt(rng, min, max) {
        return Math.floor(rng() * (max - min + 1)) + min;
      }

      function countSolvedLines(matrix, removedMask) {
        let solved = 0;
        const colSums = Array(size).fill(0);
        for (let r = 0; r < size; r++) {
          let rowSum = 0;
          for (let c = 0; c < size; c++) {
            if (!removedMask[r][c]) {
              rowSum += matrix[r][c];
              colSums[c] += matrix[r][c];
            }
          }
          if (rowSum === 0) solved++;
        }
        for (let c = 0; c < size; c++) {
          if (colSums[c] === 0) solved++;
        }
        return solved;
      }

      function boardSignature(matrix, removeMask) {
        const rows = matrix.map((row) => row.join(',')).join('/');
        const maskStr = removeMask.map((row) => row.map((v) => (v ? '1' : '0')).join('')).join('/');
        return `${rows}|${maskStr}`;
      }

      function buildStagePuzzle(diffKey, stageNum) {
        const cfg = window.ZeroSumStageSystem ? window.ZeroSumStageSystem.getZeroSumDiffConfig()[diffKey] : null;
        const maxAbs = (cfg && cfg.maxAbs) || 3;
        const maxInitialSolved = typeof cfg?.maxInitialSolved === 'number' ? cfg.maxInitialSolved : size * 2;
        const minAmbiguousLines = diffKey === 'hard' ? 10 : diffKey === 'normal' ? 6 : 3;
        const maxTrivialSingleLines = diffKey === 'hard' ? 0 : diffKey === 'normal' ? 1 : 4;

        const emptyMask = Array.from({ length: size }, () => Array(size).fill(false));
        const seen = new Set();
        const baseSeed = `brain-argos:zero_sum:${diffKey}:${size}:${targetRemoveCount}:${maxAbs}:stage:${stageNum}`;

        // 한 줄(배열)에서 1~3칸을 골라 target 합을 만드는 경우의 수와 단독 1칸 매칭 여부 계산
        function analyzeLine(nums, target) {
          let ways = 0;
          let singleMatches = 0;
          const n = nums.length;

          for (let i = 0; i < n; i++) {
            if (nums[i] === target) {
              ways++;
              singleMatches++;
            }
          }
          for (let i = 0; i < n; i++) {
            for (let j = i + 1; j < n; j++) {
              if (nums[i] + nums[j] === target) ways++;
            }
          }
          for (let i = 0; i < n; i++) {
            for (let j = i + 1; j < n; j++) {
              for (let k = j + 1; k < n; k++) {
                if (nums[i] + nums[j] + nums[k] === target) ways++;
              }
            }
          }
          return { ways, isTrivialSingle: ways === 1 && singleMatches === 1 };
        }

        function evaluateDecoyQuality(matrix) {
          let ambiguousLines = 0;
          let trivialSingleLines = 0;

          for (let r = 0; r < size; r++) {
            const row = matrix[r];
            const sum = row.reduce((a, b) => a + b, 0);
            if (sum === 0) continue;
            const res = analyzeLine(row, sum);
            if (res.ways >= 2) ambiguousLines++;
            if (res.isTrivialSingle) trivialSingleLines++;
          }

          for (let c = 0; c < size; c++) {
            const col = Array.from({ length: size }, (_, r) => matrix[r][c]);
            const sum = col.reduce((a, b) => a + b, 0);
            if (sum === 0) continue;
            const res = analyzeLine(col, sum);
            if (res.ways >= 2) ambiguousLines++;
            if (res.isTrivialSingle) trivialSingleLines++;
          }

          return { ambiguousLines, trivialSingleLines };
        }

        for (let salt = 0; salt < 1500; salt++) {
          const rng = createSeededRng(`${baseSeed}:v6:${salt}`);

          // 1. 지울 칸(mask) 배치: 모든 가로·세로줄에 최소 2칸 이상 남도록 보장
          const mask = Array.from({ length: size }, () => Array(size).fill(false));
          let placed = 0;
          let guard = 0;
          while (placed < targetRemoveCount && guard < 1800) {
            guard++;
            const r = seededInt(rng, 0, size - 1);
            const c = seededInt(rng, 0, size - 1);
            if (mask[r][c]) continue;
            const rowLeft = mask[r].filter((x) => !x).length;
            let colLeft = 0;
            for (let i = 0; i < size; i++) if (!mask[i][c]) colLeft++;
            if (rowLeft <= 2 || colLeft <= 2) continue;
            mask[r][c] = true;
            placed++;
          }
          if (placed < targetRemoveCount) continue;

          // 2. 합이 0인 빈 보드에서 시작해 2x2 상쇄(+d, -d, -d, +d)만 누적
          const grid = Array.from({ length: size }, () => Array(size).fill(0));
          const steps = size * size * 70;

          for (let s = 0; s < steps; s++) {
            const zeroCells = [];
            for (let r = 0; r < size; r++) {
              for (let c = 0; c < size; c++) {
                if (!mask[r][c] && grid[r][c] === 0) {
                  zeroCells.push([r, c]);
                }
              }
            }

            let r1, c1;
            if (zeroCells.length > 0) {
              const pick = zeroCells[seededInt(rng, 0, zeroCells.length - 1)];
              r1 = pick[0];
              c1 = pick[1];
            } else {
              r1 = seededInt(rng, 0, size - 1);
              c1 = seededInt(rng, 0, size - 1);
              if (mask[r1][c1]) continue;
            }

            const candR2 = [];
            for (let r = 0; r < size; r++) {
              if (r !== r1 && !mask[r][c1]) candR2.push(r);
            }
            const candC2 = [];
            for (let c = 0; c < size; c++) {
              if (c !== c1 && !mask[r1][c]) candC2.push(c);
            }
            if (!candR2.length || !candC2.length) continue;

            const r2 = candR2[seededInt(rng, 0, candR2.length - 1)];
            const c2 = candC2[seededInt(rng, 0, candC2.length - 1)];
            if (mask[r2][c2]) continue;

            const firstDelta = rng() < 0.5 ? 1 : -1;
            for (const delta of [firstDelta, -firstDelta]) {
              const a = grid[r1][c1] + delta;
              const b = grid[r1][c2] - delta;
              const cVal = grid[r2][c1] - delta;
              const d = grid[r2][c2] + delta;

              if (
                Math.abs(a) <= maxAbs &&
                Math.abs(b) <= maxAbs &&
                Math.abs(cVal) <= maxAbs &&
                Math.abs(d) <= maxAbs
              ) {
                grid[r1][c1] = a;
                grid[r1][c2] = b;
                grid[r2][c1] = cVal;
                grid[r2][c2] = d;
                break;
              }
            }
          }

          // 3. 지우지 않은 칸에 0이 남아 있으면 재시도
          let hasUnmaskedZero = false;
          for (let r = 0; r < size; r++) {
            for (let c = 0; c < size; c++) {
              if (!mask[r][c] && grid[r][c] === 0) {
                hasUnmaskedZero = true;
                break;
              }
            }
            if (hasUnmaskedZero) break;
          }
          if (hasUnmaskedZero) continue;

          // 4. 지울 칸(mask === true)에 ±1~±maxAbs 무작위 숫자 채우기
          for (let r = 0; r < size; r++) {
            for (let c = 0; c < size; c++) {
              if (mask[r][c]) {
                const sign = rng() < 0.5 ? -1 : 1;
                grid[r][c] = sign * seededInt(rng, 1, maxAbs);
              }
            }
          }

          if (countSolvedLines(grid, mask) !== size * 2) continue;

          // 5. 시작 시 이미 0인 줄(완료 줄) 개수 제한
          const initialSolved = countSolvedLines(grid, emptyMask);
          if (initialSolved > maxInitialSolved) continue;

          // 6. 미끼 조합(헷갈리는 줄) 품질 검사
          const { ambiguousLines, trivialSingleLines } = evaluateDecoyQuality(grid);
          if (ambiguousLines < minAmbiguousLines) continue;
          if (trivialSingleLines > maxTrivialSingleLines) continue;

          const sig = boardSignature(grid, mask);
          if (seen.has(sig)) continue;
          seen.add(sig);

          return { board: grid, mask };
        }

        // 비상 폴백: 모든 행·열 합이 정확히 0인 확정 보드
        const fallbackMask = Array.from({ length: size }, () => Array(size).fill(false));
        const fallbackBoard = Array.from({ length: size }, (_, r) =>
          Array.from({ length: size }, (__, c) => ((r + c) % 2 === 0 ? 1 : -1))
        );
        let placed = 0;
        for (let r = 0; r < size && placed < targetRemoveCount; r++) {
          for (let c = 0; c < size && placed < targetRemoveCount; c++) {
            if (!fallbackMask[r][c]) {
              fallbackMask[r][c] = true;
              placed++;
            }
          }
        }
        return { board: fallbackBoard, mask: fallbackMask };
      }

      const generated = buildStagePuzzle(currentDiff, stage);
      solutionRemove = generated.mask;
      removed = Array.from({ length: size }, () => Array(size).fill(false));
      locked = Array.from({ length: size }, () => Array(size).fill(false));
      board = generated.board;

      targetRemoveEl.textContent = targetRemoveCount;
      totalLinesEl.textContent = size * 2;
      updateTokenUI();

      timerEl.textContent = '0분 00초';
      startTime = performance.now();
      timerInterval = setInterval(updateTimer, 250);
      render();
      saveCurrentGame();

      const appEl = document.querySelector('.app');
      if (appEl) appEl.classList.add('is-playing');
      syncZeroSumSidebar();
    }

    function render() {
      gridEl.innerHTML = '';
      gridEl.style.gridTemplateColumns = `repeat(${size + 1}, 1fr)`;

      let removedCount = 0;
      let solvedCount = 0;
      const colSums = Array(size).fill(0);

      for (let r = 0; r < size; r++) {
        let rowSum = 0;
        for (let c = 0; c < size; c++) {
          const val = board[r][c];
          if (removed[r][c]) removedCount++;
          else {
            rowSum += val;
            colSums[c] += val;
          }

          const cell = document.createElement('button');
          cell.className = 'cell ' + (val > 0 ? 'pos' : 'neg');
          if (removed[r][c]) cell.classList.add('removed');
          if (locked[r][c]) cell.classList.add('locked');
          if (lastHintCell && lastHintCell.r === r && lastHintCell.c === c) {
            cell.classList.add('hinted');
          }
          cell.textContent = val > 0 ? `+${val}` : `${val}`;
          cell.addEventListener('click', () => {
            if (cleared || locked[r][c]) return;
            lastHintCell = null;
            removed[r][c] = !removed[r][c];
            saveCurrentGame();
            render();
          });
          gridEl.appendChild(cell);
        }

        const rSumEl = document.createElement('div');
        rSumEl.className = 'sum-cell' + (rowSum === 0 ? ' ok' : '');
        rSumEl.textContent = rowSum > 0 ? `+${rowSum}` : `${rowSum}`;
        if (rowSum === 0) solvedCount++;
        gridEl.appendChild(rSumEl);
      }

      for (let c = 0; c < size; c++) {
        const cSumEl = document.createElement('div');
        cSumEl.className = 'sum-cell' + (colSums[c] === 0 ? ' ok' : '');
        cSumEl.textContent = colSums[c] > 0 ? `+${colSums[c]}` : `${colSums[c]}`;
        if (colSums[c] === 0) solvedCount++;
        gridEl.appendChild(cSumEl);
      }

      const corner = document.createElement('div');
      corner.className = 'corner-cell';
      corner.textContent = 'SUM';
      gridEl.appendChild(corner);

      removedCountEl.textContent = removedCount;
      removedCountEl.className =
        removedCount === targetRemoveCount ? 'match' : removedCount > targetRemoveCount ? 'over' : '';
      solvedLinesEl.textContent = solvedCount;

      if (
        solvedCount === size * 2 &&
        removedCount === targetRemoveCount &&
        !cleared
      ) {
        cleared = true;
        if (window.ZeroSumStageSystem) {
          window.ZeroSumStageSystem.recordStageClear(currentDiff, stage);
        }
        clearGameState(SAVE_KEY);
        updateResumeUI();
        if (zsSync) {
          zsSync.clearResume();
          void zsSync.pushCloudSave(null);
        }
        clearInterval(timerInterval);
        const elapsedMs = Math.max(0, performance.now() - startTime);
        const stats = loadZeroSumStats();
        stats.bestMsByDiff = stats.bestMsByDiff || {};
        if (typeof stats.bestMsByDiff[currentDiff] !== 'number' || elapsedMs < stats.bestMsByDiff[currentDiff]) {
          stats.bestMsByDiff[currentDiff] = elapsedMs;
        }
        if (hintsUsed === 0) {
          stats.noHintClears = (stats.noHintClears || 0) + 1;
        }
        saveZeroSumStats(stats);
        syncZeroSumSidebar();
        if (window.BrainArgosRecords) {
          const clearedStageKey = `${currentDiff}_${stage}`;
          const clearedStageNum = stage;
          void window.BrainArgosRecords.submitDiffAvg('zero_sum', clearedStageKey, elapsedMs)
            .then(() => refreshZeroSumAvgUI(currentDiff, clearedStageNum, true));
          void window.BrainArgosRecords.syncPuzzleStats('zero_sum', stats)
            .then((syncRes) => {
              if (syncRes && syncRes.ok && syncRes.stats) {
                saveZeroSumStats(syncRes.stats);
                syncZeroSumSidebar();
              }
            });
        }
        const elapsed = formatTime(performance.now() - startTime);
        timerEl.textContent = elapsed;
        updateTokenUI();

        let rewardMsg = '';
        if (size === 6 && hintsUsed === 0) {
          const today = getTodayStr();
          if (localStorage.getItem(DAILY_CHALLENGE_KEY) !== today) {
            setTokens(getTokens() + 1);
            localStorage.setItem(DAILY_CHALLENGE_KEY, today);
            rewardMsg = ' (+토큰 ◈1 획득!)';
            showToast('6×6 무힌트 클리어 보상! 토큰 ◈1개가 지급되었습니다.');
          }
        }
        modalSub.textContent = `${modeLabel} ${stage}단계 완료!${rewardMsg}`;
        modalTime.textContent = elapsed;
        modalHints.textContent = `${hintsUsed}회`;
        perfectTag.classList.toggle('hidden', hintsUsed > 0);
        clearModal.classList.add('show');
      }
    }

    document.querySelectorAll('.diff-card').forEach(card => {
      card.addEventListener('click', () => selectDifficulty(card));
    });

    document.getElementById('backBtn').addEventListener('click', showIntro);
    document.getElementById('modalBackBtn').addEventListener('click', showIntro);
    document.getElementById('prevStageBtn').addEventListener('click', () => {
      if (stage <= 1) return;
      stage -= 1;
      startNewGame();
    });

    function getNextUnclearedZeroSumStage(diff, fromStage) {
      const total = getZeroSumTotalStages(diff);
      const progress = window.ZeroSumStageSystem ? window.ZeroSumStageSystem.loadZeroSumProgress() : null;
      const clearedRaw = progress?.diffs?.[diff]?.cleared;
      const clearedSet = new Set(
        Array.isArray(clearedRaw)
          ? clearedRaw.map(Number)
          : (clearedRaw && typeof clearedRaw === 'object' ? Object.keys(clearedRaw).map(Number) : [])
      );
      for (let i = 0; i < total; i++) {
        const s = ((fromStage - 1 + i) % total) + 1;
        if (!clearedSet.has(s)) return s;
      }
      return ((fromStage - 1) % total) + 1;
    }

    document.getElementById('nextStageBtn').addEventListener('click', () => {
      stage = getNextUnclearedZeroSumStage(currentDiff, stage + 1);
      startNewGame();
    });

    document.getElementById('nextBtn').addEventListener('click', () => {
      const cfg = window.ZeroSumStageSystem ? window.ZeroSumStageSystem.getZeroSumDiffConfig()[currentDiff] : null;
      const total = (cfg && cfg.totalStages) || 100;
      stage = stage < total ? stage + 1 : 1;
      startNewGame();
    });

    document.getElementById('resetBtn').addEventListener('click', () => {
      if (cleared) return;
      lastHintCell = null;
      removed = Array.from({ length: size }, (_, r) =>
        Array.from({ length: size }, (_, c) => locked[r][c])
      );
      saveCurrentGame();
      render();
    });

    hintBtn.addEventListener('click', () => {
      if (cleared) return;
      const currentTokens = getTokens();
      if (currentTokens <= 0) {
        showToast('토큰이 부족합니다. 매일 출석하면 ◈1개가 지급됩니다.');
        return;
      }

      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (solutionRemove[r][c] && !removed[r][c]) {
            removed[r][c] = true;
            locked[r][c] = true;
            hintsUsed++;
            lastHintCell = { r, c };
            setTokens(currentTokens - 1);
            saveCurrentGame();
            render();
            return;
          }
        }
      }
    });

    updateTokenUI();
    document.getElementById('resumeBtn').addEventListener('click', resumeSavedGame);
    window.addEventListener('beforeunload', () => {
      stopBgm();
      if (!cleared && !gameView.classList.contains('hidden')) saveCurrentGame();
    });
    document.getElementById('shareResultBtn').addEventListener('click', () => {
      baShare({
        title: '제로 섬 클리어!',
        text: `난이도: ${modeLabel} (${stage}단계) · 기록: ${modalTime.textContent} · 힌트: ${hintsUsed}회`
      });
    });

    updateResumeUI();
    updateDifficultyStageUI();
    if (zsSync) {
      zsSync.refreshOnRestore();
    }

    // 1) 난이도 선택 카드 클릭(게임 시작) 시 자동 재생 시도
    document.querySelectorAll('.diff-card').forEach((card) => {
      card.addEventListener('click', () => {
        startBgmAuto();
      });
    });

    // 2) 이어하기 버튼 클릭 시 자동 재생 시도
    const resumeBtnEl = document.getElementById('resumeBtn');
    if (resumeBtnEl) {
      resumeBtnEl.addEventListener('click', () => {
        startBgmAuto();
      });
    }

    // 3) 메뉴 복귀 버튼 클릭 & 탭 종료/새로고침 시 정지
    const backBtnEl = document.getElementById('backBtn');
    if (backBtnEl) {
      backBtnEl.addEventListener('click', stopBgm);
    }
    const toMenuBtnEl = document.getElementById('toMenuBtn');
    if (toMenuBtnEl) {
      toMenuBtnEl.addEventListener('click', stopBgm);
    }

    // 4) 페이지 진입 시 구글 계정 최고 기록 자동 병합
    (async () => {
      if (!window.BrainArgosRecords || typeof window.BrainArgosRecords.init !== 'function') return;
      await window.BrainArgosRecords.init();
      const localStats = loadZeroSumStats();
      const syncRes = await window.BrainArgosRecords.syncPuzzleStats('zero_sum', localStats);
      if (syncRes && syncRes.ok && syncRes.stats) {
        saveZeroSumStats(syncRes.stats);
        syncZeroSumSidebar();
      }
    })();