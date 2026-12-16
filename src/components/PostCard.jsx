import { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import { Heart, MessageCircle, Share, Send, Repeat, Edit, Trash2, ChevronLeft, ChevronRight, ShieldAlert, Bookmark } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { Link, useNavigate } from 'react-router-dom';
import { useBookmarks } from '../hooks/useBookmarks';
import { isEmbedUrl } from '../utils/embedPatterns';
import EmbedPreview from './EmbedPreview';
import VideoPreview from './VideoPreview';
import MentionInput from './MentionInput';
import VerificationBadge from './VerificationBadge';
import { getIsAdmin } from '../lib/admin';
import { insertPost } from '../lib/postInsert';
import { normalizeMediaAspectRatio, mediaAspectRatioStyle } from '../utils/aspectRatio';

const PostCard = ({ post, currentUser }) => {
  const navigate = useNavigate();
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [pop, setPop] = useState(false);
  const [repostPop, setRepostPop] = useState(false);
  const [commentCount, setCommentCount] = useState(0);
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [loadingComment, setLoadingComment] = useState(false);
  const [showToast, setShowToast] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reposted, setReposted] = useState(false);
  const actionLock = useRef({ like: false, comment: false });
  const { isBookmarked, toggleBookmark } = useBookmarks(currentUser);
  const isAuthor = currentUser?.id === post.user_id;
  const [isAdmin, setIsAdmin] = useState(false);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);

  const scrollContainerRef = useRef(null);

  // Sync carousel scroll position with currentImageIndex
  useEffect(() => {
    if (!scrollContainerRef.current) return;
    const container = scrollContainerRef.current;
    const itemWidth = container.offsetWidth;
    container.scrollTo({ left: itemWidth * currentImageIndex, behavior: 'smooth' });
  }, [currentImageIndex]);

  useEffect(() => {
    if (currentUser) {
      checkLiked();
      fetchCommentCount();
      getIsAdmin().then(setIsAdmin);
    }
    if (showComments) loadComments();
  }, [showComments, currentUser]);

  // Real-time likes
  useEffect(() => {
    if (!post.id) return;

    const topic = `realtime:post-likes-${post.id}`;
    const channels = supabase.getChannels();
    const idx = channels.findIndex(c => c.topic === topic);
    if (idx !== -1) channels.splice(idx, 1);

    const channel = supabase.channel(`post-likes-${post.id}`)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'likes', filter: `post_id=eq.${post.id}` },
        (payload) => {
          if (currentUser && payload.new.user_id === currentUser.id) return;
          setLikeCount(prev => prev + 1);
        }
      )
      .on('postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'likes', filter: `post_id=eq.${post.id}` },
        (payload) => {
          if (currentUser && payload.old.user_id === currentUser.id) return;
          setLikeCount(prev => Math.max(prev - 1, 0));
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [post.id, currentUser?.id]);

  // Real-time comments (only active when comments are visible)
  useEffect(() => {
    if (!post.id || !showComments) return;

    const topic = `realtime:post-comments-${post.id}`;
    const channels = supabase.getChannels();
    const idx = channels.findIndex(c => c.topic === topic);
    if (idx !== -1) channels.splice(idx, 1);

    const channel = supabase.channel(`post-comments-${post.id}`)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'comments', filter: `post_id=eq.${post.id}` },
        async (payload) => {
          if (currentUser && payload.new.user_id === currentUser.id) return;
          const { data: profileData } = await supabase
            .from('profiles').select('*').eq('id', payload.new.user_id).maybeSingle();
          setComments(prev => [...prev, { ...payload.new, profiles: profileData }]);
          setCommentCount(prev => prev + 1);
        }
      )
      .on('postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'comments', filter: `post_id=eq.${post.id}` },
        (payload) => {
          setComments(prev => prev.filter(c => c.id !== payload.old.id));
          setCommentCount(prev => Math.max(prev - 1, 0));
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [post.id, currentUser?.id, showComments]);

  const checkLiked = async () => {
    if (!currentUser) return;
    const { data } = await supabase
      .from('likes')
      .select('*')
      .eq('post_id', post.id)
      .eq('user_id', currentUser.id)
      .maybeSingle();
    if (data) setLiked(true);

    const { count } = await supabase
      .from('likes')
      .select('*', { count: 'exact', head: true })
      .eq('post_id', post.id);
    setLikeCount(count || 0);

    // Check if user reposted (content-based check)
    if (currentUser && post.profiles?.username) {
      const repostPrefix = `↻ Reposted from @${post.profiles.username}`;
      const { data: repostData } = await supabase
        .from('posts')
        .select('*')
        .eq('user_id', currentUser.id)
        .like('content', `${repostPrefix}%`)
        .maybeSingle();
      if (repostData) setReposted(true);
    }
  };

  const fetchCommentCount = async () => {
    if (!post.id) return;
    const { count } = await supabase
      .from('comments')
      .select('*', { count: 'exact', head: true })
      .eq('post_id', post.id);
    setCommentCount(count || 0);
  };

  const loadComments = async () => {
    const { data } = await supabase
      .from('comments')
      .select('*, profiles!user_id(*)')
      .eq('post_id', post.id)
      .order('created_at', { ascending: true });
    if (data) setComments(data);
  };

  const handleLike = async () => {
    if (!currentUser || actionLock.current.like) return;
    actionLock.current.like = true;
    const isLiking = !liked;
    setLiked(isLiking);
    setLikeCount(prev => prev + (isLiking ? 1 : -1));
    if (isLiking) {
      setPop(true);
      setTimeout(() => setPop(false), 300);
      await supabase.from('likes').insert([{ post_id: post.id, user_id: currentUser.id }]);
    } else {
      await supabase.from('likes').delete().match({ post_id: post.id, user_id: currentUser.id });
    }
    setTimeout(() => { actionLock.current.like = false; }, 1000);
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/post/${post.id}`;
    await navigator.clipboard.writeText(url);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 2000);
  };

  const handleComment = async (e) => {
    e.preventDefault();
    if (!newComment.trim() || !currentUser || actionLock.current.comment) return;
    actionLock.current.comment = true;
    setLoadingComment(true);

    const { data, error } = await supabase.from('comments').insert({
      post_id: post.id,
      user_id: currentUser.id,
      content: newComment.trim()
    }).select().single();

    if (!error) {
      setNewComment('');
      loadComments();
      setCommentCount(prev => prev + 1);
    }
    setLoadingComment(false);
    setTimeout(() => { actionLock.current.comment = false; }, 1000);
  };

  const handleDelete = async () => {
    const msg = isAdmin && !isAuthor
      ? 'Delete this post as admin? This cannot be undone.'
      : 'Delete this Kwan? This cannot be undone.';
    if (!window.confirm(msg)) return;
    setDeleting(true);

    try {
      // Manually delete related records to avoid foreign key constraints (if no cascade)
      await supabase.from('likes').delete().eq('post_id', post.id);
      await supabase.from('comments').delete().eq('post_id', post.id);
      await supabase.from('notifications').delete().eq('post_id', post.id);

      const { error } = await supabase.from('posts').delete().eq('id', post.id);
      if (error) throw error;

      window.location.href = '/';
    } catch (err) {
      console.error("Delete error:", err);
      alert('Failed to delete post: ' + err.message);
      setDeleting(false);
    }
  };

  const handleDeleteComment = async (commentId, commentUserId) => {
    if (commentUserId !== currentUser?.id) return;
    if (!window.confirm('Delete this comment?')) return;

    const { error } = await supabase.from('comments').delete().eq('id', commentId);
    if (!error) {
      setComments(prev => prev.filter(c => c.id !== commentId));
      setCommentCount(prev => Math.max(prev - 1, 0));
    }
  };

  const handleEdit = () => {
    navigate(`/compose?edit=${post.id}`);
  };

  const handleRepost = async () => {
    if (!currentUser || !post.profiles?.username) return;

    const repostPrefix = `↻ Reposted from @${post.profiles.username}`;

    if (reposted) {
      // Find and delete existing repost by content prefix
      const { data: existingRepost } = await supabase
        .from('posts')
        .select('*')
        .eq('user_id', currentUser.id)
        .like('content', `${repostPrefix}%`)
        .maybeSingle();

      if (existingRepost) {
        await supabase.from('posts').delete().eq('id', existingRepost.id);
      }
      setReposted(false);
    } else {
      // Create repost with copied content
      const { data: newPost, error: repostError } = await insertPost({
        user_id: currentUser.id,
        content: `${repostPrefix}:\n\n${post.content}`,
        image_urls: post.image_urls || [],
        video_url: post.video_url || null,
        media_aspect_ratio: normalizeMediaAspectRatio(post.media_aspect_ratio) === 'auto' ? null : post.media_aspect_ratio,
        category: post.category
      });

      if (!repostError && newPost && post.user_id !== currentUser.id) {
        await supabase.from('notifications').insert({
          user_id: post.user_id,
          actor_id: currentUser.id,
          type: 'repost',
          post_id: newPost.id
        });
      }

      setReposted(true);
      setRepostPop(true);
      setTimeout(() => setRepostPop(false), 400);
    }
  };

  const extractHashtags = (text) => {
    const matches = text.match(/#(\w+)/g);
    return matches ? [...new Set(matches)] : [];
  };

  const renderContent = (text) => {
    let processed = text;
    const mentionRegex = /(^|\s)@(\w+)/g;
    processed = processed.replace(mentionRegex, (match, prefix, username) => {
      if (username === 'Lkwan_official') return `${prefix}[@${username}](/u/zakariaelqannaa_0396c6cd)`;
      return `${prefix}[@${username}](/u/${username})`;
    });
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    processed = processed.replace(urlRegex, (url) => {
      if (isEmbedUrl(url)) return '';
      return `[${url}](${url})`;
    });
    return processed;
  };

  const renderCommentText = (text) => {
    const parts = text.split(/(@\w+)/g);
    return parts.map((part, i) => {
      if (part.startsWith('@')) {
        const username = part.slice(1);
        const linkUser = username === 'Lkwan_official' ? 'zakariaelqannaa_0396c6cd' : username;
        return (
          <Link key={i} to={`/u/${linkUser}`} className="text-accentbright font-semibold hover:bg-accent/10 px-0.5 rounded-md transition-colors">
            {part}
          </Link>
        );
      }
      return <span key={i}>{part}</span>;
    });
  };

  const renderMedia = () => {
    const images = post.image_urls || (post.image_url ? [post.image_url] : []);
    if (!post.video_url && images.length === 0) return null;
    const mediaRatio = normalizeMediaAspectRatio(post.media_aspect_ratio);
    const hasFixedRatio = mediaRatio !== 'auto';

    return (
      <div className={post.video_url ? 'mb-3' : 'mb-3 rounded-xl overflow-hidden border border-white/[0.06] relative'}>
        {post.video_url && (
          <VideoPreview file={post.video_url} aspectRatio={mediaRatio} maxHeightClass="max-h-[400px] sm:max-h-[600px]" />
        )}

        {!post.video_url && images.length > 0 && (
          <div className="relative">
            <div className="flex overflow-x-hidden" ref={scrollContainerRef}>
              {images.map((url, i) => (
                <div key={i} className="w-full flex-shrink-0">
                  {hasFixedRatio ? (
                    <div
                      className="relative mx-auto overflow-hidden"
                      style={mediaAspectRatioStyle(mediaRatio)}
                    >
                      <img
                        src={url}
                        alt={`Post image ${i + 1}`}
                        className="absolute inset-0 w-full h-full block object-cover"
                      />
                    </div>
                  ) : (
                    <img src={url} alt={`Post image ${i + 1}`} className="w-full h-auto object-cover max-h-[400px] sm:max-h-[600px]" />
                  )}
                </div>
              ))}
            </div>

            {images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setCurrentImageIndex(prev => Math.max(0, prev - 1))}
                  aria-label="Previous image"
                  className={`absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 bg-black/65 backdrop-blur-md border border-white/20 text-white rounded-full flex items-center justify-center hover:bg-black/85 active:scale-90 transition-all duration-150 ease-apple ${currentImageIndex === 0 ? 'opacity-30 cursor-not-allowed' : ''}`}
                  disabled={currentImageIndex === 0}
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentImageIndex(prev => Math.min(images.length - 1, prev + 1))}
                  aria-label="Next image"
                  className={`absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 bg-black/65 backdrop-blur-md border border-white/20 text-white rounded-full flex items-center justify-center hover:bg-black/85 active:scale-90 transition-all duration-150 ease-apple ${currentImageIndex === images.length - 1 ? 'opacity-30 cursor-not-allowed' : ''}`}
                  disabled={currentImageIndex === images.length - 1}
                >
                  <ChevronRight size={15} />
                </button>

                <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1.5">
                  {images.map((_, i) => (
                    <div key={i} className={`w-1.5 h-1.5 rounded-full transition-all ${i === currentImageIndex ? 'bg-white' : 'bg-white/40'}`} />
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  const profile = post.profiles || {};
  const hashtags = extractHashtags(post.content || '');

  return (
    <article className="mx-0 sm:mx-4 mt-0 sm:mt-3 rounded-none sm:rounded-2xl bg-surface/90 hover:bg-raised border-y sm:border border-white/[0.07] hover:border-white/[0.12] shadow-none sm:shadow-card p-4 transition-all duration-200 ease-expo relative group/card">
      {/* Repost label */}
      {post.content?.startsWith('↻ Reposted from') && (
        <div className="text-xs text-steel font-medium flex items-center gap-2 mb-1 ml-12">
          <Repeat size={14} /> Reposted
        </div>
      )}

      <div className="flex gap-3 relative z-10">
        <Link to={`/u/${profile.username}`} className="flex-shrink-0">
          <div className="w-10 h-10 rounded-full bg-elevated overflow-hidden flex items-center justify-center font-bold text-steel text-sm shrink-0 ring-2 ring-accentbright/30">
            {profile.avatar_url ? (
              <img src={profile.avatar_url} alt={profile.username} className="w-full h-full object-cover" />
            ) : (
              profile.username?.charAt(0).toUpperCase() || '?'
            )}
          </div>
        </Link>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1 text-[13px] mb-0">
            <Link to={`/u/${profile.username}`} className="font-display font-bold tracking-[-0.02em] text-white hover:underline truncate max-w-[150px] sm:max-w-[220px] inline-flex items-center gap-1">{profile.display_name || profile.username || 'Unknown'}</Link>
            <VerificationBadge user={profile} size="sm" />

            {/* Post actions - author or admin */}
            {(isAuthor || isAdmin) && (
              <div className="flex items-center gap-1 ml-auto opacity-0 group-hover/card:opacity-100 transition-opacity duration-150 shrink-0">
                {isAuthor && (
                  <button
                    type="button"
                    onClick={handleEdit}
                    className="p-1 text-steel hover:text-accent rounded transition-colors"
                    title="Edit"
                  >
                    <Edit size={14} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleting}
                  className="p-1 text-steel hover:text-red-500 rounded transition-colors"
                  title={isAdmin && !isAuthor ? 'Delete (Admin)' : 'Delete'}
                >
                  <Trash2 size={14} />
                </button>
                {isAdmin && !isAuthor && (
                  <span className="text-danger text-[11px] font-medium flex items-center gap-0.5" title="Moderator">
                    <ShieldAlert size={12} />
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 text-[11px] text-steel leading-tight">
            <span className="truncate min-w-0 flex-1">@{profile.username}</span>
            <span className="whitespace-nowrap ml-auto tabular-nums">{new Date(post.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
            {post.is_edited && <span>(edited)</span>}

          </div>

          <div className="text-[15px] leading-[1.55] font-normal text-body mb-3 break-words overflow-wrap-anywhere whitespace-pre-wrap">
            <ReactMarkdown
              rehypePlugins={[rehypeSanitize]}
              components={{
                a: ({ node, ...props }) => {
                  const isMention = props.children?.toString().startsWith('@');
                  if (isMention) {
                    return <Link to={props.href} className="text-accentbright font-semibold hover:bg-accent/10 px-1 rounded-md transition-colors break-all">{props.children}</Link>;
                  }
                  return <a {...props} className="text-accentbright hover:underline inline-flex items-center gap-0.5 break-all" target="_blank" rel="noopener noreferrer" />;
                },
                img: ({ ...props }) => <img {...props} className="max-w-full h-auto rounded-xl" />,
                pre: ({ ...props }) => <pre {...props} className="overflow-x-auto text-xs sm:text-sm" />,
                code: ({ ...props }) => <code {...props} className="break-all" />
              }}
            >
              {renderContent(post.content)}
            </ReactMarkdown>
          </div>

          {renderMedia()}

          {hashtags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-3">
              {hashtags.map(tag => (
                <Link
                  key={tag}
                  to={`/explore?search=${encodeURIComponent(tag)}`}
                  className="text-xs text-steel bg-white/[0.04] border border-white/[0.08] hover:bg-white/[0.09] hover:text-white rounded-full px-2.5 py-0.5 transition-all duration-150 ease-expo active:scale-[0.96]"
                >
                  {tag}
                </Link>
              ))}
            </div>
          )}

          {/* Embed preview — mobile-safe wrapper prevents overflow clipping */}
          <div className="w-full max-w-full min-w-0">
            <EmbedPreview content={post.content} />
          </div>

          <div className="flex items-center justify-between mt-1">
            <button
              type="button"
              onClick={() => setShowComments(!showComments)}
              className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 -ml-1 min-h-[40px] min-w-[40px] rounded-full transition-all duration-150 ease-expo active:scale-90 ${showComments
                ? 'text-accent bg-accent/10'
                : 'text-steel hover:text-accent hover:bg-accent/10'
                }`}
            >
              <MessageCircle size={15} strokeWidth={1.5} />
              <span className="text-[11px] tabular-nums">{commentCount > 0 ? commentCount : ''}</span>
            </button>

            <button
              type="button"
              onClick={handleRepost}
              className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 min-h-[40px] min-w-[40px] rounded-full transition-all duration-150 ease-expo active:scale-90 ${reposted
                ? 'text-good bg-good/10'
                : 'text-steel hover:text-good hover:bg-good/10'
                }`}
            >
              <Repeat size={15} strokeWidth={1.5} className={repostPop ? 'animate-repost-pulse' : ''} />
            </button>

            <button
              type="button"
              onClick={handleLike}
              className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 min-h-[40px] min-w-[40px] rounded-full transition-all duration-150 ease-expo active:scale-90 ${liked
                ? 'text-danger bg-danger/10'
                : 'text-steel hover:text-danger hover:bg-danger/10'
                }`}
            >
              <Heart size={15} strokeWidth={liked ? 2 : 1.5} fill={liked ? 'currentColor' : 'none'} className={pop ? 'animate-heart-pop' : ''} />
              <span className="text-[11px] tabular-nums">{likeCount > 0 ? likeCount : ''}</span>
            </button>

            <button
              type="button"
              onClick={() => toggleBookmark(post.id)}
              className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 min-h-[40px] min-w-[40px] rounded-full transition-all duration-150 ease-expo active:scale-90 ${isBookmarked(post.id)
                ? 'text-accent bg-accent/10'
                : 'text-steel hover:text-accent hover:bg-accent/10'
                }`}
            >
              <Bookmark size={15} strokeWidth={isBookmarked(post.id) ? 2 : 1.5} fill={isBookmarked(post.id) ? 'currentColor' : 'none'} />
            </button>

            <button
              type="button"
              onClick={handleShare}
              className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 min-h-[40px] min-w-[40px] rounded-full text-steel hover:text-accentbright hover:bg-accent/10 transition-all duration-150 ease-expo active:scale-90"
            >
              <Share size={15} strokeWidth={1.5} />
            </button>
          </div>

          {showComments && (
            <div className="mt-4 pt-4 border-t border-white/[0.08] animate-slide-in">
              {currentUser && (
                <form onSubmit={handleComment} className="flex gap-3 mb-4">
                  <MentionInput
                    type="input"
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder="Post your reply"
                    className="flex-1 px-4 py-2 bg-white/[0.04] border border-white/[0.08] rounded-full text-[15px] font-normal text-body placeholder-steel focus:border-accentbright/60 outline-none transition-all duration-150 ease-expo"
                    style={{ fontSize: '16px' }}
                  />
                  <button
                    type="submit"
                    disabled={loadingComment || !newComment.trim()}
                    aria-label="Send reply"
                    className="apple-btn-blue h-10 px-4 text-sm"
                  >
                    <Send size={15} strokeWidth={2} />
                  </button>
                </form>
              )}

              <div className="space-y-4">
                {comments.map(comment => (
                  <div key={comment.id} className="flex gap-3 group/comment animate-slide-in">
                    <Link to={`/u/${comment.profiles?.username}`} className="flex-shrink-0">
                      <div className="w-8 h-8 rounded-full bg-line flex items-center justify-center text-xs font-bold text-steel overflow-hidden shrink-0">
                        {comment.profiles?.avatar_url ? <img src={comment.profiles.avatar_url} className="w-full h-full object-cover" alt={comment?.profiles?.username || 'Avatar'} /> : comment.profiles?.username?.charAt(0).toUpperCase() || '?'}
                      </div>
                    </Link>
                    <div className="flex-1">
                      <div className="flex items-center gap-1 mb-0.5">
                        <Link to={`/u/${comment.profiles?.username}`} className="font-bold text-sm text-body hover:underline">{comment.profiles?.display_name || comment.profiles?.username}</Link>
                        <VerificationBadge user={comment.profiles} size="sm" />
                        <span className="text-[13px] text-steel">{new Date(comment.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                        {currentUser?.id === comment.user_id && (
                          <button
                            onClick={() => handleDeleteComment(comment.id, comment.user_id)}
                            className="ml-auto p-1 text-steel hover:text-red-500 rounded transition-opacity opacity-0 group-hover/comment:opacity-100"
                            title="Delete comment"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                      <p className="text-[15px] text-body font-normal leading-relaxed">{renderCommentText(comment.content)}</p>
                    </div>
                  </div>
                ))}
                {comments.length === 0 && (
                  <div className="text-center py-6">
                    <p className="text-sm text-steel font-normal">No comments yet.</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {showToast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 bg-accent-grad text-white shadow-glow px-4 py-2 rounded-full text-sm font-semibold animate-fade-in z-50">
          Link copied
        </div>
      )}
    </article>
  );
};

export default PostCard;
