export interface RollingYearRange {
  startStr: string;        // 포함 시작일 (YYYY-MM-DD, 예: 2027-01-01 기준 -> 2026-01-02)
  endStr: string;          // 기준일/오늘 (YYYY-MM-DD, 예: 2027-01-01)
  expiredBeforeStr: string; // 만료 기준일 (이 날짜 포함 이전 기록은 1년 경과로 만료)
}

export function formatLocalYMD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalYMD(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/**
 * ATP 방식 최근 1년(롤링 1년) 랭킹 집계 기간 계산
 * - 기준일(오늘)이 2026-12-31이면: 2026-01-01 ~ 2026-12-31 포함 (2025-12-31 이전 만료)
 * - 기준일(오늘)이 2027-01-01이면: 2026-01-02 ~ 2027-01-01 포함 (2026-01-01 만료 제외, 2027-01-01 신규 반영)
 */
export function getRollingOneYearRange(baseDate: Date | string = new Date()): RollingYearRange {
  const base = typeof baseDate === 'string' ? parseLocalYMD(baseDate) : baseDate;
  const end = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const prevYear = end.getFullYear() - 1;
  const month = end.getMonth();
  const day = end.getDate();

  // 윤년 2월 29일 대응: 전년도 해당 월의 말일로 보정
  const lastDayOfPrevMonth = new Date(prevYear, month + 1, 0).getDate();
  const oneYearAgo = new Date(prevYear, month, Math.min(day, lastDayOfPrevMonth));
  const start = new Date(oneYearAgo.getFullYear(), oneYearAgo.getMonth(), oneYearAgo.getDate() + 1);

  return {
    startStr: formatLocalYMD(start),
    endStr: formatLocalYMD(end),
    expiredBeforeStr: formatLocalYMD(oneYearAgo),
  };
}

/**
 * 세션에서 YYYY-MM-DD 형식의 기준 날짜 추출
 */
export function getSessionDateStr(session: any): string {
  if (session?.date && typeof session.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(session.date.trim())) {
    return session.date.trim().slice(0, 10);
  }
  if (session?.id && typeof session.id === 'string' && /^\d{4}-\d{2}-\d{2}/.test(session.id.trim())) {
    return session.id.trim().slice(0, 10);
  }
  return '';
}

/**
 * 세션이 ATP 최근 1년 롤링 랭킹 집계 기간에 포함되는지 판정
 * - 1년이 지난 기록(dateStr < range.startStr)은 랭킹 종합에서 자동 만료 제외
 * - 최근 1년 이내 및 신규 입력된 기록(dateStr >= range.startStr)만 반영
 */
export function isSessionInRollingOneYear(session: any, range: RollingYearRange): boolean {
  const dateStr = getSessionDateStr(session);
  if (!dateStr) return false;
  return dateStr >= range.startStr;
}

export function filterRollingOneYearSessions(
  savedSessions: Record<string, any>,
  range: RollingYearRange
): Record<string, any> {
  const filtered: Record<string, any> = {};
  Object.entries(savedSessions).forEach(([id, session]) => {
    if (isSessionInRollingOneYear(session, range)) {
      filtered[id] = session;
    }
  });
  return filtered;
}
