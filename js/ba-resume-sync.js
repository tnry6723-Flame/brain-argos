(() => {
    const helpers = () => window.BrainArgosHelpers || null;

    function safeGet(key) {
        if (!key) return null;
        const h = helpers();
        if (h && typeof h.safeGet === "function") {
            return h.safeGet(key);
        }
        try {
            return localStorage.getItem(key);
        } catch (_) {
            return null;
        }
    }

    function safeReadJson(key) {
        if (!key) return null;
        const h = helpers();
        if (h && typeof h.readJson === "function") {
            return h.readJson(key);
        }
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : null;
        } catch (_) {
            return null;
        }
    }

    function safeWriteJson(key, value) {
        if (!key) return false;
        const h = helpers();
        if (h && typeof h.writeJson === "function") {
            return h.writeJson(key, value);
        }
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (_) {
            return false;
        }
    }

    function safeRemove(key) {
        if (!key) return;
        const h = helpers();
        if (h && typeof h.safeRemove === "function") {
            h.safeRemove(key);
            return;
        }
        try {
            localStorage.removeItem(key);
        } catch (_) { }
    }

    function setElementHidden(el, hidden) {
        if (!el) return;
        const h = helpers();
        if (h && typeof h.setHidden === "function") {
            h.setHidden(el, hidden);
            return;
        }
        el.classList.toggle("hidden", Boolean(hidden));
    }

    function createResumeSync(options) {
        const {
            meta,
            storageKey = "",
            isClearedFn = () => false,
            onRenderResume = null,
            onAfterSync = null,
            getClientFn = null,
            recordBucket = "sense_records"
        } = options;

        const resolvedStorageKey = storageKey || (meta && meta.saveKey) || "";
        const resolvedBucket = (meta && meta.recordBucket) || recordBucket;
        const btnId = (meta && meta.resumeBtnId) || "resumeBtn";

        function hideResumeBtn() {
            const btn = document.getElementById(btnId);
            setElementHidden(btn, true);
        }

        function isValidSave(save) {
            if (!save || typeof save !== "object") return false;

            const policy = meta && meta.legacySavePolicy;
            if (
                policy !== "keep_compatible" &&
                typeof meta?.seedVersion !== "undefined" &&
                typeof save.seedVersion !== "undefined" &&
                save.seedVersion !== meta.seedVersion
            ) {
                return false;
            }

            const diffKey = save.currentDiff ?? save.currentDifficulty ?? save.diff;
            if (
                meta?.diffs &&
                typeof diffKey !== "undefined" &&
                !meta.diffs[diffKey]
            ) {
                return false;
            }

            if (Array.isArray(save.board)) {
                return save.board.length > 0;
            }
            return true;
        }

        function loadSave() {
            try {
                if (!resolvedStorageKey) return null;
                const raw = safeGet(resolvedStorageKey);
                if (!raw) return null;
                const parsed = JSON.parse(raw);
                if (!parsed || typeof parsed !== "object") return null;
                if (typeof isClearedFn === "function" && isClearedFn(parsed)) {
                    return null;
                }
                return parsed;
            } catch (_) {
                return null;
            }
        }

        function saveResume(payload) {
            const record = {
                ...payload,
                seedVersion: meta ? meta.seedVersion : payload.seedVersion,
                updatedAt: payload.updatedAt || Date.now()
            };
            if (resolvedStorageKey) {
                safeWriteJson(resolvedStorageKey, record);
            }
            refreshUI();
            return record;
        }

        function clearResume() {
            if (resolvedStorageKey) {
                safeRemove(resolvedStorageKey);
            }
            refreshUI();
        }

        function refreshUI() {
            const btn = document.getElementById(btnId);
            if (!btn) return;
            const save = loadSave();
            if (!save) {
                setElementHidden(btn, true);
                return;
            }
            if (typeof onRenderResume === "function") {
                onRenderResume(save, btn);
            }
            setElementHidden(btn, false);
        }

        function refreshOnRestore() {
            hideResumeBtn();
            refreshUI();
            if (typeof onAfterSync === "function") {
                onAfterSync(loadSave());
            }
        }

        async function pullAndMergeCloud() {
            if (meta && meta.cloudSyncEnabled === false) return loadSave();
            if (typeof getClientFn !== "function") return loadSave();
            try {
                const sb = await getClientFn();
                if (!sb || !sb.auth) return loadSave();
                const { data: authData } = await sb.auth.getUser();
                const user = authData && authData.user;
                if (!user) return loadSave();

                const { data } = await sb
                    .from("user_sync_state")
                    .select(resolvedBucket)
                    .eq("user_id", user.id)
                    .single();

                const bucket = data && data[resolvedBucket];
                const cloudSave = bucket ? bucket[meta.cloudProgressKey] : null;
                const localSave = loadSave();

                let winner = localSave;
                if (isValidSave(cloudSave)) {
                    const cloudTs = Number(cloudSave.updatedAt || 0);
                    const localTs = Number((localSave && localSave.updatedAt) || 0);
                    if (!localSave || cloudTs >= localTs) {
                        winner = cloudSave;
                        if (resolvedStorageKey) {
                            safeWriteJson(resolvedStorageKey, cloudSave);
                        }
                    }
                } else if (localSave && isClearedFn(localSave)) {
                    if (resolvedStorageKey) {
                        safeRemove(resolvedStorageKey);
                    }
                    winner = null;
                }

                refreshUI();
                if (typeof onAfterSync === "function") {
                    onAfterSync(winner);
                }
                return winner;
            } catch (_) {
                refreshUI();
                return loadSave();
            }
        }

        async function pushCloudSave(saveOrNull) {
            if (meta && meta.cloudSyncEnabled === false) return;
            if (typeof getClientFn !== "function") return;
            try {
                const sb = await getClientFn();
                if (!sb || !sb.auth) return;
                const { data: authData } = await sb.auth.getUser();
                const user = authData && authData.user;
                if (!user) return;

                const { data } = await sb
                    .from("user_sync_state")
                    .select(resolvedBucket)
                    .eq("user_id", user.id)
                    .single();

                const nextBucket = { ...((data && data[resolvedBucket]) || {}) };
                if (saveOrNull && isValidSave(saveOrNull)) {
                    nextBucket[meta.cloudProgressKey] = saveOrNull;
                } else {
                    delete nextBucket[meta.cloudProgressKey];
                }

                await sb
                    .from("user_sync_state")
                    .upsert({ user_id: user.id, [resolvedBucket]: nextBucket }, { onConflict: "user_id" });
            } catch (_) { }
        }

        window.addEventListener("pageshow", (event) => {
            if (event.persisted) refreshOnRestore();
        });

        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") refreshOnRestore();
        });

        return {
            loadSave,
            saveResume,
            clearResume,
            refreshUI,
            refreshOnRestore,
            pullAndMergeCloud,
            pushCloudSave
        };
    }

    window.BrainArgosResumeSync = { createResumeSync };
})();