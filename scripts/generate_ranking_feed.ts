import fs from 'fs';
import path from 'path';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../src/firebase';
import combinations from '../src/data/combinations.json';
import {
  getRollingOneYearRange,
  filterRollingOneYearSessions,
} from '../src/utils/rankingPeriod';

const charToIndex = (c: string) => {
  if (c >= '1' && c <= '9') return parseInt(c, 10) - 1;
  return c.charCodeAt(0) - 'A'.charCodeAt(0) + 9;
};

function getKstTodayYMD(): string {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function main() {
  console.log('Fetching latest Firestore data for weekly Hanul Ranking feed...');
  const [memSnap, sessSnap] = await Promise.all([
    getDocs(collection(db, 'members')),
    getDocs(collection(db, 'sessions')),
  ]);

  const allMembers = memSnap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
  const savedSessions: Record<string, any> = {};
  sessSnap.forEach(d => {
    savedSessions[d.id] = { id: d.id, ...(d.data() as any) };
  });

  const todayKst = getKstTodayYMD();
  const rollingRange = getRollingOneYearRange(todayKst);
  const rollingSessions = filterRollingOneYearSessions(savedSessions, rollingRange);

  // 1. 포인트 집계 (G.PT, R.PT)
  const memberPoints: Record<string, { g: number; r: number }> = {};
  Object.values(rollingSessions).forEach((session: any) => {
    if (session.pointHistory && Array.isArray(session.pointHistory)) {
      session.pointHistory.forEach((p: any) => {
        const name = p.memberName;
        if (!name) return;
        if (!memberPoints[name]) memberPoints[name] = { g: 0, r: 0 };
        const amt = Number(p.amount) || 0;
        if (p.type === 'G') memberPoints[name].g += amt;
        if (p.type === 'R') memberPoints[name].r += amt;
      });
    }
  });

  // 2. 경기 수 및 승수 집계 (L.PT)
  const stats: Record<string, { sessionMatches: number; sessionWins: number; sessionLosses: number }> = {};
  allMembers.forEach(m => {
    stats[m.id] = { sessionMatches: 0, sessionWins: 0, sessionLosses: 0 };
  });

  Object.values(rollingSessions).forEach((session: any) => {
    const mScores = session.matchScores || {};
    let currentCombinations = [...((combinations as Record<string, string[]>)[session.bracketOption] || [])];
    const maxMatchIdx = Math.max(-1, ...Object.keys(mScores).map(k => parseInt(k.split('-')[0], 10)));
    if (maxMatchIdx >= currentCombinations.length) {
      const padCount = maxMatchIdx - currentCombinations.length + 1;
      for (let i = 0; i < padCount; i++) currentCombinations.push('1234');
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
            const s1 = parseInt(score.t1, 10) || 0;
            const s2 = parseInt(score.t2, 10) || 0;

            const p1Id = mOverrides[matchId]?.[0] || pMembers[charToIndex(sub[0])]?.id;
            const p2Id = mOverrides[matchId]?.[1] || pMembers[charToIndex(sub[1])]?.id;
            const p3Id = mOverrides[matchId]?.[2] || pMembers[charToIndex(sub[2])]?.id;
            const p4Id = mOverrides[matchId]?.[3] || pMembers[charToIndex(sub[3])]?.id;

            [p1Id, p2Id].forEach(pid => {
              if (pid && stats[pid]) {
                stats[pid].sessionMatches += 1;
                if (s1 > s2) stats[pid].sessionWins += 1;
                else if (s1 < s2) stats[pid].sessionLosses += 1;
              }
            });

            [p3Id, p4Id].forEach(pid => {
              if (pid && stats[pid]) {
                stats[pid].sessionMatches += 1;
                if (s2 > s1) stats[pid].sessionWins += 1;
                else if (s2 < s1) stats[pid].sessionLosses += 1;
              }
            });
          }
          matchSubIdx++;
        }
      }
    });
  });

  // 3. ATP 최근 1년 랭킹 정렬
  const ranked = allMembers
    .map(m => {
      const s = stats[m.id] || { sessionMatches: 0, sessionWins: 0, sessionLosses: 0 };
      const lPt = s.sessionWins * 2 + s.sessionMatches * 1;
      const gPt = memberPoints[m.name]?.g || 0;
      const rPt = memberPoints[m.name]?.r || 0;
      const sumPoint = Number((lPt + gPt + rPt).toFixed(1));
      return {
        name: m.name,
        lPt,
        gPt,
        rPt,
        sumPoint,
        wins: s.sessionWins,
        losses: s.sessionLosses,
      };
    })
    .sort((a, b) => b.sumPoint - a.sumPoint);

  const top10 = ranked.slice(0, 10);
  const rankLabels = ['🥇 1위:', '🥈 2위:', '🥉 3위:', '4위:', '5위:', '6위:', '7위:', '8위:', '9위:', '10위:'];
  const top10Lines = top10.map((p, idx) => `${rankLabels[idx] || `${idx + 1}위:`} ${p.name} (${p.sumPoint}점)`).join('\n');

  const shareUrl = 'https://edongju.github.io/hanultari-league/?tab=members';
  const shareText = `🎾 한울타리 주말리그 한울랭킹 (ATP 최근 1년)
📅 집계 기간: ${rollingRange.startStr} ~ ${rollingRange.endStr}

🏆 TOP 10 랭킹
${top10Lines}

👉 전체 랭킹 확인하기
${shareUrl}`;

  const payloadJson = {
    updatedAtKst: todayKst,
    periodStart: rollingRange.startStr,
    periodEnd: rollingRange.endStr,
    sessionsCount: Object.keys(rollingSessions).length,
    url: shareUrl,
    top10,
    message: shareText,
  };

  // 출력 경로 결정 (기본: public/, --out-dir 지정 시 해당 폴더에도 동시 저장)
  const outArgIdx = process.argv.indexOf('--out-dir');
  const targetDirs = [path.resolve(process.cwd(), 'public')];
  if (outArgIdx !== -1 && process.argv[outArgIdx + 1]) {
    targetDirs.push(path.resolve(process.cwd(), process.argv[outArgIdx + 1]));
  }

  for (const dir of targetDirs) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(path.join(dir, 'latest_ranking.txt'), shareText, 'utf-8');
    fs.writeFileSync(path.join(dir, 'latest_ranking.json'), JSON.stringify(payloadJson, null, 2), 'utf-8');
  }

  console.log('Generated latest_ranking.txt & latest_ranking.json successfully:');
  console.log('---');
  console.log(shareText);
  console.log('---');
  process.exit(0);
}

main().catch(err => {
  console.error('Failed to generate ranking feed:', err);
  process.exit(1);
});
