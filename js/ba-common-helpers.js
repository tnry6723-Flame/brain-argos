(() => {
    const COMMON_KEYS = {
        tokens: "brain_argos_tokens",
        checkin: "brain_argos_last_checkin"
    };

    function getTodayStr() {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }

    function safeGet(key) {
        if (!key) return null;
        try {
            return localStorage.getItem(key);
        } catch (_) {
            return null;
        }
    }

    function safeRemove(key) {
        if (!key) return;
        try {
            localStorage.removeItem(key);
        } catch (_) { }
    }

    function readJson(key) {
        const raw = safeGet(key);
        if (!raw) return null;
        try {
            return JSON.parse(raw);
        } catch (_) {
            return null;
        }
    }

    function writeJson(key, value) {
        if (!key) return false;
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (_) {
            return false;
        }
    }

    function getGameMeta(gameId) {
        const registry = window.BrainArgosGamesMeta || {};
        return registry[gameId] || null;
    }

    function getDiffMeta(gameId, diffKey) {
        const meta = getGameMeta(gameId);
        if (!meta || !meta.diffs || !diffKey) return null;
        return meta.diffs[diffKey] || null;
    }

    function setHidden(el, hidden) {
        if (!el) return;
        el.classList.toggle("hidden", Boolean(hidden));
    }

    function setViewVisibility(activeEl, inactiveEl) {
        setHidden(inactiveEl, true);
        setHidden(activeEl, false);
    }

    function getTokens() {
        const raw = safeGet(COMMON_KEYS.tokens);
        if (raw === null) return 0;
        const n = Number(raw);
        return Number.isFinite(n) ? Math.max(0, n) : 0;
    }

    function setTokens(value) {
        const safeNum = Math.max(0, Number(value) || 0);
        try {
            localStorage.setItem(COMMON_KEYS.tokens, String(safeNum));
        } catch (_) { }
        return safeNum;
    }

    function hasClaimedRewardToday(rewardDateKey) {
        if (!rewardDateKey) return false;
        return safeGet(rewardDateKey) === getTodayStr();
    }

    function markRewardClaimedToday(rewardDateKey) {
        if (!rewardDateKey) return;
        try {
            localStorage.setItem(rewardDateKey, getTodayStr());
        } catch (_) { }
    }

    function createBgmController(handlers = {}) {
        const play = typeof handlers.play === "function" ? handlers.play : () => {};
        const stop = typeof handlers.stop === "function" ? handlers.stop : () => {};
        const setTrack = typeof handlers.setTrack === "function" ? handlers.setTrack : () => {};
        return { play, stop, setTrack };
    }

    window.BrainArgosHelpers = {
        COMMON_KEYS,
        getTodayStr,
        safeGet,
        safeRemove,
        readJson,
        writeJson,
        getGameMeta,
        getDiffMeta,
        setHidden,
        setViewVisibility,
        getTokens,
        setTokens,
        hasClaimedRewardToday,
        markRewardClaimedToday,
        createBgmController
    };
})();
