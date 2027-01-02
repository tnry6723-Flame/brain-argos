// js/ba-ranking-mode.js — 브레인 아르고스 공용 10판 지도형 랭킹모드 엔진 (참가 게이트 + 전용 배경)

(function (global) {
    const RANKING_SEASON = "s1";
    const TOTAL_STEPS = 10;
    const RANKING_EMBLEM_SVG = `
    <svg class="ba-rk-emblem" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="baGoldGrad" x1="2" y1="2" x2="26" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#FEF08A"/>
          <stop offset="50%" stop-color="#F59E0B"/>
          <stop offset="100%" stop-color="#B45309"/>
        </linearGradient>
      </defs>
      <path d="M14 2.5L24 7.8V15.4C24 20.8 19.8 24.4 14 26C8.2 24.4 4 20.8 4 15.4V7.8L14 2.5Z"
            fill="rgba(245, 158, 11, 0.14)" stroke="url(#baGoldGrad)" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M8.5 11.2L11 13.5L14 9.5L17 13.5L19.5 11.2L18.4 16.5H9.6L8.5 11.2Z"
            fill="url(#baGoldGrad)"/>
      <path d="M14 18.2L16.3 20.2L14 22.2L11.7 20.2L14 18.2Z"
            fill="#FEF08A"/>
    </svg>
  `.trim();
    const GOOGLE_LOGO_SVG = `
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style="flex-shrink:0;">
      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"/>
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"/>
      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"/>
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"/>
    </svg>
  `.trim();

    function fmtMs(ms) {
        const n = Number(ms);
        if (!Number.isFinite(n) || n < 0) return "-";
        return `${(n / 1000).toFixed(2)}s`;
    }

    function injectRankingStyles() {
        if (document.getElementById("ba-ranking-mode-style")) return;
        const style = document.createElement("style");
        style.id = "ba-ranking-mode-style";
        style.textContent = `
      /* 랭킹모드 전용: 왕좌의 전당 배경 연출 */
      @keyframes baThroneShimmer {
        0%, 100% { opacity: 0.72; }
        50% { opacity: 1; }
      }

      body.ba-ranking-active {
        background-color: #060913 !important;
        background-image:
          radial-gradient(ellipse 75% 48% at 50% -6%, rgba(251, 191, 36, 0.34) 0%, rgba(245, 158, 11, 0.12) 42%, transparent 72%),
          radial-gradient(circle at 12% 28%, rgba(168, 85, 247, 0.16) 0%, transparent 44%),
          radial-gradient(circle at 88% 28%, rgba(56, 189, 248, 0.14) 0%, transparent 44%),
          radial-gradient(ellipse 65% 45% at 50% 108%, rgba(217, 119, 6, 0.22) 0%, transparent 65%),
          url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='96' height='96' viewBox='0 0 96 96'%3E%3Cg fill='none' stroke='%23f59e0b' stroke-width='0.9' opacity='0.14'%3E%3Cpath d='M48 6L90 48L48 90L6 48Z'/%3E%3Cpath d='M48 22L74 48L48 74L22 48Z' opacity='0.65'/%3E%3Ccircle cx='48' cy='48' r='2.2' fill='%23fde68a' stroke='none' opacity='0.7'/%3E%3C/g%3E%3C/svg%3E"),
          linear-gradient(180deg, #111629 0%, #070b15 55%, #0c0f1d 100%) !important;
        background-size: cover, cover, cover, cover, 96px 96px, cover !important;
        background-attachment: fixed !important;
      }

      body.ba-ranking-active::before {
        content: "";
        position: fixed;
        top: 0; left: 0; right: 0;
        height: 4px;
        z-index: 2000;
        background: linear-gradient(90deg, transparent 4%, #b45309 20%, #fbbf24 42%, #fef08a 50%, #fbbf24 58%, #b45309 80%, transparent 96%);
        box-shadow: 0 0 22px rgba(251, 191, 36, 0.9), 0 2px 12px rgba(245, 158, 11, 0.6);
        animation: baThroneShimmer 3.2s ease-in-out infinite;
        pointer-events: none;
      }

      body.ba-ranking-active .panel.game-shell {
        border: 1px solid rgba(251, 191, 36, 0.55) !important;
        box-shadow:
          0 24px 70px rgba(0, 0, 0, 0.72),
          0 0 42px rgba(245, 158, 11, 0.18),
          inset 0 1px 0 rgba(254, 240, 138, 0.25) !important;
      }

      body.ba-ranking-active .mode-badge {
        background: linear-gradient(135deg, rgba(245, 158, 11, 0.28), rgba(180, 83, 9, 0.22)) !important;
        border-color: rgba(254, 240, 138, 0.65) !important;
        color: #fef08a !important;
        box-shadow: 0 0 14px rgba(245, 158, 11, 0.35);
      }

      /* 랭킹모드 입장 전 지도 모달 (왕좌의 전당 대기실 배경) */
      .ba-rk-backdrop {
        position: fixed; inset: 0; z-index: 2500;
        background-color: rgba(6, 9, 18, 0.88);
        background-image:
          radial-gradient(ellipse 70% 45% at 50% 0%, rgba(251, 191, 36, 0.28) 0%, transparent 65%),
          radial-gradient(circle at 18% 82%, rgba(168, 85, 247, 0.14) 0%, transparent 45%),
          radial-gradient(circle at 82% 82%, rgba(56, 189, 248, 0.12) 0%, transparent 45%),
          url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='96' height='96' viewBox='0 0 96 96'%3E%3Cg fill='none' stroke='%23f59e0b' stroke-width='0.9' opacity='0.11'%3E%3Cpath d='M48 6L90 48L48 90L6 48Z'/%3E%3Ccircle cx='48' cy='48' r='2' fill='%23fde68a' stroke='none' opacity='0.6'/%3E%3C/g%3E%3C/svg%3E");
        background-size: cover, cover, cover, 96px 96px;
        backdrop-filter: blur(8px);
        display: none; align-items: center; justify-content: center;
        padding: 16px;
      }
      .ba-rk-backdrop.open { display: flex; }
      .ba-rk-modal {
        width: 100%; max-width: 520px; max-height: 88vh; overflow-y: auto;
        background: linear-gradient(180deg, #161d2f 0%, #101624 100%);
        border: 1px solid rgba(251, 191, 36, 0.45); border-radius: 18px;
        padding: 20px; color: #e6ecf5;
        box-shadow:
          0 28px 70px rgba(0, 0, 0, 0.72),
          0 0 36px rgba(245, 158, 11, 0.16),
          inset 0 1px 0 rgba(254, 240, 138, 0.22);
        font-family: -apple-system, BlinkMacSystemFont, "Pretendard", sans-serif;
      }
      .ba-rk-head {
        display: flex; justify-content: space-between; align-items: center;
        margin-bottom: 12px;
      }
      .ba-rk-title { font-size: 1.12rem; font-weight: 800; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .ba-rk-emblem { width: 22px; height: 22px; flex-shrink: 0; filter: drop-shadow(0 0 6px rgba(245, 158, 11, 0.45)); }
      .ba-rk-emblem-lg { width: 24px; height: 24px; }
      .ba-rk-badge {
        font-size: 0.7rem; font-weight: 800; padding: 3px 8px; border-radius: 999px;
        background: rgba(245, 158, 11, 0.18); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.45);
      }
      .ba-rk-close {
        background: transparent; border: none; color: #93a1b8;
        font-size: 1.4rem; cursor: pointer; padding: 2px 6px;
      }
      .ba-rk-throne-box {
        background: linear-gradient(135deg, rgba(245, 158, 11, 0.14), rgba(30, 41, 59, 0.7));
        border: 1px solid rgba(245, 158, 11, 0.38); border-radius: 12px;
        padding: 12px 14px; margin-bottom: 14px;
        display: flex; justify-content: space-between; align-items: center; gap: 10px;
      }
      .ba-rk-throne-left { font-size: 0.84rem; line-height: 1.45; }
      .ba-rk-throne-left strong { color: #fde68a; }
      .ba-rk-throne-score { font-size: 1.05rem; font-weight: 800; color: #2dd4bf; white-space: nowrap; }
      .ba-rk-stats {
        display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 14px;
      }
      .ba-rk-stat {
        background: #0b101b; border: 1px solid #222d44; border-radius: 10px;
        padding: 9px 6px; text-align: center;
      }
      .ba-rk-stat strong { display: block; font-size: 1rem; color: #60a5fa; }
      .ba-rk-stat span { font-size: 0.72rem; color: #93a1b8; }
      .ba-rk-map {
        display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin-bottom: 14px;
      }
      .ba-rk-node {
        background: #0d1320; border: 1px solid #25314a; border-radius: 10px;
        padding: 10px 4px; text-align: center; position: relative;
        transition: all 0.15s ease;
      }
      .ba-rk-node.cleared {
        background: rgba(16, 185, 129, 0.14); border-color: rgba(16, 185, 129, 0.55);
      }
      .ba-rk-node.current {
        background: rgba(96, 165, 250, 0.18); border-color: #60a5fa;
        box-shadow: 0 0 12px rgba(96, 165, 250, 0.35);
      }
      .ba-rk-node.locked { opacity: 0.45; }
      .ba-rk-node-num { font-size: 0.78rem; font-weight: 800; color: #cbd5e1; }
      .ba-rk-node-time { font-size: 0.72rem; color: #2dd4bf; margin-top: 3px; font-variant-numeric: tabular-nums; }
      .ba-rk-actions { display: flex; gap: 8px; margin-bottom: 14px; }
      .ba-rk-btn-primary {
        flex: 1; background: linear-gradient(135deg, #f59e0b, #fbbf24);
        color: #0b0e14; border: none; border-radius: 10px;
        padding: 11px 14px; font-size: 0.92rem; font-weight: 800; cursor: pointer;
      }
      .ba-rk-btn-primary:disabled { opacity: 0.6; cursor: wait; }
      .ba-rk-btn-gate {
        flex: 1; background: #1e293b; color: #fde68a;
        border: 1px solid rgba(245, 158, 11, 0.5); border-radius: 10px;
        padding: 11px 14px; font-size: 0.9rem; font-weight: 800; cursor: pointer;
      }
        .ba-rk-btn-google {
        flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 8px;
        background: #ffffff; color: #1f2937;
        border: 1px solid #d1d5db; border-radius: 10px;
        padding: 11px 14px; font-size: 0.92rem; font-weight: 800; cursor: pointer;
        transition: background 0.15s ease, transform 0.1s ease;
      }
      .ba-rk-btn-google:hover { background: #f3f4f6; }
      .ba-rk-btn-google:disabled { opacity: 0.6; cursor: wait; }
      .ba-rk-throne-title-row {
        display: inline-flex; align-items: center; gap: 6px;
      }
      .ba-rk-throne-svg {
        width: 20px; height: 20px; flex-shrink: 0;
        filter: drop-shadow(0 0 6px rgba(56, 189, 248, 0.45));
      }
      .ba-rk-btn-sub {
        background: #1b2436; color: #cbd5e1; border: 1px solid #303f5e;
        border-radius: 10px; padding: 11px 12px; font-size: 0.82rem; font-weight: 700; cursor: pointer;
      }
      .ba-rk-gate-notice {
        background: rgba(245, 158, 11, 0.1); border: 1px solid rgba(245, 158, 11, 0.32);
        border-radius: 10px; padding: 10px 12px; margin-bottom: 12px;
        font-size: 0.8rem; color: #fde68a; line-height: 1.45;
      }
      .ba-rk-notice {
        font-size: 0.76rem; color: #93a1b8; margin-bottom: 12px; line-height: 1.45;
      }
      .ba-rk-board-title {
        font-size: 0.82rem; font-weight: 800; color: #cbd5e1;
        margin: 12px 0 8px; padding-top: 12px; border-top: 1px solid #232f47;
      }
      .ba-rk-board-row {
        display: flex; justify-content: space-between; align-items: center;
        padding: 7px 10px; border-radius: 8px; background: #0d1320;
        border: 1px solid #1e2940; margin-bottom: 6px; font-size: 0.82rem;
      }
      .ba-rk-outcome {
        background: rgba(96, 165, 250, 0.14); border: 1px solid rgba(96, 165, 250, 0.45);
        border-radius: 10px; padding: 10px 12px; margin-bottom: 12px;
        font-size: 0.86rem; font-weight: 700; color: #dbeafe; text-align: center;
      }
    `;
        document.head.appendChild(style);
    }

    function createRankingCourse(options) {
        const {
            gameId,
            onStartStage, // (stepNum, seedStr) => void
            onExitRanking // () => void (optional)
        } = options || {};

        if (!gameId || typeof onStartStage !== "function") {
            throw new Error("[ba-ranking-mode] gameId와 onStartStage 콜백이 필요합니다.");
        }

        injectRankingStyles();

        const STORAGE_KEY = `ba_ranking_run_${RANKING_SEASON}_${gameId}`;
        let activeMode = false;
        let lastOutcomeMsg = "";

        function setArenaBackground(isOn) {
            document.body.classList.toggle("ba-ranking-active", Boolean(isOn));
        }

        function loadRun() {
            try {
                const raw = localStorage.getItem(STORAGE_KEY);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed && Array.isArray(parsed.stageTimes)) return parsed;
                }
            } catch (_) { }
            return {
                season: RANKING_SEASON,
                stageTimes: [],
                completed: false,
                updatedAt: Date.now()
            };
        }

        function saveRun(run) {
            run.updatedAt = Date.now();
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(run));
            } catch (_) { }
        }

        function resetRun() {
            try {
                localStorage.removeItem(STORAGE_KEY);
            } catch (_) { }
            lastOutcomeMsg = "";
        }

        function getSeed(stepNum) {
            return `ranking_${RANKING_SEASON}:${gameId}:stage_${stepNum}`;
        }

        function getCurrentStep() {
            const run = loadRun();
            return Math.min(TOTAL_STEPS, run.stageTimes.length + 1);
        }

        function getAverageMs(stageTimes) {
            if (!stageTimes || stageTimes.length === 0) return 0;
            const sum = stageTimes.reduce((acc, v) => acc + Number(v || 0), 0);
            return Math.round(sum / stageTimes.length);
        }

        // 모달 DOM 생성 (1회)
        let backdrop = document.getElementById(`ba-rk-modal-${gameId}`);
        if (!backdrop) {
            backdrop = document.createElement("div");
            backdrop.id = `ba-rk-modal-${gameId}`;
            backdrop.className = "ba-rk-backdrop";
            backdrop.innerHTML = `<div class="ba-rk-modal"></div>`;
            backdrop.addEventListener("click", (e) => {
                if (e.target === backdrop) closeModal();
            });
            document.body.appendChild(backdrop);
        }

        function closeModal() {
            backdrop.classList.remove("open");
        }

        async function renderModal() {
            const run = loadRun();
            const clearedCount = run.stageTimes.length;
            const nextStep = Math.min(TOTAL_STEPS, clearedCount + 1);
            const avgMs = getAverageMs(run.stageTimes);
            const meta = global.BrainArgosHofMeta?.getGameMeta(gameId) || {
                title: gameId,
                throneTitle: "아르고스 챔피언",
                throneIcon: "👑"
            };

            const rec = global.BrainArgosRecords;
            let isGoogleLinked = false;
            let hasNickname = false;
            if (rec) {
                await rec.init();
                const status = await rec.getGoogleLinkStatus();
                isGoogleLinked = Boolean(status?.linked);
                const profile = rec.getProfile();
                hasNickname = Boolean(profile && profile.nickname && profile.nickname.trim());
            }

            const canParticipate = isGoogleLinked && hasNickname;

            let gateNoticeHtml = "";
            let actionButtonsHtml = "";
            if (!isGoogleLinked) {
                gateNoticeHtml = `<div class="ba-rk-gate-notice">공식 랭킹모드(왕좌·칭호·순위표)는 <strong>구글 계정 로그인</strong> 후 참가할 수 있습니다.</div>`;
                actionButtonsHtml = `<button type="button" class="ba-rk-btn-google" id="baRkLoginBtn">${GOOGLE_LOGO_SVG}<span>구글 계정으로 로그인하고 참가하기</span></button>`;
            } else if (!hasNickname) {
                gateNoticeHtml = `<div class="ba-rk-gate-notice">👤 순위표와 왕좌에 표시될 <strong>닉네임</strong>을 먼저 설정해 주세요.</div>`;
                actionButtonsHtml = `<button type="button" class="ba-rk-btn-gate" id="baRkNickBtn">👤 메인에서 닉네임 설정 후 참가하기</button>`;
            } else {
                actionButtonsHtml = `
          <button type="button" class="ba-rk-btn-primary" id="baRkStartBtn">
            ${run.completed ? "🔄 새 10판 코스 도전하기" : (clearedCount > 0 ? `▶ #${nextStep} 이어서 도전` : "▶ #1 공식 코스 시작")}
          </button>
          ${clearedCount > 0 && !run.completed ? `<button type="button" class="ba-rk-btn-sub" id="baRkResetBtn">초기화</button>` : ""}
        `;
            }

            const modalEl = backdrop.querySelector(".ba-rk-modal");
            modalEl.innerHTML = `
        <div class="ba-rk-head">
          <div class="ba-rk-title">
            ${RANKING_EMBLEM_SVG}
            <span>${meta.title} 랭킹모드</span>
            <span class="ba-rk-badge">도전 · 노힌트 · 10판</span>
          </div>
          <button type="button" class="ba-rk-close" data-rk-close="1">×</button>
        </div>

        <div class="ba-rk-throne-box" id="baRkThroneBox">
          <div class="ba-rk-throne-left">
            <div class="ba-rk-throne-title-row">${meta.throneIcon} <span>현역 왕좌 · <strong>${meta.throneTitle}</strong></span></div>
            <div style="color:#93a1b8; font-size:0.78rem;">불러오는 중...</div>
          </div>
          <div class="ba-rk-throne-score">-</div>
        </div>

        ${lastOutcomeMsg ? `<div class="ba-rk-outcome">${lastOutcomeMsg}</div>` : ""}
        ${gateNoticeHtml}

        <div class="ba-rk-stats">
          <div class="ba-rk-stat">
            <strong>${clearedCount} / ${TOTAL_STEPS}</strong>
            <span>진행 현황</span>
          </div>
          <div class="ba-rk-stat">
            <strong>${clearedCount > 0 ? fmtMs(avgMs) : "-"}</strong>
            <span>현재 평균 시간</span>
          </div>
          <div class="ba-rk-stat">
            <strong>노힌트</strong>
            <span>공식 경기장 규칙</span>
          </div>
        </div>

        <div class="ba-rk-map">
          ${Array.from({ length: TOTAL_STEPS }, (_, idx) => {
                const step = idx + 1;
                const isCleared = idx < clearedCount;
                const isCurrent = canParticipate && !run.completed && step === nextStep;
                const cls = isCleared ? "cleared" : (isCurrent ? "current" : "locked");
                const timeText = isCleared ? fmtMs(run.stageTimes[idx]) : (isCurrent ? "도전" : "잠금");
                return `
              <div class="ba-rk-node ${cls}">
                <div class="ba-rk-node-num">#${step}</div>
                <div class="ba-rk-node-time">${isCleared ? "✓ " : ""}${timeText}</div>
              </div>
            `;
            }).join("")}
        </div>

        <div class="ba-rk-notice">
          • 일반 1~100스테이지와 별도의 공식 시드 10판으로 겨룹니다.<br/>
          • 중간에 나가도 완료한 판 기록이 자동 저장되어 이어서 완주할 수 있습니다.
        </div>

        <div class="ba-rk-actions">
          ${actionButtonsHtml}
        </div>

        <div class="ba-rk-board-title">📊 공식 랭킹 TOP 10 (10판 평균)</div>
        <div id="baRkLeaderboard">
          <div style="text-align:center; color:#93a1b8; font-size:0.8rem; padding:12px 0;">순위표 불러오는 중...</div>
        </div>
      `;

            modalEl.querySelector("[data-rk-close]").addEventListener("click", closeModal);

            const loginBtn = modalEl.querySelector("#baRkLoginBtn");
            if (loginBtn && rec) {
                loginBtn.addEventListener("click", async () => {
                    loginBtn.disabled = true;
                    const res = await rec.loginOrLinkGoogle();
                    if (res && !res.ok) loginBtn.disabled = false;
                });
            }

            const nickBtn = modalEl.querySelector("#baRkNickBtn");
            if (nickBtn) {
                nickBtn.addEventListener("click", () => {
                    window.location.href = "../../index.html";
                });
            }

            const startBtn = modalEl.querySelector("#baRkStartBtn");
            if (startBtn) {
                startBtn.addEventListener("click", () => {
                    if (run.completed) {
                        resetRun();
                    }
                    const curStep = getCurrentStep();
                    activeMode = true;
                    setArenaBackground(true);
                    lastOutcomeMsg = "";
                    closeModal();
                    onStartStage(curStep, getSeed(curStep));
                });
            }

            const resetBtn = modalEl.querySelector("#baRkResetBtn");
            if (resetBtn) {
                resetBtn.addEventListener("click", () => {
                    if (!confirm("진행 중인 10판 랭킹 기록을 초기화하고 #1부터 다시 시작할까요?")) return;
                    resetRun();
                    renderModal();
                });
            }

            // 서버에서 현역 1위 왕좌 & TOP 10 순위표 조회
            if (rec && typeof rec.getGameThrone === "function") {
                const [throne, board] = await Promise.all([
                    rec.getGameThrone(gameId),
                    rec.getGameRanking(gameId, "time_asc", 10)
                ]);

                const throneBox = modalEl.querySelector("#baRkThroneBox");
                if (throneBox) {
                    if (throne) {
                        throneBox.innerHTML = `
              <div class="ba-rk-throne-left">
                <div class="ba-rk-throne-title-row">${meta.throneIcon} <span>현역 왕좌 · <strong>${meta.throneTitle}</strong></span></div>
                <div style="color:#cbd5e1; font-size:0.8rem; margin-top:2px;">
                  <strong>${throne.champion_nickname}</strong> · 방어 ${throne.defense_count || 0}회
                </div>
              </div>
              <div class="ba-rk-throne-score">${fmtMs(throne.best_score)}</div>
            `;
                    } else {
                        throneBox.innerHTML = `
              <div class="ba-rk-throne-left">
                <div class="ba-rk-throne-title-row">${meta.throneIcon} <span>현역 왕좌 · <strong>${meta.throneTitle}</strong></span></div>
                <div style="color:#93a1b8; font-size:0.78rem;">아직 왕좌가 비어 있습니다. 최초의 1위에 도전하세요!</div>
              </div>
              <div class="ba-rk-throne-score">공석</div>
            `;
                    }
                }

                const boardEl = modalEl.querySelector("#baRkLeaderboard");
                if (boardEl) {
                    if (!board || board.length === 0) {
                        boardEl.innerHTML = `<div style="text-align:center; color:#93a1b8; font-size:0.8rem; padding:12px 0;">아직 10판 완주 기록이 없습니다.</div>`;
                    } else {
                        boardEl.innerHTML = board.map((row, i) => `
              <div class="ba-rk-board-row">
                <span><strong>${i + 1}.</strong> ${row.nickname}</span>
                <strong style="color:#2dd4bf;">${fmtMs(row.score_value)}</strong>
              </div>
            `).join("");
                    }
                }
            }
        }

        function openModal() {
            backdrop.classList.add("open");
            void renderModal();
        }

        async function completeStage(clearMs) {
            if (!activeMode) return null;
            const run = loadRun();
            const cleanMs = Math.max(100, Math.round(Number(clearMs) || 0));
            run.stageTimes.push(cleanMs);

            if (run.stageTimes.length >= TOTAL_STEPS) {
                run.completed = true;
                saveRun(run);
                activeMode = false;
                setArenaBackground(false);

                const avgMs = getAverageMs(run.stageTimes);
                const totalMs = run.stageTimes.reduce((a, b) => a + b, 0);
                const meta = global.BrainArgosHofMeta?.getGameMeta(gameId) || { throneTitle: "챔피언" };

                let submitRes = null;
                const rec = global.BrainArgosRecords;
                if (rec && typeof rec.submitRankingRecord === "function") {
                    submitRes = await rec.submitRankingRecord(gameId, avgMs, "time_asc", {
                        season: RANKING_SEASON,
                        stageTimes: run.stageTimes,
                        totalMs
                    });
                }

                if (submitRes?.status === "CROWNED" || submitRes?.status === "DETHRONED") {
                    lastOutcomeMsg = `👑 10판 완주 (평균 ${fmtMs(avgMs)})! 새로운 왕좌 [${meta.throneTitle}]에 등극했습니다!`;
                } else if (submitRes?.status === "SELF_IMPROVED") {
                    lastOutcomeMsg = `🔥 10판 완주 (평균 ${fmtMs(avgMs)})! 본인의 1위 기록을 경신했습니다!`;
                } else if (submitRes?.status === "DEFENDED") {
                    lastOutcomeMsg = `⚔️ 10판 완주 (평균 ${fmtMs(avgMs)})! 기록이 등재되었습니다. (현역 1위 방어 +1)`;
                } else if (submitRes?.status === "NO_NICKNAME") {
                    lastOutcomeMsg = `🎉 10판 완주 (평균 ${fmtMs(avgMs)})! 메인에서 닉네임을 설정하면 공식 랭킹에 등록됩니다.`;
                } else {
                    lastOutcomeMsg = `🎉 10판 코스 완주! 평균 시간: ${fmtMs(avgMs)}`;
                }

                openModal();
                return { finished: true, avgMs, submitRes };
            }

            saveRun(run);
            openModal();
            return { finished: false, clearedCount: run.stageTimes.length, nextStep: run.stageTimes.length + 1 };
        }

        function exitMode() {
            activeMode = false;
            setArenaBackground(false);
            if (typeof onExitRanking === "function") onExitRanking();
        }

        return {
            openModal,
            closeModal,
            isActive: () => activeMode,
            getCurrentStep,
            getSeed,
            completeStage,
            exitMode
        };
    }

    global.BrainArgosRankingMode = { createRankingCourse, getEmblemSvg: () => RANKING_EMBLEM_SVG };
    if (global.BrainArgosPuzzleCore) {
        global.BrainArgosPuzzleCore.createRankingCourse = createRankingCourse;
    }
})(window);