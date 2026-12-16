import { MEDIA_ASPECT_RATIOS, normalizeMediaAspectRatio } from '../utils/aspectRatio';

// Small shape preview for each ratio (max dimension 14px).
function ShapePreview({ id }) {
  if (id === 'auto') {
    return <span className="inline-block w-4 h-3.5 rounded-[3px] border border-dashed border-current" aria-hidden="true" />;
  }
  const [w, h] = id.split(':').map(Number);
  const max = 14;
  const scale = max / Math.max(w, h);
  return (
    <span
      className="inline-block rounded-[3px] border border-current"
      style={{ width: `${Math.max(4, Math.round(w * scale))}px`, height: `${Math.max(4, Math.round(h * scale))}px` }}
      aria-hidden="true"
    />
  );
}

const MediaAspectPicker = ({ value, onChange }) => {
  const selected = normalizeMediaAspectRatio(value);

  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-steel font-medium mr-0.5">Frame:</span>
      {MEDIA_ASPECT_RATIOS.map((option) => {
        const isSelected = option.id === selected;
        return (
          <button
            key={option.id}
            type="button"
            onClick={() => onChange(option.id)}
            aria-pressed={isSelected}
            title={option.id === 'auto' ? 'Original aspect ratio' : `Frame media as ${option.label}`}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium border transition-all duration-150 ease-expo active:scale-[0.96] ${
              isSelected
                ? 'bg-accent text-white border-accent shadow-glow'
                : 'bg-white/[0.04] text-steel border-white/[0.08] hover:text-accentbright hover:border-accentbright/40'
            }`}
          >
            <ShapePreview id={option.id} />
            {option.label}
          </button>
        );
      })}
    </div>
  );
};

export default MediaAspectPicker;
