import { useMemo, useState } from 'react';
import combinations from '../data/combinations.json';
import { Camera, Medal, Share2, Check } from 'lucide-react';
import hanulLogo from '../assets/hanul_logo.jpg';
import ImagePreviewModal, { type ImagePreviewData } from './ImagePreviewModal';
import { renderRankingsCanvas, type MatchRoundSummary } from '../utils/renderRankingsCanvas';

const charToIndex = (c: string) => {
  if (c >= '1' && c <= '9') return parseInt(c) - 1;
  return c.charCodeAt(0) - 'A'.charCodeAt(0) + 9;
};

interface RankingsViewProps {
  allMembers: any[];
  participatingMembers: any[];
  bracketOption: string;
  matchScores: Record<string, { t1: string, t2: string }>;
  matchOverrides: Record<string, Record<number, string>>;
  courtName: string;
  courtType: string;
  courtEnv: string;
  currentSessionId?: string | null;
  currentSessionDate?: string;
  forceSave?: () => void;
}

interface PlayerStats {
  id: string;
  name: string;
  matches: number;
  wins: number;
  losses: number;
  ties: number;
  ptsFor: number;
  ptsAgainst: number;
  ptsDiff: number;
  age: number;
  rank: number;
}

export default function RankingsView({ 
  allMembers, 
  participatingMembers, 
  bracketOption, 
  matchScores, 
  matchOverrides, 
  courtName, 
  courtType, 
  courtEnv,
  currentSessionId,
  currentSessionDate,
  forceSave
}: RankingsViewProps) {
  const [isCapturing, setIsCapturing] = useState<boolean>(false);
  const [isCopiedLink, setIsCopiedLink] = useState<boolean>(false);
  const [previewImage, setPreviewImage] = useState<ImagePreviewData | null>(null);

  const handleClosePreview = () => {
    if (previewImage) {
      URL.revokeObjectURL(previewImage.url);
      setPreviewImage(null);
    }
  };

  const stats = useMemo(() => {
    // 1. 기초 스탯 초기화 (참가 멤버 및 오버라이드된 멤버 모두 포함)
    const playerStatsMap: Record<string, PlayerStats> = {};
    
    const initPlayer = (member: any) => {
      if (member && !playerStatsMap[member.id]) {
        playerStatsMap[member.id] = {
          id: member.id,
          name: member.name,
          matches: 0,
          wins: 0,
          losses: 0,
          ties: 0,
          ptsFor: 0,
          ptsAgainst: 0,
          ptsDiff: 0,
          age: parseInt(member.age as string) || 0,
          rank: 0,
        };
      }
    };

    participatingMembers.forEach(initPlayer);
    
    // 오버라이드된 멤버도 초기화
    Object.values(matchOverrides).forEach(overrides => {
      Object.values(overrides).forEach(memberId => {
        const member = allMembers.find(m => m.id === memberId);
        if (member) initPlayer(member);
      });
    });

    // 2. 점수 합산
    let currentCombinations = [...((combinations as Record<string, string[]>)[bracketOption] || [])];
    const maxMatchIdx = Math.max(-1, ...Object.keys(matchScores).map(k => parseInt(k.split('-')[0], 10)));
    if (maxMatchIdx >= currentCombinations.length) {
      const padCount = maxMatchIdx - currentCombinations.length + 1;
      for (let i = 0; i < padCount; i++) {
        currentCombinations.push("1234");
      }
    }
    currentCombinations.forEach((matchStr, matchIdx) => {
      let matchSubIdx = 0;
      for (let i = 0; i < matchStr.length; i += 4) {
        const sub = matchStr.slice(i, i + 4);
        if (sub.length === 4) {
          const matchId = `${matchIdx}-${matchSubIdx}`;
          const score = matchScores[matchId];
          
          if (score && score.t1 !== '' && score.t2 !== '') {
            const s1 = parseInt(score.t1) || 0;
            const s2 = parseInt(score.t2) || 0;
            
            const p1 = matchOverrides[matchId]?.[0] ? allMembers.find(m => m.id === matchOverrides[matchId][0]) : participatingMembers[charToIndex(sub[0])];
            const p2 = matchOverrides[matchId]?.[1] ? allMembers.find(m => m.id === matchOverrides[matchId][1]) : participatingMembers[charToIndex(sub[1])];
            const p3 = matchOverrides[matchId]?.[2] ? allMembers.find(m => m.id === matchOverrides[matchId][2]) : participatingMembers[charToIndex(sub[2])];
            const p4 = matchOverrides[matchId]?.[3] ? allMembers.find(m => m.id === matchOverrides[matchId][3]) : participatingMembers[charToIndex(sub[3])];
            
            const t1Players = [p1, p2];
            const t2Players = [p3, p4];
            
            // Team 1 처리
            t1Players.forEach(pObj => {
              const p = pObj ? playerStatsMap[pObj.id] : null;
              if (p) {
                p.matches += 1;
                p.ptsFor += s1;
                p.ptsAgainst += s2;
                p.ptsDiff = p.ptsFor - p.ptsAgainst;
                if (s1 > s2) p.wins += 1;
                else if (s1 < s2) p.losses += 1;
                else p.ties += 1;
              }
            });

            // Team 2 처리
            t2Players.forEach(pObj => {
              const p = pObj ? playerStatsMap[pObj.id] : null;
              if (p) {
                p.matches += 1;
                p.ptsFor += s2;
                p.ptsAgainst += s1;
                p.ptsDiff = p.ptsFor - p.ptsAgainst;
                if (s2 > s1) p.wins += 1;
                else if (s2 < s1) p.losses += 1;
                else p.ties += 1;
              }
            });
          }
          matchSubIdx++;
        }
      }
    });

    // 3. 정렬 (다승 -> 득실차 -> 득점 -> 나이(연장자 우선)) (경기를 1번이라도 뛴 선수만 포함)
    const sortedStats = Object.values(playerStatsMap).filter(p => p.matches > 0).sort((a, b) => {
      if (a.wins !== b.wins) return b.wins - a.wins; // 1. 다승(승점)
      if (a.ptsDiff !== b.ptsDiff) return b.ptsDiff - a.ptsDiff; // 2. 득실차
      if (a.ptsFor !== b.ptsFor) return b.ptsFor - a.ptsFor; // 3. 다득점
      return b.age - a.age; // 4. 나이순(연장자 우선)
    });

    // 4. 순위 부여
    sortedStats.forEach((stat, i) => {
      stat.rank = i + 1;
    });

    return sortedStats;
  }, [allMembers, participatingMembers, bracketOption, matchScores, matchOverrides]);

  const scoredRounds = useMemo<MatchRoundSummary[]>(() => {
    let currentCombinations = [...((combinations as Record<string, string[]>)[bracketOption] || [])];
    const maxMatchIdx = Math.max(-1, ...Object.keys(matchScores).map(k => parseInt(k.split('-')[0], 10)));
    if (maxMatchIdx >= currentCombinations.length) {
      const padCount = maxMatchIdx - currentCombinations.length + 1;
      for (let i = 0; i < padCount; i++) {
        currentCombinations.push('1234');
      }
    }

    const getPlayerName = (pId: string | undefined, fallbackStr: string) => {
      const member = allMembers.find(m => m.id === pId);
      return member ? member.name : fallbackStr;
    };

    const rounds: MatchRoundSummary[] = [];

    currentCombinations.forEach((matchStr, matchIdx) => {
      const matchesInRound: string[] = [];
      for (let i = 0; i < matchStr.length; i += 4) {
        const sub = matchStr.slice(i, i + 4);
        if (sub.length === 4) matchesInRound.push(sub);
      }

      const items = matchesInRound
        .map((mStr, idx) => {
          const matchId = `${matchIdx}-${idx}`;
          const score = matchScores[matchId];
          if (!score || (score.t1 === '' && score.t2 === '')) return null;

          const p1 = participatingMembers[charToIndex(mStr[0])];
          const p2 = participatingMembers[charToIndex(mStr[1])];
          const p3 = participatingMembers[charToIndex(mStr[2])];
          const p4 = participatingMembers[charToIndex(mStr[3])];

          const p1Id = matchOverrides[matchId]?.[0] || p1?.id;
          const p2Id = matchOverrides[matchId]?.[1] || p2?.id;
          const p3Id = matchOverrides[matchId]?.[2] || p3?.id;
          const p4Id = matchOverrides[matchId]?.[3] || p4?.id;

          const p1NameStr = getPlayerName(p1Id, p1 ? p1.name : `선수${charToIndex(mStr[0]) + 1}`);
          const p2NameStr = getPlayerName(p2Id, p2 ? p2.name : `선수${charToIndex(mStr[1]) + 1}`);
          const p3NameStr = getPlayerName(p3Id, p3 ? p3.name : `선수${charToIndex(mStr[2]) + 1}`);
          const p4NameStr = getPlayerName(p4Id, p4 ? p4.name : `선수${charToIndex(mStr[3]) + 1}`);

          return {
            t1Names: `${p1NameStr}, ${p2NameStr}`,
            t2Names: `${p3NameStr}, ${p4NameStr}`,
            t1Score: score.t1,
            t2Score: score.t2,
            s1: parseInt(score.t1) || 0,
            s2: parseInt(score.t2) || 0,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      if (items.length > 0) {
        rounds.push({ roundNumber: matchIdx + 1, matches: items });
      }
    });

    return rounds;
  }, [allMembers, participatingMembers, bracketOption, matchScores, matchOverrides]);

  const handleCapture = async () => {
    if (isCapturing) return;
    setIsCapturing(true);

    try {
      const today = new Date();
      const fallbackDate = new Date(today.getTime() - (today.getTimezoneOffset() * 60000)).toISOString().split('T')[0];
      const dateStr = currentSessionDate || fallbackDate;
      const courtLabel = courtName
        ? `${courtName} - ${courtType} (${courtEnv})`
        : `${courtType} (${courtEnv})`;

      // iOS Safari html2canvas 좌표 밀림 원천 차단: 순수 Canvas 2D 직접 렌더링
      const canvas = await renderRankingsCanvas({
        logoSrc: hanulLogo,
        dateStr,
        courtLabel,
        stats,
        rounds: scoredRounds,
      });

      const filename = `한울타리_경기결과_${dateStr}.png`;

      canvas.toBlob(async (blob) => {
        setIsCapturing(false);
        if (!blob) {
          alert('이미지 생성에 실패했습니다.');
          return;
        }

        const isAndroid = /Android/i.test(navigator.userAgent);
        const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
        const isKakao = /KAKAOTALK/i.test(navigator.userAgent);
        const imageUrl = URL.createObjectURL(blob);

        // 1. 안드로이드 및 카카오톡 인앱 브라우저: 이미지 저장 화면(모달) 표시
        if (isAndroid || isKakao) {
          setPreviewImage({ url: imageUrl, blob, filename });
          return;
        }

        // 2. iOS 등 Web Share API 지원 환경
        if (navigator.share && navigator.canShare) {
          const file = new File([blob], filename, { type: 'image/png' });
          if (navigator.canShare({ files: [file] })) {
            try {
              await navigator.share({
                files: [file],
                title: '한울타리 주말리그 결과',
              });
              URL.revokeObjectURL(imageUrl);
              return;
            } catch (err: any) {
              if (err?.name === 'AbortError') {
                URL.revokeObjectURL(imageUrl);
                return;
              }
              console.log('Share API failed:', err);
            }
          }
        }

        // 3. iOS에서 Share API 미지원/실패 시 이미지 미리보기 모달로 저장 안내
        if (isIOS) {
          setPreviewImage({ url: imageUrl, blob, filename });
          return;
        }

        // 4. 데스크톱 등 일반 다운로드 (Fallback)
        const link = document.createElement('a');
        link.href = imageUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(imageUrl);
      }, 'image/png');
    } catch (err) {
      console.error('Failed to capture image', err);
      setIsCapturing(false);
      alert('이미지 저장 중 오류가 발생했습니다.');
    }
  };

  const handleShareLink = async () => {
    // 공유 전 최신 대진표 및 설정 내용을 즉시 클라우드에 강제 저장
    if (forceSave) {
      forceSave();
    }

    const sessionQuery = currentSessionId ? `&session=${encodeURIComponent(currentSessionId)}` : '';
    const shareUrl = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
      ? `${window.location.origin}${window.location.pathname}?tab=rankings${sessionQuery}`
      : `https://edongju.github.io/hanultari-league/?tab=rankings${sessionQuery}`;

    let dateStr = '';
    if (currentSessionDate) {
      const parts = currentSessionDate.split('-');
      if (parts.length === 3) {
        const dateObj = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
        dateStr = dateObj.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
      }
    }
    if (!dateStr) {
      dateStr = new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
    }

    const courtInfo = courtName ? `${courtName} (${courtType}, ${courtEnv})` : `${courtType} (${courtEnv})`;

    const top3 = stats.slice(0, 3);
    const medals = ['🥇', '🥈', '🥉'];
    const top3Lines = top3.map((p, idx) => {
      const diffStr = p.ptsDiff > 0 ? `+${p.ptsDiff}` : `${p.ptsDiff}`;
      return `${medals[idx] || `${p.rank}위:`} ${p.name} (${p.wins}승 ${p.losses}패, 득실 ${diffStr})`;
    });

    const topRankersSection = top3Lines.length > 0
      ? `\n\n🏆 실시간 순위 TOP 3\n` + top3Lines.join('\n')
      : '';

    const shareText = `🎾 한울타리 주말리그 실시간 순위
📅 ${dateStr}
📍 ${courtInfo}${topRankersSection}

아래 링크를 눌러 실시간 리그 순위와 상세 경기 결과를 확인하세요:
${shareUrl}`;

    // 1. 모바일 기기 등 Web Share API 지원 환경 (카카오톡 등으로 바로 공유)
    if (navigator.share) {
      try {
        await navigator.share({
          title: '한울타리 주말리그 실시간 순위',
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
      setIsCopiedLink(true);
      setTimeout(() => setIsCopiedLink(false), 2000);
      alert('리그순위 안내 문구와 링크가 복사되었습니다.\n카카오톡 대화창에 붙여넣기(Ctrl+V)하여 공유할 수 있습니다.');
    } catch (err) {
      alert(`링크 복사에 실패했습니다. 아래 주소를 직접 복사해주세요:\n${shareUrl}`);
    }
  };

  return (
    <div className="content-card" style={{ position: 'relative' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #E5E7EB', paddingBottom: '10px', marginBottom: '10px', flexWrap: 'wrap', gap: '10px' }}>
        <h2 style={{ color: '#1E3A8A', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Medal size={24} /> 리그 순위
        </h2>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <button 
            onClick={handleShareLink}
            style={{ 
              background: isCopiedLink ? '#059669' : '#2563EB', 
              color: 'white', 
              border: 'none', 
              padding: '8px 16px', 
              borderRadius: '6px', 
              cursor: 'pointer', 
              display: 'flex', 
              alignItems: 'center', 
              gap: '8px', 
              fontWeight: 'bold',
              transition: 'background-color 0.2s'
            }}
            title="리그순위 링크 공유하기"
          >
            {isCopiedLink ? <Check size={18} /> : <Share2 size={18} />}
            {isCopiedLink ? '복사됨!' : '링크공유'}
          </button>
          <button 
            onClick={handleCapture}
            disabled={isCapturing}
            style={{ 
              background: isCapturing ? '#9CA3AF' : '#10B981', color: 'white', border: 'none', padding: '8px 16px', 
              borderRadius: '6px', cursor: isCapturing ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 'bold'
            }}
          >
            <Camera size={18} />
            {isCapturing ? '이미지 생성 중...' : '결과 이미지 저장'}
          </button>
        </div>
      </div>
      <p style={{ color: '#6B7280', marginBottom: '20px' }}>현재까지 입력된 점수를 바탕으로 실시간 순위가 자동 계산됩니다.</p>
      
      <div style={{ background: 'white', padding: '10px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', marginBottom: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <div style={{ fontSize: '0.9rem', color: '#4B5563', fontWeight: 'bold', background: '#F3F4F6', padding: '6px 12px', borderRadius: '4px' }}>
              {courtName ? `${courtName} - ${courtType} (${courtEnv})` : `${courtType} (${courtEnv})`}
            </div>
          </div>
        </div>

      {stats.length === 0 ? (
        <p>참가 선수가 없습니다.</p>
      ) : (
        <div className="ranking-scroll-container" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, textAlign: 'center' }}>
            <thead style={{ background: '#F3F4F6' }}>
              <tr>
                <th style={{ padding: '8px 5px', whiteSpace: 'nowrap', borderBottom: '2px solid #E5E7EB' }}>순위</th>
                <th style={{ padding: '8px 5px', textAlign: 'left', whiteSpace: 'nowrap', borderBottom: '2px solid #E5E7EB' }}>이름</th>
                <th style={{ padding: '8px 5px', whiteSpace: 'nowrap', borderBottom: '2px solid #E5E7EB' }}>경기수</th>
                <th style={{ padding: '8px 5px', whiteSpace: 'nowrap', borderBottom: '2px solid #E5E7EB' }}>승</th>
                <th style={{ padding: '8px 5px', whiteSpace: 'nowrap', borderBottom: '2px solid #E5E7EB' }}>패</th>
                <th style={{ padding: '8px 5px', whiteSpace: 'nowrap', borderBottom: '2px solid #E5E7EB' }}>득점</th>
                <th style={{ padding: '8px 5px', whiteSpace: 'nowrap', borderBottom: '2px solid #E5E7EB' }}>실점</th>
                <th style={{ padding: '8px 5px', whiteSpace: 'nowrap', borderBottom: '2px solid #E5E7EB' }}>득실차</th>
              </tr>
            </thead>
            <tbody>
              {stats.map((p) => (
                <tr key={p.id}>
                  <td style={{ padding: '8px 5px', fontWeight: 'bold', borderBottom: '1px solid #E5E7EB' }}>
                    <span style={{ 
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                      background: p.rank === 1 ? '#FBBF24' : p.rank === 2 ? '#9CA3AF' : p.rank === 3 ? '#D97706' : 'transparent',
                      color: p.rank <= 3 ? 'white' : '#374151',
                      borderRadius: '50%', width: '24px', height: '24px', fontSize: '0.85rem'
                    }}>
                      {p.rank}
                    </span>
                  </td>
                  <td style={{ padding: '8px 5px', textAlign: 'left', fontWeight: 'bold', color: '#1E3A8A', whiteSpace: 'nowrap', borderBottom: '1px solid #E5E7EB' }}>
                    {p.name}
                  </td>
                  <td style={{ padding: '8px 5px', borderBottom: '1px solid #E5E7EB' }}>{p.matches}</td>
                  <td style={{ padding: '8px 5px', color: '#0369A1', fontWeight: 'bold', borderBottom: '1px solid #E5E7EB' }}>{p.wins}</td>
                  <td style={{ padding: '8px 5px', color: '#6D28D9', fontWeight: 'bold', borderBottom: '1px solid #E5E7EB' }}>{p.losses}</td>
                  <td style={{ padding: '8px 5px', borderBottom: '1px solid #E5E7EB' }}>{p.ptsFor}</td>
                  <td style={{ padding: '8px 5px', borderBottom: '1px solid #E5E7EB' }}>{p.ptsAgainst}</td>
                  <td style={{ padding: '8px 5px', fontWeight: 'bold', color: p.ptsDiff > 0 ? '#10B981' : p.ptsDiff < 0 ? '#EF4444' : '#6B7280', borderBottom: '1px solid #E5E7EB' }}>
                    {p.ptsDiff > 0 ? `+${p.ptsDiff}` : p.ptsDiff}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      </div>

      {/* 안드로이드 / 모바일용 이미지 저장 팝업 모달 */}
      <ImagePreviewModal
        preview={previewImage}
        onClose={handleClosePreview}
        title="리그 결과 이미지 저장"
        shareTitle="한울타리 주말리그 결과"
      />
    </div>
  );
}
