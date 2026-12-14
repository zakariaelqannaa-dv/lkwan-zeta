import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';
// Bundle the ffmpeg core from node_modules and serve it from our own origin.
// Loading it from a CDN via blob URLs (the old approach) fails in some
// browsers ("failed to import ffmpeg-core.js" inside the worker) and breaks
// whenever the CDN is unreachable/blocked.
import ffmpegCoreURL from '@ffmpeg/core?url';
import ffmpegWasmURL from '@ffmpeg/core/wasm?url';

let ffmpeg = null;
let loadingPromise = null;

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
      coreURL: ffmpegCoreURL,
      wasmURL: ffmpegWasmURL,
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

function resetFFmpeg() {
  try { ffmpeg?.terminate(); } catch { /* already dead */ }
  ffmpeg = null;
  loadingPromise = null;
}

function parseDurationSeconds(logText) {
  const match = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(logText);
  if (!match) return null;
  const seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

async function probeDuration(instance, inputName, onLogLine) {
  let duration = null;
  const onLog = ({ message }) => {
    onLogLine?.(message);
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

function lastErrorDetail(logLines) {
  const interesting = [...logLines].reverse().find((line) =>
    /error|invalid|failed|unknown|unsupported|out of memory|aborted/i.test(line)
  );
  const detail = (interesting || [...logLines].reverse().find((l) => l && l.trim())) || '';
  return detail.trim().slice(0, 200);
}

// Fit inside a 1280x720 box (portrait phone video becomes 405x720-ish,
// not 720x1280) and force even dimensions for H.264.
const PRIMARY_FILTER =
  "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease," +
  'scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1';
const SIMPLE_FILTER =
  'fps=30,scale=w=720:h=720:force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p';

function buildTranscodeArgs(inputName, outputName, { filter, preset, videoBitrateKbps, maxDuration }) {
  const args = ['-i', inputName];
  if (filter) args.push('-vf', filter);
  args.push(
    '-c:v', 'libx264',
    '-preset', preset,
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
  );
  return args;
}

function buildCopyArgs(inputName, outputName, maxDuration) {
  // Last resort: remux into an MP4 container without decoding. Works even
  // when decoding/transcoding fails; video is not shrunk, so callers must
  // still enforce the stored-size cap on the result.
  return [
    '-i', inputName,
    '-c', 'copy',
    '-movflags', '+faststart',
    '-t', String(maxDuration),
    '-y',
    outputName,
  ];
}

/**
 * Transcode a video to a small, web-playable MP4 (H.264/AAC, max 720p).
 *
 * .mov files (e.g. from iPhones) are ALWAYS transcoded, even small ones:
 * most browsers cannot play MOV/HEVC, and raw MOV uploads waste a lot of
 * Supabase Storage space. MP4/WebM files under 2MB are passed through.
 * If an encoding pass fails (unsupported codec, worker crash, bad filter
 * options for an unusual file, ...), simpler fallbacks are tried, ending
 * with a container remux, each on a fresh ffmpeg worker.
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

  const inputName = `input.${ext || 'dat'}`;
  const outputName = 'output.mp4';
  let duration = null;
  let lastError = null;

  const attempts = [
    { mode: 'primary', filter: PRIMARY_FILTER, preset: 'veryfast' },
    { mode: 'simple', filter: SIMPLE_FILTER, preset: 'ultrafast' },
    { mode: 'noscale', filter: 'fps=30,format=yuv420p', preset: 'ultrafast' },
    { mode: 'copy' },
  ];

  for (const attempt of attempts) {
    const logLines = [];
    const onLogLine = (message) => {
      if (message) {
        logLines.push(message);
        if (logLines.length > 60) logLines.splice(0, logLines.length - 60);
      }
    };
    const onLog = ({ message }) => onLogLine(message);
    const onProgressCb = ({ progress }) => {
      if (onProgress) {
        onProgress(Math.min(100, Math.max(0, Math.round(progress * 100))));
      }
    };

    let instance = null;
    try {
      instance = await getFFmpeg();
      instance.on('log', onLog);
      instance.on('progress', onProgressCb);

      await instance.writeFile(inputName, await fetchFile(file));

      if (duration == null) {
        duration = await probeDuration(instance, inputName, onLogLine);
      }

      let videoBitrateKbps = pickVideoBitrateKbps(duration, maxDuration, targetBytes);
      if (attempt.mode === 'simple' || attempt.mode === 'noscale') {
        videoBitrateKbps = Math.min(videoBitrateKbps, 800);
      }

      let data = null;
      // ABR should land near the target, but if a clip still comes out over
      // the stored-size cap, retry once at a lower bitrate instead of
      // uploading an oversized file that the API would reject anyway.
      const maxTries = attempt.mode === 'copy' ? 1 : 2;
      for (let trie = 0; trie < maxTries; trie++) {
        const args = attempt.mode === 'copy'
          ? buildCopyArgs(inputName, outputName, maxDuration)
          : buildTranscodeArgs(inputName, outputName, { ...attempt, videoBitrateKbps, maxDuration });

        const exitCode = await instance.exec(args);
        if (exitCode !== 0) {
          throw new Error(`Conversion failed (${attempt.mode}, ffmpeg exit ${exitCode})${lastErrorDetail(logLines) ? `: ${lastErrorDetail(logLines)}` : ''}`);
        }

        data = await instance.readFile(outputName);
        if (data.length <= MAX_STORED_BYTES || trie === maxTries - 1) break;
        videoBitrateKbps = Math.max(MIN_VIDEO_BITRATE_KBPS, Math.round(videoBitrateKbps * 0.6));
      }

      if (!data || data.length === 0) {
        throw new Error(`Conversion produced an empty file (${attempt.mode})`);
      }
      if (data.length > MAX_STORED_BYTES) {
        throw new Error(
          `Converted video is still ${(data.length / (1024 * 1024)).toFixed(1)}MB (max 19MB) after compression (${attempt.mode})`
        );
      }

      const compressed = new File([data], file.name.replace(/\.[^.]+$/, '') + '.mp4', {
        type: 'video/mp4',
        lastModified: Date.now(),
      });

      // Never store a bigger file than the user picked -- except .mov/copy,
      // which must become MP4 to play in browsers even when not smaller.
      if (!isMov && attempt.mode !== 'copy' && compressed.size >= file.size) {
        return file;
      }
      return compressed;
    } catch (err) {
      lastError = err;
      // A crashed/dead worker (OOM etc.) can't be reused: start fresh so
      // the next, simpler attempt gets a clean ffmpeg instance.
      resetFFmpeg();
    } finally {
      if (instance) {
        try { instance.off('log', onLog); } catch { /* instance may be dead */ }
        try { instance.off('progress', onProgressCb); } catch { /* instance may be dead */ }
        try { await instance.deleteFile(inputName); } catch { /* already gone */ }
        try { await instance.deleteFile(outputName); } catch { /* already gone */ }
      }
    }
  }

  throw lastError || new Error('Video conversion failed');
}
