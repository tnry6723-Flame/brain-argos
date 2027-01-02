// js/ba-games-meta.js — 브레인 아르고스 게임 공통 메타 · 왕좌 · 명예의 전당 규격

(function (global) {
  function fmtMs(ms) {
    const n = Number(ms);
    if (!Number.isFinite(n) || n < 0) return "-";
    return `${(n / 1000).toFixed(2)}s`;
  }

  global.BrainArgosGamesMeta = {
    // ===== 추리 퍼즐 5종 (기존 설정 100% 유지 + 왕좌 메타 추가) =====
    zero_sum: {
      id: "zero_sum",
      title: "제로 섬",
      category: "수리 추리",
      group: "deduction",
      saveKey: "brain_argos_zs_save",
      cloudProgressKey: "zero_sum_progress",
      seedVersion: 1,
      resumeEnabled: true,
      resumeBtnId: "resumeBtn",
      bgmTrack: "logic_ambient_01",
      diffs: {
        easy: { label: "입문", totalStages: 100 },
        normal: { label: "보통", totalStages: 100 },
        hard: { label: "도전", totalStages: 100 }
      },
      scoreType: "time_asc",
      throneTitle: "제로의 설계자",
      throneIcon: `<svg class="ba-rk-throne-svg" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="zsThroneGrad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#38BDF8"/><stop offset="50%" stop-color="#818CF8"/><stop offset="100%" stop-color="#2DD4BF"/></linearGradient></defs><path d="M12 2L21 7V17L12 22L3 17V7L12 2Z" fill="rgba(56,189,248,0.14)" stroke="url(#zsThroneGrad)" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="4.2" stroke="#FDE68A" stroke-width="1.8"/><path d="M7.5 12H5.5M18.5 12H16.5M12 7.5V5.5M12 18.5V16.5" stroke="#38BDF8" stroke-width="1.5" stroke-linecap="round"/></svg>`,
      throneFrame: "frame-throne-zerosum",
      formatScore: fmtMs
    },
    ripening_orchard: {
      id: "ripening_orchard",
      title: "후숙의 정원",
      category: "추리",
      group: "deduction",
      saveKey: "brain_argos_ro_save_v2",
      cloudProgressKey: "ripening_orchard_progress",
      seedVersion: 2,
      resumeEnabled: true,
      resumeBtnId: "resumeBtn",
      bgmTrack: "orchard_calm",
      diffs: {
        intro: { label: "입문", totalStages: 10 },
        normal: { label: "보통", totalStages: 30 },
        challenge: { label: "도전", totalStages: 60 }
      },
      scoreType: "time_asc",
      throneTitle: "시간의 정원사",
      throneIcon: "⚜️",
      throneFrame: "frame-throne-orchard",
      formatScore: fmtMs
    },
    coloring_map: {
      id: "coloring_map",
      title: "컬러링맵",
      category: "추리",
      group: "deduction",
      saveKey: "brain_argos_cm_save_v1",
      cloudProgressKey: "coloring_map_progress",
      seedVersion: 1,
      resumeEnabled: true,
      resumeBtnId: "resumeBtn",
      bgmTrack: "logic_ambient_02",
      diffs: {
        easy: { label: "입문", totalStages: 40 },
        normal: { label: "보통", totalStages: 40 },
        hard: { label: "도전", totalStages: 40 }
      },
      scoreType: "time_asc",
      throneTitle: "사색의 지도사",
      throneIcon: "🔮",
      throneFrame: "frame-throne-coloring",
      formatScore: fmtMs
    },
    snowball: {
      id: "snowball",
      title: "스노우볼",
      category: "추리",
      group: "deduction",
      saveKey: "brain_argos_sb_save_v1",
      cloudProgressKey: "snowball_progress",
      seedVersion: 1,
      resumeEnabled: true,
      resumeBtnId: "resumeBtn",
      bgmTrack: "winter_chime",
      diffs: {
        normal: { label: "기본", totalStages: 60 }
      },
      scoreType: "time_asc",
      throneTitle: "설원의 궤적가",
      throneIcon: "❄️",
      throneFrame: "frame-throne-snowball",
      formatScore: fmtMs
    },
    sumaksae_workshop: {
      id: "sumaksae_workshop",
      title: "수막새 공방",
      category: "공간 추리",
      group: "deduction",
      saveKey: "brain_argos_sw_save_v1",
      cloudProgressKey: "sumaksae_workshop_progress",
      seedVersion: 1,
      resumeEnabled: true,
      resumeBtnId: "resumeBtn",
      bgmTrack: "heritage_koto",
      diffs: {
        normal: { label: "기본", totalStages: 60 }
      },
      scoreType: "time_asc",
      throneTitle: "천년의 와장",
      throneIcon: "🏵️",
      throneFrame: "frame-throne-sumaksae",
      formatScore: fmtMs
    },

    // ===== 감각 게임 6종 (9단계 연동 대비 · resumeEnabled: false) =====
    breath_10s: {
      id: "breath_10s",
      title: "10초의 숨결",
      category: "시간 감각",
      group: "sense",
      resumeEnabled: false,
      scoreType: "error_asc",
      throneTitle: "찰나의 지배자",
      throneIcon: "⚡",
      throneFrame: "frame-throne-sense",
      formatScore: (v) => `±${Number(v).toFixed(2)}s`
    },
    gold_flash: {
      id: "gold_flash",
      title: "금빛 섬광",
      category: "반사신경",
      group: "sense",
      resumeEnabled: false,
      scoreType: "time_asc",
      throneTitle: "섬광의 포착자",
      throneIcon: "⚡",
      throneFrame: "frame-throne-sense",
      formatScore: (v) => `${Math.round(Number(v))}ms`
    },
    number_sprint: {
      id: "number_sprint",
      title: "순서의 질주",
      category: "순발력",
      group: "sense",
      resumeEnabled: false,
      scoreType: "time_asc",
      throneTitle: "질주의 설계자",
      throneIcon: "⚡",
      throneFrame: "frame-throne-sense",
      formatScore: (v) => `${Number(v).toFixed(2)}s`
    },
    afterimage: {
      id: "afterimage",
      title: "잔상의 기억",
      category: "기억력",
      group: "sense",
      resumeEnabled: false,
      scoreType: "score_desc",
      throneTitle: "잔상의 수호자",
      throneIcon: "⚡",
      throneFrame: "frame-throne-sense",
      formatScore: (v) => `${Math.round(Number(v))}단계`
    },
    odd_hue: {
      id: "odd_hue",
      title: "어긋난 색조",
      category: "색채 감각",
      group: "sense",
      resumeEnabled: false,
      scoreType: "score_desc",
      throneTitle: "색채의 감식가",
      throneIcon: "⚡",
      throneFrame: "frame-throne-sense",
      formatScore: (v) => `${Math.round(Number(v))}단계`
    },
    point_balance: {
      id: "point_balance",
      title: "한 점의 균형",
      category: "타이밍",
      group: "sense",
      resumeEnabled: false,
      scoreType: "score_desc",
      throneTitle: "영점의 조율사",
      throneIcon: "⚡",
      throneFrame: "frame-throne-sense",
      formatScore: (v) => `${Math.round(Number(v))}단계`
    }
  };

  // 종합 명예의 전당 4대 부문 & 조회 헬퍼 (기존 게임 순회 로직과 충돌 방지)
  global.BrainArgosHofMeta = {
    HOF_CATEGORIES: Object.freeze([
      { id: "nohint", name: "노힌트 마스터", title: "무결점의 지성", icon: "👑", frame: "frame-hof-nohint" },
      { id: "stages", name: "최다 완주자", title: "아르고스의 개척자", icon: "🧭", frame: "frame-hof-stages" },
      { id: "tokens", name: "토큰 대부호", title: "황금빛 수집가", icon: "🪙", frame: "frame-hof-tokens" },
      { id: "defense", name: "철벽 방어자", title: "난공불락의 수호자", icon: "🛡️", frame: "frame-hof-defense" }
    ]),
    getGameMeta(gameId) {
      return global.BrainArgosGamesMeta[gameId] || {
        id: gameId,
        title: gameId,
        group: "deduction",
        scoreType: "time_asc",
        throneTitle: "아르고스 챔피언",
        throneIcon: "👑",
        throneFrame: "frame-golden",
        formatScore: fmtMs
      };
    },
    listByGroup(group) {
      return Object.values(global.BrainArgosGamesMeta).filter((g) => g.group === group);
    }
  };
})(window);