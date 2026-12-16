// Aspect-ratio framing for post media (videos and images).
// 'auto' keeps the media at its natural aspect ratio; the fixed ratios
// render the media in a frame of that shape (cover-cropped, non-destructive:
// the stored file is unchanged, only the display frame is cropped).

export const MEDIA_ASPECT_RATIOS = [
  { id: 'auto', label: 'Auto' },
  { id: '9:16', label: '9:16' },
  { id: '1:1', label: '1:1' },
  { id: '4:6', label: '4:6' },
  { id: '16:9', label: '16:9' },
];

// Frame widths per ratio so tall ratios stay bounded in height when centered
// (a full-width 9:16 box in a wide feed column would be extremely tall).
const MEDIA_ASPECT_WIDTHS = {
  '9:16': 'min(100%, 360px)',
  '1:1': 'min(100%, 520px)',
  '4:6': 'min(100%, 420px)',
  '16:9': '100%',
};

export function normalizeMediaAspectRatio(value) {
  return MEDIA_ASPECT_RATIOS.some((option) => option.id === value) ? value : 'auto';
}

export function isFixedMediaAspectRatio(value) {
  return normalizeMediaAspectRatio(value) !== 'auto';
}

// Inline style for a fixed-ratio frame, or undefined for 'auto'
// (natural size). Pair with `mx-auto` on the element to center tall ratios.
export function mediaAspectRatioStyle(value) {
  const normalized = normalizeMediaAspectRatio(value);
  if (normalized === 'auto') return undefined;
  return {
    aspectRatio: normalized.replace(':', ' / '),
    width: MEDIA_ASPECT_WIDTHS[normalized],
  };
}
