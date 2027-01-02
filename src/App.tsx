import { useState, useEffect, useMemo, useRef } from 'react';
import { Camera, Plus, Trash2, ArrowUpDown, X, User, Users, Edit, Medal, List, Award, BarChart2, Utensils, BookOpen, Download, TrendingUp, Share2, Check, ExternalLink } from 'lucide-react';
import './index.css';
import membersData from './members.json';
import { collection, doc, onSnapshot, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from './firebase';
import hanulLogo from './assets/hanul_logo.jpg';
import PlayerSetup from './components/PlayerSetup';
import MatchInput from './components/MatchInput';
import RankingsView from './components/RankingsView';
import LeagueHistory from './components/LeagueHistory';
import MemberStats from './components/MemberStats';
import MealCalculator from './components/MealCalculator';
import HanullogTab from './components/HanullogTab';
import StockRecommendations from './components/StockRecommendations';
import combinations from './data/combinations.json';
import {
  formatLocalYMD,
  getRollingOneYearRange,
  getSessionDateStr,
  filterRollingOneYearSessions,
} from './utils/rankingPeriod';
import {
  isAndroidKakaoInApp,
  buildExternalTargetUrl,
  openInDefaultBrowser,
  openInChromeBrowser,
} from './utils/openExternalBrowser';

const charToIndex = (c: string) => {
  if (c >= '1' && c <= '9') return parseInt(c) - 1;
  return c.charCodeAt(0) - 'A'.charCodeAt(0) + 9;
};

const countAwardsInLine = (rawLine: string): { w: number; s: number } => {
  const line = String(rawLine || '').trim();
  if (!line) return { w: 0, s: 0 };

  let w = 0;
  let s = 0;
  let matchedExplicitCount = false;

  // '준우승 N회'를 먼저 추출하여 '우승'과 중복 매칭 방지
  let remaining = line.replace(/준우승\s*(\d+)\s*회/g, (_, cnt) => {
    s += parseInt(cnt, 10) || 0;
    matchedExplicitCount = true;
    return ' ';
  });
  remaining = remaining.replace(/우승\s*(\d+)\s*회/g, (_, cnt) => {
    w += parseInt(cnt, 10) || 0;
    matchedExplicitCount = true;
    return ' ';
  });
  remaining = remaining.replace(/(?:입상|4강|3위)\s*(\d+)\s*회/g, (_, cnt) => {
    s += parseInt(cnt, 10) || 0;
    matchedExplicitCount = true;
    return ' ';
  });

  if (matchedExplicitCount) {
    return { w, s };
  }

  if (line.includes('준우승')) return { w: 0, s: 1 };
  if (line.includes('우승')) return { w: 1, s: 0 };
  if (line.includes('입상') || line.includes('4강') || line.includes('3위')) return { w: 0, s: 1 };
  return { w: 0, s: 0 };
};

const countManualTournamentAwards = (text?: string): { w: number; s: number } => {
  const total = { w: 0, s: 0 };
  if (!text) return total;
  text.split(/\r?\n/).forEach((rawLine) => {
    const { w, s } = countAwardsInLine(rawLine);
    total.w += w;
    total.s += s;
  });
  return total;
};

export interface Member {
  id: string;
  name: string;
  score: number | string;
  previousScore?: number | string;
  gamePoint?: number | string;
  roundPoint?: number | string;
  birthdate: string;
  joinDate?: string;
  age: number | string;
  photoUrl: string;
  nationalPrize?: string;
  snackScoreText?: string;
  extraInfo?: string;
}

export const ProfileImage = ({ member, size = 45 }: { member: Member, size?: number }) => {
  const baseUrl = import.meta.env.BASE_URL;
  const defaultPng = `${baseUrl}player/${member.name}.png`;
  const defaultJpg = `${baseUrl}player/${member.name}.jpg`;
  
  let initialUrl = member.photoUrl;
  if (initialUrl && initialUrl.startsWith('/player/')) {
    initialUrl = baseUrl + 'player/' + initialUrl.split('/player/')[1];
  }
  
  const [imgSrc, setImgSrc] = useState<string | null>(initialUrl || defaultPng);
  const [hasError, setHasError] = useState(false);
  const [retryJpg, setRetryJpg] = useState(false);

  useEffect(() => {
    setImgSrc(initialUrl || defaultPng);
    setHasError(false);
    setRetryJpg(false);
  }, [initialUrl, defaultPng]);

  const handleError = () => {
    if (imgSrc === initialUrl && initialUrl) {
      // 만약 DB에 저장된 photoUrl이 깨졌다면 기본 png로 재시도
      setImgSrc(defaultPng);
    } else if (!retryJpg) {
      setImgSrc(defaultJpg);
      setRetryJpg(true);
    } else {
      setHasError(true);
    }
  };

  if (hasError) {
    return (
      <div style={{ width: size, height: size, borderRadius: '8px', background: '#E5E7EB', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9CA3AF', flexShrink: 0, border: size > 50 ? '2px dashed #D1D5DB' : 'none' }}>
        {size > 50 ? <Camera size={32} /> : <User size={20} />}
      </div>
    );
  }

  return (
    <img 
      src={imgSrc as string} 
      alt={member.name} 
      onError={handleError}
      style={{ width: size, height: size, aspectRatio: '1/1', borderRadius: '8px', objectFit: 'cover', objectPosition: 'center 15%', flexShrink: 0, border: '1px solid #E5E7EB' }} 
    />
  );
};

function App() {
  const [activeTab, setActiveTab] = useState<'hanullog' | 'match' | 'members' | 'playerSetup' | 'matchInput' | 'rankings' | 'history' | 'stats' | 'meal' | 'aipick'>(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab') as any;
    if (tabParam) {
      return tabParam;
    }
    return (localStorage.getItem('activeTab') as any) || 'members';
  });
  const [slideDir, setSlideDir] = useState<'left'|'right'|''>('');
  const [hideKakaoBanner, setHideKakaoBanner] = useState(false);
  const showAndroidKakaoBanner = !hideKakaoBanner && isAndroidKakaoInApp();

  const handleTabChange = (newTab: any) => {
    const TABS = ['hanullog', 'playerSetup', 'matchInput', 'rankings', 'history', 'members', 'stats', 'meal'];
    const oldIdx = TABS.indexOf(activeTab);
    const newIdx = TABS.indexOf(newTab);
    if (newIdx > oldIdx) setSlideDir('left');
    else if (newIdx < oldIdx) setSlideDir('right');
    setActiveTab(newTab);
    // 안드로이드 뒤로가기 지원을 위해 history 에 탭 상태 기록
    history.pushState({ tab: newTab }, '', '');
  };


  
  // 저장된 리그 기록 상태
  const [savedSessions, setSavedSessions] = useState<Record<string, any>>({});

  const [currentSessionId, setCurrentSessionId] = useState<string | null>(() => {
    return localStorage.getItem('currentSessionId') || null;
  });
  const [currentSessionDate, setCurrentSessionDate] = useState<string>(() => {
    const savedDate = localStorage.getItem('currentSessionDate');
    if (savedDate) return savedDate;
    const today = new Date();
    return new Date(today.getTime() - (today.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
  });
  
  const [participatingMembers, setParticipatingMembers] = useState<(Member | null)[]>(() => {
    const saved = localStorage.getItem('participatingMembers');
    return saved ? JSON.parse(saved) : Array(5).fill(null);
  });
  
  const [bracketOption, setBracketOption] = useState<string>(() => {
    return localStorage.getItem('bracketOption') || "5";
  });
  
  const [matchScores, setMatchScores] = useState<Record<string, { t1: string, t2: string, video?: string }>>(() => {
    const saved = localStorage.getItem('matchScores');
    return saved ? JSON.parse(saved) : {};
  });

  const [matchOverrides, setMatchOverrides] = useState<Record<string, Record<number, string>>>(() => {
    const saved = localStorage.getItem('matchOverrides');
    return saved ? JSON.parse(saved) : {};
  });
  
  const [courtName, setCourtName] = useState<string>(() => localStorage.getItem('courtName') || '');
  const [courtType, setCourtType] = useState<string>(() => localStorage.getItem('courtType') || '인조잔디');
  const [courtEnv, setCourtEnv] = useState<string>(() => localStorage.getItem('courtEnv') || '야외');

  const [isFinished, setIsFinished] = useState<boolean>(() => {
    // 세션 ID가 저장되어 있지 않은 새 리그 상태일 때는 마감 상태가 아님
    if (!localStorage.getItem('currentSessionId')) return false;
    return localStorage.getItem('matchInput_isFinished') === 'true';
  });

  type PointHistoryEntry = {
    id: string;
    memberId: string;
    memberName: string;
    type: 'R' | 'G';
    amount: number;
    timestamp: number;
    description?: string;
  };

  const [pointHistory, setPointHistory] = useState<PointHistoryEntry[]>(() => {
    const saved = localStorage.getItem('pointHistory');
    return saved ? JSON.parse(saved) : [];
  });

  const touchStartPos = useRef<{x: number, y: number} | null>(null);
  const touchEndPos = useRef<{x: number, y: number} | null>(null);

  const onTouchStart = (e: React.TouchEvent) => {
    touchEndPos.current = null;
    touchStartPos.current = { x: e.targetTouches[0].clientX, y: e.targetTouches[0].clientY };
  };

  const onTouchMove = (e: React.TouchEvent) => {
    touchEndPos.current = { x: e.targetTouches[0].clientX, y: e.targetTouches[0].clientY };
  };

  const onTouchEndFn = (e: React.TouchEvent) => {
    if (!touchStartPos.current || !touchEndPos.current) return;
    
    // 테이블과 같이 좌우 스크롤이 있는 요소 내에서의 터치면 탭 전환 무시
    const target = e.target as HTMLElement;
    if (target.closest('table') || target.closest('select') || target.closest('input')) return;

    const xDistance = touchStartPos.current.x - touchEndPos.current.x;
    const yDistanceRaw = touchStartPos.current.y - touchEndPos.current.y;
    const yDistance = Math.abs(yDistanceRaw);
    
    // 상하 스크롤 중이면 무시하되, 맨 위에서 아래로 크게 당기면 새로고침
    if (yDistance > Math.abs(xDistance)) {
      if (window.scrollY <= 0 && yDistanceRaw < -120) {
        window.location.reload();
      }
      return;
    }

    const isLeftSwipe = xDistance > 80;
    const isRightSwipe = xDistance < -80;
    
    if (isLeftSwipe || isRightSwipe) {
      const TABS = ['hanullog', 'playerSetup', 'matchInput', 'rankings', 'history', 'members', 'stats', 'meal'];
      const currentIndex = TABS.indexOf(activeTab);
      
      if (isLeftSwipe && currentIndex < TABS.length - 1) {
        setSlideDir('left');
        setActiveTab(TABS[currentIndex + 1] as any);
      }
      if (isRightSwipe && currentIndex > 0) {
        setSlideDir('right');
        setActiveTab(TABS[currentIndex - 1] as any);
      }
    }
  };

  useEffect(() => {
    localStorage.setItem('activeTab', activeTab);
  }, [activeTab]);

  // 안드로이드 뿔로가기 버튼 처리
  useEffect(() => {
    // 최초 마운트 시 초기 history state 설정
    if (!history.state?.tab) {
      history.replaceState({ tab: activeTab }, '', '');
    }
    const handlePopState = (e: PopStateEvent) => {
      const TABS = ['playerSetup', 'matchInput', 'rankings', 'history', 'members', 'stats', 'meal'];
      const prevTab = e.state?.tab;
      if (prevTab && TABS.includes(prevTab)) {
        const oldIdx = TABS.indexOf(activeTab);
        const newIdx = TABS.indexOf(prevTab);
        if (newIdx > oldIdx) setSlideDir('left');
        else if (newIdx < oldIdx) setSlideDir('right');
        setActiveTab(prevTab);
      } else {
        // 이전 상태가 없으면 첫 탭으로
        history.pushState({ tab: activeTab }, '', '');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [activeTab]);

  // 진행 중인 세션이 없을 때는 날짜를 항상 오늘로 유지 (과거 날짜로 새 리그가 생성되는 것 방지)
  useEffect(() => {
    if (!currentSessionId) {
      const today = new Date();
      const todayStr = new Date(today.getTime() - (today.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
      if (currentSessionDate !== todayStr) {
        setCurrentSessionDate(todayStr);
      }
    }
  }, [currentSessionId, currentSessionDate]);

  const [allMembers, setAllMembers] = useState<Member[]>([]);

  useEffect(() => {
    const unsubMembers = onSnapshot(collection(db, 'members'), (snapshot) => {
      if (!snapshot.empty) {
        setAllMembers(snapshot.docs.map(doc => doc.data() as Member));
      } else {
        // 일시적인 네트워크 오류 등으로 snapshot이 비어있을 때 DB 전체가 초기화되는 대참사 방지
        const defaultMembers = membersData as any;
        setAllMembers(defaultMembers);
      }
    });

    const unsubSessions = onSnapshot(collection(db, 'sessions'), (snapshot) => {
      const sessions: Record<string, any> = {};
      snapshot.forEach(doc => { sessions[doc.id] = doc.data(); });
      setSavedSessions(sessions);
    });

    return () => {
      unsubMembers();
      unsubSessions();
    };
  }, []);

  // 읽기 전용 모드 판단 (7일 초과)
  const isReadOnly = useMemo(() => {
    if (!currentSessionDate) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const sessionDate = new Date(currentSessionDate);
    sessionDate.setHours(0, 0, 0, 0);
    const diffDays = (today.getTime() - sessionDate.getTime()) / (1000 * 3600 * 24);
    return diffDays > 7;
  }, [currentSessionDate]);

  const forceSaveSession = async (explicitSave = false) => {
    if (isReadOnly) return;
    if (participatingMembers.filter(Boolean).length === 0) return;

    let idToSave = currentSessionId;
    if (!idToSave) {
      idToSave = `${currentSessionDate}_${Date.now()}`;
      setCurrentSessionId(idToSave);
    }

    let finalMatchScores = { ...matchScores };
    let finalOverrides = { ...matchOverrides };
    
    // Defeat Ghost User: filter out stale points from old days
    let finalPointHistory = [...pointHistory];
    let finalMembers = [...participatingMembers];
    let finalIsFinished = localStorage.getItem('matchInput_isFinished') === 'true';

    const existingSession = savedSessions[idToSave];
    
    // Safety: Protect DB from being overwritten by partial/empty local state during auto-save
    if (!explicitSave && existingSession) {
      if (existingSession.matchScores) {
        for (const key of Object.keys(existingSession.matchScores)) {
          if (!finalMatchScores[key]) finalMatchScores[key] = existingSession.matchScores[key];
        }
      }
      if (existingSession.matchOverrides) {
        for (const key of Object.keys(existingSession.matchOverrides)) {
          if (!finalOverrides[key]) finalOverrides[key] = existingSession.matchOverrides[key];
        }
      }
      if (existingSession.participatingMembers && existingSession.participatingMembers.filter(Boolean).length > finalMembers.filter(Boolean).length) {
        finalMembers = existingSession.participatingMembers;
      }
    }
    
    const newSession = {
      id: idToSave,
      date: currentSessionDate,
      participatingMembers: finalMembers,
      bracketOption,
      matchScores: finalMatchScores,
      matchOverrides: finalOverrides,
      courtName,
      courtType,
      courtEnv,
      pointHistory: finalPointHistory,
      isFinished: finalIsFinished,
      isLeagueClosed: finalIsFinished
    };

    localStorage.setItem('currentSessionId', idToSave);
    localStorage.setItem('currentSessionDate', currentSessionDate);
    localStorage.setItem('participatingMembers', JSON.stringify(finalMembers));
    localStorage.setItem('bracketOption', bracketOption);
    localStorage.setItem('matchScores', JSON.stringify(finalMatchScores));
    localStorage.setItem('matchOverrides', JSON.stringify(finalOverrides));
    localStorage.setItem('courtName', courtName);
    localStorage.setItem('courtType', courtType);
    localStorage.setItem('courtEnv', courtEnv);
    localStorage.setItem('pointHistory', JSON.stringify(finalPointHistory));

    try {
      await setDoc(doc(db, 'sessions', idToSave), newSession);
    } catch (e) {
      console.error(e);
    }
  };

  const isInitialMount = useRef(true);
  const initialSessionLoadedRef = useRef(false);

  // Sync isFinished from DB
  useEffect(() => {
    if (currentSessionId && savedSessions[currentSessionId]) {
      const session = savedSessions[currentSessionId];
      const localIsFinished = localStorage.getItem('matchInput_isFinished') === 'true';
      // Sync isFinished from DB with protection against ghost user overwrites
      if (session.isLeagueClosed !== undefined) {
        if (session.isLeagueClosed !== localIsFinished) {
          setIsFinished(session.isLeagueClosed);
          localStorage.setItem('matchInput_isFinished', session.isLeagueClosed.toString());
        }
      } else if (session.isFinished !== undefined) {
        // Legacy fallback: Ghost user might delete isLeagueClosed and set isFinished to false
        // Only accept true from legacy field to prevent ghost user reverting our finish state
        if (session.isFinished === true && !localIsFinished) {
          setIsFinished(true);
          localStorage.setItem('matchInput_isFinished', 'true');
        }
      }
      
      // Sync pointHistory while filtering out ghost user's stale data
      if (session.pointHistory) {
        if (JSON.stringify(session.pointHistory) !== localStorage.getItem('pointHistory')) {
          setPointHistory(session.pointHistory);
          localStorage.setItem('pointHistory', JSON.stringify(session.pointHistory));
        }
      }
      
      // Sync matchScores
      if (session.matchScores && JSON.stringify(session.matchScores) !== localStorage.getItem('matchScores')) {
        setMatchScores(session.matchScores);
        localStorage.setItem('matchScores', JSON.stringify(session.matchScores));
      }
      
      // Sync matchOverrides
      if (session.matchOverrides && JSON.stringify(session.matchOverrides) !== localStorage.getItem('matchOverrides')) {
        setMatchOverrides(session.matchOverrides);
        localStorage.setItem('matchOverrides', JSON.stringify(session.matchOverrides));
      }
      
      // Sync participatingMembers
      if (session.participatingMembers && JSON.stringify(session.participatingMembers) !== localStorage.getItem('participatingMembers')) {
        setParticipatingMembers(session.participatingMembers);
        localStorage.setItem('participatingMembers', JSON.stringify(session.participatingMembers));
      }
      
      // Sync bracketOption
      if (session.bracketOption && session.bracketOption !== localStorage.getItem('bracketOption')) {
        setBracketOption(session.bracketOption);
        localStorage.setItem('bracketOption', session.bracketOption);
      }
    }
  }, [savedSessions, currentSessionId, currentSessionDate]);

  // 주기적 자동 저장 (Auto-save)
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }

    const timeoutId = setTimeout(() => {
      forceSaveSession(false);
    }, 1500); // 1.5초 디바운스

    return () => clearTimeout(timeoutId);
  }, [participatingMembers, bracketOption, matchScores, matchOverrides, currentSessionDate, currentSessionId, courtName, courtType, courtEnv, pointHistory, isFinished]);

  // ATP 방식 최근 1년 롤링 랭킹 기준일 (자정 경과 및 앱 복귀 시 자동 갱신)
  const [todayDateStr, setTodayDateStr] = useState<string>(() => formatLocalYMD(new Date()));

  useEffect(() => {
    const syncToday = () => {
      const current = formatLocalYMD(new Date());
      setTodayDateStr(prev => (prev !== current ? current : prev));
    };
    const intervalId = window.setInterval(syncToday, 60 * 1000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') syncToday();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', syncToday);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', syncToday);
    };
  }, []);

  const rollingYearRange = useMemo(() => getRollingOneYearRange(todayDateStr), [todayDateStr]);

  // 최근 1년(ATP 롤링) 범위 내의 세션만 필터링 (1년 경과 세션은 랭킹에서 자동 만료 제외)
  const rollingSessions = useMemo(
    () => filterRollingOneYearSessions(savedSessions, rollingYearRange),
    [savedSessions, rollingYearRange]
  );

  const rollingSessionsCount = Object.keys(rollingSessions).length;
  const expiredSessionsCount = Math.max(0, Object.keys(savedSessions).length - rollingSessionsCount);

  const computePointsFromSessions = (sessionsObj: Record<string, any>) => {
    const points: Record<string, { g: number, r: number, w: number, s: number }> = {};
    Object.values(sessionsObj).forEach((session: any) => {
      if (session.pointHistory && Array.isArray(session.pointHistory)) {
        session.pointHistory.forEach((p: any) => {
          const name = p.memberName;
          if (!name) return;
          if (!points[name]) points[name] = { g: 0, r: 0, w: 0, s: 0 };
          const amt = Number(p.amount) || 0;
          if (p.type === 'G') points[name].g += amt;
          if (p.type === 'R') {
            points[name].r += amt;
            const { w, s } = countAwardsInLine(String(p.description || ''));
            points[name].w += w;
            points[name].s += s;
          }
        });
      }
    });
    return points;
  };

  const computeStatsFromSessions = (
    sessionsObj: Record<string, any>,
    members: Member[],
    includeBaseRecord: boolean
  ) => {
    const stats: Record<string, { matches: number, wins: number, losses: number, sessionMatches: number, sessionWins: number, sessionLosses: number, deuceCount: number, adCount: number, duoStats: Record<string, { wins: number, matches: number }>, attendances: number, fourWinsCount: number }> = {};
    members.forEach(m => {
      const bWins = includeBaseRecord ? (Number((m as any).baseWins) || 0) : 0;
      const bLosses = includeBaseRecord ? (Number((m as any).baseLosses) || 0) : 0;
      stats[m.id] = { 
        matches: bWins + bLosses, 
        wins: bWins, 
        losses: bLosses,
        sessionMatches: 0,
        sessionWins: 0,
        sessionLosses: 0,
        deuceCount: 0,
        adCount: 0,
        duoStats: {},
        attendances: 0,
        fourWinsCount: 0
      };
    });

    Object.values(sessionsObj).forEach((session: any) => {
      const mScores = session.matchScores || {};
      let currentCombinations = [...((combinations as Record<string, string[]>)[session.bracketOption] || [])];
      const maxMatchIdx = Math.max(-1, ...Object.keys(mScores).map(k => parseInt(k.split('-')[0], 10)));
      if (maxMatchIdx >= currentCombinations.length) {
        const padCount = maxMatchIdx - currentCombinations.length + 1;
        for (let i = 0; i < padCount; i++) {
          currentCombinations.push("1234");
        }
      }
      const mOverrides = session.matchOverrides || {};
      const pMembers = session.participatingMembers || [];

      pMembers.forEach((m: any) => {
        if (m && m.id && stats[m.id]) {
          stats[m.id].attendances += 1;
        }
      });

      const sessionPlayerWins: Record<string, number> = {};

      currentCombinations.forEach((matchStr, matchIdx) => {
        let matchSubIdx = 0;
        for (let i = 0; i < matchStr.length; i += 4) {
          const sub = matchStr.slice(i, i + 4);
          if (sub.length === 4) {
            const matchId = `${matchIdx}-${matchSubIdx}`;
            const score = mScores[matchId];
            if (score && score.t1 !== '' && score.t2 !== '') {
              const s1 = parseInt(score.t1) || 0;
              const s2 = parseInt(score.t2) || 0;
              
              const p1Id = mOverrides[matchId]?.[0] || pMembers[charToIndex(sub[0])]?.id;
              const p2Id = mOverrides[matchId]?.[1] || pMembers[charToIndex(sub[1])]?.id;
              const p3Id = mOverrides[matchId]?.[2] || pMembers[charToIndex(sub[2])]?.id;
              const p4Id = mOverrides[matchId]?.[3] || pMembers[charToIndex(sub[3])]?.id;
              
              const t1Ids = [p1Id, p2Id];
              const t2Ids = [p3Id, p4Id];

              if (p1Id && stats[p1Id]) stats[p1Id].deuceCount += 1;
              if (p2Id && stats[p2Id]) stats[p2Id].adCount += 1;
              if (p3Id && stats[p3Id]) stats[p3Id].deuceCount += 1;
              if (p4Id && stats[p4Id]) stats[p4Id].adCount += 1;

              const updateDuo = (pid1: string, pid2: string, win: boolean) => {
                if (pid1 && pid2 && stats[pid1] && stats[pid2]) {
                  if (!stats[pid1].duoStats[pid2]) stats[pid1].duoStats[pid2] = { matches: 0, wins: 0 };
                  if (!stats[pid2].duoStats[pid1]) stats[pid2].duoStats[pid1] = { matches: 0, wins: 0 };
                  stats[pid1].duoStats[pid2].matches += 1;
                  stats[pid2].duoStats[pid1].matches += 1;
                  if (win) {
                    stats[pid1].duoStats[pid2].wins += 1;
                    stats[pid2].duoStats[pid1].wins += 1;
                  }
                }
              };

              updateDuo(p1Id, p2Id, s1 > s2);
              updateDuo(p3Id, p4Id, s2 > s1);

              t1Ids.forEach(pid => {
                if (pid && stats[pid]) {
                  stats[pid].matches += 1;
                  stats[pid].sessionMatches += 1;
                  if (s1 > s2) {
                    stats[pid].wins += 1;
                    stats[pid].sessionWins += 1;
                    sessionPlayerWins[pid] = (sessionPlayerWins[pid] || 0) + 1;
                  } else if (s1 < s2) {
                    stats[pid].losses += 1;
                    stats[pid].sessionLosses += 1;
                  }
                }
              });

              t2Ids.forEach(pid => {
                if (pid && stats[pid]) {
                  stats[pid].matches += 1;
                  stats[pid].sessionMatches += 1;
                  if (s2 > s1) {
                    stats[pid].wins += 1;
                    stats[pid].sessionWins += 1;
                    sessionPlayerWins[pid] = (sessionPlayerWins[pid] || 0) + 1;
                  } else if (s2 < s1) {
                    stats[pid].losses += 1;
                    stats[pid].sessionLosses += 1;
                  }
                }
              });
            }
            matchSubIdx++;
          }
        }
      });

      Object.entries(sessionPlayerWins).forEach(([pid, wins]) => {
        if (wins >= 4 && stats[pid]) {
          stats[pid].fourWinsCount += 1;
        }
      });
    });

    return stats;
  };

  // ATP 최근 1년 롤링 기준 포인트/통계 (공식 한울랭킹 반영)
  const memberPoints = useMemo(() => computePointsFromSessions(rollingSessions), [rollingSessions]);
  const globalStats = useMemo(
    () => computeStatsFromSessions(rollingSessions, allMembers, false),
    [rollingSessions, allMembers]
  );

  // 전체 기간 통산 포인트/통계 (프로필 모달 및 멤버통계 통산 조회용)
  const allTimeMemberPoints = useMemo(() => computePointsFromSessions(savedSessions), [savedSessions]);
  const allTimeGlobalStats = useMemo(
    () => computeStatsFromSessions(savedSessions, allMembers, true),
    [savedSessions, allMembers]
  );

  // 리그 불러오기 함수
  const loadSession = (session: any, changeTab: boolean = true) => {
    setCurrentSessionId(session.id);
    setCurrentSessionDate(session.date);
    setParticipatingMembers(session.participatingMembers || Array(5).fill(null));
    setBracketOption(session.bracketOption || '5');
    setMatchScores(session.matchScores || {});
    setMatchOverrides(session.matchOverrides || {});
    setCourtName(session.courtName || '');
    setCourtType(session.courtType || '인조잔디');
    setCourtEnv(session.courtEnv || '야외');
    setPointHistory(session.pointHistory || []);
    const isClosed = !!(session.isLeagueClosed ?? session.isFinished);
    setIsFinished(isClosed);
    localStorage.setItem('matchInput_isFinished', isClosed.toString());
    if (changeTab) setActiveTab('rankings'); // 불러오면 결과 화면으로 이동

    localStorage.setItem('currentSessionId', session.id);
    localStorage.setItem('currentSessionDate', session.date);
    localStorage.setItem('participatingMembers', JSON.stringify(session.participatingMembers || Array(5).fill(null)));
    localStorage.setItem('bracketOption', session.bracketOption || '5');
    localStorage.setItem('matchScores', JSON.stringify(session.matchScores || {}));
    localStorage.setItem('matchOverrides', JSON.stringify(session.matchOverrides || {}));
    localStorage.setItem('courtName', session.courtName || '');
    localStorage.setItem('courtType', session.courtType || '인조잔디');
    localStorage.setItem('courtEnv', session.courtEnv || '야외');
  };

  // URL 세션 파라미터 또는 오늘/최신 세션 자동 동기화 (카톡 공유 링크 등 타 기기 접속 대응)
  useEffect(() => {
    if (Object.keys(savedSessions).length === 0) return;

    const params = new URLSearchParams(window.location.search);
    const sessionParam = params.get('session');

    // 1. URL에 session 파라미터가 명시된 경우 (카톡 공유 링크 등)
    if (sessionParam && savedSessions[sessionParam]) {
      if (currentSessionId !== sessionParam) {
        loadSession(savedSessions[sessionParam], false);
      }
      return;
    }

    // 2. 현재 로컬스토리지에 currentSessionId가 없거나, 저장된 세션 목록에 없는 경우
    // 단, 앱 최초 마운트 시에만 1회 자동 로드하고, 사용자가 명시적으로 '새 리그 시작'을 눌러 비워둔 경우에는 다시 자동 로드하지 않음
    if (!initialSessionLoadedRef.current) {
      initialSessionLoadedRef.current = true;
      if (!currentSessionId || !savedSessions[currentSessionId]) {
        const sessionsList = Object.entries(savedSessions)
          .map(([id, s]) => ({ id, ...(s as any) }));

        const today = new Date();
        const todayStr = new Date(today.getTime() - (today.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
        const todaySessions = sessionsList.filter(s => s.date === todayStr);

        let targetSession: any = null;
        if (todaySessions.length > 0) {
          todaySessions.sort((a, b) => b.id.localeCompare(a.id));
          targetSession = todaySessions[0];
        } else if (sessionsList.length > 0) {
          sessionsList.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id));
          targetSession = sessionsList[0];
        }

        if (targetSession) {
          loadSession(targetSession, false);
        }
      }
    }
  }, [savedSessions]);

  // 리그 삭제 함수 (30일 보관을 위한 백업 포함)
  const deleteSession = async (id: string) => {
    try {
      const sessionToBackup = savedSessions[id];
      if (sessionToBackup) {
        const deletedAt = new Date().toISOString();
        const expireAt = new Date();
        expireAt.setDate(expireAt.getDate() + 30); // 30일 후

        await setDoc(doc(db, 'deleted_sessions', id), {
          ...sessionToBackup,
          deletedAt,
          expireAt: expireAt.toISOString()
        });
      }
      
      await deleteDoc(doc(db, 'sessions', id));
    if (currentSessionId === id) {
      setCurrentSessionId(null);
      setParticipatingMembers(Array(5).fill(null));
      setBracketOption('5');
      setMatchScores({});
      setMatchOverrides({});
      setCourtName('');
      setCourtType('인조잔디');
      setCourtEnv('야외');
      setPointHistory([]);
      setIsFinished(false);
      
      const today = new Date();
      const todayStr = new Date(today.getTime() - (today.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
      setCurrentSessionDate(todayStr);
      
      localStorage.removeItem('currentSessionId');
      localStorage.removeItem('currentSessionDate');
      localStorage.removeItem('participatingMembers');
      localStorage.removeItem('bracketOption');
      localStorage.removeItem('matchScores');
      localStorage.removeItem('matchOverrides');
      localStorage.removeItem('courtName');
      localStorage.removeItem('courtType');
      localStorage.removeItem('courtEnv');
      localStorage.removeItem('pointHistory');
      localStorage.setItem('matchInput_isFinished', 'false');
    }
    } catch (err) {
      console.error('Failed to delete session:', err);
    }
  };

  const leagueDate = todayDateStr;

  const [sortConfig, setSortConfig] = useState<{ key: keyof Member | 'rank' | 'score' | 'roundPoint' | 'gamePoint' | 'sumPoint' | 'winRate' | 'totalWins' | 'totalLosses'; direction: 'asc' | 'desc' }>({ key: 'sumPoint', direction: 'desc' });
  const [rankingScope, setRankingScope] = useState<'rolling1y' | 'all'>('rolling1y');
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [profileScope, setProfileScope] = useState<'rolling1y' | 'all'>('rolling1y');

  const activeRankingStats = rankingScope === 'all' ? allTimeGlobalStats : globalStats;
  const activeRankingPoints = rankingScope === 'all' ? allTimeMemberPoints : memberPoints;
  const totalSessionsCount = Object.keys(savedSessions).length;

  const handleDownloadBackup = () => {
    try {
      const backupData = {
        members: allMembers,
        sessions: savedSessions,
        timestamp: new Date().toISOString()
      };
      
      const jsonString = JSON.stringify(backupData, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      
      const dateStr = new Date().toISOString().split('T')[0];
      const a = document.createElement('a');
      a.href = url;
      a.download = `hanultari_db_backup_${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      alert('DB 백업 파일이 성공적으로 다운로드되었습니다.');
    } catch (err) {
      console.error(err);
      alert('백업 다운로드 중 오류가 발생했습니다.');
    }
  };

  const [isCopiedRankingLink, setIsCopiedRankingLink] = useState(false);

  const handleShareMembersRanking = async () => {
    // 1~3위 랭킹 추출
    const topRankers = [...allMembers]
      .map(m => {
        const sStats = activeRankingStats[m.id] || { sessionMatches: 0, sessionWins: 0 };
        const dynamicLPoint = (sStats.sessionWins * 2) + (sStats.sessionMatches * 1);
        const computedGPoint = activeRankingPoints[m.name]?.g || 0;
        const computedRPoint = activeRankingPoints[m.name]?.r || 0;
        return {
          name: m.name,
          sumPoint: dynamicLPoint + computedGPoint + computedRPoint,
        };
      })
      .sort((a, b) => b.sumPoint - a.sumPoint)
      .slice(0, 3);

    const shareUrl = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
      ? `${window.location.origin}${window.location.pathname}?tab=members`
      : 'https://edongju.github.io/hanultari-league/?tab=members';

    const p1 = topRankers[0] ? `🥇 1위: ${topRankers[0].name} (${topRankers[0].sumPoint}점)` : '';
    const p2 = topRankers[1] ? `🥈 2위: ${topRankers[1].name} (${topRankers[1].sumPoint}점)` : '';
    const p3 = topRankers[2] ? `🥉 3위: ${topRankers[2].name} (${topRankers[2].sumPoint}점)` : '';
    const top3Text = [p1, p2, p3].filter(Boolean).join('\n');

    const scopeHeader = rankingScope === 'all'
      ? `한울타리 주말리그 랭킹 (전체 통산 기준)\n📅 집계 기준: 전체 누적 ${totalSessionsCount}회 리그`
      : `한울타리 주말리그 랭킹 (ATP 최근 1년 기준)\n📅 집계 기간: ${rollingYearRange.startStr} ~ ${rollingYearRange.endStr}`;

    const shareText = `${scopeHeader}
여기 링크를 눌러 전체 랭킹을 확인하세요.
${shareUrl}

🏆 1~3위 랭킹
${top3Text}`;

    // 1. 모바일 기기 등 Web Share API 지원 환경 (카카오톡 등으로 바로 공유)
    // NOTE: shareData에 url과 text를 따로 넘기면 카카오톡이 링크 카드와 말풍선을 2개로 나누어 전송합니다.
    // text에 전체 내용과 링크를 하나로 묶어서 전달하면 1개의 통합 메시지로 전송되며,
    // 메시지 하단에 index.html의 Open Graph 태그에 설정된 1~3위 대표 이미지가 자동 첨부됩니다.
    if (navigator.share) {
      try {
        await navigator.share({
          text: shareText,
        });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }

    // 2. PC 또는 Share API 미지원 환경: 클립보드 복사
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareText);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = shareText;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setIsCopiedRankingLink(true);
      setTimeout(() => setIsCopiedRankingLink(false), 2000);
      alert('한울랭킹 안내 문구와 링크가 복사되었습니다.\n카카오톡 대화창에 붙여넣기(Ctrl+V)하여 공유할 수 있습니다.');
    } catch (err) {
      alert(`링크 복사에 실패했습니다. 아래 주소를 직접 복사해주세요:\n${shareUrl}`);
    }
  };


  const sortedMembers = useMemo(() => {
    // 순위(RANK)는 이제 SumPoint(dynamic L.Point + GamePoint) 기준으로 계산합니다.
      const getSum = (m: Member) => {
        const sStats = activeRankingStats[m.id] || { sessionMatches: 0, sessionWins: 0 };
        const dynamicLPoint = (sStats.sessionWins * 2) + (sStats.sessionMatches * 1);
        const computedGPoint = activeRankingPoints[m.name]?.g || 0;
        const computedRPoint = activeRankingPoints[m.name]?.r || 0;
        return dynamicLPoint + computedGPoint + computedRPoint;
      };

    const baseSorted = [...allMembers].sort((a, b) => getSum(b) - getSum(a));
    const membersWithRank = baseSorted.map((m, idx) => ({ ...m, rank: idx + 1, sumPoint: getSum(m) }));

    return membersWithRank.sort((a, b) => {
      let valA = a[sortConfig.key as keyof typeof a];
      let valB = b[sortConfig.key as keyof typeof b];

      if (sortConfig.key === 'score') {
        const sStatsA = activeRankingStats[a.id] || { sessionMatches: 0, sessionWins: 0 };
        const lPointA = (sStatsA.sessionWins * 2) + (sStatsA.sessionMatches * 1);
        const sStatsB = activeRankingStats[b.id] || { sessionMatches: 0, sessionWins: 0 };
        const lPointB = (sStatsB.sessionWins * 2) + (sStatsB.sessionMatches * 1);
        if (lPointA < lPointB) return sortConfig.direction === 'asc' ? -1 : 1;
        if (lPointA > lPointB) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      }

      if (sortConfig.key === 'roundPoint') {
        let vA = activeRankingPoints[a.name]?.r || 0;
        let vB = activeRankingPoints[b.name]?.r || 0;
        if (vA < vB) return sortConfig.direction === 'asc' ? -1 : 1;
        if (vA > vB) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      }

      if (sortConfig.key === 'gamePoint') {
        let vA = activeRankingPoints[a.name]?.g || 0;
        let vB = activeRankingPoints[b.name]?.g || 0;
        if (vA < vB) return sortConfig.direction === 'asc' ? -1 : 1;
        if (vA > vB) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      }

      if (sortConfig.key === 'winRate') {
        const statsA = activeRankingStats[a.id] || { matches: 0, wins: 0 };
        const rateA = statsA.matches > 0 ? (statsA.wins / statsA.matches) : 0;
        const statsB = activeRankingStats[b.id] || { matches: 0, wins: 0 };
        const rateB = statsB.matches > 0 ? (statsB.wins / statsB.matches) : 0;
        if (rateA < rateB) return sortConfig.direction === 'asc' ? -1 : 1;
        if (rateA > rateB) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      }
      if (sortConfig.key === 'totalWins') {
        const winsA = (activeRankingStats[a.id] || { wins: 0 }).wins;
        const winsB = (activeRankingStats[b.id] || { wins: 0 }).wins;
        if (winsA < winsB) return sortConfig.direction === 'asc' ? -1 : 1;
        if (winsA > winsB) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      }
      if (sortConfig.key === 'totalLosses') {
        const lossesA = (activeRankingStats[a.id] || { losses: 0 }).losses;
        const lossesB = (activeRankingStats[b.id] || { losses: 0 }).losses;
        if (lossesA < lossesB) return sortConfig.direction === 'asc' ? -1 : 1;
        if (lossesA > lossesB) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      }

      if (valA! < valB!) return sortConfig.direction === 'asc' ? -1 : 1;
      if (valA! > valB!) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });
  }, [allMembers, sortConfig, activeRankingStats, activeRankingPoints]);

  const handleSort = (key: keyof Member | 'rank' | 'score' | 'roundPoint' | 'gamePoint' | 'sumPoint' | 'winRate' | 'totalWins' | 'totalLosses') => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const handleSaveMember = async () => {
    if (!selectedMember) return;
    await setDoc(doc(db, 'members', selectedMember.id), selectedMember);
    setSelectedMember(null);
  };

  const handleAddNewMember = () => {
    const newMember: Member = {
      id: 'm_new_' + Date.now(),
      name: '새 회원',
      score: '0',
      gamePoint: '0',
      birthdate: '-',
      age: '-',
      photoUrl: '',
      extraInfo: ''
    };
    setSelectedMember(newMember);
  };

  const handleDeleteMember = async (memberId: string, memberName: string) => {
    const pwd = window.prompt(`"${memberName}" 회원을 목록에서 완전히 삭제하시려면 암호(1982)를 입력하세요.`);
    if (pwd === '1982') {
      try {
        const memberToBackup = allMembers.find(m => m.id === memberId);
        if (memberToBackup) {
          const deletedAt = new Date().toISOString();
          const expireAt = new Date();
          expireAt.setDate(expireAt.getDate() + 30);
          
          await setDoc(doc(db, 'deleted_members', memberId), {
            ...memberToBackup,
            deletedAt,
            expireAt: expireAt.toISOString()
          });
        }
        await deleteDoc(doc(db, 'members', memberId));
      if (selectedMember && selectedMember.id === memberId) {
        setSelectedMember(null);
      }
      alert('삭제되었습니다. (서버의 휴지통에 30일간 보관됩니다.)');
      } catch (err) {
        console.error('Failed to delete member:', err);
        alert('삭제 중 오류가 발생했습니다.');
      }
    } else if (pwd !== null) {
      alert('암호가 일치하지 않습니다.');
    }
  };



  const handlePhotoUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !selectedMember) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const SIZE = 300; // 고해상도로 저장
        canvas.width = SIZE;
        canvas.height = SIZE;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          // cover-crop: 비율 유지하면서 정사각형으로 자르기
          const scale = Math.max(SIZE / img.width, SIZE / img.height);
          const scaledW = img.width * scale;
          const scaledH = img.height * scale;
          // 가로: 중앙 정렬, 세로: 인물(얼굴) 상단 중심 (상단에서 20% 위치)
          const offsetX = (SIZE - scaledW) / 2;
          const offsetY = -(scaledH - SIZE) * 0.2;
          ctx.drawImage(img, offsetX, offsetY, scaledW, scaledH);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          setSelectedMember({ ...selectedMember, photoUrl: dataUrl });
        }
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
    event.target.value = ''; 
  };

  const selectedMemberStats = useMemo(() => {
    if (!selectedMember) return null;
    
    const activeSessionsObj = profileScope === 'all' ? savedSessions : rollingSessions;
    const activeStatsMap = profileScope === 'all' ? allTimeGlobalStats : globalStats;
    const activePointsMap = profileScope === 'all' ? allTimeMemberPoints : memberPoints;

    // basic
    const gStats = activeStatsMap[selectedMember.id] || { wins: 0, losses: 0, matches: 0, sessionWins: 0, sessionMatches: 0, deuceCount: 0, adCount: 0 };
    const mPoints = activePointsMap[selectedMember.name] || { g: 0, r: 0 };
    
    // detailed
    const courtData: Record<string, { wins: number, losses: number }> = {
      '클레이': {wins: 0, losses: 0},
      '하드': {wins: 0, losses: 0},
      '잔디': {wins: 0, losses: 0},
      '인조잔디': {wins: 0, losses: 0},
      '기타': {wins: 0, losses: 0}
    };
    
    const envData: Record<string, { wins: number, losses: number }> = {
      '실내': {wins: 0, losses: 0},
      '야외': {wins: 0, losses: 0}
    };

    const pointDetails = {
      R: [] as string[],
      G: [] as string[]
    };

    // Calculate detailed stats by iterating sessions
    Object.values(activeSessionsObj).forEach((session: any) => {
      const cType = session.courtType || '기타';
      const cEnv = session.courtEnv || '야외';
      
      if (!courtData[cType]) courtData[cType] = {wins: 0, losses: 0};
      if (!envData[cEnv]) envData[cEnv] = {wins: 0, losses: 0};
      
      const mScores = session.matchScores || {};
      let currentCombinations = [...((combinations as Record<string, string[]>)[session.bracketOption] || [])];
      // padding combinations
      const maxMatchIdx = Math.max(-1, ...Object.keys(mScores).map(k => parseInt(k.split('-')[0], 10)));
      if (maxMatchIdx >= currentCombinations.length) {
        const padCount = maxMatchIdx - currentCombinations.length + 1;
        for (let i = 0; i < padCount; i++) currentCombinations.push("1234");
      }
      
      const mOverrides = session.matchOverrides || {};
      const pMembers = session.participatingMembers || [];
      
      currentCombinations.forEach((matchStr, matchIdx) => {
        let matchSubIdx = 0;
        for (let i = 0; i < matchStr.length; i += 4) {
          const sub = matchStr.slice(i, i + 4);
          if (sub.length === 4) {
            const matchId = `${matchIdx}-${matchSubIdx}`;
            const score = mScores[matchId];
            if (score && score.t1 !== '' && score.t2 !== '') {
              const s1 = parseInt(score.t1) || 0;
              const s2 = parseInt(score.t2) || 0;
              
              const p1Id = mOverrides[matchId]?.[0] || pMembers[charToIndex(sub[0])]?.id;
              const p2Id = mOverrides[matchId]?.[1] || pMembers[charToIndex(sub[1])]?.id;
              const p3Id = mOverrides[matchId]?.[2] || pMembers[charToIndex(sub[2])]?.id;
              const p4Id = mOverrides[matchId]?.[3] || pMembers[charToIndex(sub[3])]?.id;
              
              const win = s1 > s2;
              const loss = s1 < s2;
              
              if (win || loss) {
                  if (p1Id === selectedMember.id || p2Id === selectedMember.id) {
                     if (win) { courtData[cType].wins++; envData[cEnv].wins++; }
                     else { courtData[cType].losses++; envData[cEnv].losses++; }
                  } else if (p3Id === selectedMember.id || p4Id === selectedMember.id) {
                     if (loss) { courtData[cType].wins++; envData[cEnv].wins++; }
                     else { courtData[cType].losses++; envData[cEnv].losses++; }
                  }
              }
            }
            matchSubIdx++;
          }
        }
      });
      
      // Collect point history for this member
      if (session.pointHistory && Array.isArray(session.pointHistory)) {
        session.pointHistory.forEach((p: any) => {
          if (p.memberName === selectedMember.name || p.memberId === selectedMember.id) {
            const pDate = getSessionDateStr(session) || (p.timestamp ? formatLocalYMD(new Date(p.timestamp)) : '');
            const desc = p.description ? p.description.trim() : '포인트 추가';
            const line = `(${pDate}) ${desc} : ${p.amount}점`;
            if (p.type === 'R') pointDetails.R.push(line);
            if (p.type === 'G') pointDetails.G.push(line);
          }
        });
      }
    });

    return { gStats, mPoints, courtData, envData, pointDetails };
  }, [selectedMember, profileScope, savedSessions, rollingSessions, globalStats, allTimeGlobalStats, memberPoints, allTimeMemberPoints]);

  return (
    <div 
      className="container" 
      style={{ position: 'relative' }}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEndFn}
    >
      <div className="card" style={{ position: 'relative' }}>
        {showAndroidKakaoBanner && (
          <div
            style={{
              background: '#FFFBEB',
              border: '1px solid #FCD34D',
              borderRadius: '10px',
              padding: '10px 12px',
              marginBottom: '12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              flexWrap: 'wrap',
              fontSize: '0.84rem',
              color: '#92400E',
            }}
          >
            <div style={{ fontWeight: 'bold', lineHeight: 1.4 }}>
              🌐 카카오톡 내에서는 이미지 저장이 제한됩니다. 외부 브라우저로 열어주세요.
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <button
                onClick={() => openInDefaultBrowser(buildExternalTargetUrl(activeTab, currentSessionId))}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '6px 10px',
                  background: '#1E3A8A',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                }}
              >
                <ExternalLink size={14} /> 기본 브라우저
              </button>
              <button
                onClick={() => openInChromeBrowser(buildExternalTargetUrl(activeTab, currentSessionId))}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '6px 10px',
                  background: '#059669',
                  color: 'white',
                  border: 'none',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                }}
              >
                <ExternalLink size={14} /> 크롬으로 열기
              </button>
              <button
                onClick={() => setHideKakaoBanner(true)}
                aria-label="배너 닫기"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#92400E',
                  cursor: 'pointer',
                  padding: '4px',
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                <X size={16} />
              </button>
            </div>
          </div>
        )}
        <div className="header">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '15px' }}>
            <img src={hanulLogo} alt="Hanul Logo" style={{ height: '50px', flexShrink: 0, borderRadius: '8px', objectFit: 'cover' }} />
            <h1 style={{ margin: 0, color: '#1E3A8A' }}>한울타리 주말리그</h1>
          </div>
          <div className="tab-nav">
            {/* 새로운 주말리그용 탭 4개 */}
            <button onClick={() => handleTabChange('hanullog')} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0.6rem 1.2rem', fontSize: '0.95rem', borderRadius: '25px', border: 'none', cursor: 'pointer', fontWeight: 'bold', background: activeTab === 'hanullog' ? 'var(--primary)' : '#EFF6FF', color: activeTab === 'hanullog' ? 'white' : '#2563EB' }}><BookOpen size={18} /> 한울로그</button>
            <button onClick={() => handleTabChange('playerSetup')} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0.6rem 1.2rem', fontSize: '0.95rem', borderRadius: '25px', border: 'none', cursor: 'pointer', fontWeight: 'bold', background: activeTab === 'playerSetup' ? 'var(--primary)' : '#EFF6FF', color: activeTab === 'playerSetup' ? 'white' : '#2563EB' }}><Users size={18} /> 참가선수</button>
            <button onClick={() => handleTabChange('matchInput')} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0.6rem 1.2rem', fontSize: '0.95rem', borderRadius: '25px', border: 'none', cursor: 'pointer', fontWeight: 'bold', background: activeTab === 'matchInput' ? 'var(--primary)' : '#EFF6FF', color: activeTab === 'matchInput' ? 'white' : '#2563EB' }}><Edit size={18} /> 결과입력</button>
            <button onClick={() => handleTabChange('rankings')} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0.6rem 1.2rem', fontSize: '0.95rem', borderRadius: '25px', border: 'none', cursor: 'pointer', fontWeight: 'bold', background: activeTab === 'rankings' ? 'var(--primary)' : '#EFF6FF', color: activeTab === 'rankings' ? 'white' : '#2563EB' }}><Medal size={18} /> 리그순위</button>
            <button onClick={() => handleTabChange('history')} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0.6rem 1.2rem', fontSize: '0.95rem', borderRadius: '25px', border: 'none', cursor: 'pointer', fontWeight: 'bold', background: activeTab === 'history' ? 'var(--primary)' : '#EFF6FF', color: activeTab === 'history' ? 'white' : '#2563EB' }}><List size={18} /> 리그목록</button>
            <button onClick={() => handleTabChange('members')} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0.6rem 1.2rem', fontSize: '0.95rem', borderRadius: '25px', border: 'none', cursor: 'pointer', fontWeight: 'bold', background: activeTab === 'members' ? 'var(--primary)' : '#EFF6FF', color: activeTab === 'members' ? 'white' : '#2563EB' }}><Award size={18} /> 한울랭킹</button>
            <button onClick={() => handleTabChange('stats')} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0.6rem 1.2rem', fontSize: '0.95rem', borderRadius: '25px', border: 'none', cursor: 'pointer', fontWeight: 'bold', background: activeTab === 'stats' ? 'var(--primary)' : '#EFF6FF', color: activeTab === 'stats' ? 'white' : '#2563EB' }}><BarChart2 size={18} /> 멤버통계</button>
            <button onClick={() => handleTabChange('meal')} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0.6rem 1.2rem', fontSize: '0.95rem', borderRadius: '25px', border: 'none', cursor: 'pointer', fontWeight: 'bold', background: activeTab === 'meal' ? 'var(--primary)' : '#EFF6FF', color: activeTab === 'meal' ? 'white' : '#2563EB' }}><Utensils size={18} /> 밥값정산</button>
            <button onClick={() => handleTabChange('aipick')} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0.6rem 1.2rem', fontSize: '0.95rem', borderRadius: '25px', border: 'none', cursor: 'pointer', fontWeight: 'bold', background: activeTab === 'aipick' ? '#3B82F6' : '#EFF6FF', color: activeTab === 'aipick' ? 'white' : '#2563EB' }}><TrendingUp size={18} /> AI 픽</button>
            
            <div className="new-league-wrapper">
                <button 
                  onClick={() => {
                    if (window.confirm("현재 진행 상황을 초기화하고 새 리그를 시작하시겠습니까?")) {
                      const pwd = window.prompt("새 리그 시작을 위한 암호를 입력해주세요.");
                      if (pwd === "1982") {
                        setCurrentSessionId(null);
                        setParticipatingMembers(Array(5).fill(null));
                        setBracketOption('5');
                        setMatchScores({});
                        setMatchOverrides({});
                        setCourtName('');
                        setCourtType('인조잔디');
                        setCourtEnv('야외');
                        setPointHistory([]);
                        setIsFinished(false);
                        initialSessionLoadedRef.current = true;
                        setActiveTab('playerSetup');
                        
                        const today = new Date();
                        const todayStr = new Date(today.getTime() - (today.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
                        setCurrentSessionDate(todayStr);
                        
                        localStorage.removeItem('currentSessionId');
                        localStorage.removeItem('currentSessionDate');
                        localStorage.removeItem('participatingMembers');
                        localStorage.removeItem('bracketOption');
                        localStorage.removeItem('matchScores');
                        localStorage.removeItem('matchOverrides');
                        localStorage.removeItem('courtName');
                        localStorage.removeItem('courtType');
                        localStorage.removeItem('courtEnv');
                        localStorage.removeItem('pointHistory');
                        localStorage.setItem('matchInput_isFinished', 'false');
                      } else if (pwd !== null) {
                        window.alert("암호가 틀렸습니다.");
                      }
                    }
                  }}
                  style={{ padding: '8px 16px', background: '#F59E0B', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}
                >
                  새 리그 시작
                </button>
            </div>
            
          </div>
        </div>

        {/* 신규 화면 컴포넌트 렌더링 */}
        <div key={activeTab} className={slideDir ? (slideDir === 'left' ? 'slide-left' : 'slide-right') : ''} style={{ width: '100%' }}>
        {activeTab === 'hanullog' && (
          <HanullogTab />
        )}
        {activeTab === 'playerSetup' && (
          <div style={isReadOnly ? { pointerEvents: 'none', opacity: 0.8 } : {}}>
            {isReadOnly && <div style={{ padding: '10px', background: '#FEE2E2', color: '#991B1B', textAlign: 'center', fontWeight: 'bold', marginBottom: '15px', borderRadius: '8px' }}>⚠️ 7일이 지난 리그는 읽기 전용입니다. (수정 불가)</div>}
            <PlayerSetup 
              currentSessionId={currentSessionId}
              allMembers={allMembers} 
              participatingMembers={participatingMembers} 
              setParticipatingMembers={(members) => {
                if ((currentSessionId && isFinished) || isReadOnly) {
                  alert('마감된 리그는 참가선수를 수정할 수 없습니다.\n[결과 입력] 탭에서 마감을 해제한 후 수정해주세요.');
                  return;
                }
                setParticipatingMembers(members);
              }}
              bracketOption={bracketOption}
              setBracketOption={(opt) => {
                if ((currentSessionId && isFinished) || isReadOnly) {
                  alert('마감된 리그는 옵션을 수정할 수 없습니다.\n[결과 입력] 탭에서 마감을 해제한 후 수정해주세요.');
                  return;
                }
                setBracketOption(opt);
              }}
              isFinished={Boolean(currentSessionId && isFinished)}
              isReadOnly={isReadOnly}
            />
          </div>
        )}
        {activeTab === 'matchInput' && (
          <div style={isReadOnly ? { pointerEvents: 'none', opacity: 0.8 } : {}}>
            {isReadOnly && <div style={{ padding: '10px', background: '#FEE2E2', color: '#991B1B', textAlign: 'center', fontWeight: 'bold', marginBottom: '15px', borderRadius: '8px' }}>⚠️ 7일이 지난 리그는 읽기 전용입니다. (수정 불가)</div>}
            <MatchInput 
              currentSessionId={currentSessionId}
              currentSessionDate={currentSessionDate}
              allMembers={allMembers}
              participatingMembers={participatingMembers}
              bracketOption={bracketOption}
              matchScores={matchScores}
              setMatchScores={setMatchScores}
              matchOverrides={matchOverrides}
              setMatchOverrides={setMatchOverrides}
              courtName={courtName}
              setCourtName={setCourtName}
              courtType={courtType}
              setCourtType={setCourtType}
              courtEnv={courtEnv}
              setCourtEnv={setCourtEnv}
              pointHistory={pointHistory}
              setPointHistory={setPointHistory}
              isFinished={Boolean(currentSessionId && isFinished)}
              setIsFinished={setIsFinished}
              forceSave={forceSaveSession}
            />
          </div>
        )}
        {activeTab === 'rankings' && (
          <RankingsView 
            allMembers={allMembers}
            participatingMembers={participatingMembers}
            bracketOption={bracketOption}
            matchScores={matchScores}
            matchOverrides={matchOverrides}
            courtName={courtName}
            courtType={courtType}
            courtEnv={courtEnv}
            currentSessionId={currentSessionId}
            currentSessionDate={currentSessionDate}
            forceSave={forceSaveSession}
          />
        )}
        {activeTab === 'history' && (
          <LeagueHistory 
            savedSessions={savedSessions}
            onLoadSession={loadSession}
            onDeleteSession={deleteSession}
          />
        )}
        {activeTab === 'stats' && (
          <MemberStats 
            allMembers={allMembers}
            savedSessions={savedSessions}
            globalStats={globalStats}
            memberPoints={memberPoints}
            allTimeGlobalStats={allTimeGlobalStats}
            allTimeMemberPoints={allTimeMemberPoints}
            rollingYearRange={rollingYearRange}
          />
        )}
        {activeTab === 'aipick' && (
          <StockRecommendations />
        )}
        {activeTab === 'meal' && (
          <MealCalculator 
            allMembers={allMembers}
            savedSessions={savedSessions}
          />
        )}

        {activeTab === 'members' && (
          <div className="content-card">
            <h2 style={{ color: '#1E3A8A', borderBottom: '2px solid #E5E7EB', paddingBottom: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Award size={24} /> 한울랭킹
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button 
                  onClick={handleShareMembersRanking}
                  style={{ 
                    background: isCopiedRankingLink ? '#10B981' : '#3B82F6', color: 'white', border: 'none', padding: '0.5rem 1rem', 
                    borderRadius: '6px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.9rem',
                    transition: 'background-color 0.2s'
                  }}>
                  {isCopiedRankingLink ? <Check size={16} /> : <Share2 size={16} />}
                  {isCopiedRankingLink ? '링크 복사됨' : '링크 공유'}
                </button>
                <button 
                  onClick={handleDownloadBackup}
                  style={{ 
                    background: '#6B7280', color: 'white', border: 'none', padding: '0.5rem 1rem', 
                    borderRadius: '6px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '5px', cursor: 'pointer', fontSize: '0.9rem'
                  }}>
                  <Download size={16} /> DB 백업
                </button>
                <button 
                  onClick={handleAddNewMember}
                  style={{ 
                    background: '#10B981', color: 'white', border: 'none', padding: '0.5rem 1rem', 
                    borderRadius: '6px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '5px', cursor: 'pointer', fontSize: '0.9rem'
                  }}>
                  <Plus size={16} /> 신규 회원
                </button>
              </div>
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', margin: '0 0 15px 0' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', fontSize: '0.9rem', color: '#374151' }}>
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  {rankingScope === 'rolling1y' ? (
                    <>
                      <span style={{ background: '#EFF6FF', color: '#1D4ED8', border: '1px solid #BFDBFE', padding: '2px 8px', borderRadius: '9999px', fontSize: '0.78rem', fontWeight: 'bold' }}>
                        ATP 1년 롤링
                      </span>
                      <span>
                        Hanultari Official Rankings • <strong>{rollingYearRange.startStr} ~ {leagueDate}</strong>
                      </span>
                      <span style={{ fontSize: '0.82rem', color: '#6B7280' }}>
                        (반영 {rollingSessionsCount}회{expiredSessionsCount > 0 ? ` · 1년 만료 ${expiredSessionsCount}회 제외` : ''})
                      </span>
                    </>
                  ) : (
                    <>
                      <span style={{ background: '#EEF2FF', color: '#4338CA', border: '1px solid #C7D2FE', padding: '2px 8px', borderRadius: '9999px', fontSize: '0.78rem', fontWeight: 'bold' }}>
                        전체 통산
                      </span>
                      <span>
                        Hanultari All-Time Rankings • <strong>전체 누적</strong>
                      </span>
                      <span style={{ fontSize: '0.82rem', color: '#6B7280' }}>
                        (전체 {totalSessionsCount}회 리그 반영)
                      </span>
                    </>
                  )}
                </div>
                <div
                  role="tablist"
                  aria-label="한울랭킹 집계 기간 선택"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    background: '#F3F4F6',
                    border: '1px solid #E5E7EB',
                    borderRadius: '9999px',
                    padding: '2px',
                    marginLeft: 'auto',
                    flexShrink: 0,
                  }}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rankingScope === 'rolling1y'}
                    onClick={() => setRankingScope('rolling1y')}
                    style={{
                      padding: '4px 12px',
                      borderRadius: '9999px',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '0.8rem',
                      fontWeight: 'bold',
                      background: rankingScope === 'rolling1y' ? '#1E3A8A' : 'transparent',
                      color: rankingScope === 'rolling1y' ? 'white' : '#4B5563',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    최근 1년
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rankingScope === 'all'}
                    onClick={() => setRankingScope('all')}
                    style={{
                      padding: '4px 12px',
                      borderRadius: '9999px',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '0.8rem',
                      fontWeight: 'bold',
                      background: rankingScope === 'all' ? '#1E3A8A' : 'transparent',
                      color: rankingScope === 'all' ? 'white' : '#4B5563',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    전체 통산
                  </button>
                </div>
              </div>
              <div style={{ fontSize: '0.8rem', color: '#6B7280' }}>
                {rankingScope === 'rolling1y'
                  ? '최근 1년 동안의 리그·대회·간식 포인트가 실시간 합산되며, 1년이 경과한 날짜의 기록은 랭킹 종합에서 자동 만료됩니다.'
                  : '만료 제외 없이 역대 모든 리그·대회·간식 포인트가 누적 합산된 전체 통산 랭킹입니다.'}
              </div>
            </div>
            
            <div style={{ background: 'white', border: '1px solid #E5E7EB', borderRadius: '8px', overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, textAlign: 'left', minWidth: '550px' }}>
                <thead style={{ background: '#F9FAFB' }}>
                  <tr>
                    <th onClick={() => handleSort('rank')} className="sticky-th-rank" style={{ background: '#F9FAFB', borderBottom: '2px solid #E5E7EB', padding: '8px 2px', width: '40px', minWidth: '40px', color: '#6B7280', fontSize: '0.85rem', cursor: 'pointer', textAlign: 'center' }}>
                      RANK
                    </th>
                    <th onClick={() => handleSort('name')} className="sticky-th-player" style={{ background: '#F9FAFB', borderBottom: '2px solid #E5E7EB', padding: '8px 4px', width: '120px', minWidth: '120px', color: '#6B7280', fontSize: '0.85rem', cursor: 'pointer', boxShadow: '2px 0 5px -2px rgba(0,0,0,0.1)' }}>
                      PLAYER <ArrowUpDown size={12} style={{display:'inline', marginLeft:'2px'}}/>
                    </th>
                    <th onClick={() => handleSort('sumPoint')} style={{ padding: '8px 4px', borderBottom: '2px solid #E5E7EB', width: '14%', color: '#002865', fontSize: '0.85rem', textAlign: 'right', cursor: 'pointer', fontWeight: 'bold' }}>
                      SUM <ArrowUpDown size={12} style={{display:'inline', marginLeft:'2px'}}/>
                    </th>
                    <th onClick={() => handleSort('score')} style={{ padding: '8px 4px', borderBottom: '2px solid #E5E7EB', width: '11%', color: '#6B7280', fontSize: '0.85rem', textAlign: 'right', cursor: 'pointer' }}>
                      L.PT <ArrowUpDown size={12} style={{display:'inline', marginLeft:'2px'}}/>
                    </th>
                    <th onClick={() => handleSort('roundPoint')} style={{ padding: '8px 4px', borderBottom: '2px solid #E5E7EB', width: '11%', color: '#6B7280', fontSize: '0.85rem', textAlign: 'right', cursor: 'pointer' }}>
                      R.PT <ArrowUpDown size={12} style={{display:'inline', marginLeft:'2px'}}/>
                    </th>
                    <th onClick={() => handleSort('gamePoint')} style={{ padding: '8px 4px', borderBottom: '2px solid #E5E7EB', width: '11%', color: '#6B7280', fontSize: '0.85rem', textAlign: 'right', cursor: 'pointer' }}>
                      G.PT <ArrowUpDown size={12} style={{display:'inline', marginLeft:'2px'}}/>
                    </th>
                    <th onClick={() => handleSort('winRate')} style={{ padding: '8px 4px', borderBottom: '2px solid #E5E7EB', width: '10%', color: '#6B7280', fontSize: '0.85rem', textAlign: 'right', cursor: 'pointer' }}>
                      승률 <ArrowUpDown size={12} style={{display:'inline', marginLeft:'2px'}}/>
                    </th>
                    <th onClick={() => handleSort('totalWins')} style={{ padding: '8px 4px', borderBottom: '2px solid #E5E7EB', width: '9%', color: '#6B7280', fontSize: '0.85rem', textAlign: 'right', cursor: 'pointer' }}>
                      {rankingScope === 'all' ? '통산승' : '1년승'} <ArrowUpDown size={12} style={{display:'inline', marginLeft:'2px'}}/>
                    </th>
                    <th onClick={() => handleSort('totalLosses')} style={{ padding: '8px 4px', borderBottom: '2px solid #E5E7EB', width: '9%', color: '#6B7280', fontSize: '0.85rem', textAlign: 'right', cursor: 'pointer' }}>
                      {rankingScope === 'all' ? '통산패' : '1년패'} <ArrowUpDown size={12} style={{display:'inline', marginLeft:'2px'}}/>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedMembers.map((member) => {
                    const gStats = activeRankingStats[member.id] || { matches: 0, wins: 0, losses: 0, sessionMatches: 0, sessionWins: 0, sessionLosses: 0 };
                    const winRate = gStats.matches > 0 ? ((gStats.wins / gStats.matches) * 100).toFixed(1) + '%' : '-';
                    const baseLPoint = (gStats.sessionWins * 2) + (gStats.sessionMatches * 1);
                    const roundPoint = activeRankingPoints[member.name]?.r || 0;
                    const gamePoint = activeRankingPoints[member.name]?.g || 0;
                    const autoAwardW = activeRankingPoints[member.name]?.w || 0;
                    const autoAwardS = activeRankingPoints[member.name]?.s || 0;
                    const manualAwards = countManualTournamentAwards(member.nationalPrize);
                    const awardW = autoAwardW + manualAwards.w;
                    const awardS = autoAwardS + manualAwards.s;
                    const awardTag = (awardW > 0 || awardS > 0)
                      ? `(${awardW > 0 ? `W${awardW}` : ''}${awardS > 0 ? `S${awardS}` : ''})`
                      : '';
                    const sumPoint = baseLPoint + roundPoint + gamePoint;
                    
                    const rank = member.rank;
                    let baseBg = 'white';
                    let hoverBg = '#F3F4F6';
                    if (rank <= 3) {
                      baseBg = '#FFF9D0'; // rgba(254, 240, 138, 0.4) on white
                      hoverBg = '#FDF39E'; // rgba(254, 240, 138, 0.7) on white
                    } else if (rank <= 10) {
                      baseBg = '#EDF5FF'; // rgba(219, 234, 254, 0.5) on white
                      hoverBg = '#E2EDFE'; // rgba(219, 234, 254, 0.8) on white
                    }

                    return (
                      <tr 
                      key={member.id} 
                      className="ranking-row"
                      onClick={() => {
                        setProfileScope(rankingScope);
                        setSelectedMember(member);
                      }}
                      style={{ transition: 'background 0.2s', cursor: 'pointer', background: 'var(--base-bg)', '--base-bg': baseBg, '--hover-bg': hoverBg } as any}
                    >
                      <td className="sticky-col sticky-td-rank" style={{ background: 'var(--base-bg)', borderBottom: '1px solid #E5E7EB', padding: '10px 2px', fontSize: '1.1rem', fontWeight: 'bold', color: '#374151', textAlign: 'center', width: '40px', minWidth: '40px' }}>
                        {member.rank}
                      </td>
                      <td className="sticky-col sticky-td-player" style={{ background: 'var(--base-bg)', borderBottom: '1px solid #E5E7EB', padding: '8px 4px', boxShadow: '2px 0 5px -2px rgba(0,0,0,0.1)', minWidth: '60px', textAlign: 'center', verticalAlign: 'middle' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                          <ProfileImage member={member} size={44} />
                          <div style={{ fontSize: '0.9rem', fontWeight: 'bold', color: '#002865', whiteSpace: 'nowrap' }}>
                            {member.name}
                            {awardTag && (
                              <span
                                title={`우승 ${awardW}회 · 준우승/입상 ${awardS}회 (자동 W${autoAwardW} S${autoAwardS} / 수동 W${manualAwards.w} S${manualAwards.s})`}
                                style={{ fontSize: '0.78rem', fontWeight: '800', color: '#D97706', marginLeft: '2px' }}
                              >
                                {awardTag}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: '10px 4px', borderBottom: '1px solid #E5E7EB', textAlign: 'right', fontWeight: 'bold', color: '#002865', fontSize: '1.05rem' }}>
                        {sumPoint.toFixed(1)}
                      </td>
                      <td style={{ padding: '10px 4px', borderBottom: '1px solid #E5E7EB', textAlign: 'right', color: '#4B5563', fontSize: '1rem', fontWeight: 'bold' }}>
                        {baseLPoint.toFixed(1)}
                      </td>
                      <td style={{ padding: '10px 4px', borderBottom: '1px solid #E5E7EB', textAlign: 'right', color: '#8B5CF6', fontSize: '1rem', fontWeight: 'bold' }}>
                        {roundPoint.toFixed(1)}
                      </td>
                      <td style={{ padding: '10px 4px', borderBottom: '1px solid #E5E7EB', textAlign: 'right', color: '#4B5563', fontSize: '1rem' }}>
                        {gamePoint.toFixed(1)}
                      </td>
                      <td style={{ padding: '10px 4px', borderBottom: '1px solid #E5E7EB', textAlign: 'right', color: '#2563EB', fontSize: '0.9rem', fontWeight: 'bold' }}>
                        {winRate}
                      </td>
                      <td style={{ padding: '10px 4px', borderBottom: '1px solid #E5E7EB', textAlign: 'right', color: '#10B981', fontSize: '0.9rem' }}>
                        {gStats.wins}승
                      </td>
                      <td style={{ padding: '10px 4px', borderBottom: '1px solid #E5E7EB', textAlign: 'right', color: '#EF4444', fontSize: '0.9rem' }}>
                        {gStats.losses}패
                      </td>
                    </tr>
                  )})}
                </tbody>
              </table>
            </div>
          </div>
        )}
        </div>
        <div style={{ textAlign: 'right', marginTop: '20px', fontSize: '0.75rem', color: '#9CA3AF', fontWeight: 'bold' }}>
          v1.8 (2026.12.06)
        </div>
      </div>

      {/* 회원 상세정보 수정 모달 */}
      {selectedMember && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, 
          background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000
        }}>
          <div style={{ background: 'white', borderRadius: '16px', width: '90%', maxWidth: '500px', overflow: 'hidden', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)' }}>
            <div style={{ background: '#002865', padding: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'white' }}>
              <h3 style={{ margin: 0, fontSize: '1.2rem' }}>선수 프로필 편집</h3>
              <button onClick={() => setSelectedMember(null)} style={{ background: 'none', border: 'none', color: 'white', cursor: 'pointer' }}><X size={24} /></button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px', padding: '12px 20px 0 20px' }}>
              <div style={{ fontSize: '0.82rem', color: '#6B7280' }}>
                * {profileScope === 'rolling1y' ? `최근 1년 ATP 롤링 기준 (${rollingYearRange.startStr} ~ ${leagueDate})` : '전체 통산 누적 기록 기준'}
              </div>
              <div style={{ display: 'inline-flex', background: '#F3F4F6', borderRadius: '8px', padding: '2px', gap: '2px' }}>
                <button
                  onClick={() => setProfileScope('rolling1y')}
                  style={{
                    border: 'none',
                    borderRadius: '6px',
                    padding: '4px 8px',
                    fontSize: '0.75rem',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    background: profileScope === 'rolling1y' ? '#002865' : 'transparent',
                    color: profileScope === 'rolling1y' ? 'white' : '#4B5563',
                  }}
                >
                  최근 1년 (ATP)
                </button>
                <button
                  onClick={() => setProfileScope('all')}
                  style={{
                    border: 'none',
                    borderRadius: '6px',
                    padding: '4px 8px',
                    fontSize: '0.75rem',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    background: profileScope === 'all' ? '#002865' : 'transparent',
                    color: profileScope === 'all' ? 'white' : '#4B5563',
                  }}
                >
                  전체 통산
                </button>
              </div>
            </div>
            <div style={{ padding: '20px', maxHeight: '75vh', overflowY: 'auto' }}>
              
              <div style={{ display: 'flex', gap: '12px', marginBottom: '15px' }}>
                <input type="file" id="photo-upload" accept="image/*" style={{ display: 'none' }} onChange={handlePhotoUpload} />
                <div 
                  onClick={() => document.getElementById('photo-upload')?.click()}
                  style={{ position: 'relative', cursor: 'pointer', width: '90px', height: '90px', flexShrink: 0 }}
                >
                  <ProfileImage member={selectedMember} size={90} />
                  <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'rgba(0,0,0,0.5)', color: 'white', fontSize: '0.65rem', textAlign: 'center', padding: '3px 0', borderBottomLeftRadius: '45px', borderBottomRightRadius: '45px' }}>사진 등록</div>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: '#6B7280', marginBottom: '4px' }}>이름</label>
                  <input type="text" value={selectedMember.name} onChange={e => setSelectedMember({...selectedMember, name: e.target.value})} style={{ width: '100%', padding: '6px 8px', border: '1px solid #D1D5DB', borderRadius: '6px', marginBottom: '8px', fontSize: '0.9rem' }} />
                  
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.72rem', color: '#6B7280', marginBottom: '3px' }}>L.Point</label>
                      <input type="number" readOnly value={(selectedMemberStats?.gStats.sessionWins || 0) * 2 + (selectedMemberStats?.gStats.sessionMatches || 0) * 1} style={{ width: '100%', padding: '6px 4px', border: '1px solid #D1D5DB', borderRadius: '6px', fontSize: '0.9rem', background: '#F3F4F6' }} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.72rem', color: '#6B7280', marginBottom: '3px' }}>R.Point</label>
                      <input type="number" readOnly value={selectedMemberStats?.mPoints.r || 0} style={{ width: '100%', padding: '6px 4px', border: '1px solid #D1D5DB', borderRadius: '6px', fontSize: '0.9rem', background: '#F3F4F6' }} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <label style={{ display: 'block', fontSize: '0.72rem', color: '#6B7280', marginBottom: '3px' }}>G.Point</label>
                      <input type="number" readOnly value={selectedMemberStats?.mPoints.g || 0} style={{ width: '100%', padding: '6px 4px', border: '1px solid #D1D5DB', borderRadius: '6px', fontSize: '0.9rem', background: '#F3F4F6' }} />
                    </div>
                  </div>
                </div>
              </div>

              {/* 승률 카드 */}
              <div style={{ background: '#111827', borderRadius: '12px', padding: '20px', color: 'white', marginBottom: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '15px' }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                    <span style={{ fontSize: '2.5rem', fontWeight: '900', lineHeight: 1 }}>
                      {selectedMemberStats?.gStats.matches ? Math.round((selectedMemberStats.gStats.wins / selectedMemberStats.gStats.matches) * 100) : 0}
                    </span>
                    <span style={{ fontSize: '1.2rem', fontWeight: 'bold' }}>%</span>
                    <span style={{ fontSize: '0.9rem', color: '#9CA3AF' }}>승률</span>
                  </div>
                  <div style={{ fontSize: '0.85rem', color: '#9CA3AF' }}>{profileScope === 'rolling1y' ? '최근 1년 (ATP)' : '리그 통산'} · {selectedMemberStats?.gStats.matches || 0}경기</div>
                </div>
                <div style={{ display: 'flex', height: '36px', borderRadius: '8px', overflow: 'hidden' }}>
                  <div style={{ width: `${selectedMemberStats?.gStats.matches ? Math.round((selectedMemberStats.gStats.wins / selectedMemberStats.gStats.matches) * 100) : 0}%`, background: '#D9F99D', color: '#111827', display: 'flex', alignItems: 'center', paddingLeft: '12px', fontWeight: 'bold' }}>
                    {selectedMemberStats?.gStats.wins || 0}승
                  </div>
                  <div style={{ flex: 1, background: '#374151', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', paddingRight: '12px', fontWeight: 'bold' }}>
                    {selectedMemberStats?.gStats.losses || 0}패
                  </div>
                </div>
              </div>

              {/* 코트 통계 */}
              <div style={{ marginBottom: '20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                  <div style={{ background: '#1F2937', padding: '4px', borderRadius: '6px' }}><div style={{ width: '12px', height: '12px', border: '2px solid #D9F99D' }}></div></div>
                  <span style={{ fontWeight: 'bold', fontSize: '1.1rem' }}>코트</span>
                </div>
                <div style={{ background: 'white', borderRadius: '12px', border: '1px solid #E5E7EB', padding: '0 15px' }}>
                  {Object.entries(selectedMemberStats?.courtData || {}).filter(([_, data]) => (data.wins + data.losses) > 0).map(([cType, data], idx, arr) => {
                    const total = data.wins + data.losses;
                    const rate = Math.round((data.wins / total) * 100);
                    return (
                      <div key={cType} style={{ padding: '15px 0', borderBottom: idx < arr.length - 1 ? '1px solid #E5E7EB' : 'none' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                          <span style={{ fontWeight: 'bold' }}>{cType}</span>
                          <span style={{ fontWeight: 'bold', fontSize: '1.1rem' }}>{rate}%</span>
                        </div>
                        <div style={{ height: '8px', background: '#F3F4F6', borderRadius: '4px', marginBottom: '8px', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${rate}%`, background: '#A3E635', borderRadius: '4px' }}></div>
                        </div>
                        <div style={{ fontSize: '0.85rem', color: '#6B7280' }}>
                          <span style={{ color: '#374151', fontWeight: 'bold' }}>{data.wins}승</span> · 0무 · <span style={{ color: '#374151', fontWeight: 'bold' }}>{data.losses}패</span>
                        </div>
                      </div>
                    );
                  })}
                  {Object.values(selectedMemberStats?.courtData || {}).reduce((acc, curr) => acc + curr.wins + curr.losses, 0) === 0 && (
                    <div style={{ padding: '15px 0', textAlign: 'center', color: '#9CA3AF', fontSize: '0.9rem' }}>기록 없음</div>
                  )}
                </div>
              </div>

              {/* 경기 환경 통계 */}
              <div style={{ marginBottom: '20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                  <div style={{ background: '#1F2937', padding: '4px', borderRadius: '6px' }}><div style={{ width: '12px', height: '12px', border: '2px solid #D9F99D', borderRadius: '50%' }}></div></div>
                  <span style={{ fontWeight: 'bold', fontSize: '1.1rem' }}>경기 환경</span>
                </div>
                <div style={{ background: 'white', borderRadius: '12px', border: '1px solid #E5E7EB', padding: '0 15px' }}>
                  {Object.entries(selectedMemberStats?.envData || {}).filter(([_, data]) => (data.wins + data.losses) > 0).map(([cEnv, data], idx, arr) => {
                    const total = data.wins + data.losses;
                    const rate = Math.round((data.wins / total) * 100);
                    return (
                      <div key={cEnv} style={{ padding: '15px 0', borderBottom: idx < arr.length - 1 ? '1px solid #E5E7EB' : 'none' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                          <span style={{ fontWeight: 'bold' }}>{cEnv}</span>
                          <span style={{ fontWeight: 'bold', fontSize: '1.1rem' }}>{rate}%</span>
                        </div>
                        <div style={{ height: '8px', background: '#F3F4F6', borderRadius: '4px', marginBottom: '8px', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${rate}%`, background: '#A3E635', borderRadius: '4px' }}></div>
                        </div>
                        <div style={{ fontSize: '0.85rem', color: '#6B7280' }}>
                          <span style={{ color: '#374151', fontWeight: 'bold' }}>{data.wins}승</span> · 0무 · <span style={{ color: '#374151', fontWeight: 'bold' }}>{data.losses}패</span>
                        </div>
                      </div>
                    );
                  })}
                  {Object.values(selectedMemberStats?.envData || {}).reduce((acc, curr) => acc + curr.wins + curr.losses, 0) === 0 && (
                    <div style={{ padding: '15px 0', textAlign: 'center', color: '#9CA3AF', fontSize: '0.9rem' }}>기록 없음</div>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', marginBottom: '20px', width: '100%' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <div style={{ background: '#1F2937', padding: '4px', borderRadius: '6px' }}><div style={{ width: '10px', height: '10px', border: '2px solid #D9F99D' }}></div></div>
                    <span style={{ fontWeight: 'bold', fontSize: '1rem', color: '#111827' }}>생년월일</span>
                  </div>
                  <input type="date" value={selectedMember.birthdate !== '-' ? selectedMember.birthdate : ''} onChange={e => setSelectedMember({...selectedMember, birthdate: e.target.value})} style={{ display: 'block', width: '100%', height: '42px', minWidth: 0, boxSizing: 'border-box', padding: '0 8px', border: '1px solid #D1D5DB', borderRadius: '8px', fontSize: '0.9rem', fontFamily: 'inherit' }} />
                </div>
                <div style={{ width: '60px', flexShrink: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <div style={{ background: '#1F2937', padding: '4px', borderRadius: '6px' }}><div style={{ width: '10px', height: '10px', border: '2px solid #D9F99D' }}></div></div>
                    <span style={{ fontWeight: 'bold', fontSize: '1rem', color: '#111827' }}>나이</span>
                  </div>
                  <input type="text" value={selectedMember.age} readOnly style={{ display: 'block', width: '100%', height: '42px', boxSizing: 'border-box', padding: '0', border: '1px solid #D1D5DB', borderRadius: '8px', background: '#F3F4F6', textAlign: 'center', fontSize: '0.9rem', color: '#6B7280', fontWeight: 'bold', fontFamily: 'inherit' }} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <div style={{ background: '#1F2937', padding: '4px', borderRadius: '6px' }}><div style={{ width: '10px', height: '10px', border: '2px solid #D9F99D' }}></div></div>
                    <span style={{ fontWeight: 'bold', fontSize: '1rem', color: '#111827' }}>입회날짜</span>
                  </div>
                  <input type="date" value={selectedMember.joinDate || ''} onChange={e => setSelectedMember({...selectedMember, joinDate: e.target.value})} style={{ display: 'block', width: '100%', height: '42px', minWidth: 0, boxSizing: 'border-box', padding: '0 8px', border: '1px solid #D1D5DB', borderRadius: '8px', fontSize: '0.9rem', fontFamily: 'inherit' }} />
                </div>
              </div>

              <div style={{ marginBottom: '20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                  <div style={{ background: '#1F2937', padding: '4px', borderRadius: '6px' }}><div style={{ width: '10px', height: '10px', border: '2px solid #D9F99D' }}></div></div>
                  <span style={{ fontWeight: 'bold', fontSize: '1rem', color: '#111827' }}>전국 대회 입상 (자동 기록)</span>
                </div>
                <textarea rows={4} readOnly value={selectedMemberStats?.pointDetails?.R.join('\n') || '전국 대회 입상 기록이 없습니다.'} style={{ width: '100%', padding: '12px', border: '1px solid #D1D5DB', borderRadius: '8px', resize: 'vertical', lineHeight: '1.5', fontSize: '0.9rem', background: '#F9FAFB', color: '#374151' }}></textarea>
              </div>

              <div style={{ marginBottom: '20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div style={{ background: '#1F2937', padding: '4px', borderRadius: '6px' }}><div style={{ width: '10px', height: '10px', border: '2px solid #D9F99D' }}></div></div>
                    <span style={{ fontWeight: 'bold', fontSize: '1rem', color: '#111827' }}>전국 대회 입상 (수동 기록)</span>
                  </div>
                  {(() => {
                    const manualCount = countManualTournamentAwards(selectedMember.nationalPrize);
                    if (manualCount.w === 0 && manualCount.s === 0) return null;
                    return (
                      <span style={{ fontSize: '0.78rem', fontWeight: '700', color: '#B45309', background: '#FEF3C7', padding: '2px 8px', borderRadius: '999px' }}>
                        수동 합산: {manualCount.w > 0 ? `W${manualCount.w}` : ''}{manualCount.s > 0 ? `S${manualCount.s}` : ''}
                      </span>
                    );
                  })()}
                </div>
                <textarea
                  rows={4}
                  value={selectedMember.nationalPrize || ''}
                  onChange={e => setSelectedMember({ ...selectedMember, nationalPrize: e.target.value })}
                  placeholder={'예) 2025년 OO배 신인부 우승\n2025년 OO배 베테랑부 준우승\n(1줄당 1건 또는 "우승 2회" 형식으로 입력 시 한울랭킹 W/S 자동 합산)'}
                  style={{ width: '100%', padding: '12px', border: '1px solid #D1D5DB', borderRadius: '8px', resize: 'vertical', lineHeight: '1.5', fontSize: '0.9rem' }}
                ></textarea>
              </div>

              <div style={{ marginBottom: '20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                  <div style={{ background: '#1F2937', padding: '4px', borderRadius: '6px' }}><div style={{ width: '10px', height: '10px', border: '2px solid #D9F99D' }}></div></div>
                  <span style={{ fontWeight: 'bold', fontSize: '1rem', color: '#111827' }}>간식점수 (자동 기록)</span>
                </div>
                <textarea rows={4} readOnly value={selectedMemberStats?.pointDetails?.G.join('\n') || '간식 찬조 기록이 없습니다.'} style={{ width: '100%', padding: '12px', border: '1px solid #D1D5DB', borderRadius: '8px', resize: 'vertical', lineHeight: '1.5', fontSize: '0.9rem', background: '#F9FAFB', color: '#374151' }}></textarea>
              </div>

              <div style={{ marginBottom: '25px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                  <div style={{ background: '#1F2937', padding: '4px', borderRadius: '6px' }}><div style={{ width: '10px', height: '10px', border: '2px solid #D9F99D' }}></div></div>
                  <span style={{ fontWeight: 'bold', fontSize: '1rem', color: '#111827' }}>선수 추가 정보 (특이사항)</span>
                </div>
                <textarea rows={4} value={selectedMember.extraInfo || ''} onChange={e => setSelectedMember({...selectedMember, extraInfo: e.target.value})} placeholder="우승 경력, 주특기 등 추가 정보 입력..." style={{ width: '100%', padding: '12px', border: '1px solid #D1D5DB', borderRadius: '8px', resize: 'vertical', lineHeight: '1.5', fontSize: '0.9rem' }}></textarea>
              </div>

              <div style={{ display: 'flex', gap: '10px' }}>
                <button className="button-primary" onClick={handleSaveMember} style={{ flex: 1, justifyContent: 'center' }}>
                  정보 저장하기
                </button>
                <button 
                  onClick={() => handleDeleteMember(selectedMember.id, selectedMember.name)} 
                  style={{ background: '#EF4444', color: 'white', border: 'none', padding: '0.75rem 1rem', borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px' }}
                >
                  <Trash2 size={18} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}



    </div>
  );
}

export default App;
