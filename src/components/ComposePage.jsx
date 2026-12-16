import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { X, Image as ImageIcon, ChevronLeft, Play, Smile, Camera, Music } from 'lucide-react';
import MentionInput from './MentionInput';
import VideoPreview from './VideoPreview';
import MediaAspectPicker from './MediaAspectPicker';
import { insertPost, updatePost } from '../lib/postInsert';
import { normalizeMediaAspectRatio, mediaAspectRatioStyle, isFixedMediaAspectRatio } from '../utils/aspectRatio';
import { getIsAdmin } from '../lib/admin';
import EmojiPicker from './EmojiPicker';
import useCompose from '../hooks/useCompose';

const ComposePage = ({ user }) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editPostId = searchParams.get('edit');
  const [editingPost, setEditingPost] = useState(null);
  const [category, setCategory] = useState('');
  const [categories, setCategories] = useState([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [categoryLoading, setCategoryLoading] = useState(false);
  const [profileAvatar, setProfileAvatar] = useState(null);
  const [profileName, setProfileName] = useState(null);

  const {
    content, setContent, loading, setLoading, error, setError,
    previews, setPreviews, videoAttachment, setVideoAttachment,
    audioAttachment, setAudioAttachment, showEmoji, setShowEmoji,
    videoUploadProgress, mediaAspectRatio, setMediaAspectRatio,
    imageInputRef, videoInputRef, audioInputRef, cameraInputRef, emojiBtnRef,
    handleFileSelect, handleVideoSelect, handleAudioSelect,
    removeImage, handleEmojiSelect, handleCloseEmoji,
    uploadImages, uploadVideo, uploadAudio,
    sendMentionNotifications,
  } = useCompose(user);

  useEffect(() => {
    const fetchData = async () => {
      const { data: cats, error } = await supabase.from('categories').select('id, name').order('name');
      if (cats && !error) {
        setCategories(cats);
      } else {
        setCategories(['Art & Design', 'Software Engineering', 'Philosophy', 'Creative Writing', 'Indie Hacking', 'Minimalism', 'Productivity', 'Digital Art']
          .map((name, i) => ({ id: `default-${i}`, name })));
      }
      if (user) setIsAdmin(await getIsAdmin());
    };
    fetchData();
  }, [user]);

  useEffect(() => {
    if (!user?.id) return;
    supabase.from('profiles').select('avatar_url, display_name').eq('id', user.id).maybeSingle().then(({ data }) => {
      if (data) {
        if (data.avatar_url) setProfileAvatar(data.avatar_url);
        if (data.display_name) setProfileName(data.display_name);
      }
    });
  }, [user?.id]);

  useEffect(() => {
    if (editPostId && user) {
      supabase.from('posts').select('*').eq('id', editPostId).single().then(({ data }) => {
        if (data && data.user_id === user.id) {
          setEditingPost(data);
          setContent(data.content);
          setCategory(data.category || '');
          if (data.image_urls?.length > 0) {
            setPreviews(data.image_urls);
          }
          if (data.video_url) setVideoAttachment(data.video_url);
          setMediaAspectRatio(normalizeMediaAspectRatio(data.media_aspect_ratio));
        } else {
          navigate('/compose');
        }
      });
    }
  }, [editPostId, user]);

  const addCategory = async () => {
    if (!newCategory.trim()) return;
    setCategoryLoading(true);
    const { data, error } = await supabase.from('categories').insert({ name: newCategory.trim() }).select().single();
    if (!error && data) {
      setCategories(prev => [...prev, { id: data.id, name: data.name }]);
      setCategory(newCategory.trim());
    }
    setNewCategory('');
    setCategoryLoading(false);
  };

  const deleteCategory = async (catId, catName) => {
    if (!window.confirm(`Delete "${catName}"? Existing posts with this category won't be affected.`)) return;
    await supabase.from('categories').delete().eq('id', catId);
    setCategories(prev => prev.filter(c => c.id !== catId));
    if (category === catName) setCategory('');
  };

  const handlePost = useCallback(async (e) => {
    e.preventDefault();
    if (!content.trim() || !user?.id) {
      setError('You must be logged in to share a Kwan.');
      return;
    }
    setLoading(true);
    setError('');

    try {
      let imageUrls = [];
      let videoUrl = null;

      if (editingPost) {
        const existingImages = previews.filter(p => typeof p === 'string' && p.startsWith('http'));
        imageUrls = [...existingImages, ...(await uploadImages())];

        if (videoAttachment instanceof File) {
          videoUrl = await uploadVideo();
        } else if (typeof videoAttachment === 'string') {
          videoUrl = videoAttachment;
        }

        const { error } = await updatePost(editingPost.id, {
          content: content.trim(), category,
          media_aspect_ratio: normalizeMediaAspectRatio(mediaAspectRatio) === 'auto' ? null : mediaAspectRatio,
        });
        if (error) throw error;
        window.location.href = `/post/${editingPost.id}`;
      } else {
        imageUrls = await uploadImages();
        videoUrl = (await uploadVideo()) || (await uploadAudio());

        const { data: postData, error: postError } = await insertPost(
          { user_id: user.id, content: content.trim(), category, image_urls: imageUrls, video_url: videoUrl, media_aspect_ratio: normalizeMediaAspectRatio(mediaAspectRatio) === 'auto' ? null : mediaAspectRatio }
        );
        if (postError) throw postError;

        await sendMentionNotifications(postData);
        navigate('/', { state: { newPost: postData } });
      }
    } catch (err) {
      console.error('Error:', err);
      setError(err.message || 'The universe refused this Kwan. Try again.');
    }
    setLoading(false);
  }, [user, content, category, editingPost, previews, videoAttachment, mediaAspectRatio, setError, setLoading, uploadImages, uploadVideo, uploadAudio, sendMentionNotifications, navigate]);

  return (
    <div className="min-h-screen bg-canvas animate-slide-in flex flex-col">
      <header className="sticky top-0 z-50 bg-[#0E121B]/80 backdrop-blur-xl border-b border-line">
        <div className="flex items-center justify-between px-4 h-[53px]">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => navigate(-1)} aria-label="Go back" className="apple-icon-btn w-8 h-8 -ml-1">
              <ChevronLeft size={18} strokeWidth={2.2} />
            </button>
            <h2 className="font-display text-lg font-bold tracking-[-0.02em] text-white">{editingPost ? 'Edit post' : 'Post'}</h2>
          </div>
          <button onClick={handlePost} disabled={loading || !content.trim()}
            className="apple-btn-blue h-8 px-4 text-[13px]">
            {loading ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <>{editingPost ? 'Save' : 'Post'}</>}
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto mx-3 sm:mx-4 mt-3 mb-3 h-fit rounded-2xl bg-surface border border-white/[0.08] shadow-card p-4">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-8 h-8 rounded-full bg-elevated flex items-center justify-center font-bold text-steel text-xs overflow-hidden shrink-0 ring-2 ring-accentbright/40">
            {profileAvatar ? (
              <img src={profileAvatar} className="w-full h-full object-cover" alt="" />
            ) : user?.email?.charAt(0).toUpperCase() || '?'}
          </div>
          <span className="font-display text-sm font-bold tracking-[-0.02em] text-white">{profileName || user?.email?.split('@')[0] || 'Unknown'}</span>
        </div>
        {error && (
          <div className="bg-danger/10 text-danger px-3 py-2 rounded-lg mb-3 text-sm flex items-center justify-between animate-slide-in">
            <p>{error}</p>
            <button onClick={() => setError('')} className="p-1 hover:bg-surface rounded-full transition shrink-0"><X size={14} /></button>
          </div>
        )}

        <MentionInput type="textarea" value={content} onChange={(e) => setContent(e.target.value)}
          onCategorySelect={(catName) => setCategory(catName)}
          placeholder="What's happening?"
          className="w-full bg-transparent text-base font-normal outline-none resize-none min-h-[100px] placeholder-steel text-body leading-[1.55] overflow-y-auto"
          style={{ fontSize: '16px' }} required maxLength={4000} />

        <div className="flex items-center justify-between mt-2">
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => imageInputRef.current?.click()}
              className="p-1.5 hover:bg-accent/10 rounded-full transition text-steel hover:text-accentbright">
              <ImageIcon size={16} />
            </button>
            <button type="button" onClick={() => videoInputRef.current?.click()}
              className="p-1.5 hover:bg-accent/10 rounded-full transition text-steel hover:text-accentbright">
              <Play size={16} />
            </button>
            <button type="button" onClick={() => audioInputRef.current?.click()}
              className="p-1.5 hover:bg-accent/10 rounded-full transition text-steel hover:text-accentbright" title="Upload Audio">
              <Music size={16} />
            </button>
            <div className="relative">
              <button ref={emojiBtnRef} type="button" onClick={() => setShowEmoji(!showEmoji)}
                className="p-1.5 hover:bg-accent/10 rounded-full transition text-steel hover:text-accentbright" title="Add emoji">
                <Smile size={16} />
              </button>
              {showEmoji && <EmojiPicker onSelect={handleEmojiSelect} onClose={handleCloseEmoji} triggerRef={emojiBtnRef} />}
            </div>
            <button type="button" onClick={() => cameraInputRef.current?.click()}
              className="sm:hidden p-1.5 hover:bg-accent/10 rounded-full transition text-steel hover:text-accentbright" title="Take photo">
              <Camera size={16} />
            </button>
          </div>
          {content.length > 0 && <span className="text-xs text-steel">{content.length}/4000</span>}
        </div>

            {(previews.length > 0 || videoAttachment) && (
              <MediaAspectPicker value={mediaAspectRatio} onChange={setMediaAspectRatio} />
            )}

            {previews.length > 0 && (
              <div className={`mt-2 grid gap-2 ${previews.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                {previews.map((preview, i) => (
                  <div
                    key={i}
                    className={`relative group/preview rounded-xl overflow-hidden border border-white/[0.06] ${isFixedMediaAspectRatio(mediaAspectRatio) ? 'mx-auto' : ''}`}
                    style={mediaAspectRatioStyle(mediaAspectRatio)}
                  >
                    <img
                      src={preview}
                      alt={`Attachment ${i+1}`}
                      className={isFixedMediaAspectRatio(mediaAspectRatio) ? 'w-full h-full block object-cover' : 'w-full h-48 object-cover'}
                    />
                    <button type="button" onClick={() => removeImage(i)} aria-label="Remove image"
                      className="absolute top-2 right-2 w-7 h-7 bg-black/65 hover:bg-black/85 backdrop-blur-md border border-white/20 text-white rounded-full flex items-center justify-center active:scale-90 transition-all duration-150 ease-apple">
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}

        {videoAttachment && (
          <VideoPreview file={videoAttachment} onRemove={() => { setVideoAttachment(null); }}
            uploadProgress={videoUploadProgress} maxHeightClass="max-h-[70vh]" aspectRatio={mediaAspectRatio} />
        )}
        {audioAttachment && (
          <VideoPreview file={audioAttachment} onRemove={() => { setAudioAttachment(null); }} />
        )}
      </div>

      <input ref={imageInputRef} type="file" className="hidden" accept="image/*" multiple onChange={handleFileSelect} />
      <input ref={videoInputRef} type="file" className="hidden" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" onChange={handleVideoSelect} />
      <input ref={audioInputRef} type="file" className="hidden" accept="audio/mp3,audio/wav,audio/ogg,audio/aac,audio/flac,audio/m4a,audio/opus" onChange={handleAudioSelect} />
      <input ref={cameraInputRef} type="file" className="hidden" accept="image/*" capture="environment" onChange={handleFileSelect} />
    </div>
  );
};

export default ComposePage;
