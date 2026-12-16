import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2, Search, X } from 'lucide-react';
import { supabase } from '../supabaseClient';
import VerificationBadge from './VerificationBadge';

/**
 * Right-rail global search with a live debounced popover.
 * Queries the same schema as useSearch (profiles / posts), navigates to
 * /explore?q=... on submit, and to the app's real /u/:username and
 * /post/:postId routes from popover rows.
 */
export default function GlobalSearchBar({ placeholder = 'Search LKWAN...', className = '' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [profiles, setProfiles] = useState([]);
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const requestRef = useRef(0);

  const trimmed = query.trim();

  // Flat selectable item list: [search action, ...people, ...posts]
  const items = [
    { type: 'search' },
    ...profiles.map((p) => ({ type: 'profile', profile: p })),
    ...posts.map((p) => ({ type: 'post', post: p })),
  ];

  // Sync with ?q= when mounted on /explore
  useEffect(() => {
    if (location.pathname === '/explore') {
      const q = searchParams.get('q');
      if (q !== null) setQuery(q);
    }
  }, [location.pathname, searchParams]);

  // Click-outside to close
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
    };
  }, [open]);

  // Debounced live search (250ms, min 1 char), stale-response guarded
  useEffect(() => {
    if (trimmed.length < 1) {
      setProfiles([]);
      setPosts([]);
      setLoading(false);
      return;
    }
    const timer = setTimeout(async () => {
      const requestId = ++requestRef.current;
      setLoading(true);
      setActiveIndex(-1);
      try {
        // Strip PostgREST reserved filter characters (, () " \) so typing
        // special characters can never produce a 400 syntax error.
        const safeQuery = trimmed.replace(/[,()\\"]/g, '').trim();
        const lower = safeQuery.toLowerCase();
        const isHashtag = lower.startsWith('#');
        const isUsername = lower.startsWith('@');
        const cleanQuery = lower.replace(/^[#@]/, '').trim();
        if (!cleanQuery) {
          if (requestId === requestRef.current) {
            setProfiles([]);
            setPosts([]);
            setLoading(false);
          }
          return;
        }

        // Only columns that exist in schema.sql: profiles.verified (not
        // verification_type), display_name (not full_name/name).
        const profilesQuery = supabase
          .from('profiles')
          .select('id, username, display_name, avatar_url, verified')
          .or(`username.ilike.%${cleanQuery}%,display_name.ilike.%${cleanQuery}%`)
          .limit(4);

        let postsQuery = supabase
          .from('posts')
          .select('id, content, category, created_at, profiles!user_id(username, display_name, avatar_url)')
          .order('created_at', { ascending: false })
          .limit(3);
        if (isHashtag) {
          postsQuery = postsQuery.ilike('category', `%${cleanQuery}%`);
        } else if (isUsername) {
          postsQuery = postsQuery.eq('profiles.username', cleanQuery);
        } else {
          postsQuery = postsQuery.or(`content.ilike.%${cleanQuery}%,category.ilike.%${cleanQuery}%`);
        }

        const [
          { data: profileData, error: profileError },
          { data: postData, error: postError },
        ] = await Promise.all([profilesQuery, postsQuery]);

        // Stale-response guard: a newer keystroke superseded this request
        if (requestId !== requestRef.current) return;
        if (profileError) {
          console.error('Global search profiles error:', profileError.message);
          setProfiles([]);
        } else {
          setProfiles(profileData || []);
        }
        if (postError) {
          console.error('Global search posts error:', postError.message);
          setPosts([]);
        } else {
          setPosts(postData || []);
        }
      } catch (err) {
        console.error('Global search error:', err?.message || err);
        if (requestId === requestRef.current) {
          setProfiles([]);
          setPosts([]);
        }
      } finally {
        if (requestId === requestRef.current) setLoading(false);
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      requestRef.current += 1;
    };
  }, [trimmed]);

  const closePopover = () => {
    setOpen(false);
    setActiveIndex(-1);
  };

  const submitSearch = () => {
    const q = query.trim();
    if (!q) return;
    closePopover();
    inputRef.current?.blur();
    navigate(`/explore?q=${encodeURIComponent(q)}`);
  };

  const executeItem = (item) => {
    if (!item) return;
    if (item.type === 'search') {
      submitSearch();
    } else if (item.type === 'profile') {
      closePopover();
      inputRef.current?.blur();
      navigate(`/u/${item.profile.username}`);
    } else if (item.type === 'post') {
      closePopover();
      inputRef.current?.blur();
      navigate(`/post/${item.post.id}`);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      closePopover();
      inputRef.current?.blur();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      if (items.length) setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      if (items.length) setActiveIndex((prev) => (prev <= 0 ? items.length - 1 : prev - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && activeIndex >= 0 && items[activeIndex]) executeItem(items[activeIndex]);
      else submitSearch();
    }
  };

  const showPopover = open && trimmed.length > 0;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="flex items-center gap-2.5 h-10 px-4 rounded-full bg-[#16181C] border border-[#2F3336]/70 focus-within:border-[#1D9BF0] focus-within:bg-black transition-colors">
        <Search size={15} className="shrink-0 text-[#71767B]" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); setActiveIndex(-1); }}
          onFocus={() => { if (query.trim().length > 0) setOpen(true); }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          aria-label={placeholder}
          className="flex-1 min-w-0 bg-transparent outline-none text-[14px] text-[#E7E9EA] placeholder-[#71767B]"
          style={{ fontSize: '16px' }}
        />
        {trimmed.length > 0 && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => { setQuery(''); setProfiles([]); setPosts([]); setActiveIndex(-1); inputRef.current?.focus(); }}
            className="w-6 h-6 rounded-full bg-white/[0.12] hover:bg-white/[0.2] flex items-center justify-center text-[#E7E9EA] hover:text-white transition-all duration-150 ease-apple active:scale-90 shrink-0"
          >
            <X size={12} strokeWidth={2.5} />
          </button>
        )}
      </div>

      {showPopover && (
        <div className="absolute left-0 right-0 top-full mt-2 z-50 w-full max-w-[calc(100vw-1.75rem)] rounded-2xl bg-black border border-[#2F3336] shadow-[0_8px_28px_rgba(0,0,0,0.85)] overflow-hidden animate-slide-down">
          <button
            type="button"
            onClick={() => executeItem(items[0])}
            onMouseEnter={() => setActiveIndex(0)}
            className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left text-[14px] text-[#E7E9EA] transition-colors ${activeIndex === 0 ? 'bg-white/[0.06]' : 'hover:bg-white/[0.06]'}`}
          >
            <Search size={14} className="shrink-0 text-[#71767B]" />
            <span className="truncate">Search for “{trimmed}”</span>
            {loading && <Loader2 size={14} className="ml-auto shrink-0 animate-spin text-[#71767B]" />}
          </button>

          {profiles.length > 0 && (
            <div className="pb-1.5">
              <p className="px-3.5 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#71767B]">People</p>
              {profiles.map((p, i) => {
                const idx = i + 1;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => executeItem(items[idx])}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2 text-left transition-colors ${activeIndex === idx ? 'bg-white/[0.06]' : 'hover:bg-white/[0.06]'}`}
                  >
                    {p.avatar_url ? (
                      <img src={p.avatar_url} alt="" className="w-9 h-9 rounded-full object-cover shrink-0" />
                    ) : (
                      <span className="w-9 h-9 rounded-full bg-[#16181C] border border-[#2F3336] flex items-center justify-center text-[13px] font-bold text-[#E7E9EA] shrink-0">
                        {(p.username || '?').charAt(0).toUpperCase()}
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 text-[14px] font-bold text-[#E7E9EA] truncate">
                        <span className="truncate">{p.display_name || p.username}</span>
                        <VerificationBadge user={p} size="sm" />
                      </span>
                      <span className="block text-[12px] text-[#71767B] truncate">@{p.username}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {posts.length > 0 && (
            <div className="pb-2">
              <p className="px-3.5 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#71767B]">Posts</p>
              {posts.map((post, i) => {
                const idx = profiles.length + 1 + i;
                return (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => executeItem(items[idx])}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={`w-full px-3.5 py-2 text-left transition-colors ${activeIndex === idx ? 'bg-white/[0.06]' : 'hover:bg-white/[0.06]'}`}
                  >
                    <span className="block line-clamp-1 text-[14px] text-[#E7E9EA]">{post.content}</span>
                    {post.profiles?.username && (
                      <span className="block text-[11px] text-[#71767B] truncate mt-0.5">
                        @{post.profiles.username}
                        {post.created_at ? ` · ${new Date(post.created_at).toLocaleDateString([], { month: 'short', day: 'numeric' })}` : ''}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {!loading && profiles.length === 0 && posts.length === 0 && (
            <p className="px-3.5 pb-3 pt-1 text-[13px] text-[#71767B]">No people or posts found</p>
          )}
        </div>
      )}
    </div>
  );
}
