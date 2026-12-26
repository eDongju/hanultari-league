import type { ImagePreviewData } from '../components/ImagePreviewModal';

export interface SaveCanvasImageOptions {
  canvas: HTMLCanvasElement;
  filenameBase: string; // 확장자 제외 (예: 한울타리_경기결과_2026-12-26)
  shareTitle: string;
  onShowPreview: (preview: ImagePreviewData) => void;
}

/**
 * 생성된 Canvas를 안드로이드/iOS 갤러리 호환성이 가장 높은 고화질 JPEG(.jpg)로 변환하여
 * 기기 환경에 맞게 저장·공유합니다.
 * - JPEG(image/jpeg) 포맷을 사용하여 안드로이드 MediaScanner가 갤러리 '최근 항목' 및
 *   'Download' 앨범에 사진으로 즉시 인덱싱하도록 보장합니다.
 * - dataUrl을 함께 생성하여 카카오톡 인앱 브라우저 등에서 길게 눌러 저장도 안정적으로 동작합니다.
 */
export async function saveOrShareCanvasImage({
  canvas,
  filenameBase,
  shareTitle,
  onShowPreview,
}: SaveCanvasImageOptions): Promise<void> {
  const mimeType = 'image/jpeg';
  const filename = `${filenameBase}.jpg`;
  const dataUrl = canvas.toDataURL(mimeType, 0.95);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), mimeType, 0.95);
  });

  if (!blob) {
    throw new Error('이미지 파일(Blob) 생성에 실패했습니다.');
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isKakao = /KAKAOTALK/i.test(ua);
  const imageUrl = URL.createObjectURL(blob);

  // 1. 안드로이드 및 카카오톡 인앱 브라우저:
  //    갤러리 저장 위치 안내 + 원클릭 저장 + 카톡 바로 공유 모달 표시
  if (isAndroid || isKakao) {
    onShowPreview({ url: imageUrl, dataUrl, blob, filename, mimeType });
    return;
  }

  // 2. iOS Safari 등 Web Share API 지원 환경 (아이폰 사진첩 '이미지 저장' 지원)
  if (navigator.share && navigator.canShare) {
    const file = new File([blob], filename, { type: mimeType });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: shareTitle,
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

  // 3. iOS에서 Share API 미지원/실패 시 미리보기 모달로 저장 안내
  if (isIOS) {
    onShowPreview({ url: imageUrl, dataUrl, blob, filename, mimeType });
    return;
  }

  // 4. 데스크톱 일반 다운로드
  const link = document.createElement('a');
  link.href = imageUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(imageUrl);
}
