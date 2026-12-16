import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '../supabaseClient';
import { Code, Palette, PenTool, Rocket, Zap, Globe } from 'lucide-react';

const COLOR_MAP = ['text-blue-500', 'text-rose-500', 'text-amber-500', 'text-purple-500', 'text-orange-500', 'text-yellow-500', 'text-green-500', 'text-cyan-500'];
const ICON_LIST = [Code, Palette, Globe, PenTool, Rocket, Zap, Globe, Code];

const DEFAULT_CATEGORIES = [
  { title: 'Software Engineering', slug: 'Software Engineering', icon: Code, color: 'text-blue-500' },
  { title: 'Art & Design', slug: 'Art & Design', icon: Palette, color: 'text-rose-500' },
  { title: 'Philosophy', slug: 'Philosophy', icon: Globe, color: 'text-amber-500' },
  { title: 'Creative Writing', slug: 'Creative Writing', icon: PenTool, color: 'text-purple-500' },
  { title: 'Indie Hacking', slug: 'Indie Hacking', icon: Rocket, color: 'text-orange-500' },
  { title: 'Minimalism', slug: 'Minimalism', icon: Zap, color: 'text-yellow-500' },
];

const FALLBACK_TRENDS = ['Minimalism', 'Indie Hacking', 'Creative Writing', 'Philosophy', 'Software Engineering', 'Art & Design', 'Digital Art', 'Productivity'];

const DiscoverContext = createContext(null);

/**
 * Single source for categories / trends / who-to-follow data.
 * Mounted once in AppShell so the Explore page and the desktop
 * Discovery rail share one set of queries instead of duplicating them.
 */
export function DiscoverProvider({ children }) {
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [suggestions, setSuggestions] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [followingIds, setFollowingIds] = useState(new Set());
  const [loadingFollow, setLoadingFollow] = useState(null);
  const [trends, setTrends] = useState([]);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      const { data: cats } = await supabase.from('categories').select('name').order('name');
      if (cancelled) return;
      if (cats && cats.length > 0) {
        setCategories(cats.map((c, i) => ({
          title: c.name,
          slug: c.name,
          icon: ICON_LIST[i % ICON_LIST.length],
          color: COLOR_MAP[i % COLOR_MAP.length]
        })));
      }
      setTrends(cats && cats.length > 0 ? cats.map(c => c.name) : FALLBACK_TRENDS);

      const { data: { user } } = await supabase.auth.getUser();
      if (cancelled || !user) return;
      setCurrentUser(user);
      const { data: followed } = await supabase
        .from('follows')
        .select('following_id')
        .eq('follower_id', user.id);
      if (cancelled) return;
      const followedSet = new Set(followed?.map(f => f.following_id) || []);
      setFollowingIds(followedSet);

      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url, bio')
        .neq('id', user.id)
        .order('created_at', { ascending: false })
        .limit(15);
      if (cancelled) return;
      const filtered = (profiles || []).filter(p => !followedSet.has(p.id)).slice(0, 4);
      setSuggestions(filtered);
    };
    init();
    return () => { cancelled = true; };
  }, []);

  const handleFollow = useCallback(async (targetId) => {
    if (!currentUser || loadingFollow) return;
    setLoadingFollow(targetId);

    const isFollowing = followingIds.has(targetId);

    if (isFollowing) {
      await supabase.from('follows').delete().match({ follower_id: currentUser.id, following_id: targetId });
      setFollowingIds(prev => { const s = new Set(prev); s.delete(targetId); return s; });
    } else {
      await supabase.from('follows').insert([{ follower_id: currentUser.id, following_id: targetId }]);
      setFollowingIds(prev => new Set(prev).add(targetId));
      setTimeout(() => setSuggestions(prev => prev.filter(s => s.id !== targetId)), 800);
    }

    setLoadingFollow(null);
  }, [currentUser, followingIds, loadingFollow]);

  const value = useMemo(() => ({
    categories, trends, suggestions, currentUser, followingIds, loadingFollow, handleFollow,
  }), [categories, trends, suggestions, currentUser, followingIds, loadingFollow, handleFollow]);

  return createElement(DiscoverContext.Provider, { value }, children);
}

export function useDiscover() {
  const ctx = useContext(DiscoverContext);
  if (!ctx) {
    return {
      categories: DEFAULT_CATEGORIES, trends: FALLBACK_TRENDS, suggestions: [],
      currentUser: null, followingIds: new Set(), loadingFollow: null, handleFollow: () => {},
    };
  }
  return ctx;
}
