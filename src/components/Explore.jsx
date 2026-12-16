import { useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Loader2, UserPlus, Check } from 'lucide-react';
import PostCard from './PostCard';
import VerificationBadge from './VerificationBadge';
import useSearch from '../hooks/useSearch';
import { useDiscover } from '../hooks/useDiscover';
import SearchPill from './ui/SearchPill';

const Explore = () => {
  const [searchParams] = useSearchParams();
  const { categories, trends, suggestions, currentUser, followingIds, loadingFollow, handleFollow } = useDiscover();

  useEffect(() => { window.scrollTo(0, 0); }, []);

  useEffect(() => {
    const param = searchParams.get('q') ?? searchParams.get('search');
    if (param) setSearchQuery(param);
  }, [searchParams]);

  const {
    searchQuery, setSearchQuery,
    searchResults, searching, users,
    searchLoadingMore: loadingMore,
    searchHasMore: hasMore,
    sentinelRef,
  } = useSearch();

  const handleCategoryClick = (category) => {
    setSearchQuery(category);
  };

  return (
    <div className="flex flex-col min-h-screen max-sm:bg-black">
      <header className="sticky top-0 z-30 bg-[#0A0D14]/82 max-sm:bg-black/82 backdrop-blur-2xl border-b border-white/[0.08] pt-[env(safe-area-inset-top)]">
        <div className="flex items-center px-3.5 sm:px-4 py-2.5">
          <div className="flex-1 min-w-0 max-w-full sm:max-w-xl">
            <SearchPill value={searchQuery} onChange={setSearchQuery} placeholder="Search LKWAN..." />
          </div>
        </div>
      </header>

      {searchQuery.length >= 1 ? (
        <div className="pb-32">
          {searching ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 size={16} className="animate-spin text-steel" />
            </div>
          ) : (
            <>
              {users.length > 0 && (
                <div className="p-4 border-b border-line">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-steel mb-3 px-2">Identities</h3>
                  <div className="grid grid-cols-1 gap-2">
                    {users.map(u => (
                      <Link
                        key={u.id}
                        to={`/u/${u.username}`}
                        className="flex items-center gap-3 p-3 rounded-2xl bg-[#16181C] border border-[#2F3336] shadow-card transition-all duration-150 ease-expo hover:bg-elevated active:scale-[0.99]"
                      >
                        <div className="w-10 h-10 rounded-full bg-elevated flex items-center justify-center font-bold text-steel overflow-hidden shrink-0 ring-2 ring-accentbright/30">
                          {u.avatar_url ? <img src={u.avatar_url} className="w-full h-full object-cover" alt={u?.username || 'Avatar'} /> : u.username.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="font-display font-bold tracking-[-0.02em] text-sm text-white truncate inline-flex items-center gap-1" title={u.display_name || u.username}>{u.display_name || u.username}<VerificationBadge user={u} size="sm" /></p>
                          <p className="text-xs text-steel font-normal">{u.username}</p>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
              {searchResults.length > 0 ? (
                <div>
                  {searchResults.map(post => (
                    <PostCard key={post.id} post={post} currentUser={currentUser} />
                  ))}
                  <div ref={sentinelRef} className="flex items-center justify-center py-6 px-4">
                    {loadingMore ? (
                      <div className="flex items-center gap-2 text-steel">
                        <Loader2 size={14} className="animate-spin" />
                        <span className="text-xs font-medium">Loading...</span>
                      </div>
                    ) : !hasMore && searchResults.length > 0 ? (
                      <div className="w-8 h-px bg-line"></div>
                    ) : null}
                  </div>
                </div>
              ) : users.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-24 px-4 text-center">
                  <svg viewBox="0 0 24 24" className="w-8 h-8 text-white/20 mb-3" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
                  <p className="text-steel text-sm font-normal">No results found. Try #hashtag or @username.</p>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : (
        <div className="px-4 pb-32">
          {/* ── Trending ────────────────────────────────────── */}
          {trends.length > 0 && (
            <div className="py-4 border-b border-white/[0.08]">
              <h3 className="text-xs font-bold uppercase tracking-wider text-steel mb-3">Trending</h3>
              <div className="flex gap-2 overflow-x-auto scrollbar-none snap-x pb-1">
                {trends.map((name) => (
                  <Link
                    key={name}
                    to={`/explore?search=${encodeURIComponent('#' + name.replace(/\s/g, ''))}`}
                    className="snap-start flex-shrink-0 px-3.5 py-1.5 rounded-full bg-white/[0.05] border border-white/[0.10] text-xs font-medium text-slate-200 hover:bg-white/[0.10] hover:text-white transition-all duration-150 ease-apple active:scale-[0.95]"
                  >
                    #{name.replace(/\s/g, '')}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* ── Who to Follow ───────────────────────────────── */}
          {currentUser && suggestions.length > 0 && (
            <div className="py-4 border-b border-white/[0.08]">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-steel flex items-center gap-1.5">
                  <UserPlus size={13} className="text-accentbright" />
                  Who to follow
                </h3>
                <Link to="/explore" className="text-xs font-semibold text-accentbright hover:underline">
                  Show more
                </Link>
              </div>
              <div className="flex gap-3 overflow-x-auto scrollbar-none snap-x snap-mandatory pb-2 pt-0.5 -mx-4 px-4">
                {suggestions.map(p => {
                  const isFollowing = followingIds.has(p.id);
                  const isLoading = loadingFollow === p.id;
                  return (
                    <div
                      key={p.id}
                      className="snap-start flex-shrink-0 w-[168px] sm:w-[184px] rounded-2xl bg-surface border border-white/[0.08] shadow-card p-4 flex flex-col items-center text-center gap-3 transition-all duration-200 ease-apple hover:bg-elevated hover:border-white/[0.16] hover:-translate-y-0.5"
                    >
                      <Link to={`/u/${p.username}`} className="flex flex-col items-center gap-2 w-full min-w-0 group">
                        <div className="w-14 h-14 rounded-full bg-accent/15 overflow-hidden shrink-0 flex items-center justify-center text-base font-bold text-accentbright ring-2 ring-accentbright/30 group-hover:ring-accentbright/60 transition-shadow">
                          {p.avatar_url
                            ? <img src={p.avatar_url} alt={p.username} className="w-full h-full object-cover" />
                            : p.username.charAt(0).toUpperCase()
                          }
                        </div>
                        <div className="min-w-0 w-full">
                          <p className="font-display font-bold tracking-[-0.02em] text-sm text-white flex items-center justify-center gap-1" title={p.display_name || p.username}>
                            <span className="truncate">{p.display_name || p.username}</span>
                            <VerificationBadge user={p} size="sm" />
                          </p>
                          <p className="text-xs text-steel truncate">@{p.username}</p>
                        </div>
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleFollow(p.id)}
                        disabled={isLoading}
                        aria-pressed={isFollowing}
                        className={`w-full h-9 min-w-[104px] text-[13px] font-semibold gap-1.5 ${isFollowing ? 'apple-btn-following' : 'apple-btn-white'}`}
                      >
                        {isLoading ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : isFollowing ? (
                          <><Check size={13} strokeWidth={2.5} />Following</>
                        ) : (
                          <><UserPlus size={13} strokeWidth={2.5} />Follow</>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── Categories ──────────────────────────────────── */}
          <div className="py-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-steel mb-3">Explore topics</h3>
            <div className="grid grid-cols-2 gap-2.5">
              {categories.map((cat) => {
                const Icon = cat.icon;
                return (
                  <button
                    type="button"
                    key={cat.title}
                    onClick={() => handleCategoryClick(cat.slug)}
                    className="text-left rounded-2xl bg-[#16181C]/90 border border-white/[0.10] shadow-card p-3.5 sm:p-4 cursor-pointer transition-all duration-200 ease-apple hover:bg-elevated hover:border-white/[0.16] active:scale-[0.97]"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <div className={`w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0 ${cat.color}`}>
                        <Icon size={16} strokeWidth={2} />
                      </div>
                      <h4 className="font-display text-[13px] sm:text-sm font-bold tracking-[-0.02em] text-white leading-snug">{cat.title}</h4>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Explore;
