import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';

let ffmpeg = null;
let loadingPromise = null;

const CORE_URL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd';

// Videos are transcoded in the browser before upload so Supabase Storage
// only ever stores a small MP4 (the upload API rejects files over 20MB).
const MAX_STORED_BYTES = 19 * 1024 * 1024;
const DEFAULT_TARGET_BYTES = 18 * 1024 * 1024;
const AUDIO_BITRATE_KBPS = 96;
const MIN_VIDEO_BITRATE_KBPS = 400;
const MAX_VIDEO_BITRATE_KBPS = 1400;
const SKIP_THRESHOLD_BYTES = 2 * 1024 * 1024;

async function getFFmpeg() {
  if (ffmpeg) return ffmpeg;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const instance = new FFmpeg();

    await instance.load({
      coreURL: await toBlobURL(`${CORE_URL}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${CORE_URL}/ffmpeg-core.wasm`, 'application/wasm'),
    });

    ffmpeg = instance;
    return ffmpeg;
  })().catch((err) => {
    // Don't cache a rejected promise, otherwise every later retry fails too.
    loadingPromise = null;
    throw err;
  });

  return loadingPromise;
}

function parseDurationSeconds(logText) {
  const match = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(logText);
  if (!match) return null;
  const seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

async function probeDuration(instance, inputName) {
  let duration = null;
  const onLog = ({ message }) => {
    if (duration == null) duration = parseDurationSeconds(message || '');
  };
  instance.on('log', onLog);
  try {
    // No output file: ffmpeg prints the container info (incl. Duration) and exits.
    await instance.exec(['-i', inputName]);
  } catch {
    // Expected to "fail" without an output; the Duration line is all we need.
  } finally {
    instance.off('log', onLog);
  }
  return duration;
}

function pickVideoBitrateKbps(durationSeconds, maxDuration, targetBytes) {
  if (!durationSeconds) return 1000;
  const effectiveSeconds = Math.min(durationSeconds, maxDuration);
  const totalKbps = (targetBytes * 8) / (effectiveSeconds * 1000);
  const videoKbps = Math.round(totalKbps - AUDIO_BITRATE_KBPS);
  return Math.min(MAX_VIDEO_BITRATE_KBPS, Math.max(MIN_VIDEO_BITRATE_KBPS, videoKbps));
}

/**
 * Transcode a video to a small, web-playable MP4 (H.264/AAC, max 720p).
 *
 * .mov files (e.g. from iPhones) are ALWAYS transcoded, even small ones:
 * most browsers cannot play MOV/HEVC, and raw MOV uploads waste a lot of
 * Supabase Storage space. MP4/WebM files under 2MB are passed through.
 *
 * @param {File} file
 * @param {{ onProgress?: (pct: number) => void, maxDuration?: number, targetBytes?: number }} [options]
 *        onProgress receives 0-100 for the transcode phase only.
 * @returns {Promise<File>} compressed MP4 (or the original file if it was
 *          already a small MP4/WebM, or transcoding would not save space)
 */
export async function compressVideo(file, { onProgress, maxDuration = 120, targetBytes = DEFAULT_TARGET_BYTES } = {}) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const isMov = ext === 'mov' || file.type === 'video/quicktime';

  if (!isMov && file.size < SKIP_THRESHOLD_BYTES) {
    return file;
  }

  const instance = await getFFmpeg();

  const inputName = `input.${ext || 'dat'}`;
  const outputName = 'output.mp4';

  const onProgressCb = ({ progress }) => {
    if (onProgress) {
      onProgress(Math.min(100, Math.max(0, Math.round(progress * 100))));
    }
  };

  try {
    await instance.writeFile(inputName, await fetchFile(file));

    const duration = await probeDuration(instance, inputName);
    let videoBitrateKbps = pickVideoBitrateKbps(duration, maxDuration, targetBytes);

    // Fit inside a 1280x720 box (portrait phone video becomes 405x720-ish,
    // not 720x1280) and force even dimensions for H.264.
    const scaleFilter =
      "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease," +
      'scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1';

    instance.on('progress', onProgressCb);

    let data = null;
    // ABR should land near the target, but if a clip still comes out over
    // the stored-size cap, retry once at a lower bitrate instead of
    // uploading an oversized file that the API would reject anyway.
    for (let attempt = 0; attempt < 2; attempt++) {
      const exitCode = await instance.exec([
        '-i', inputName,
        '-vf', scaleFilter,
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-pix_fmt', 'yuv420p',
        '-b:v', `${videoBitrateKbps}k`,
        '-maxrate', `${videoBitrateKbps}k`,
        '-bufsize', `${videoBitrateKbps * 2}k`,
        '-c:a', 'aac',
        '-b:a', `${AUDIO_BITRATE_KBPS}k`,
        '-movflags', '+faststart',
        '-t', String(maxDuration),
        '-y',
        outputName,
      ]);

      if (exitCode !== 0) {
        throw new Error('Video conversion failed');
      }

      data = await instance.readFile(outputName);
      if (data.length <= MAX_STORED_BYTES || attempt === 1) break;
      videoBitrateKbps = Math.max(MIN_VIDEO_BITRATE_KBPS, Math.round(videoBitrateKbps * 0.6));
    }

    if (!data || data.length === 0) {
      throw new Error('Video conversion produced an empty file');
    }

    const compressed = new File([data], file.name.replace(/\.[^.]+$/, '') + '.mp4', {
      type: 'video/mp4',
      lastModified: Date.now(),
    });

    // Never store a bigger file than the user picked -- except .mov, which
    // must become MP4 to play in browsers even when the clip is tiny.
    if (!isMov && compressed.size >= file.size) {
      return file;
    }
    return compressed;
  } finally {
    instance.off('progress', onProgressCb);
    try { await instance.deleteFile(inputName); } catch { /* already gone */ }
    try { await instance.deleteFile(outputName); } catch { /* already gone */ }
  }
}
