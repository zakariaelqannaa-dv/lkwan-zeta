const variants = {
  primary:
    'bg-gradient-to-b from-[#2AA5F8] to-[#1A8CD8] hover:from-[#38AEFB] hover:to-[#1D9BF0] text-white font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_2px_10px_rgba(29,155,240,0.28)]',
  white:
    'bg-gradient-to-b from-[#FFFFFF] to-[#EAEAEF] hover:from-[#FFFFFF] hover:to-[#F4F4F7] text-[#0F1419] font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,1),0_2px_8px_rgba(0,0,0,0.28)]',
  outline:
    'bg-white/[0.08] hover:bg-white/[0.14] backdrop-blur-md border border-white/[0.14] hover:border-white/[0.22] text-[#F5F5F7] font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]',
  following:
    'bg-white/[0.08] backdrop-blur-md border border-white/[0.14] text-[#F5F5F7] font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] hover:bg-[#FF453A]/[0.16] hover:border-[#FF453A]/40 hover:text-[#FF453A]',
  tinted:
    'bg-[#1D9BF0]/[0.15] hover:bg-[#1D9BF0]/[0.24] border border-[#1D9BF0]/[0.22] text-[#40AEF7] font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]',
  glass:
    'bg-white/[0.09] hover:bg-white/[0.15] backdrop-blur-xl border border-white/[0.14] text-[#F5F5F7] font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_2px_8px_rgba(0,0,0,0.28)]',
  ghost:
    'text-[#8E8E93] hover:text-white hover:bg-white/[0.10] font-medium',
  danger:
    'bg-gradient-to-b from-[#FF5449] to-[#E5352B] hover:from-[#FF6359] hover:to-[#F03E34] text-white font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_2px_10px_rgba(255,69,58,0.28)]',
  dangerSubtle:
    'bg-[#FF453A]/[0.14] hover:bg-[#FF453A] border border-[#FF453A]/30 text-[#FF453A] hover:text-white font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]',
  good:
    'bg-gradient-to-b from-[#34D85E] to-[#24B448] hover:from-[#3EE068] hover:to-[#2CC251] text-white font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_2px_10px_rgba(48,209,88,0.24)]',
};

const sizes = {
  xs: 'h-7 px-3 text-[12px] leading-none',
  sm: 'h-8 px-3.5 text-[13px] leading-none',
  md: 'h-9 px-[18px] text-[14px] leading-none',
  lg: 'h-11 px-6 text-[15px] leading-none',
  icon: 'w-9 h-9 p-0',
};

const base =
  'inline-flex items-center justify-center gap-2 rounded-full tracking-[-0.01em] transition-all duration-200 ease-apple active:scale-[0.95] active:brightness-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D9BF0]/80 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:opacity-40 disabled:pointer-events-none shrink-0 select-none cursor-pointer';

export default function Button({
  variant = 'primary',
  size = 'md',
  type = 'button',
  className = '',
  children,
  ...props
}) {
  return (
    <button
      type={type}
      className={`${base} ${variants[variant] || variants.primary} ${sizes[size] || sizes.md} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function IconButton({ variant = 'glass', className = '', children, ...props }) {
  return (
    <Button variant={variant} size="icon" className={className} {...props}>
      {children}
    </Button>
  );
}
