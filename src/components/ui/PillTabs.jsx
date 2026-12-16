import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Apple-style segmented pill tab bar with a sliding frosted/white indicator.
 * tabs: [{ key, label }] · value/onChange control the active tab.
 */
export default function PillTabs({ tabs, value, onChange, className = '', ariaLabel }) {
  const btnRefs = useRef({});
  const [indicator, setIndicator] = useState({ left: 0, width: 0, ready: false });

  useLayoutEffect(() => {
    const measure = () => {
      const el = btnRefs.current[value];
      if (el) setIndicator({ left: el.offsetLeft, width: el.offsetWidth, ready: true });
    };
    measure();
    if (document.fonts?.ready) document.fonts.ready.then(measure).catch(() => { });
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [value, tabs.length]);

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`relative inline-flex items-center gap-0.5 rounded-full border border-white/[0.12] bg-white/[0.06] backdrop-blur-md p-1 shadow-[inset_0_1px_2px_rgba(0,0,0,0.35)] ${className}`}
    >
      <span
        aria-hidden="true"
        className="absolute top-1 bottom-1 left-0 rounded-full bg-gradient-to-b from-white to-[#EBEBF0] shadow-[0_2px_8px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,1)] transition-all duration-300 ease-apple"
        style={{
          width: indicator.width,
          transform: `translateX(${indicator.left}px)`,
          opacity: indicator.ready ? 1 : 0,
        }}
      />
      {tabs.map((tab) => {
        const active = tab.key === value;
        return (
          <button
            key={tab.key}
            ref={(el) => { btnRefs.current[tab.key] = el; }}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.key)}
            className={`relative z-10 flex-1 rounded-full px-4 py-1.5 text-[13px] tracking-[-0.01em] whitespace-nowrap transition-all duration-200 ease-apple active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D9BF0]/80 select-none ${
              active
                ? 'text-[#0F1419] font-semibold'
                : 'text-[#A1A7B3] hover:text-white font-medium'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
