// js/share.js - 브레인 아르고스 공통 기록 공유 모듈
(function () {
  // 1) 공통 공유 버튼 & 토스트 알림 스타일 자동 추가
  const style = document.createElement('style');
  style.textContent = `
    .ba-share-btn {
      width: 100%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 12px 16px;
      border-radius: 10px;
      font-size: 14px;
      font-weight: 700;
      color: #dbeafe;
      background: rgba(59, 130, 246, 0.14);
      border: 1px solid rgba(96, 165, 250, 0.45);
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .ba-share-btn:hover {
      background: rgba(59, 130, 246, 0.25);
      border-color: #60a5fa;
      transform: translateY(-1px);
    }
    .ba-share-toast {
      position: fixed;
      top: calc(24px + env(safe-area-inset-top, 0px));
      left: 50%;
      transform: translate(-50%, -18px);
      background: rgba(19, 27, 43, 0.96);
      border: 1px solid rgba(96, 165, 250, 0.55);
      color: #dbeafe;
      padding: 12px 20px;
      border-radius: 999px;
      font-size: 13.5px;
      font-weight: 700;
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.5);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.25s ease, transform 0.25s ease;
      z-index: 9999;
      white-space: nowrap;
    }
    .ba-share-toast.show {
      opacity: 1;
      transform: translate(-50%, 0);
    }
  `;
  document.head.appendChild(style);

  let toastTimer = null;

  function showShareToast(msg) {
    let toast = document.getElementById('baShareToast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'baShareToast';
      toast.className = 'ba-share-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = String(msg || '');
    toast.classList.add('show');
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
      toastTimer = null;
    }, 2600);
  }

  window.baShareToast = showShareToast;

  // 2) 어디서든 호출할 수 있는 공유 함수 window.baShare
  window.baShare = async function ({ title, text, url }) {
    const shareUrl = url || window.location.href;
    const fullText = [
      `[브레인 아르고스] ${title}`,
      text,
      `도전하기 → ${shareUrl}`
    ].join('\n');

    // 모바일 환경 여부 확인 (PC Windows 공유창 무한 로딩 방지)
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

    if (isMobile && navigator.share) {
      try {
        await navigator.share({ title, text: fullText, url: shareUrl });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }

    // PC 환경 또는 공유 미지원 시 즉시 클립보드 복사
    try {
      await navigator.clipboard.writeText(fullText);
      showShareToast('기록과 링크가 클립보드에 복사되었습니다!');
    } catch {
      // 구형 브라우저/권한 fallback
      const ta = document.createElement('textarea');
      ta.value = fullText;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        showShareToast('기록과 링크가 클립보드에 복사되었습니다!');
      } catch {
        showShareToast('복사에 실패했습니다. 다시 시도해 주세요.');
      }
      document.body.removeChild(ta);
    }
  };
})();