export interface MatchInputCanvasMatch {
  p1Name: string;
  p2Name: string;
  p3Name: string;
  p4Name: string;
  t1Score: string;
  t2Score: string;
}

export interface MatchInputCanvasRound {
  roundNumber: number;
  matches: MatchInputCanvasMatch[];
}

export interface MatchInputCanvasPointItem {
  memberName: string;
  type: string;
  amount: number;
  description?: string;
}

export interface RenderMatchInputCanvasParams {
  logoSrc: string;
  dateLabel: string;
  participantCount: number;
  bracketOption: string;
  courtInfo: string;
  rounds: MatchInputCanvasRound[];
  pointHistory: MatchInputCanvasPointItem[];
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
 * 결과입력(대진표) 화면용 순수 Canvas 2D 직접 렌더링 엔진.
 * iOS Safari의 html2canvas 좌표 밀림/스크롤 오프셋/캔버스 픽셀 한도 문제를 원천 차단합니다.
 */
export async function renderMatchInputCanvas(
  params: RenderMatchInputCanvasParams
): Promise<HTMLCanvasElement> {
  const {
    logoSrc,
    dateLabel,
    participantCount,
    bracketOption,
    courtInfo,
    rounds,
    pointHistory,
  } = params;

  // 모바일/카카오톡에서 글씨가 크고 선명하게 보이도록 좌우 빈 공간을 최소화한 콤팩트 폭(540px)
  const CANVAS_WIDTH = 540;
  const PAD_X = 16;
  const CONTENT_W = CANVAS_WIDTH - PAD_X * 2; // 508px

  const TOP_PAD = 22;
  const HEADER_H = 74;
  const HEADER_BOTTOM_GAP = 16;

  const ROUND_PAD_Y = 12;
  const ROUND_TITLE_H = 26;
  const ROUND_TITLE_GAP = 8;
  const MATCH_ROW_H = 66;
  const MATCH_ROW_GAP = 10;
  const ROUND_CARD_GAP = 12;

  let roundsHeight = 0;
  if (rounds.length === 0) {
    roundsHeight = 64;
  } else {
    rounds.forEach((round, idx) => {
      const cardH =
        ROUND_PAD_Y * 2 +
        ROUND_TITLE_H +
        ROUND_TITLE_GAP +
        round.matches.length * MATCH_ROW_H +
        Math.max(0, round.matches.length - 1) * MATCH_ROW_GAP;
      roundsHeight += cardH;
      if (idx < rounds.length - 1) {
        roundsHeight += ROUND_CARD_GAP;
      }
    });
  }

  const POINTS_TOP_GAP = 20;
  const POINTS_PAD_Y = 14;
  const POINTS_TITLE_H = 28;
  const POINTS_ROW_H = 40;
  const POINTS_ROW_GAP = 8;

  let pointsSectionHeight = 0;
  if (pointHistory.length > 0) {
    pointsSectionHeight =
      POINTS_TOP_GAP +
      POINTS_PAD_Y * 2 +
      POINTS_TITLE_H +
      10 +
      pointHistory.length * POINTS_ROW_H +
      Math.max(0, pointHistory.length - 1) * POINTS_ROW_GAP;
  }

  const FOOTER_H = 36;
  const totalHeight =
    TOP_PAD +
    HEADER_H +
    HEADER_BOTTOM_GAP +
    roundsHeight +
    pointsSectionHeight +
    FOOTER_H;

  // iOS Safari 캔버스 픽셀 메모리 한도(16,777,216px) 이하로 안전 스케일 자동 산출 (기본 3x = 1620px)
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

  // 1. 배경 및 상단 포인트 바
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, CANVAS_WIDTH, totalHeight);

  ctx.fillStyle = '#1E3A8A';
  ctx.fillRect(0, 0, CANVAS_WIDTH, 6);

  // 2. 고화질 상단 헤더
  const logoImg = await loadImage(logoSrc);
  let y = TOP_PAD;

  const logoSize = 48;
  const logoGap = 12;
  const titleText = '한울타리 주말리그 경기 결과';
  const metaText = `📅 ${dateLabel} · 👥 ${participantCount}명(${bracketOption}) · 📍 ${courtInfo}`;

  ctx.font = `800 25px ${FONT_STACK}`;
  const titleW = ctx.measureText(titleText).width;
  ctx.font = `600 13px ${FONT_STACK}`;
  const metaW = Math.min(CONTENT_W - logoSize - logoGap, ctx.measureText(metaText).width);
  const textBlockW = Math.max(titleW, metaW);
  const headerGroupW = (logoImg ? logoSize + logoGap : 0) + textBlockW;
  const headerStartX = Math.max(PAD_X, (CANVAS_WIDTH - headerGroupW) / 2);

  if (logoImg) {
    ctx.save();
    drawRoundedRect(ctx, headerStartX, y + 6, logoSize, logoSize, 10);
    ctx.clip();
    const imgRatio = logoImg.width / logoImg.height;
    let drawW = logoSize;
    let drawH = logoSize;
    let drawX = headerStartX;
    let drawY = y + 6;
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

  const textStartX = headerStartX + (logoImg ? logoSize + logoGap : 0);
  const maxHeaderTextW = CANVAS_WIDTH - PAD_X - textStartX;

  ctx.font = `800 25px ${FONT_STACK}`;
  ctx.fillStyle = '#1E3A8A';
  ctx.textAlign = 'left';
  ctx.fillText(titleText, textStartX, y + 20, maxHeaderTextW);

  ctx.font = `600 13px ${FONT_STACK}`;
  ctx.fillStyle = '#4B5563';
  ctx.fillText(metaText, textStartX, y + 48, maxHeaderTextW);

  // 헤더 구분선
  ctx.fillStyle = '#E5E7EB';
  ctx.fillRect(PAD_X, y + HEADER_H - 2, CONTENT_W, 2);

  y += HEADER_H + HEADER_BOTTOM_GAP;

  // 3. 라운드별 대진표 & 점수 카드
  const CENTER_X = CANVAS_WIDTH / 2;

  if (rounds.length === 0) {
    drawRoundedRect(ctx, PAD_X, y, CONTENT_W, 64, 8);
    ctx.fillStyle = '#F9FAFB';
    ctx.fill();
    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `600 17px ${FONT_STACK}`;
    ctx.fillStyle = '#6B7280';
    ctx.textAlign = 'center';
    ctx.fillText('선택된 대진이 없습니다.', CENTER_X, y + 32);
    y += 64;
  } else {
    rounds.forEach((round, roundIdx) => {
      const cardH =
        ROUND_PAD_Y * 2 +
        ROUND_TITLE_H +
        ROUND_TITLE_GAP +
        round.matches.length * MATCH_ROW_H +
        Math.max(0, round.matches.length - 1) * MATCH_ROW_GAP;

      // 라운드 외곽 카드
      drawRoundedRect(ctx, PAD_X, y, CONTENT_W, cardH, 10);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#E5E7EB';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // 라운드 제목
      let innerY = y + ROUND_PAD_Y;
      ctx.font = `800 17px ${FONT_STACK}`;
      ctx.fillStyle = '#374151';
      ctx.textAlign = 'left';
      ctx.fillText(`${round.roundNumber} 경기`, PAD_X + 12, innerY + ROUND_TITLE_H / 2);

      innerY += ROUND_TITLE_H + ROUND_TITLE_GAP;

      const rowX = PAD_X + 10;
      const rowW = CONTENT_W - 20; // 488px
      const pillW = 104;
      const pillH = 44;
      const pillX = CENTER_X - pillW / 2;

      round.matches.forEach((m, mIdx) => {
        const rowY = innerY;
        const rowMidY = rowY + MATCH_ROW_H / 2;
        const line1Y = rowMidY - 13;
        const line2Y = rowMidY + 13;

        // 매치 배경 박스
        drawRoundedRect(ctx, rowX, rowY, rowW, MATCH_ROW_H, 8);
        ctx.fillStyle = '#F9FAFB';
        ctx.fill();

        // 좌측 Team 1 (우측 정렬): (A) p1 / (D) p2
        const t1RightX = pillX - 18;
        const drawLeftPlayer = (tag: string, name: string, lineY: number) => {
          ctx.font = `800 19px ${FONT_STACK}`;
          const nameW = Math.min(130, ctx.measureText(name).width);
          ctx.fillStyle = '#0369A1';
          ctx.textAlign = 'right';
          ctx.fillText(name, t1RightX, lineY, 130);

          ctx.font = `600 15px ${FONT_STACK}`;
          ctx.fillStyle = '#6B7280';
          ctx.textAlign = 'right';
          ctx.fillText(tag, t1RightX - nameW - 5, lineY);
        };

        drawLeftPlayer('(A)', m.p1Name, line1Y);
        drawLeftPlayer('(D)', m.p2Name, line2Y);

        // 중앙 스코어 배지
        const hasScore = m.t1Score !== '' || m.t2Score !== '';
        const pillY = rowMidY - pillH / 2;
        drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 8);
        if (hasScore) {
          ctx.fillStyle = '#10B981';
          ctx.fill();
          ctx.font = `800 22px ${FONT_STACK}`;
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.fillText(`${m.t1Score} : ${m.t2Score}`, CENTER_X, rowMidY + 0.5);
        } else {
          ctx.fillStyle = '#F3F4F6';
          ctx.fill();
          ctx.save();
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = '#D1D5DB';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.restore();
          ctx.font = `700 15px ${FONT_STACK}`;
          ctx.fillStyle = '#9CA3AF';
          ctx.textAlign = 'center';
          ctx.fillText('점수 입력', CENTER_X, rowMidY);
        }

        // 우측 Team 2 (좌측 정렬): p3 (D) / p4 (A)
        const t2LeftX = pillX + pillW + 18;
        const drawRightPlayer = (name: string, tag: string, lineY: number) => {
          ctx.font = `800 19px ${FONT_STACK}`;
          const nameW = Math.min(130, ctx.measureText(name).width);
          ctx.fillStyle = '#6D28D9';
          ctx.textAlign = 'left';
          ctx.fillText(name, t2LeftX, lineY, 130);

          ctx.font = `600 15px ${FONT_STACK}`;
          ctx.fillStyle = '#6B7280';
          ctx.textAlign = 'left';
          ctx.fillText(tag, t2LeftX + nameW + 5, lineY);
        };

        drawRightPlayer(m.p3Name, '(D)', line1Y);
        drawRightPlayer(m.p4Name, '(A)', line2Y);

        innerY += MATCH_ROW_H;
        if (mIdx < round.matches.length - 1) {
          innerY += MATCH_ROW_GAP;
        }
      });

      y += cardH;
      if (roundIdx < rounds.length - 1) {
        y += ROUND_CARD_GAP;
      }
    });
  }

  // 4. 일일 포인트 부여 내역 (내역이 있을 때만 표시)
  if (pointHistory.length > 0) {
    y += POINTS_TOP_GAP;
    const boxH =
      POINTS_PAD_Y * 2 +
      POINTS_TITLE_H +
      10 +
      pointHistory.length * POINTS_ROW_H +
      Math.max(0, pointHistory.length - 1) * POINTS_ROW_GAP;

    drawRoundedRect(ctx, PAD_X, y, CONTENT_W, boxH, 10);
    ctx.fillStyle = '#F9FAFB';
    ctx.fill();
    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    let py = y + POINTS_PAD_Y;
    ctx.font = `800 17px ${FONT_STACK}`;
    ctx.fillStyle = '#1F2937';
    ctx.textAlign = 'left';
    ctx.fillText('🎁 일일 포인트 부여 내역', PAD_X + 12, py + POINTS_TITLE_H / 2);

    py += POINTS_TITLE_H + 10;

    pointHistory.forEach((entry, idx) => {
      const itemX = PAD_X + 10;
      const itemW = CONTENT_W - 20;
      const midY = py + POINTS_ROW_H / 2;

      drawRoundedRect(ctx, itemX, py, itemW, POINTS_ROW_H, 6);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#E5E7EB';
      ctx.lineWidth = 1;
      ctx.stroke();

      let cursorX = itemX + 12;
      ctx.textAlign = 'left';

      // 이름
      ctx.font = `700 16px ${FONT_STACK}`;
      ctx.fillStyle = '#111827';
      ctx.fillText(entry.memberName, cursorX, midY);
      cursorX += ctx.measureText(entry.memberName).width + 6;

      // 타입
      const typeLabel = `(${entry.type}.Point)`;
      ctx.font = `500 15px ${FONT_STACK}`;
      ctx.fillStyle = '#4B5563';
      ctx.fillText(typeLabel, cursorX, midY);
      cursorX += ctx.measureText(typeLabel).width + 8;

      // 점수
      const amtStr = entry.amount > 0 ? `+${entry.amount}` : String(entry.amount);
      ctx.font = `800 16px ${FONT_STACK}`;
      ctx.fillStyle = entry.amount > 0 ? '#10B981' : '#EF4444';
      ctx.fillText(amtStr, cursorX, midY);
      cursorX += ctx.measureText(amtStr).width + 10;

      // 설명
      if (entry.description) {
        const descText = `- ${entry.description}`;
        const remainW = itemX + itemW - 12 - cursorX;
        if (remainW > 20) {
          ctx.font = `500 14px ${FONT_STACK}`;
          ctx.fillStyle = '#6B7280';
          ctx.fillText(descText, cursorX, midY, remainW);
        }
      }

      py += POINTS_ROW_H;
      if (idx < pointHistory.length - 1) {
        py += POINTS_ROW_GAP;
      }
    });
  }

  // 5. 하단 워터마크
  ctx.font = `600 12px ${FONT_STACK}`;
  ctx.fillStyle = '#9CA3AF';
  ctx.textAlign = 'center';
  ctx.fillText('HANULTARI TENNIS CLUB', CENTER_X, totalHeight - FOOTER_H / 2 + 2);

  return canvas;
}
