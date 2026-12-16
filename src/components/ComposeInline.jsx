import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import { Image as ImageIcon, Play, Smile, Camera, Music } from 'lucide-react';
import EmojiPicker from './EmojiPicker';
import MentionInput from './MentionInput';
import VideoPreview from './VideoPreview';
import MediaAspectPicker from './MediaAspectPicker';
import { insertPost } from '../lib/postInsert';
import { normalizeMediaAspectRatio, mediaAspectRatioStyle, isFixedMediaAspectRatio } from '../utils/aspectRatio';
import useCompose from '../hooks/useCompose';

const ComposeInline = ({ user, onPostCreated }) => {
  const [focused, setFocused] = useState(false);
  const [profileAvatar, setProfileAvatar] = useState(null);
  const [category, setCategory] = useState('');
  const [categories, setCategories] = useState([]);

  const {
    content, setContent, loading, setLoading, error, setError,
    previews, videoAttachment, setVideoAttachment,
    audioAttachment, setAudioAttachment, showEmoji, setShowEmoji,
    videoUploadProgress, mediaAspectRatio, setMediaAspectRatio,
    imageInputRef, videoInputRef, audioInputRef, cameraInputRef, emojiBtnRef,
    handleFileSelect, handleVideoSelect, handleAudioSelect,
    removeImage, handleEmojiSelect, handleCloseEmoji,
    uploadImages, uploadVideo, uploadAudio,
    sendMentionNotifications, reset,
  } = useCompose(user);

  useEffect(() => {
    if (!user?.id) return;
    supabase.from('profiles').select('avatar_url').eq('id', user.id).maybeSingle().then(({ data }) => {
      if (data?.avatar_url) setProfileAvatar(data.avatar_url);
    });
  }, [user?.id]);

  useEffect(() => {
    supabase.from('categories').select('name').order('name').then(({ data, error }) => {
      if (data && !error && data.length > 0) {
        setCategories(data.map(c => c.name));
      } else {
        setCategories(['Art & Design', 'Software Engineering', 'Philosophy', 'Creative Writing', 'Indie Hacking', 'Minimalism', 'Productivity', 'Digital Art']);
      }
    });
  }, []);

  const handlePost = useCallback(async (e) => {
    e.preventDefault();
    if (!content.trim() || !user?.id) {
      setError('Please sign in first');
      return;
    }
    setError('');
    setLoading(true);

    try {
      const imageUrls = await uploadImages();
      const videoUrl = (await uploadVideo()) || (await uploadAudio());
      const { data: postData, error: postError } = await insertPost(
        { user_id: user.id, content: content.trim(), category, image_urls: imageUrls, video_url: videoUrl, media_aspect_ratio: normalizeMediaAspectRatio(mediaAspectRatio) === 'auto' ? null : mediaAspectRatio }
      );
      if (postError) throw postError;

      await sendMentionNotifications(postData);
      if (onPostCreated) onPostCreated(postData);
      reset();
      setCategory('');
    } catch (err) {
      console.error('Error:', err);
      setError(err.message || 'Failed to post');
    }
    setLoading(false);
  }, [user, content, category, mediaAspectRatio, setError, setLoading, uploadImages, uploadVideo, uploadAudio, sendMentionNotifications, reset]);

  const handleCameraCapture = useCallback((e) => {
    handleFileSelect(e);
  }, [handleFileSelect]);

  if (!user) return null;

  return (
    <div className="mx-3 sm:mx-4 mt-3 rounded-2xl bg-surface border border-white/[0.08] shadow-card px-4 py-3.5 max-sm:bg-[#16181C]/50 max-sm:backdrop-blur-md max-sm:border-[#2F3336]">
      {error && (
        <div className="bg-red-600/10 text-red-500 px-4 py-2 rounded-lg mb-2 text-sm font-medium animate-slide-in flex items-center gap-2">
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handlePost}>
        <div className="flex gap-3">
          <div className="flex-shrink-0 mt-0.5">
            <div className="w-[38px] h-[38px] rounded-full bg-elevated flex items-center justify-center font-bold text-steel text-sm overflow-hidden ring-2 ring-accentbright/40">
              {profileAvatar ? (
                <img src={profileAvatar} className="w-full h-full object-cover" alt="Your avatar" />
              ) : (
                user?.email?.charAt(0).toUpperCase() || '?'
              )}
            </div>
          </div>

          <div className="flex-1 min-w-0">
            <MentionInput
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onCategorySelect={(catName) => setCategory(catName)}
              placeholder="What's happening?"
              className="w-full bg-transparent text-base font-normal text-body placeholder-steel outline-none resize-none min-h-[24px] max-h-[200px] leading-[1.55] overflow-y-auto"
              style={{ fontSize: '16px' }}
              maxLength={4000}
              rows={1}
            />

            {category && (
              <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                <span className="text-xs bg-accent/10 text-accentbright px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1">
                  <span>#{category}</span>
                  <button type="button" onClick={() => setCategory('')} className="hover:bg-accent/20 rounded-full p-0.5 transition-colors">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12" strokeLinecap="round" /></svg>
                  </button>
                </span>
              </div>
            )}
            {(previews.length > 0 || videoAttachment) && (
              <MediaAspectPicker value={mediaAspectRatio} onChange={setMediaAspectRatio} />
            )}

            {previews.length > 0 && (
              <div className={`mt-2 mb-2 grid gap-1.5 ${previews.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                {previews.map((preview, i) => (
                  <div
                    key={i}
                    className={`relative rounded-xl overflow-hidden border border-line ${isFixedMediaAspectRatio(mediaAspectRatio) ? 'mx-auto' : ''}`}
                    style={mediaAspectRatioStyle(mediaAspectRatio)}
                  >
                    <img
                      src={preview}
                      alt={`Preview ${i + 1}`}
                      className={isFixedMediaAspectRatio(mediaAspectRatio) ? 'w-full h-full block object-cover' : 'w-full h-32 object-cover'}
                    />
                    <button type="button" onClick={() => removeImage(i)} aria-label="Remove image"
                      className="absolute top-1.5 right-1.5 w-7 h-7 bg-black/65 hover:bg-black/85 backdrop-blur-md border border-white/20 text-white rounded-full flex items-center justify-center active:scale-90 transition-all duration-150 ease-apple z-20">
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12" strokeLinecap="round" /></svg>
                    </button>
                  </div>
                ))}
              </div>
            )}

            {videoAttachment && (
              <VideoPreview file={videoAttachment} onRemove={() => { setVideoAttachment(null); }}
                uploadProgress={videoUploadProgress} maxHeightClass="max-h-72" aspectRatio={mediaAspectRatio} />
            )}
            {audioAttachment && (
              <VideoPreview file={audioAttachment} onRemove={() => { setAudioAttachment(null); }} />
            )}

            <div className={`flex items-center justify-between ${content || focused ? 'mt-2 pt-2 border-t border-white/[0.08]' : ''}`}>
              <div className="flex items-center gap-0.5">
                <button type="button" onClick={() => imageInputRef.current?.click()}
                  className="text-accentbright hover:bg-[#1D9BF0]/15 p-2 rounded-full transition-all duration-200 ease-apple active:scale-[0.9] max-sm:w-10 max-sm:h-10 max-sm:flex max-sm:items-center max-sm:justify-center" title="Upload Images">
                  <ImageIcon size={16} strokeWidth={2} />
                </button>
                <input ref={imageInputRef} type="file" className="hidden" onChange={handleFileSelect} accept="image/*" multiple />

                <button type="button" onClick={() => cameraInputRef.current?.click()}
                  className="md:hidden text-accentbright hover:bg-[#1D9BF0]/15 p-2 rounded-full transition-all duration-200 ease-apple active:scale-[0.9] max-sm:w-10 max-sm:h-10 max-sm:flex max-sm:items-center max-sm:justify-center" title="Camera">
                  <Camera size={16} strokeWidth={2} />
                </button>
                <input ref={cameraInputRef} type="file" className="hidden" onChange={handleCameraCapture} accept="image/*" capture="environment" />

                <button type="button" onClick={() => videoInputRef.current?.click()}
                  className="text-accentbright hover:bg-[#1D9BF0]/15 p-2 rounded-full transition-all duration-200 ease-apple active:scale-[0.9] max-sm:w-10 max-sm:h-10 max-sm:flex max-sm:items-center max-sm:justify-center" title="Upload Video">
                  <Play size={16} strokeWidth={2} />
                </button>
                <input ref={videoInputRef} type="file" className="hidden" onChange={handleVideoSelect} accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" />

                <button type="button" onClick={() => audioInputRef.current?.click()}
                  className="text-accentbright hover:bg-[#1D9BF0]/15 p-2 rounded-full transition-all duration-200 ease-apple active:scale-[0.9] max-sm:w-10 max-sm:h-10 max-sm:flex max-sm:items-center max-sm:justify-center" title="Upload Audio">
                  <Music size={16} strokeWidth={2} />
                </button>
                <input ref={audioInputRef} type="file" className="hidden" onChange={handleAudioSelect} accept="audio/mp3,audio/wav,audio/ogg,audio/aac,audio/flac,audio/m4a,audio/opus" />

                <div className="relative">
                  <button ref={emojiBtnRef} type="button" onClick={() => setShowEmoji(!showEmoji)}
                    className="text-accentbright hover:bg-[#1D9BF0]/15 p-2 rounded-full transition-all duration-200 ease-apple active:scale-[0.9] max-sm:w-10 max-sm:h-10 max-sm:flex max-sm:items-center max-sm:justify-center" title="Add emoji">
                    <Smile size={16} strokeWidth={2} />
                  </button>
                  {showEmoji && <EmojiPicker onSelect={handleEmojiSelect} onClose={handleCloseEmoji} triggerRef={emojiBtnRef} />}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {content.length >= 3500 ? (
                  <span className="flex items-center gap-1.5" title={`${content.length}/4000`}>
                    <svg className="w-6 h-6 -rotate-90" viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="12" cy="12" r="10" fill="none" strokeWidth="2.5" className="stroke-white/10" />
                      <circle
                        cx="12" cy="12" r="10" fill="none" strokeWidth="2.5" strokeLinecap="round"
                        strokeDasharray={62.83}
                        strokeDashoffset={62.83 * (1 - Math.min(content.length / 4000, 1))}
                        className={content.length >= 4000 ? 'stroke-red-500' : 'stroke-[#1D9BF0]'}
                      />
                    </svg>
                    <span className="text-[11px] text-[#71767B] tabular-nums">{4000 - content.length}</span>
                  </span>
                ) : content.length > 140 && (
                  <span className="text-xs text-[#71767B] tabular-nums">{content.length}/4000</span>
                )}
                <button type="submit" disabled={loading || !content.trim()}
                  className="apple-btn-blue h-8 px-4 text-[13px]">
                  {loading ? <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" /> : 'Post'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};

export default ComposeInline;
