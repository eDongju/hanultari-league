export interface RankingPlayerRow {
  id: string;
  name: string;
  matches: number;
  wins: number;
  losses: number;
  ties: number;
  ptsFor: number;
  ptsAgainst: number;
  ptsDiff: number;
  rank: number;
}

export interface MatchSummaryItem {
  t1Names: string;
  t2Names: string;
  t1Score: string;
  t2Score: string;
  s1: number;
  s2: number;
}

export interface MatchRoundSummary {
  roundNumber: number;
  matches: MatchSummaryItem[];
}

export interface RenderRankingsCanvasParams {
  logoSrc: string;
  dateStr: string;
  courtLabel: string;
  stats: RankingPlayerRow[];
  rounds: MatchRoundSummary[];
}

const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Pretendard", "Malgun Gothic", "Noto Sans KR", sans-serif';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * iOS Safari의 html2canvas 좌표 밀림/스크롤 오프셋/캔버스 픽셀 한도 문제를
 * 근본적으로 해결하기 위한 순수 Canvas 2D 직접 렌더링 엔진.
 * 뷰포트 너비·스크롤·CSS 애니메이션과 완전히 무관하게 항상 픽셀 단위로 정렬됩니다.
 */
export async function renderRankingsCanvas(
  params: RenderRankingsCanvasParams
): Promise<HTMLCanvasElement> {
  const { logoSrc, dateStr, courtLabel, stats, rounds } = params;

  // 모바일 화면/카카오톡에서 글씨가 크고 선명하게 보이도록 좌우 여백을 최소화한 콤팩트 폭(540px) 사용
  const CANVAS_WIDTH = 540;
  const PAD_X = 16;
  const CONTENT_W = CANVAS_WIDTH - PAD_X * 2; // 508px

  const TOP_PAD = 22;
  const TITLE_H = 54;
  const META_GAP = 10;
  const META_H = 34;
  const TABLE_TOP_GAP = 14;

  const TABLE_HEADER_H = 46;
  const TABLE_ROW_H = 50;
  const tableHeight =
    stats.length > 0 ? TABLE_HEADER_H + stats.length * TABLE_ROW_H : 68;

  const MATCHES_TOP_GAP = 28;
  const MATCHES_HEADER_H = 42;
  const ROUND_TITLE_H = 30;
  const MATCH_CARD_H = 48;
  const MATCH_CARD_GAP = 8;
  const ROUND_BOTTOM_GAP = 14;

  let matchesSectionHeight = 0;
  if (rounds.length > 0) {
    matchesSectionHeight += MATCHES_TOP_GAP + MATCHES_HEADER_H;
    for (const round of rounds) {
      matchesSectionHeight +=
        ROUND_TITLE_H +
        round.matches.length * MATCH_CARD_H +
        Math.max(0, round.matches.length - 1) * MATCH_CARD_GAP +
        ROUND_BOTTOM_GAP;
    }
  }

  const FOOTER_H = 36;
  const totalHeight =
    TOP_PAD +
    TITLE_H +
    META_GAP +
    META_H +
    TABLE_TOP_GAP +
    tableHeight +
    matchesSectionHeight +
    FOOTER_H;

  // iOS Safari 캔버스 메모리 한도(16,777,216px) 이하로 자동 스케일 조정 (기본 3x = 1620px 초고화질)
  const MAX_IOS_PIXELS = 12_000_000;
  const desiredScale = 3;
  const maxScaleByArea = Math.sqrt(MAX_IOS_PIXELS / (CANVAS_WIDTH * totalHeight));
  const maxScaleByDim = 8000 / Math.max(CANVAS_WIDTH, totalHeight);
  const scale = Math.max(
    1,
    Math.floor(Math.min(desiredScale, maxScaleByArea, maxScaleByDim) * 100) / 100
  );

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(CANVAS_WIDTH * scale);
  canvas.height = Math.round(totalHeight * scale);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context를 생성할 수 없습니다.');
  }

  ctx.scale(scale, scale);
  ctx.textBaseline = 'middle';

  // 1. 배경
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, CANVAS_WIDTH, totalHeight);

  // 상단 포인트 바
  ctx.fillStyle = '#1E3A8A';
  ctx.fillRect(0, 0, CANVAS_WIDTH, 6);

  // 2. 헤더 (로고 + 타이틀)
  const logoImg = await loadImage(logoSrc);
  let y = TOP_PAD;

  const titleText = '한울타리 주말리그';
  ctx.font = `800 32px ${FONT_STACK}`;
  const titleMetrics = ctx.measureText(titleText);
  const logoSize = 48;
  const logoGap = 12;
  const groupW = (logoImg ? logoSize + logoGap : 0) + titleMetrics.width;
  const groupStartX = Math.max(PAD_X, (CANVAS_WIDTH - groupW) / 2);

  if (logoImg) {
    ctx.save();
    drawRoundedRect(ctx, groupStartX, y + (TITLE_H - logoSize) / 2, logoSize, logoSize, 10);
    ctx.clip();
    // cover crop
    const imgRatio = logoImg.width / logoImg.height;
    let drawW = logoSize;
    let drawH = logoSize;
    let drawX = groupStartX;
    let drawY = y + (TITLE_H - logoSize) / 2;
    if (imgRatio > 1) {
      drawW = logoSize * imgRatio;
      drawX -= (drawW - logoSize) / 2;
    } else if (imgRatio < 1) {
      drawH = logoSize / imgRatio;
      drawY -= (drawH - logoSize) / 2;
    }
    ctx.drawImage(logoImg, drawX, drawY, drawW, drawH);
    ctx.restore();
  }

  ctx.fillStyle = '#1E3A8A';
  ctx.textAlign = 'left';
  ctx.fillText(
    titleText,
    groupStartX + (logoImg ? logoSize + logoGap : 0),
    y + TITLE_H / 2 + 1
  );

  y += TITLE_H + META_GAP;

  // 3. 날짜 & 코트 메타 배지
  let dateBadgeW = 0;
  if (dateStr) {
    const dateBadgeText = `📅 ${dateStr}`;
    ctx.font = `700 14px ${FONT_STACK}`;
    dateBadgeW = ctx.measureText(dateBadgeText).width + 20;
    drawRoundedRect(ctx, PAD_X, y + 2, dateBadgeW, 30, 6);
    ctx.fillStyle = '#EFF6FF';
    ctx.fill();
    ctx.strokeStyle = '#BFDBFE';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#1E40AF';
    ctx.textAlign = 'center';
    ctx.fillText(dateBadgeText, PAD_X + dateBadgeW / 2, y + 17);
  }

  if (courtLabel) {
    ctx.font = `700 14px ${FONT_STACK}`;
    const maxCourtW = Math.max(140, CONTENT_W - dateBadgeW - 10);
    const cW = Math.min(maxCourtW, ctx.measureText(courtLabel).width + 20);
    const cX = CANVAS_WIDTH - PAD_X - cW;
    drawRoundedRect(ctx, cX, y + 2, cW, 30, 6);
    ctx.fillStyle = '#F3F4F6';
    ctx.fill();

    ctx.fillStyle = '#4B5563';
    ctx.textAlign = 'center';
    ctx.fillText(courtLabel, cX + cW / 2, y + 17, cW - 14);
  }

  y += META_H + TABLE_TOP_GAP;

  // 4. 리그 순위 테이블 (총 폭 508px: 여백 최소화, 가독성 극대화)
  const columns = [
    { key: 'rank', label: '순위', width: 54, align: 'center' as CanvasTextAlign },
    { key: 'name', label: '이름', width: 104, align: 'left' as CanvasTextAlign },
    { key: 'matches', label: '경기수', width: 56, align: 'center' as CanvasTextAlign },
    { key: 'wins', label: '승', width: 50, align: 'center' as CanvasTextAlign },
    { key: 'losses', label: '패', width: 50, align: 'center' as CanvasTextAlign },
    { key: 'ptsFor', label: '득점', width: 60, align: 'center' as CanvasTextAlign },
    { key: 'ptsAgainst', label: '실점', width: 60, align: 'center' as CanvasTextAlign },
    { key: 'ptsDiff', label: '득실차', width: 74, align: 'center' as CanvasTextAlign },
  ];

  // 테이블 외곽선 (라운드 클립)
  ctx.save();
  drawRoundedRect(ctx, PAD_X, y, CONTENT_W, tableHeight, 10);
  ctx.clip();

  if (stats.length === 0) {
    ctx.fillStyle = '#F9FAFB';
    ctx.fillRect(PAD_X, y, CONTENT_W, tableHeight);
    ctx.font = `600 18px ${FONT_STACK}`;
    ctx.fillStyle = '#6B7280';
    ctx.textAlign = 'center';
    ctx.fillText('참가 선수가 없습니다.', CANVAS_WIDTH / 2, y + tableHeight / 2);
  } else {
    // 헤더 배경
    ctx.fillStyle = '#F3F4F6';
    ctx.fillRect(PAD_X, y, CONTENT_W, TABLE_HEADER_H);

    // 헤더 텍스트
    ctx.font = `700 15px ${FONT_STACK}`;
    ctx.fillStyle = '#374151';
    let colX = PAD_X;
    for (const col of columns) {
      ctx.textAlign = col.align;
      const textX = col.align === 'left' ? colX + 8 : colX + col.width / 2;
      ctx.fillText(col.label, textX, y + TABLE_HEADER_H / 2);
      colX += col.width;
    }

    // 헤더 하단선
    ctx.fillStyle = '#D1D5DB';
    ctx.fillRect(PAD_X, y + TABLE_HEADER_H - 2, CONTENT_W, 2);

    // 선수 행 렌더링
    stats.forEach((p, idx) => {
      const rowY = y + TABLE_HEADER_H + idx * TABLE_ROW_H;
      const centerY = rowY + TABLE_ROW_H / 2;

      ctx.fillStyle = idx % 2 === 1 ? '#F9FAFB' : '#FFFFFF';
      ctx.fillRect(PAD_X, rowY, CONTENT_W, TABLE_ROW_H);

      let cx = PAD_X;

      // 순위
      const rankCenterX = cx + columns[0].width / 2;
      if (p.rank <= 3) {
        ctx.beginPath();
        ctx.arc(rankCenterX, centerY, 15, 0, Math.PI * 2);
        ctx.fillStyle =
          p.rank === 1 ? '#FBBF24' : p.rank === 2 ? '#9CA3AF' : '#D97706';
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
      } else {
        ctx.fillStyle = '#374151';
      }
      ctx.font = `800 17px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(p.rank), rankCenterX, centerY + 0.5);
      cx += columns[0].width;

      // 이름
      ctx.font = `800 19px ${FONT_STACK}`;
      ctx.fillStyle = '#1E3A8A';
      ctx.textAlign = 'left';
      ctx.fillText(p.name, cx + 8, centerY, columns[1].width - 12);
      cx += columns[1].width;

      // 경기수
      ctx.font = `600 18px ${FONT_STACK}`;
      ctx.fillStyle = '#374151';
      ctx.textAlign = 'center';
      ctx.fillText(String(p.matches), cx + columns[2].width / 2, centerY);
      cx += columns[2].width;

      // 승
      ctx.font = `800 19px ${FONT_STACK}`;
      ctx.fillStyle = '#0369A1';
      ctx.fillText(String(p.wins), cx + columns[3].width / 2, centerY);
      cx += columns[3].width;

      // 패
      ctx.font = `800 19px ${FONT_STACK}`;
      ctx.fillStyle = '#6D28D9';
      ctx.fillText(String(p.losses), cx + columns[4].width / 2, centerY);
      cx += columns[4].width;

      // 득점
      ctx.font = `600 18px ${FONT_STACK}`;
      ctx.fillStyle = '#374151';
      ctx.fillText(String(p.ptsFor), cx + columns[5].width / 2, centerY);
      cx += columns[5].width;

      // 실점
      ctx.font = `600 18px ${FONT_STACK}`;
      ctx.fillStyle = '#374151';
      ctx.fillText(String(p.ptsAgainst), cx + columns[6].width / 2, centerY);
      cx += columns[6].width;

      // 득실차
      ctx.font = `800 19px ${FONT_STACK}`;
      ctx.fillStyle =
        p.ptsDiff > 0 ? '#10B981' : p.ptsDiff < 0 ? '#EF4444' : '#6B7280';
      const diffStr = p.ptsDiff > 0 ? `+${p.ptsDiff}` : String(p.ptsDiff);
      ctx.fillText(diffStr, cx + columns[7].width / 2, centerY);

      // 행 하단 구분선
      if (idx < stats.length - 1) {
        ctx.fillStyle = '#E5E7EB';
        ctx.fillRect(PAD_X, rowY + TABLE_ROW_H - 1, CONTENT_W, 1);
      }
    });
  }

  ctx.restore();

  // 테이블 테두리 선
  drawRoundedRect(ctx, PAD_X, y, CONTENT_W, tableHeight, 10);
  ctx.strokeStyle = '#E5E7EB';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  y += tableHeight;

  // 5. 경기 결과 요약 섹션 (좌우 여백 없이 전체 폭 활용)
  if (rounds.length > 0) {
    y += MATCHES_TOP_GAP;

    ctx.font = `800 21px ${FONT_STACK}`;
    ctx.fillStyle = '#1E3A8A';
    ctx.textAlign = 'left';
    ctx.fillText('경기 결과 요약', PAD_X, y + 14);

    ctx.fillStyle = '#E5E7EB';
    ctx.fillRect(PAD_X, y + 32, CONTENT_W, 2);

    y += MATCHES_HEADER_H;

    const CARD_W = CONTENT_W;
    const CARD_X = PAD_X;
    const CENTER_X = CANVAS_WIDTH / 2;

    for (const round of rounds) {
      ctx.font = `800 17px ${FONT_STACK}`;
      ctx.fillStyle = '#374151';
      ctx.textAlign = 'left';
      ctx.fillText(`${round.roundNumber} 경기`, PAD_X, y + ROUND_TITLE_H / 2 - 2);
      y += ROUND_TITLE_H;

      round.matches.forEach((m, idx) => {
        const cardY = y;
        const cardMidY = cardY + MATCH_CARD_H / 2;

        drawRoundedRect(ctx, CARD_X, cardY, CARD_W, MATCH_CARD_H, 8);
        ctx.fillStyle = '#F9FAFB';
        ctx.fill();
        ctx.strokeStyle = '#E5E7EB';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Team 1 (우측 정렬 -> 중앙 스코어 왼쪽)
        ctx.font = `700 18px ${FONT_STACK}`;
        ctx.fillStyle = '#0369A1';
        ctx.textAlign = 'right';
        ctx.fillText(m.t1Names, CENTER_X - 40, cardMidY, 200);

        // Score 1
        ctx.font = `800 22px ${FONT_STACK}`;
        ctx.fillStyle = m.s1 > m.s2 ? '#10B981' : '#4B5563';
        ctx.textAlign = 'right';
        ctx.fillText(m.t1Score, CENTER_X - 10, cardMidY + 0.5);

        // Colon
        ctx.font = `700 19px ${FONT_STACK}`;
        ctx.fillStyle = '#9CA3AF';
        ctx.textAlign = 'center';
        ctx.fillText(':', CENTER_X, cardMidY - 0.5);

        // Score 2
        ctx.font = `800 22px ${FONT_STACK}`;
        ctx.fillStyle = m.s2 > m.s1 ? '#10B981' : '#4B5563';
        ctx.textAlign = 'left';
        ctx.fillText(m.t2Score, CENTER_X + 10, cardMidY + 0.5);

        // Team 2 (좌측 정렬 -> 중앙 스코어 오른쪽)
        ctx.font = `700 18px ${FONT_STACK}`;
        ctx.fillStyle = '#6D28D9';
        ctx.textAlign = 'left';
        ctx.fillText(m.t2Names, CENTER_X + 40, cardMidY, 200);

        y += MATCH_CARD_H;
        if (idx < round.matches.length - 1) {
          y += MATCH_CARD_GAP;
        }
      });

      y += ROUND_BOTTOM_GAP;
    }
  }

  // 6. 하단 워터마크
  ctx.font = `600 12px ${FONT_STACK}`;
  ctx.fillStyle = '#9CA3AF';
  ctx.textAlign = 'center';
  ctx.fillText('HANULTARI TENNIS CLUB', CANVAS_WIDTH / 2, totalHeight - FOOTER_H / 2 + 2);

  return canvas;
}
