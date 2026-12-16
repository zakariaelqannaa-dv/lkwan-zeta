import { Link, useLocation } from 'react-router-dom';
import { Loader2, TrendingUp } from 'lucide-react';
import { useDiscover } from '../hooks/useDiscover';
import VerificationBadge from './VerificationBadge';
import GlobalSearchBar from './GlobalSearchBar';

const RightSidebar = () => {
  const location = useLocation();
  const { trends, suggestions, currentUser, followingIds, loadingFollow, handleFollow } = useDiscover();
  const isExplore = location.pathname === '/explore';

  // Explore renders its own search bar — never show two search inputs
  if (isExplore) return null;

  return (
    <aside className="w-[320px] shrink-0 sticky top-4 self-start max-h-[calc(100dvh-2rem)] overflow-y-auto pb-4 space-y-4 animate-rise-in">
      <GlobalSearchBar placeholder="Search LKWAN..." />

      {trends.length > 0 && (
        <section className="rounded-2xl bg-surface border border-white/[0.08] shadow-card overflow-hidden">
          <h3 className="px-4 pt-4 pb-2 font-display text-[17px] font-bold tracking-[-0.02em] text-white flex items-center gap-2">
            <TrendingUp size={17} className="text-accentbright" />
            Trending on LKWAN
          </h3>
          <div className="pb-2">
            {trends.slice(0, 5).map((name) => (
              <Link
                key={name}
                to={`/explore?search=${encodeURIComponent('#' + name.replace(/\s/g, ''))}`}
                className="block px-4 py-2 transition-colors duration-150 hover:bg-white/[0.03] active:scale-[0.99]"
              >
                <p className="text-[11px] leading-4 text-steel">Trending in topics</p>
                <p className="text-sm font-semibold text-white truncate">#{name.replace(/\s/g, '')}</p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {currentUser && suggestions.length > 0 && (
        <section className="rounded-2xl bg-surface border border-white/[0.08] shadow-card overflow-hidden">
          <h3 className="px-4 pt-4 pb-2 font-display text-[17px] font-bold tracking-[-0.02em] text-white">Who to Follow</h3>
          <div className="pb-2">
            {suggestions.map((p) => {
              const isFollowing = followingIds.has(p.id);
              const isLoading = loadingFollow === p.id;
              return (
                <div key={p.id} className="flex items-center gap-3 px-4 py-2 transition-colors duration-150 hover:bg-white/[0.03]">
                  <Link to={`/u/${p.username}`} className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-full bg-elevated overflow-hidden shrink-0 flex items-center justify-center text-sm font-bold text-steel ring-2 ring-accentbright/40">
                      {p.avatar_url
                        ? <img src={p.avatar_url} alt={p.username} className="w-full h-full object-cover" />
                        : p.username.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="font-display text-sm font-bold text-white truncate inline-flex items-center gap-1" title={p.display_name || p.username}>
                        {p.display_name || p.username}<VerificationBadge user={p} size="sm" />
                      </p>
                      <p className="text-xs text-steel truncate">@{p.username}</p>
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleFollow(p.id)}
                    disabled={isLoading}
                    className={`h-8 px-4 text-[13px] shrink-0 ${
                      isFollowing ? 'apple-btn-following' : 'apple-btn-white'
                    }`}
                  >
                    {isLoading ? <Loader2 size={12} className="animate-spin" /> : isFollowing ? 'Following' : 'Follow'}
                  </button>
                </div>
              );
            })}
          </div>
          <Link
            to="/explore"
            className="block px-4 py-3 text-[13px] text-accentbright hover:bg-white/[0.03] rounded-b-2xl transition-colors"
          >
            Show more
          </Link>
        </section>
      )}
    </aside>
  );
};

export default RightSidebar;
