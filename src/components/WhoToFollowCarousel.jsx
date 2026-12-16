import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight, Loader2, UserPlus, X } from 'lucide-react';
import VerificationBadge from './VerificationBadge';

// Subtle, muted tints for initial-letter avatars (deterministic per user).
const AVATAR_TINTS = [
	{ bg: '#2b3548', fg: '#a9bce0' },
	{ bg: '#3a2f45', fg: '#c3aedb' },
	{ bg: '#24393a', fg: '#9fd1cc' },
	{ bg: '#3d3423', fg: '#dcc79a' },
	{ bg: '#402e2e', fg: '#e0a9a9' },
	{ bg: '#2e3d2b', fg: '#a9c79f' },
];

function avatarTint(seed) {
	const str = String(seed || '?');
	let hash = 0;
	for (let i = 0; i < str.length; i++) hash += str.charCodeAt(i);
	return AVATAR_TINTS[hash % AVATAR_TINTS.length];
}

function isSafeAvatarUrl(url) {
	if (typeof url !== 'string' || !url.trim()) return false;
	try {
		const parsed = new URL(url.trim());
		return parsed.protocol === 'http:' || parsed.protocol === 'https:';
	} catch {
		return false;
	}
}

function displayNameOf(person) {
	return person.display_name || person.username || 'user';
}

const WhoToFollowCarousel = ({ suggestions, followingIds, onFollow, onDismiss }) => {
	const [brokenAvatars, setBrokenAvatars] = useState(() => new Set());
	const [dismissedIds, setDismissedIds] = useState(() => new Set());
	const [pendingIds, setPendingIds] = useState(() => new Set());
	const [optimisticFollowing, setOptimisticFollowing] = useState(() => new Map());
	const [canScrollLeft, setCanScrollLeft] = useState(false);
	const [canScrollRight, setCanScrollRight] = useState(false);
	const scrollerRef = useRef(null);
	const trackRef = useRef(null);

	const visibleSuggestions = useMemo(
		() => (suggestions || []).filter((person) => person?.id && !dismissedIds.has(person.id)),
		[suggestions, dismissedIds]
	);

	const updateScrollState = useCallback(() => {
		const el = scrollerRef.current;
		if (!el) {
			setCanScrollLeft(false);
			setCanScrollRight(false);
			return;
		}
		const maxScrollLeft = el.scrollWidth - el.clientWidth;
		setCanScrollLeft(el.scrollLeft > 4);
		setCanScrollRight(el.scrollLeft < maxScrollLeft - 4);
	}, []);

	useEffect(() => {
		const el = scrollerRef.current;
		if (!el) return;
		updateScrollState();
		if (typeof ResizeObserver === 'undefined') {
			window.addEventListener('resize', updateScrollState);
			return () => window.removeEventListener('resize', updateScrollState);
		}
		const observer = new ResizeObserver(updateScrollState);
		observer.observe(el);
		if (trackRef.current) observer.observe(trackRef.current);
		return () => observer.disconnect();
	}, [updateScrollState, visibleSuggestions.length]);

	const scrollByCards = (direction) => {
		const el = scrollerRef.current;
		if (!el) return;
		el.scrollBy({ left: direction * Math.max(200, el.clientWidth * 0.75), behavior: 'smooth' });
	};

	const handleToggleFollow = async (person) => {
		const id = person.id;
		if (!id || pendingIds.has(id)) return;
		const currentlyFollowing = optimisticFollowing.has(id)
			? optimisticFollowing.get(id)
			: followingIds?.has(id);
		setPendingIds((prev) => new Set(prev).add(id));
		setOptimisticFollowing((prev) => new Map(prev).set(id, !currentlyFollowing));
		try {
			await onFollow?.(id);
		} catch {
			// Rollback: drop the local override so the button falls back
			// to the server-backed following state from props.
			setOptimisticFollowing((prev) => {
				const next = new Map(prev);
				next.delete(id);
				return next;
			});
		} finally {
			setPendingIds((prev) => {
				const next = new Set(prev);
				next.delete(id);
				return next;
			});
			setOptimisticFollowing((prev) => {
				const next = new Map(prev);
				next.delete(id);
				return next;
			});
		}
	};

	const handleDismiss = (person) => {
		setDismissedIds((prev) => new Set(prev).add(person.id));
		onDismiss?.(person);
	};

	const handleAvatarError = (id) => {
		setBrokenAvatars((prev) => {
			if (prev.has(id)) return prev;
			const next = new Set(prev);
			next.add(id);
			return next;
		});
	};

	if (visibleSuggestions.length === 0) return null;

	const FADE_PX = 48;
	const maskImage =
		!canScrollLeft && !canScrollRight
			? undefined
			: canScrollLeft && canScrollRight
				? `linear-gradient(to right, transparent 0, black ${FADE_PX}px, black calc(100% - ${FADE_PX}px), transparent 100%)`
				: canScrollLeft
					? `linear-gradient(to right, transparent 0, black ${FADE_PX}px, black 100%)`
					: `linear-gradient(to right, black 0, black calc(100% - ${FADE_PX}px), transparent 100%)`;

	const arrowButtonClasses =
		'absolute top-1/2 -translate-y-1/2 z-10 hidden sm:flex w-8 h-8 items-center justify-center rounded-full bg-black/40 backdrop-blur-md border border-white/[0.14] text-white shadow-[0_2px_10px_rgba(0,0,0,0.35)] transition-colors hover:bg-black/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accentbright/80';

	return (
		<section aria-labelledby="who-to-follow-heading" className="py-4 border-b border-white/[0.08]">
			<div className="flex items-center justify-between mb-3">
				<h3 id="who-to-follow-heading" className="text-xs font-bold uppercase tracking-wider text-steel flex items-center gap-1.5">
					<UserPlus size={13} className="text-accentbright" aria-hidden="true" />
					Who to follow
				</h3>
				<Link
					to="/explore"
					className="text-xs font-semibold text-accentbright hover:underline rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accentbright/70"
				>
					Show more
				</Link>
			</div>

			<div className="relative -mx-4">
				<div
					ref={scrollerRef}
					onScroll={updateScrollState}
					className="overflow-x-auto scrollbar-none snap-x snap-mandatory scroll-px-4 px-4 pt-2 pb-3"
					style={{ WebkitMaskImage: maskImage, maskImage }}
				>
					<div ref={trackRef} className="flex gap-3 w-max">
						{visibleSuggestions.map((person) => {
							const name = displayNameOf(person);
							const isFollowing = optimisticFollowing.has(person.id)
								? optimisticFollowing.get(person.id)
								: followingIds?.has(person.id);
							const isPending = pendingIds.has(person.id);
							const showAvatarImage = isSafeAvatarUrl(person.avatar_url) && !brokenAvatars.has(person.id);
							const tint = avatarTint(person.username || person.id);

							return (
								<div
									key={person.id}
									className="group relative snap-start flex-shrink-0 w-[168px] sm:w-[184px] rounded-2xl border border-white/[0.09] bg-white/[0.04] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_1px_2px_rgba(0,0,0,0.25)] p-4 flex flex-col items-center text-center gap-3 transition-colors duration-200 hover:bg-white/[0.06] hover:border-white/[0.16]"
								>
									<button
										type="button"
										onClick={() => handleDismiss(person)}
										aria-label={`Dismiss ${name}`}
										className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full flex items-center justify-center text-white/70 bg-white/[0.06] border border-white/[0.10] transition-all duration-150 hover:text-white hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accentbright/80 focus-visible:opacity-100 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
									>
										<X size={13} aria-hidden="true" />
									</button>

									<Link
										to={`/u/${encodeURIComponent(person.username)}`}
										className="flex flex-col items-center gap-2 w-full min-w-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accentbright/70"
									>
										<div
											className="w-14 h-14 rounded-full overflow-hidden shrink-0 flex items-center justify-center text-base font-bold ring-1 ring-white/[0.12] group-hover:ring-white/[0.25] transition-shadow"
											style={showAvatarImage ? undefined : { backgroundColor: tint.bg, color: tint.fg }}
										>
											{showAvatarImage ? (
												<img
													src={person.avatar_url.trim()}
													alt=""
													loading="lazy"
													decoding="async"
													referrerPolicy="no-referrer"
													onError={() => handleAvatarError(person.id)}
													className="w-full h-full object-cover"
												/>
											) : (
												<span aria-hidden="true">{(person.username || '?').charAt(0).toUpperCase()}</span>
											)}
										</div>
										<div className="min-w-0 w-full">
											<p className="font-display font-bold tracking-[-0.02em] text-sm text-white flex items-center justify-center gap-1" title={name}>
												<span className="truncate">{name}</span>
												<VerificationBadge user={person} size="sm" />
											</p>
											<p className="text-xs text-steel truncate">@{person.username}</p>
										</div>
									</Link>

									<button
										type="button"
										onClick={() => handleToggleFollow(person)}
										disabled={isPending}
										aria-pressed={Boolean(isFollowing)}
										aria-label={isFollowing ? `Unfollow ${name}` : `Follow ${name}`}
										className={`mt-auto w-full h-8 rounded-full text-[13px] font-semibold gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accentbright/80 disabled:opacity-60 disabled:pointer-events-none ${
											isFollowing
												? 'apple-btn bg-white/[0.06] border border-white/[0.14] text-white/85 hover:bg-white/[0.12]'
												: 'apple-btn-white'
										}`}
									>
										{isPending ? (
											<Loader2 size={13} className="animate-spin" aria-hidden="true" />
										) : isFollowing ? (
											<>
												<Check size={13} strokeWidth={2.5} aria-hidden="true" />
												Following
											</>
										) : (
											'Follow'
										)}
									</button>
								</div>
							);
						})}
					</div>
				</div>

				{canScrollLeft && (
					<button
						type="button"
						onClick={() => scrollByCards(-1)}
						aria-label="Scroll suggestions left"
						className={`${arrowButtonClasses} left-5`}
					>
						<ChevronLeft size={16} aria-hidden="true" />
					</button>
				)}
				{canScrollRight && (
					<button
						type="button"
						onClick={() => scrollByCards(1)}
						aria-label="Scroll suggestions right"
						className={`${arrowButtonClasses} right-5`}
					>
						<ChevronRight size={16} aria-hidden="true" />
					</button>
				)}
			</div>
		</section>
	);
};

export default WhoToFollowCarousel;
