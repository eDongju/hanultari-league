import { useState, useEffect } from 'react';
import { Camera, Download, Share2, X, CheckCircle, ExternalLink } from 'lucide-react';
import { openInDefaultBrowser, openInChromeBrowser } from '../utils/openExternalBrowser';

export interface ImagePreviewData {
  url: string;
  dataUrl?: string;
  blob: Blob;
  filename: string;
  mimeType?: string;
}

interface ImagePreviewModalProps {
  preview: ImagePreviewData | null;
  onClose: () => void;
  title?: string;
  shareTitle?: string;
}

export default function ImagePreviewModal({
  preview,
  onClose,
  title = '이미지 저장',
  shareTitle = '한울타리'
}: ImagePreviewModalProps) {
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setSavedNotice(false);
  }, [preview]);

  if (!preview) return null;

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAndroid = /Android/i.test(ua);
  const isKakao = /KAKAOTALK/i.test(ua);
  const mimeType = preview.mimeType || 'image/jpeg';

  const canNativeShare = (() => {
    if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
      return false;
    }
    try {
      const testFile = new File([preview.blob], preview.filename, { type: mimeType });
      return navigator.canShare({ files: [testFile] });
    } catch {
      return false;
    }
  })();

  const handleDownloadDirect = () => {
    const link = document.createElement('a');
    link.href = preview.url;
    link.download = preview.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setSavedNotice(true);
  };

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
      const file = new File([preview.blob], preview.filename, { type: mimeType });
      if (navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: shareTitle || title,
          });
        } catch (err: any) {
          if (err?.name !== 'AbortError') {
            console.log('Share API error:', err);
          }
        }
      }
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: '12px',
        boxSizing: 'border-box'
      }}
    >
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '16px',
          width: '100%',
          maxWidth: '540px',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.3)',
          overflow: 'hidden'
        }}
      >
        {/* 모달 헤더 */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 18px',
            borderBottom: '1px solid #E5E7EB',
            backgroundColor: '#F9FAFB'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Camera size={20} color="#1E3A8A" />
            <h3 style={{ margin: 0, fontSize: '1.15rem', color: '#1E3A8A', fontWeight: 'bold' }}>{title}</h3>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '4px',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#6B7280'
            }}
          >
            <X size={22} />
          </button>
        </div>

        {/* 모달 본문 */}
        <div style={{ padding: '14px 18px', overflowY: 'auto', flex: 1, WebkitOverflowScrolling: 'touch' }}>
          {/* 저장 완료 알림 배너 */}
          {savedNotice && (
            <div
              style={{
                backgroundColor: '#ECFDF5',
                border: '1px solid #6EE7B7',
                borderRadius: '10px',
                padding: '12px 14px',
                marginBottom: '12px',
                fontSize: '0.86rem',
                color: '#065F46',
                lineHeight: '1.55'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 'bold', marginBottom: '4px' }}>
                <CheckCircle size={17} color="#059669" />
                <span>사진 저장 요청 완료! ({preview.filename})</span>
              </div>
              {isAndroid ? (
                <div>
                  📂 <strong>확인 위치:</strong> <strong>갤러리 &gt; 사진(최근 항목)</strong> 또는 <strong>갤러리 &gt; 앨범 &gt; Download</strong>에서 바로 확인하실 수 있습니다.
                  {isKakao && (
                    <div style={{ marginTop: '4px', color: '#047857' }}>
                      💡 카카오톡 화면에서 다운로드가 안 열릴 경우, 아래 이미지를 <strong>1~2초 길게 눌러 [이미지 저장]</strong>을 선택하시면 <strong>갤러리 &gt; KakaoTalk 앨범</strong>에 저장됩니다.
                    </div>
                  )}
                </div>
              ) : (
                <div>사진첩 또는 다운로드 폴더에서 저장된 이미지를 확인하세요.</div>
              )}
            </div>
          )}

          {/* 안드로이드 카카오톡 인앱 브라우저 전용 외부 브라우저 전환 안내 */}
          {isAndroid && isKakao && (
            <div
              style={{
                backgroundColor: '#FFFBEB',
                border: '1px solid #FCD34D',
                borderRadius: '10px',
                padding: '12px 14px',
                marginBottom: '12px',
                fontSize: '0.84rem',
                color: '#92400E',
                lineHeight: '1.5'
              }}
            >
              <div style={{ fontWeight: 'bold', marginBottom: '8px' }}>
                ⚠️ 카카오톡 내부 화면에서는 갤러리 저장이 정상 동작하지 않을 수 있습니다.
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  onClick={() => openInDefaultBrowser()}
                  style={{
                    flex: '1 1 120px',
                    padding: '9px 12px',
                    backgroundColor: '#1E3A8A',
                    color: 'white',
                    border: 'none',
                    borderRadius: '8px',
                    fontWeight: 'bold',
                    fontSize: '0.84rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '5px'
                  }}
                >
                  <ExternalLink size={15} />
                  기본 브라우저로 열기
                </button>
                <button
                  onClick={() => openInChromeBrowser()}
                  style={{
                    flex: '1 1 120px',
                    padding: '9px 12px',
                    backgroundColor: '#059669',
                    color: 'white',
                    border: 'none',
                    borderRadius: '8px',
                    fontWeight: 'bold',
                    fontSize: '0.84rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '5px'
                  }}
                >
                  <ExternalLink size={15} />
                  크롬으로 열기
                </button>
              </div>
            </div>
          )}

          {/* 저장 위치 및 방법 안내 */}
          <div
            style={{
              backgroundColor: '#EFF6FF',
              border: '1px solid #BFDBFE',
              borderRadius: '10px',
              padding: '11px 14px',
              marginBottom: '14px',
              fontSize: '0.84rem',
              color: '#1E40AF',
              lineHeight: '1.55'
            }}
          >
            {isAndroid ? (
              <>
                📱 <strong>안드로이드 사진 저장 안내:</strong><br />
                • <strong>[갤러리 저장 (JPG)]</strong> 클릭 시 <strong>갤러리 &gt; 사진(최근 항목)</strong> 및 <strong>앨범 &gt; Download</strong>에 사진으로 저장됩니다.<br />
                {canNativeShare && (
                  <>• <strong>[카톡 바로 공유]</strong>를 누르면 폴더를 찾을 필요 없이 카카오톡으로 바로 보낼 수 있습니다.<br /></>
                )}
                <span style={{ fontSize: '0.78rem', color: '#3B82F6' }}>
                  ※ 안드로이드 보안 정책상 웹에서는 &apos;카메라(DCIM/Camera)&apos; 폴더 직접 쓰기가 제한되어 Download 앨범에 저장됩니다.
                </span>
              </>
            ) : (
              <>
                📱 <strong>초고화질 원본 저장 방법:</strong><br />
                아래 이미지를 <strong>1~2초간 꾹 길게 터치</strong>한 후 <strong>[사진에 저장]</strong> 또는 <strong>[이미지 저장]</strong>을 선택하세요.
              </>
            )}
          </div>

          {/* 생성된 이미지 미리보기 (dataUrl 우선 사용하여 인앱 브라우저 길게 눌러 저장 호환성 확보) */}
          <div
            style={{
              textAlign: 'center',
              backgroundColor: '#F3F4F6',
              padding: '8px',
              borderRadius: '8px',
              border: '1px solid #E5E7EB'
            }}
          >
            <img
              src={preview.dataUrl || preview.url}
              alt={title}
              style={{
                maxWidth: '100%',
                height: 'auto',
                maxHeight: '50vh',
                objectFit: 'contain',
                borderRadius: '4px',
                boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                display: 'block',
                margin: '0 auto',
                userSelect: 'auto',
                WebkitTouchCallout: 'default'
              }}
            />
          </div>
        </div>

        {/* 모달 하단 버튼 영역 */}
        <div
          style={{
            padding: '12px 18px',
            borderTop: '1px solid #E5E7EB',
            display: 'flex',
            gap: '8px',
            backgroundColor: '#F9FAFB',
            flexWrap: 'wrap'
          }}
        >
          <button
            onClick={handleDownloadDirect}
            style={{
              flex: '1 1 130px',
              padding: '11px 14px',
              backgroundColor: '#10B981',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              fontWeight: 'bold',
              fontSize: '0.9rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px'
            }}
          >
            <Download size={16} />
            {isAndroid ? '갤러리 저장 (JPG)' : '사진 다운로드'}
          </button>
          {canNativeShare && (
            <button
              onClick={handleShare}
              style={{
                flex: '1 1 120px',
                padding: '11px 14px',
                backgroundColor: '#2563EB',
                color: 'white',
                border: 'none',
                borderRadius: '8px',
                fontWeight: 'bold',
                fontSize: '0.9rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px'
              }}
            >
              <Share2 size={16} />
              카톡 바로 공유
            </button>
          )}
          <button
            onClick={onClose}
            style={{
              padding: '11px 16px',
              backgroundColor: '#E5E7EB',
              color: '#374151',
              border: 'none',
              borderRadius: '8px',
              fontWeight: 'bold',
              fontSize: '0.9rem',
              cursor: 'pointer'
            }}
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
