import { useEffect, useState, useRef, useCallback } from 'react';
import { useSearchParams, useLocation, Link, useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import logoImg from '../assets/logo.png';
import ComposeInline from './ComposeInline';
import PostCard from './PostCard';
import SkeletonCard from './SkeletonCard';
import SearchIdentities from './SearchIdentities';
import SearchKwans from './SearchKwans';
import { X, Loader2, Settings, LogOut, User, Plus, Bookmark, MessageSquare, ShieldCheck, Flag, Shield } from 'lucide-react';
import useSearch from '../hooks/useSearch';
import PillTabs from './ui/PillTabs';
import SearchPill from './ui/SearchPill';
import GlobalSearchBar from './GlobalSearchBar';
import VerificationBadge from './VerificationBadge';
import { getIsAdmin } from '../lib/admin';

const Feed = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const POSTS_PER_PAGE = 5;
  const [currentUser, setCurrentUser] = useState(null);
  const [searchParams] = useSearchParams();
  const {
    searchQuery, setSearchQuery,
    searchResults, searching, searchingPosts,
    users,
    searchHasMore, searchLoadingMore,
    sentinelRef: searchSentinelRef,
  } = useSearch();
  const [activeTab, setActiveTab] = useState('foryou');
  const [showSettings, setShowSettings] = useState(false);
  const [showDrawer, setShowDrawer] = useState(false);
  const [drawerProfile, setDrawerProfile] = useState(null);
  const [drawerIsAdmin, setDrawerIsAdmin] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState(null);
  const sentinelRef = useRef(null);
  const activeTabRef = useRef(activeTab);
  const [followingIds, setFollowingIds] = useState(new Set());
  const followingIdsRef = useRef(followingIds);
  const addedPostIdsRef = useRef(new Set());

  const handlePostCreated = useCallback(async (postData) => {
    addedPostIdsRef.current.add(postData.id);
    const { data: profileData } = await supabase.from('profiles').select('*').eq('id', postData.user_id).maybeSingle();
    setPosts(prev => [{ ...postData, profiles: profileData, isNew: true }, ...prev]);
  }, []);

  const fetchFollowingIds = useCallback(async (userId) => {
    if (!userId) return;
    const { data } = await supabase.from('follows').select('following_id').eq('follower_id', userId);
    if (data) setFollowingIds(new Set(data.map(f => f.following_id)));
  }, []);

  const fetchPosts = useCallback(async (pageNum = 0, tab = 'foryou') => {
    if (pageNum === 0) setLoading(true);
    else setLoadingMore(true);

    const from = pageNum * POSTS_PER_PAGE;
    const to = from + POSTS_PER_PAGE - 1;

    let query = supabase
      .from('posts')
      .select('*, profiles!user_id(*)')
      .order('created_at', { ascending: false })
      .range(from, to);

    if (tab === 'following' && followingIds.size > 0) {
      query = query.in('user_id', [...followingIds]);
    }

    const { data } = await query;

    if (data) {
      setPosts(prev => pageNum === 0 ? data : [...prev, ...data]);
      setHasMore(data.length === POSTS_PER_PAGE);
      setPage(pageNum + 1);
    }

    if (pageNum === 0) setLoading(false);
    else setLoadingMore(false);
  }, [followingIds]);

  useEffect(() => {
    let isMounted = true;
    const channels = [];

    const init = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!isMounted) return;
      setCurrentUser(user);

      if (user) {
        fetchFollowingIds(user.id);

        supabase.from('profiles').select('*').eq('id', user.id).maybeSingle().then(async ({ data }) => {
          if (!data || !isMounted) return;
          setAvatarUrl(data.avatar_url);
          const [{ count: followingCount }, { count: followersCount }] = await Promise.all([
            supabase.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', user.id),
            supabase.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', user.id),
          ]);
          if (isMounted) {
            setDrawerProfile({ ...data, following_count: followingCount || 0, followers_count: followersCount || 0 });
          }
        });
        getIsAdmin().then((isAdmin) => { if (isMounted) setDrawerIsAdmin(isAdmin); });

      }

      const pChannel = supabase.channel('public:posts')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts' }, async (payload) => {
          if (activeTabRef.current === 'following' && !followingIdsRef.current.has(payload.new.user_id)) return;
          if (addedPostIdsRef.current.has(payload.new.id)) return;
          const { data: profileData } = await supabase.from('profiles').select('*').eq('id', payload.new.user_id).maybeSingle();
          if (isMounted) {
            setPosts(prev => [{ ...payload.new, profiles: profileData, isNew: true }, ...prev]);
          }
        })
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'posts' }, (payload) => {
          if (isMounted) {
            setPosts(prev => prev.filter(p => p.id !== payload.old.id));
          }
        })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'posts' }, (payload) => {
          if (isMounted) {
            setPosts(prev => prev.map(p =>
              p.id === payload.new.id ? { ...p, ...payload.new, profiles: p.profiles } : p
            ));
          }
        });

      pChannel.subscribe();
      channels.push(pChannel);
    };

    (async () => {
      await init();

      const newPost = location.state?.newPost;
      if (newPost) {
        addedPostIdsRef.current.add(newPost.id);
        const { data: profileData } = await supabase.from('profiles').select('*').eq('id', newPost.user_id).maybeSingle();
        if (isMounted) {
          setPosts(prev => [{ ...newPost, profiles: profileData, isNew: true }, ...prev]);
        }
        window.history.replaceState({}, '');
      }
    })();

    return () => {
      isMounted = false;
      channels.forEach(ch => supabase.removeChannel(ch));
    };
  }, []);

  useEffect(() => {
    setPosts([]);
    setPage(0);
    setHasMore(true);
    fetchPosts(0, activeTab);
  }, [activeTab, fetchPosts]);

  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);
  useEffect(() => { followingIdsRef.current = followingIds; }, [followingIds]);

  useEffect(() => {
    if (!hasMore || loadingMore || searchQuery.length >= 2) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          fetchPosts(page);
        }
      },
      { rootMargin: '300px' }
    );

    if (sentinelRef.current) observer.observe(sentinelRef.current);

    return () => observer.disconnect();
  }, [hasMore, loadingMore, page, fetchPosts, searchQuery]);

  const handleDisconnect = async () => {
    await supabase.auth.signOut();
    navigate('/login');
  };

  const tabs = [
    { key: 'foryou', label: 'For you' },
    { key: 'following', label: 'Following' },
  ];

  return (
    <div className="flex flex-col min-h-screen w-full mx-auto bg-transparent">
      {/* Mobile + desktop header: frosted glass */}
      <header className="sticky top-0 z-30 bg-black/85 backdrop-blur-md border-b border-[#2F3336] pt-[env(safe-area-inset-top)]">
        {/* Mobile top bar (< md): avatar drawer trigger · logo · settings */}
        <div className="md:hidden flex items-center justify-between px-4 h-12">
          <button
            type="button"
            onClick={() => setShowDrawer(true)}
            aria-label="Open account menu"
            className="w-8 h-8 rounded-full bg-[#16181C] border border-[#2F3336] flex items-center justify-center text-[#E7E9EA] overflow-hidden shrink-0 active:scale-95 transition-transform"
          >
            {avatarUrl ? (
              <img src={avatarUrl} alt="Profile" className="w-full h-full object-cover rounded-full" />
            ) : (
              <User size={18} strokeWidth={2} />
            )}
          </button>
          <span className="inline-flex items-center gap-2">
            <img src={logoImg} alt="" draggable={false} className="h-9 w-9 rounded-xl object-contain shrink-0 ring-1 ring-white/15 select-none" />
            <span className="font-display text-[19px] font-extrabold tracking-[-0.02em] text-white">LKWAN</span>
          </span>
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            aria-label="Settings"
            className="apple-icon-btn w-9 h-9"
          >
            <Settings size={18} strokeWidth={2} />
          </button>
        </div>

        {/* Mobile live global search (< md) */}
        <div className="md:hidden px-3.5 pb-2">
          <GlobalSearchBar placeholder="Search LKWAN..." />
        </div>

        {/* Desktop/tablet search (hidden at xl — rail search takes over) */}
        <div className="hidden md:block xl:hidden px-4 pt-2.5">
          <SearchPill value={searchQuery} onChange={setSearchQuery} placeholder="Search LKWAN..." />
        </div>

        {/* Tabs */}
        <div className="px-4 py-2 sm:py-2.5">
          <PillTabs tabs={tabs} value={activeTab} onChange={setActiveTab} className="w-full sm:w-auto" ariaLabel="Feed filters" />
        </div>
      </header>

      {/* Mobile account & utility drawer */}
      <div className={`md:hidden fixed inset-0 z-[120] ${showDrawer ? '' : 'pointer-events-none'}`} aria-hidden={!showDrawer}>
        <div
          className={`absolute inset-0 bg-black/70 backdrop-blur-sm transition-opacity duration-300 ${showDrawer ? 'opacity-100' : 'opacity-0'}`}
          onClick={() => setShowDrawer(false)}
        />
        <aside
          className={`absolute left-0 top-0 h-full w-[280px] max-w-[82vw] bg-black border-r border-[#2F3336] shadow-pop flex flex-col transition-transform duration-300 ease-expo ${showDrawer ? 'translate-x-0' : '-translate-x-full'}`}
          style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
        >
          <div className="px-4 pt-5 pb-4 border-b border-[#2F3336]">
            <img src={logoImg} alt="" draggable={false} className="h-9 w-9 rounded-xl object-contain shrink-0 ring-1 ring-white/15 select-none mb-3" />
            <div className="flex items-center gap-3">
              <div className="w-14 h-14 rounded-full bg-[#16181C] border border-[#2F3336] overflow-hidden flex items-center justify-center text-lg font-bold text-[#E7E9EA] shrink-0">
                {(drawerProfile?.avatar_url || avatarUrl) ? (
                  <img src={drawerProfile?.avatar_url || avatarUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  (drawerProfile?.username || '?').charAt(0).toUpperCase()
                )}
              </div>
              <div className="min-w-0">
                <p className="font-display font-bold tracking-[-0.02em] text-white truncate inline-flex items-center gap-1">
                  <span className="truncate">{drawerProfile?.display_name || drawerProfile?.username || 'User'}</span>
                  <VerificationBadge user={drawerProfile} size="sm" />
                </p>
                <p className="text-[13px] text-[#71767B] truncate">@{drawerProfile?.username || currentUser?.email?.split('@')[0] || 'user'}</p>
              </div>
            </div>
            <div className="flex gap-4 mt-4 text-[13px] text-[#71767B]">
              <span><span className="font-bold text-white tabular-nums">{drawerProfile?.following_count || 0}</span> Following</span>
              <span><span className="font-bold text-white tabular-nums">{drawerProfile?.followers_count || 0}</span> Followers</span>
            </div>
          </div>
          <nav className="flex flex-col gap-1 p-3" aria-label="Account">
            {[
              { label: 'Profile', path: '/u/me', icon: User },
              { label: 'Communities', path: '/chat', icon: MessageSquare },
              { label: 'Bookmarks', path: '/bookmarks', icon: Bookmark },
              ...(drawerIsAdmin ? [{ label: 'Admin', path: '/admin', icon: ShieldCheck }] : []),
              { label: 'Report', path: '/report', icon: Flag },
              { label: 'Support', path: '/support', icon: Shield },
            ].map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.path || (item.path === '/u/me' && location.pathname.startsWith('/u/'));
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setShowDrawer(false)}
                  className={`flex items-center gap-3 px-4 py-2.5 rounded-full text-[15px] transition-all duration-150 ease-expo active:scale-[0.98] ${active ? 'bg-white/[0.08] font-bold text-white' : 'font-normal text-[#E7E9EA] hover:bg-white/[0.08]'}`}
                >
                  <Icon size={19} strokeWidth={active ? 2.5 : 2} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
          <p className="mt-auto px-4 pb-6 text-[11px] text-[#71767B]">@{drawerProfile?.username || currentUser?.email?.split('@')[0] || 'user'}</p>
        </aside>
      </div>

      {/* Settings modal — bottom sheet on mobile, centered dialog on sm+ */}
      {showSettings && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[110] flex items-start justify-center px-3 pt-[calc(env(safe-area-inset-top)+12px)] sm:items-center sm:p-4 animate-fade-in" onClick={() => setShowSettings(false)}>
          <div
            className="glass w-full sm:max-w-md max-h-[85dvh] overflow-y-auto rounded-2xl shadow-pop animate-slide-down"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#2F3336]">
              <h3 className="font-display text-[17px] font-bold tracking-[-0.02em] text-white">Settings</h3>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                aria-label="Close settings"
                className="apple-icon-btn w-8 h-8 -mr-1"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-3 space-y-1">
              <Link
                to="/bookmarks"
                onClick={() => setShowSettings(false)}
                className="flex items-center gap-3 min-h-[48px] px-3.5 py-3 rounded-xl text-[15px] font-medium text-[#E7E9EA] hover:bg-white/[0.06] active:scale-[0.99] transition-all duration-150 ease-expo"
              >
                <Bookmark size={19} className="shrink-0" />
                <span>Bookmarks</span>
              </Link>
              <Link
                to="/settings"
                onClick={() => setShowSettings(false)}
                className="flex items-center gap-3 min-h-[48px] px-3.5 py-3 rounded-xl text-[15px] font-medium text-[#E7E9EA] hover:bg-white/[0.06] active:scale-[0.99] transition-all duration-150 ease-expo"
              >
                <Settings size={19} className="shrink-0" />
                <span>App settings</span>
              </Link>
              <button
                type="button"
                onClick={() => { setShowSettings(false); handleDisconnect(); }}
                className="w-full flex items-center gap-3 min-h-[48px] px-3.5 py-3 rounded-xl text-[15px] font-semibold text-[#F4212E] hover:bg-[#F4212E]/10 active:scale-[0.99] transition-all duration-150 ease-expo mt-1"
              >
                <LogOut size={19} className="shrink-0" />
                <span>Log out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Search Identities - mobile */}
      {searchQuery.length >= 2 && (searching || users.length > 0) && (
        <div className="sm:hidden p-4 border-b border-[#2F3336] animate-slide-in">
          <SearchIdentities users={users} searching={searching} />
        </div>
      )}

      {/* ComposeInline */}
      {searchQuery.length < 2 && <ComposeInline user={currentUser} onPostCreated={handlePostCreated} />}

      <div>
        {/* Desktop: Identities + Kwans */}
        {searchQuery.length >= 2 && (
          <div className="hidden sm:block animate-slide-in">
            {(searching || users.length > 0) && (
              <div className="p-4 border-b border-[#2F3336]">
                <SearchIdentities users={users} searching={searching} />
              </div>
            )}
            <SearchKwans
              searchResults={searchResults}
              searchingPosts={searchingPosts}
              searchLoadingMore={searchLoadingMore}
              searchHasMore={searchHasMore}
              sentinelRef={searchSentinelRef}
              currentUser={currentUser}
              showNoResults={users.length === 0}
            />
          </div>
        )}

        {/* Mobile: Kwans */}
        {searchQuery.length >= 2 && (searchingPosts || searchResults.length > 0) && (
          <div className="sm:hidden p-4 pb-32">
            <SearchKwans
              searchResults={searchResults}
              searchingPosts={searchingPosts}
              searchLoadingMore={searchLoadingMore}
              searchHasMore={searchHasMore}
              sentinelRef={searchSentinelRef}
              currentUser={currentUser}
            />
          </div>
        )}

        {loading ? (
          <>
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </>
        ) : searchQuery.length >= 2 ? (
          searchResults.length === 0 && users.length === 0 && !searching && !searchingPosts ? (
            <div className="flex flex-col items-center justify-center py-24 px-4 text-center">
              <svg viewBox="0 0 24 24" className="w-10 h-10 text-white/20 mb-4" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
              <p className="text-steel text-sm font-normal">No results found. Try #hashtag or @username.</p>
            </div>
          ) : null
        ) : (
          <>
            {posts.map((post, index) => (
              <div key={post.id} className={post.isNew ? 'animate-slide-in' : ''}>
                <PostCard post={post} currentUser={currentUser} />
              </div>
            ))}
            {posts.length > 0 && (
              <div ref={sentinelRef} className="flex items-center justify-center py-8 px-4">
                {loadingMore ? (
                  <div className="flex items-center gap-2 text-steel">
                    <Loader2 size={14} className="animate-spin" />
                    <span className="text-xs font-medium">Loading...</span>
                  </div>
                ) : !hasMore && posts.length > 0 ? (
                  <div className="w-8 h-px bg-line"></div>
                ) : null}
              </div>
            )}
          </>
        )}
      </div>

      {/* Floating compose FAB (mobile, above bottom nav) */}
      <Link
        to="/compose"
        aria-label="Compose post"
        className="md:hidden fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 w-14 h-14 rounded-full bg-gradient-to-b from-[#2AA5F8] to-[#1A8CD8] hover:from-[#38AEFB] hover:to-[#1D9BF0] text-white flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_8px_24px_rgba(29,155,240,0.45)] active:scale-[0.92] transition-all duration-200 ease-apple"
      >
        <Plus size={24} strokeWidth={2.5} />
      </Link>
    </div>
  );
};

export default Feed;
