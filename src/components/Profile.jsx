import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import PostCard from './PostCard';
import EditProfileModal from './EditProfileModal';
import { ChevronLeft, Calendar, ExternalLink, Loader2, X } from 'lucide-react';
import VerificationBadge from './VerificationBadge';
import PillTabs from './ui/PillTabs';
import { getVerificationType } from '../lib/verified';

const Profile = ({ currentUser }) => {
  const { username } = useParams();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isFollowing, setIsFollowing] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [showFollowModal, setShowFollowModal] = useState(false);
  const [followModalType, setFollowModalType] = useState('');
  const [followList, setFollowList] = useState([]);
  const [followListLoading, setFollowListLoading] = useState(false);

  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const POSTS_PER_PAGE = 5;
  const sentinelRef = useRef(null);

  const [activeTab, setActiveTab] = useState('posts');
  const [likedPosts, setLikedPosts] = useState([]);
  const [likedPostsLoading, setLikedPostsLoading] = useState(false);
  const [showVerificationInfo, setShowVerificationInfo] = useState(false);
  const [verificationInfoType, setVerificationInfoType] = useState(null);

  useEffect(() => {
    let isMounted = true;

    const fetchProfile = async () => {
      let currentProfile = null;
      let targetId = null;

      setLoading(true);

      if (username === 'me' || !username) {
        if (!currentUser) return;
        targetId = currentUser.id;
      }

      if (targetId) {
        const { data } = await supabase.from('profiles').select('*').eq('id', targetId).maybeSingle();
        currentProfile = data;

        if (!currentProfile && currentUser) {
          const defaultUsername = currentUser.email?.split('@')[0] || `user_${currentUser.id.slice(0, 5)}`;
          const { data: newProfile, error } = await supabase.from('profiles').insert({
            id: currentUser.id,
            username: defaultUsername,
            display_name: defaultUsername
          }).select().single();
          if (!error) currentProfile = newProfile;
        }
      } else {
        const { data } = await supabase.from('profiles').select('*').eq('username', username).maybeSingle();
        currentProfile = data;
      }

      if (isMounted) setProfile(currentProfile);

      if (currentProfile) {
        const { count: followingCount } = await supabase.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', currentProfile.id);
        const { count: followersCount } = await supabase.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', currentProfile.id);

        if (currentUser && currentUser.id !== currentProfile.id) {
          const { data: followData } = await supabase
            .from('follows')
            .select('*')
            .eq('follower_id', currentUser.id)
            .eq('following_id', currentProfile.id)
            .maybeSingle();
          if (followData && isMounted) setIsFollowing(true);
        }

        if (isMounted) {
          setProfile(prev => ({
            ...prev,
            followers_count: followersCount || 0,
            following_count: followingCount || 0
          }));
        }
      }
      if (isMounted) setLoading(false);
    };

    fetchProfile();
    return () => { isMounted = false; };
  }, [username, currentUser]);

  const fetchPosts = async (pageNum = 0, currentProfileId) => {
    const targetId = currentProfileId || profile?.id;
    if (!targetId) return;

    if (pageNum === 0) setLoading(true);
    else setLoadingMore(true);

    const from = pageNum * POSTS_PER_PAGE;
    const to = from + POSTS_PER_PAGE - 1;

    const { data } = await supabase
      .from('posts')
      .select('*, profiles!user_id(*)')
      .eq('user_id', targetId)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (data) {
      setPosts(prev => pageNum === 0 ? data : [...prev, ...data]);
      setHasMore(data.length === POSTS_PER_PAGE);
      setPage(pageNum + 1);
    }

    if (pageNum === 0) setLoading(false);
    else setLoadingMore(false);
  };

  useEffect(() => {
    if (profile?.id) {
      fetchPosts(0, profile.id);
    }
  }, [profile?.id]);

  useEffect(() => {
    if (!profile?.id) return;
    const channel = supabase.channel(`profile-posts-${profile.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts', filter: `user_id=eq.${profile.id}` }, async (payload) => {
        const { data: profileData } = await supabase.from('profiles').select('*').eq('id', payload.new.user_id).maybeSingle();
        setPosts(prev => [{ ...payload.new, profiles: profileData, isNew: true }, ...prev]);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [profile?.id]);

  useEffect(() => {
    if (activeTab !== 'posts' || !hasMore || loadingMore || loading) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          fetchPosts(page, profile?.id);
        }
      },
      { rootMargin: '300px' }
    );

    if (sentinelRef.current) observer.observe(sentinelRef.current);

    return () => observer.disconnect();
  }, [hasMore, loadingMore, page, profile?.id, loading, activeTab]);

  const handleOpenFollowModal = async (type) => {
    if (!profile) return;
    setFollowModalType(type);
    setFollowListLoading(true);
    setShowFollowModal(true);

    if (type === 'following') {
      const { data } = await supabase
        .from('follows')
        .select('following_id, profiles!follows_following_id_fkey(id, username, display_name, avatar_url)')
        .eq('follower_id', profile.id);
      setFollowList((data || []).map(f => f.profiles).filter(Boolean));
    } else {
      const { data } = await supabase
        .from('follows')
        .select('follower_id, profiles!follows_follower_id_fkey(id, username, display_name, avatar_url)')
        .eq('following_id', profile.id);
      setFollowList((data || []).map(f => f.profiles).filter(Boolean));
    }

    setFollowListLoading(false);
  };

  const toggleFollow = async () => {
    if (!currentUser || !profile) return;
    if (isFollowing) {
      await supabase.from('follows').delete().match({ follower_id: currentUser.id, following_id: profile.id });
      setIsFollowing(false);
      setProfile(prev => ({ ...prev, followers_count: Math.max(0, (prev.followers_count || 0) - 1) }));
    } else {
      await supabase.from('follows').insert([{ follower_id: currentUser.id, following_id: profile.id }]);
      setIsFollowing(true);
      setProfile(prev => ({ ...prev, followers_count: (prev.followers_count || 0) + 1 }));
    }
  };

  const handleUnfollow = async (targetId) => {
    if (!currentUser) return;
    await supabase.from('follows').delete().match({ follower_id: currentUser.id, following_id: targetId });
    setFollowList(prev => prev.filter(u => u.id !== targetId));
    if (profile?.id === targetId) {
      setIsFollowing(false);
      setProfile(prev => ({ ...prev, followers_count: Math.max(0, (prev.followers_count || 0) - 1) }));
    }
  };

  const fetchLikedPosts = useCallback(async (profileId) => {
    if (!profileId) return;
    setLikedPostsLoading(true);
    const { data: likes } = await supabase
      .from('likes')
      .select('post_id')
      .eq('user_id', profileId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (likes && likes.length > 0) {
      const postIds = likes.map(l => l.post_id);
      const { data: liked } = await supabase
        .from('posts')
        .select('*, profiles!user_id(*)')
        .in('id', postIds)
        .order('created_at', { ascending: false });
      setLikedPosts(liked || []);
    } else {
      setLikedPosts([]);
    }
    setLikedPostsLoading(false);
  }, []);

  useEffect(() => {
    if (profile?.id && activeTab === 'likes' && likedPosts.length === 0 && !likedPostsLoading) {
      fetchLikedPosts(profile.id);
    }
  }, [activeTab, profile?.id]);

  const getDisplayedPosts = () => {
    if (activeTab === 'likes') return likedPosts;
    if (activeTab === 'replies') return posts.filter(p => p.content?.startsWith('@'));
    if (activeTab === 'media') return posts.filter(p => (p.image_urls && p.image_urls.length > 0) || p.image_url || p.video_url);
    return posts;
  };

  const handleVerificationClick = (type) => {
    setVerificationInfoType(type);
    setShowVerificationInfo(true);
  };

  const displayedPosts = getDisplayedPosts();

  if (loading && !profile) return (
    <div className="bg-canvas min-h-screen animate-pulse">
      <div className="h-[100px] sm:h-[150px] bg-surface w-full" />
      <div className="px-4 sm:px-6">
        <div className="w-[100px] h-[100px] sm:w-[136px] sm:h-[136px] rounded-full bg-surface -mt-[50px] sm:-mt-[68px] border-2 border-canvas mb-3" />
        <div className="space-y-2 mt-3">
          <div className="h-5 w-40 bg-surface rounded" />
          <div className="h-4 w-24 bg-surface rounded" />
          <div className="h-3 w-64 bg-surface rounded mt-3" />
        </div>
      </div>
      <div className="border-b border-line mt-4">
        <div className="flex">
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="flex-1 h-[53px] bg-surface mx-0.5" />
          ))}
        </div>
      </div>
    </div>
  );

  if (!loading && !profile) return <div className="p-20 text-center text-steel font-medium">User not found</div>;

  const isOwnProfile = currentUser?.id === profile?.id;

  const extractSocialLinks = (bio) => {
    if (!bio) return [];
    const urlRegex = /(https?:\/\/[^\s]+)/gi;
    const urls = bio.match(urlRegex) || [];
    const links = [];
    const seen = new Set();

    for (const url of urls) {
      const lower = url.toLowerCase();
      let label = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
      if (lower.includes('instagram.com') || lower.includes('ig.me')) {
        label = 'Instagram';
      } else if (lower.includes('youtube.com') || lower.includes('youtu.be')) {
        label = 'YouTube';
      } else if (lower.includes('tiktok.com')) {
        label = 'TikTok';
      } else if (lower.includes('open.spotify') || lower.includes('spotify.com')) {
        label = 'Spotify';
      }
      if (!seen.has(label)) {
        links.push({ label, url });
        seen.add(label);
      }
    }
    return links;
  };

  const socialLinks = extractSocialLinks(profile?.bio);

  const TABS = [
    { key: 'posts', label: 'Posts' },
    { key: 'replies', label: 'Replies' },
    { key: 'media', label: 'Media' },
    { key: 'likes', label: 'Likes' },
  ];

  return (
    <div className="bg-canvas min-h-screen">
      <header className="sticky top-0 z-20 bg-[#0E121B]/80 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="flex items-center gap-5 px-4 h-[53px]">
          <button type="button" onClick={() => navigate(-1)} aria-label="Go back" className="apple-icon-btn w-8 h-8 -ml-1">
            <ChevronLeft size={18} strokeWidth={2.2} />
          </button>
          <div className="flex flex-col leading-tight">
            <h2 className="font-display text-base font-bold tracking-[-0.02em] text-white inline-flex items-center gap-1">
              {profile?.display_name || profile?.username}
              <VerificationBadge user={profile} size="sm" onClick={() => handleVerificationClick(getVerificationType(profile))} />
            </h2>
            <span className="text-[12px] text-steel pb-px tabular-nums">{profile?.posts_count ?? posts.length} posts</span>
          </div>
        </div>
      </header>

      <div className="h-[100px] sm:h-[150px] bg-hero-grad w-full relative">
        {profile?.cover_url && (
          <img src={profile.cover_url} alt="Cover" className="w-full h-full object-cover" />
        )}
      </div>

      <div className="px-4 sm:px-6">
        <div className="-mt-[50px] sm:-mt-[68px] relative z-10 mb-2">
          <div className="w-[100px] h-[100px] sm:w-[136px] sm:h-[136px] rounded-full bg-elevated overflow-hidden flex items-center justify-center text-2xl sm:text-4xl font-bold text-steel border-[3px] border-black ring-4 ring-black">
            {profile?.avatar_url ? (
              <img src={profile.avatar_url} alt="Avatar" className="w-full h-full object-cover" />
            ) : (
              profile?.username?.charAt(0).toUpperCase() || '?'
            )}
          </div>
        </div>

        <div className="mt-1">
          <h1 className="font-display text-[22px] font-bold tracking-[-0.02em] text-white leading-tight inline-flex items-center gap-1">
            {profile?.display_name || profile?.username}
            <VerificationBadge user={profile} size="md" onClick={() => handleVerificationClick(getVerificationType(profile))} />
          </h1>
          <p className="text-sm text-steel mt-0.5">@{profile?.username === 'zakariaelqannaa_0396c6cd' ? 'Lkwan_official' : profile?.username}</p>
        </div>

        {profile?.bio && (
          <p className="mt-3 text-sm text-body whitespace-pre-wrap leading-[1.55]">{profile.bio}</p>
        )}

        {socialLinks.length > 0 && (
          <div className="mt-2 flex flex-col gap-1">
            {socialLinks.map(({ label, url }) => (
              <a
                key={url}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm text-steel hover:text-accent max-w-fit"
              >
                <ExternalLink size={14} />
                <span className="hover:underline">{label}</span>
              </a>
            ))}
          </div>
        )}

        {profile?.created_at && (
          <div className="mt-2 flex items-center gap-1.5 text-sm text-steel">
            <Calendar size={14} />
            <span>
              Joined {new Date(profile.created_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
            </span>
          </div>
        )}

        <div className="flex gap-4 mt-3 pb-3 border-b border-white/[0.08]">
          <button type="button" className="flex items-center gap-1 text-sm hover:underline" onClick={() => handleOpenFollowModal('following')}>
            <span className="font-bold text-white tabular-nums">{profile?.following_count || 0}</span>
            <span className="text-steel">Following</span>
          </button>
          <button type="button" className="flex items-center gap-1 text-sm hover:underline" onClick={() => handleOpenFollowModal('followers')}>
            <span className="font-bold text-white tabular-nums">{profile?.followers_count || 0}</span>
            <span className="text-steel">Followers</span>
          </button>
        </div>

        <div className="flex justify-end gap-2 pt-3 pb-3">
          {!isOwnProfile && currentUser && profile && (
            <button
              type="button"
              onClick={toggleFollow}
              className={`h-9 px-5 text-sm ${isFollowing ? 'apple-btn-following' : 'apple-btn-white'}`}
            >
              {isFollowing ? 'Following' : 'Follow'}
            </button>
          )}
          {isOwnProfile && profile && (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="apple-btn-glass h-9 px-5 text-sm"
            >
              Edit profile
            </button>
          )}
        </div>
      </div>

      <div className="sticky top-[53px] z-10 bg-[#0E121B]/80 backdrop-blur-xl px-4 py-2.5 border-b border-white/[0.08] overflow-x-auto scrollbar-none">
        <PillTabs tabs={TABS} value={activeTab} onChange={setActiveTab} className="w-full" ariaLabel="Profile tabs" />
      </div>

      <div>
        {activeTab === 'likes' && likedPostsLoading ? (
          <div className="flex items-center justify-center py-8 text-steel">
            <Loader2 size={16} className="animate-spin" />
          </div>
        ) : loading && activeTab !== 'likes' ? (
          <div className="px-4 py-2.5 border-b border-line animate-pulse">
            <div className="flex gap-3">
              <div className="w-10 h-10 rounded-full bg-surface flex-shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="h-4 w-24 bg-surface rounded" />
                  <div className="h-3 w-16 bg-surface rounded" />
                </div>
                <div className="space-y-2">
                  <div className="h-4 w-full bg-surface rounded" />
                  <div className="h-4 w-3/4 bg-surface rounded" />
                </div>
                <div className="flex gap-4 pt-1">
                  <div className="h-4 w-10 bg-surface rounded" />
                  <div className="h-4 w-10 bg-surface rounded" />
                  <div className="h-4 w-10 bg-surface rounded" />
                </div>
              </div>
            </div>
          </div>
        ) : displayedPosts.length > 0 ? (
          <>
            {displayedPosts.map(post => <PostCard key={post.id} post={post} currentUser={currentUser} />)}
            {activeTab !== 'likes' && posts.length > 0 && (
              <div ref={sentinelRef} className="flex items-center justify-center py-8 px-4">
                {loadingMore ? (
                  <div className="flex items-center gap-2 text-steel">
                    <Loader2 size={14} className="animate-spin" />
                    <span className="text-xs">Loading...</span>
                  </div>
                ) : !hasMore ? (
                  <div className="w-8 h-px bg-line" />
                ) : null}
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <p className="text-steel text-sm font-normal">
              {activeTab === 'likes' ? 'No liked posts yet.' :
                activeTab === 'replies' ? 'No replies yet.' :
                  activeTab === 'media' ? 'No media posts yet.' :
                    'No posts yet.'}
            </p>
          </div>
        )}
      </div>

      {showFollowModal && (
        <div className="fixed inset-0 bg-canvas/70 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in" onClick={() => setShowFollowModal(false)}>
          <div className="glass rounded-2xl w-full max-w-sm max-h-[70vh] flex flex-col shadow-pop animate-modal-pop" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b border-white/[0.08]">
              <h3 className="font-display font-bold tracking-[-0.02em] text-white">{followModalType === 'followers' ? 'Followers' : 'Following'}</h3>
              <button type="button" onClick={() => setShowFollowModal(false)} aria-label="Close" className="apple-icon-btn w-8 h-8">
                <X size={16} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {followListLoading ? (
                <div className="p-6 text-center text-steel text-sm">Loading...</div>
              ) : followList.length === 0 ? (
                <div className="p-8 text-center text-steel text-sm">No {followModalType} yet.</div>
              ) : (
                <div className="divide-y divide-line">
                  {followList.map(user => (
                    <div key={user.id} className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-navy transition">
                      <button
                        type="button"
                        onClick={() => {
                          setShowFollowModal(false);
                          navigate(`/u/${user.username}`);
                        }}
                        className="flex items-center gap-3 flex-1 min-w-0 text-left"
                      >
                        <div className="w-10 h-10 rounded-full bg-line overflow-hidden shrink-0 flex items-center justify-center text-sm font-bold text-steel">
                          {user.avatar_url ? (
                            <img src={user.avatar_url} className="w-full h-full object-cover" alt={user.username} />
                          ) : (
                            (user.username || '?').charAt(0).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-body truncate inline-flex items-center gap-1">{user.display_name || user.username}<VerificationBadge user={user} size="sm" /></p>
                          <p className="text-xs text-steel truncate">@{user.username}</p>
                        </div>
                      </button>
                      {followModalType === 'following' && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleUnfollow(user.id); }}
                          className="apple-btn-following shrink-0 h-7 px-3.5 text-xs"
                        >
                          Unfollow
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showVerificationInfo && (
        <div className="fixed inset-0 bg-canvas/70 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in" onClick={() => setShowVerificationInfo(false)}>
          <div className="glass rounded-2xl w-full max-w-xs shadow-pop animate-modal-pop" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-2">
                {verificationInfoType === 'artist' ? (
                  <svg className="w-5 h-5 text-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" /></svg>
                ) : (
                  <svg className="w-5 h-5 text-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg>
                )}
                <h3 className="font-bold text-sm text-body">
                  {verificationInfoType === 'artist' ? 'Artist Badge' : 'Verified Badge'}
                </h3>
              </div>
            </div>
            <div className="px-4 py-5 text-sm text-steel leading-relaxed">
              {verificationInfoType === 'artist' ? (
                <span>Share original art — paintings, music, design, edits — at least <strong className="font-bold text-body">5</strong> times a week to earn this badge.</span>
              ) : (
                <span>Post at least <strong className="font-bold text-body">2</strong> times a day with meaningful content to earn this badge.</span>
              )}
            </div>
            <div className="px-4 pb-4">
              <button
                type="button"
                onClick={() => setShowVerificationInfo(false)}
                className="apple-btn-white w-full h-9 text-sm"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {isEditing && (
        <EditProfileModal
          profile={profile}
          onClose={() => setIsEditing(false)}
          onUpdate={(newProfile) => setProfile(newProfile)}
        />
      )}
    </div>
  );
};

export default Profile;
