/**
 * 카카오톡 인앱 브라우저 감지 및 외부 기본 브라우저 / 크롬 전환 유틸리티
 */

export function isKakaoInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /KAKAOTALK/i.test(navigator.userAgent || '');
}

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent || '');
}

export function isAndroidKakaoInApp(): boolean {
  return isAndroidDevice() && isKakaoInAppBrowser();
}

/**
 * 현재 탭/세션 상태를 보존한 외부 브라우저 오픈용 URL 생성
 */
export function buildExternalTargetUrl(activeTab?: string, currentSessionId?: string | null): string {
  if (typeof window === 'undefined') return '';
  try {
    const url = new URL(window.location.href);
    let storedTab = '';
    let storedSession: string | null = null;
    try {
      storedTab = localStorage.getItem('activeTab') || '';
      storedSession = localStorage.getItem('currentSessionId');
    } catch {
      // ignore storage access errors
    }
    const resolvedTab = activeTab || url.searchParams.get('tab') || storedTab;
    const resolvedSession = currentSessionId ?? url.searchParams.get('session') ?? storedSession;
    if (resolvedTab) {
      url.searchParams.set('tab', resolvedTab);
    }
    if (resolvedSession && (resolvedTab === 'rankings' || resolvedTab === 'matchInput' || resolvedTab === 'playerSetup')) {
      url.searchParams.set('session', resolvedSession);
    }
    return url.toString();
  } catch {
    return window.location.href;
  }
}

/**
 * 안드로이드 기본 브라우저(크롬 / 삼성 인터넷 등)로 현재 페이지 열기
 */
export function openInDefaultBrowser(targetUrl?: string): void {
  if (typeof window === 'undefined') return;
  const url = targetUrl || buildExternalTargetUrl();

  if (isKakaoInAppBrowser()) {
    window.location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
    return;
  }

  window.open(url, '_blank', 'noopener,noreferrer');
}

/**
 * 안드로이드 Chrome 앱으로 직접 열기 (Chrome 미설치 시 기본 브라우저로 자동 폴백)
 */
export function openInChromeBrowser(targetUrl?: string): void {
  if (typeof window === 'undefined') return;
  const url = targetUrl || buildExternalTargetUrl();

  if (isAndroidDevice()) {
    const schemeMatch = url.match(/^(https?):\/\/(.*)$/i);
    if (schemeMatch) {
      const scheme = schemeMatch[1].toLowerCase();
      const rest = schemeMatch[2];
      window.location.href = `intent://${rest}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
      return;
    }
  }

  openInDefaultBrowser(url);
}
