import { useState, useEffect, useRef, useCallback } from 'react';
import { X, RefreshCw, AlertTriangle, Music } from 'lucide-react';
import { isFixedMediaAspectRatio, mediaAspectRatioStyle } from '../utils/aspectRatio';

const STATUS = { LOADING: 'loading', READY: 'ready', ERROR: 'error' };

const AUDIO_EXTS = ['mp3', 'wav', 'ogg', 'aac', 'flac', 'm4a', 'opus'];

function isAudioSrc(file) {
  if (file instanceof File) {
    return file.type.startsWith('audio/') || AUDIO_EXTS.includes(file.name.split('.').pop().toLowerCase());
  }
  if (typeof file === 'string') {
    const ext = file.split('.').pop().split('?')[0].toLowerCase();
    return AUDIO_EXTS.includes(ext) || file.includes('/audio/');
  }
  return false;
}

const VideoPreview = ({ file, onRemove, uploadProgress = 0, maxHeightClass = 'max-h-[70vh]', aspectRatio = 'auto' }) => {
  const [status, setStatus] = useState(STATUS.READY);
  const [objectUrl, setObjectUrl] = useState(null);
  const mediaRef = useRef(null);

  const isAudio = isAudioSrc(file);

  useEffect(() => {
    if (!file) {
      setObjectUrl(null);
      setStatus(STATUS.READY);
      return;
    }

    setStatus(STATUS.LOADING);

    if (file instanceof File) {
      const url = URL.createObjectURL(file);
      setObjectUrl(url);
      return () => {
        URL.revokeObjectURL(url);
      };
    }

    setObjectUrl(file);
  }, [file]);

  useEffect(() => {
    const el = mediaRef.current
    if (!el) return

    const handler = () => {
      document.querySelectorAll('video, audio').forEach(other => {
        if (other !== el && !other.paused) other.pause()
      })
      document.querySelectorAll('iframe[src*="youtube-nocookie.com/embed"]').forEach(iframe => {
        iframe.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func: 'pauseVideo', args: '' }),
          '*'
        )
      })
    }

    el.addEventListener('play', handler)
    el.addEventListener('playing', handler)

    if (el.tagName === 'VIDEO') {
      el.addEventListener('webkitbeginfullscreen', handler)
    }

    return () => {
      el.removeEventListener('play', handler)
      el.removeEventListener('playing', handler)
      if (el.tagName === 'VIDEO') {
        el.removeEventListener('webkitbeginfullscreen', handler)
      }
    }
  }, [file])

  const handleLoadedMetadata = useCallback(() => {
    setStatus(STATUS.READY);
  }, []);

  const handleError = useCallback(() => {
    if (status === STATUS.LOADING) {
      setStatus(STATUS.ERROR);
    }
  }, [status]);

  const handleRetry = useCallback(() => {
    setStatus(STATUS.LOADING);
    if (mediaRef.current) {
      mediaRef.current.load();
    }
  }, []);

  if (!file) return null;

  const isUploading = uploadProgress > 0 && uploadProgress < 100;

  const containerClasses = 'mt-2 relative rounded-xl overflow-hidden border border-white/[0.06] bg-surface';

  if (status === STATUS.ERROR) {
    return (
      <div className={containerClasses}>
        <div className="flex flex-col items-center justify-center py-8 px-4 text-center">
          <div className="w-12 h-12 rounded-full bg-danger/10 flex items-center justify-center mb-3">
            <AlertTriangle size={20} className="text-danger" />
          </div>
          <p className="text-sm text-body font-medium mb-1">{isAudio ? 'Audio format not supported' : 'Video format not supported'}</p>
          <p className="text-xs text-steel mb-4 max-w-[260px]">Your device may not support this format. Try using MP3 or MP4 (H.264). MOV files are converted to MP4 automatically when you post.</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRetry}
              className="apple-btn-blue h-8 px-3.5 text-xs"
            >
              <RefreshCw size={12} />
              Try Again
            </button>
            {onRemove && (
              <button
                type="button"
                onClick={onRemove}
                className="apple-btn-glass h-8 px-3.5 text-xs"
              >
                <X size={12} />
                Remove
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (isAudio) {
    return (
      <div className={containerClasses}>
        <div className="relative">
          {status === STATUS.LOADING && !isUploading && (
            <div className="absolute inset-0 flex items-center justify-center bg-canvas/60 z-10">
              <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
            </div>
          )}

          <div className="flex items-center gap-3 px-4 py-3">
            <div className="w-10 h-10 rounded-full bg-accent/10 flex items-center justify-center shrink-0">
              <Music size={18} className="text-accent" />
            </div>
            <div className="flex-1 min-w-0">
              <audio
                ref={mediaRef}
                src={objectUrl || undefined}
                className="w-full"
                controls
                preload="metadata"
                onLoadedMetadata={handleLoadedMetadata}
                onError={handleError}
                style={{ height: '40px' }}
              />
              {isUploading && (
                <div className="mt-1.5 h-1 bg-line rounded-full overflow-hidden">
                  <div className="h-full bg-accent transition-all duration-200 rounded-full" style={{ width: `${uploadProgress}%` }} />
                </div>
              )}
            </div>
          </div>
        </div>

        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label="Remove audio"
            className="absolute top-2 right-2 w-7 h-7 bg-black/65 hover:bg-black/85 backdrop-blur-md border border-white/20 text-white rounded-full flex items-center justify-center active:scale-90 transition-all duration-150 ease-apple z-20"
          >
            <X size={14} />
          </button>
        )}
      </div>
    );
  }

  const hasFixedRatio = isFixedMediaAspectRatio(aspectRatio);

  return (
    <div
      className={`${containerClasses} ${hasFixedRatio ? 'mx-auto' : ''}`}
      style={mediaAspectRatioStyle(aspectRatio)}
    >
      <div className={`relative bg-canvas ${hasFixedRatio ? 'h-full' : ''}`}>
        {status === STATUS.LOADING && !isUploading && (
          <div className="absolute inset-0 flex items-center justify-center bg-canvas/60 z-10">
            <div className="flex flex-col items-center gap-2">
              <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
              <span className="text-xs text-steel">Loading video...</span>
            </div>
          </div>
        )}

        <video
          ref={mediaRef}
          src={objectUrl || undefined}
          className={hasFixedRatio
            ? 'w-full h-full block object-cover bg-canvas'
            : `w-full h-auto object-contain bg-canvas ${maxHeightClass}`}
          playsInline
          muted
          controls
          preload="metadata"
          onLoadedMetadata={handleLoadedMetadata}
          onError={handleError}
        />

        {isUploading && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-line">
            <div className="h-full bg-accent transition-all duration-200" style={{ width: `${uploadProgress}%` }} />
          </div>
        )}
      </div>

      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label="Remove video"
          className="absolute top-3 right-3 w-8 h-8 bg-black/65 hover:bg-black/85 backdrop-blur-md border border-white/20 text-white rounded-full flex items-center justify-center active:scale-90 transition-all duration-150 ease-apple z-20"
        >
          <X size={15} />
        </button>
      )}
    </div>
  );
};

export default VideoPreview;
