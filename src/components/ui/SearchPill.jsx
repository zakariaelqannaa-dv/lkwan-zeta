import { Search, X } from 'lucide-react';

export default function SearchPill({
  value,
  onChange,
  placeholder = 'Search LKWAN...',
  onSubmit,
  className = '',
  autoFocus = false,
}) {
  return (
    <form
      role="search"
      className={`flex items-center h-10 rounded-full bg-surface border border-white/[0.08] px-3.5 transition-all duration-200 ease-expo focus-within:border-accentbright/60 focus-within:bg-elevated ${className}`}
      onSubmit={(e) => { e.preventDefault(); onSubmit?.(value); }}
    >
      <Search size={15} className="shrink-0 text-steel mr-2.5" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        autoFocus={autoFocus}
        aria-label={placeholder}
        className="flex-1 min-w-0 bg-transparent outline-none text-sm text-body placeholder:text-steel"
        style={{ fontSize: '16px' }}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange?.('')}
          aria-label="Clear search"
          className="w-6 h-6 rounded-full bg-white/[0.12] hover:bg-white/[0.2] text-[#E7E9EA] flex items-center justify-center transition-all duration-150 ease-apple shrink-0 active:scale-90"
        >
          <X size={12} strokeWidth={2.5} />
        </button>
      )}
    </form>
  );
}
