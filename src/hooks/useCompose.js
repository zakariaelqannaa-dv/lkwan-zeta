import { useState, useRef, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import { compressImage } from '../utils/imageCompression';
import { compressVideo } from '../utils/videoCompression';
import { uploadWithValidation } from '../lib/uploadWithValidation';

export default function useCompose(user) {
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [videoAttachment, setVideoAttachment] = useState(null);
  const [audioAttachment, setAudioAttachment] = useState(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [videoUploadProgress, setVideoUploadProgress] = useState(0);
  // Display frame for attached media: 'auto' (natural) or one of
  // '9:16' | '1:1' | '4:6' | '16:9' (see utils/aspectRatio).
  const [mediaAspectRatio, setMediaAspectRatio] = useState('auto');

  const imageInputRef = useRef();
  const videoInputRef = useRef();
  const audioInputRef = useRef();
  const cameraInputRef = useRef();
  const emojiBtnRef = useRef();

  const handleFileSelect = useCallback(async (e) => {
    const files = Array.from(e.target.files).slice(0, 4);
    const processedFiles = [];
    for (let f of files) {
      if (f.size > 20 * 1024 * 1024) {
        setError('Each image must be under 20MB');
        continue;
      }
      try {
        const compressed = await compressImage(f);
        processedFiles.push(compressed);
      } catch (err) {
        console.error('Compression failed:', err);
        processedFiles.push(f);
      }
    }
    setAttachments(prev => [...prev.filter(p => typeof p === 'string'), ...processedFiles]);
    setPreviews(prev => [...prev.filter(p => typeof p === 'string'), ...processedFiles.map(f => URL.createObjectURL(f))]);
  }, []);

  const handleVideoSelect = useCallback((e) => {
    const file = e.target.files[0];
    if (!file) return;

    // .mov (e.g. iPhone videos) is accepted here and converted to a small
    // MP4 in uploadVideo() before anything reaches Supabase Storage.
    // Accept by extension OR by MIME type, so odd filenames (uppercase
    // ".MOV", trailing spaces, missing/extra extensions from phone
    // transfers) don't get rejected when the browser knows it's a video.
    const ext = (file.name.split('.').pop() || '').trim().toLowerCase();
    const videoExts = ['mp4', 'webm', 'mov'];
    const videoMimes = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-quicktime'];
    if (!videoExts.includes(ext) && !videoMimes.includes(file.type)) {
      setError(`Unsupported format (.${ext}). Use MP4, WebM or MOV.`);
      e.target.value = '';
      return;
    }

    // Some browsers leave file.type empty for .mov, so only reject a
    // clearly non-video type when one is actually provided.
    if (file.type && !file.type.startsWith('video/') && file.type !== 'application/octet-stream') {
      setError('Unsupported video codec. Use MP4, WebM or MOV.');
      e.target.value = '';
      return;
    }

    // The picked file may be much larger than 20MB (raw 4K .mov often is):
    // it gets compressed to under 20MB in the browser before upload.
    // The cap here only guards against files too big to transcode in-page.
    if (file.size > 200 * 1024 * 1024) {
      setError('Video must be under 200MB');
      e.target.value = '';
      return;
    }

    setVideoAttachment(file);
    e.target.value = '';
  }, []);

  const handleAudioSelect = useCallback((e) => {
    const file = e.target.files[0];
    if (!file) return;

    const ext = file.name.split('.').pop().toLowerCase();
    if (!['mp3', 'wav', 'ogg', 'aac', 'flac', 'm4a', 'opus'].includes(ext)) {
      setError(`Unsupported audio format (.${ext}). Use MP3, WAV, or OGG.`);
      e.target.value = '';
      return;
    }

    if (!file.type.startsWith('audio/')) {
      setError('Unsupported audio codec.');
      e.target.value = '';
      return;
    }

    if (file.size > 20 * 1024 * 1024) {
      setError('Audio must be under 20MB');
      e.target.value = '';
      return;
    }

    setVideoAttachment(null);
    setAudioAttachment(file);
    e.target.value = '';
  }, []);

  const removeImage = useCallback((index) => {
    setPreviews(prev => prev.filter((_, i) => i !== index));
    setAttachments(prev => prev.filter((_, i) => i !== index));
  }, []);

  const handleEmojiSelect = useCallback((emoji) => {
    setContent(prev => prev + emoji);
    setShowEmoji(false);
  }, []);

  const handleCloseEmoji = useCallback(() => {
    setShowEmoji(false);
  }, []);

  const uploadImages = useCallback(async (existingImages = []) => {
    const urls = [...existingImages];
    for (const file of attachments) {
      if (file instanceof File) {
        const fileExt = file.name.split('.').pop();
        const fileName = `${Date.now()}_${Math.random().toString(36).slice(2)}.${fileExt}`;
        const filePath = `post_images/${user.id}/${fileName}`;
        const { error: uploadError } = await uploadWithValidation(file, filePath);
        if (uploadError) throw uploadError;
        const { data: urlData } = supabase.storage.from('media').getPublicUrl(filePath);
        urls.push(urlData.publicUrl);
      }
    }
    return urls;
  }, [user, attachments]);

  const uploadVideo = useCallback(async () => {
    if (!videoAttachment) return null;
    if (typeof videoAttachment === 'string') return videoAttachment;

    let videoToUpload = videoAttachment;
    const isMov = videoAttachment.name.toLowerCase().endsWith('.mov') || videoAttachment.type === 'video/quicktime';
    try {
      // Compression is the first ~70% of the progress bar, upload the rest.
      videoToUpload = await compressVideo(videoAttachment, {
        onProgress: (pct) => setVideoUploadProgress(Math.round(pct * 0.7)),
      });
    } catch (err) {
      // A .mov that fails to convert must not be uploaded as-is: browsers
      // can't play it and it would waste Supabase Storage space.
      if (isMov) {
        const detail = err?.message ? ` (${err.message})` : '';
        throw new Error(`Could not convert this .mov video${detail}. Try a shorter clip, or trim/export it as MP4 and retry.`);
      }
      console.error('Video compression failed, uploading original:', err);
    }
    if (videoToUpload.size > 20 * 1024 * 1024) {
      throw new Error('This video is still over 20MB after compression. Try a shorter clip.');
    }
    const fileExt = videoToUpload.name.split('.').pop();
    const fileName = `${Date.now()}_${Math.random().toString(36).slice(2)}.${fileExt}`;
    const filePath = `post_videos/${user.id}/${fileName}`;
    setVideoUploadProgress(70);
    const { error } = await uploadWithValidation(videoToUpload, filePath, (pct) =>
      setVideoUploadProgress(70 + Math.round(pct * 0.3))
    );
    if (error) throw error;
    const { data: urlData } = supabase.storage.from('media').getPublicUrl(filePath);
    return urlData.publicUrl;
  }, [user, videoAttachment]);

  const uploadAudio = useCallback(async () => {
    if (!audioAttachment || !(audioAttachment instanceof File)) return null;
    const fileExt = audioAttachment.name.split('.').pop();
    const fileName = `${Date.now()}_${Math.random().toString(36).slice(2)}.${fileExt}`;
    const filePath = `post_videos/${user.id}/${fileName}`;
    const { error } = await uploadWithValidation(audioAttachment, filePath);
    if (error) throw error;
    const { data: urlData } = supabase.storage.from('media').getPublicUrl(filePath);
    return urlData.publicUrl;
  }, [user, audioAttachment]);

  const sendMentionNotifications = useCallback(async (postData) => {
    const mentions = content.match(/@(\w+)/g);
    if (!mentions || !postData) return;
    const uniqueMentions = [...new Set(mentions.map(m => m.slice(1)))];
    for (const username of uniqueMentions) {
      const actualUsername = username === 'Lkwan_official' ? 'zakariaelqannaa_0396c6cd' : username;
      const { data: mentionedUser } = await supabase
        .from('profiles')
        .select('id')
        .eq('username', actualUsername)
        .maybeSingle();
      if (mentionedUser && mentionedUser.id !== user.id) {
        await supabase.from('notifications').insert({
          user_id: mentionedUser.id,
          actor_id: user.id,
          type: 'mention',
          post_id: postData.id
        });
      }
    }
  }, [user, content]);

  const reset = useCallback(() => {
    setContent('');
    setAttachments([]);
    setPreviews([]);
    setVideoAttachment(null);
    setAudioAttachment(null);
    setVideoUploadProgress(0);
    setMediaAspectRatio('auto');
    setError('');
  }, []);

  return {
    content, setContent,
    loading, setLoading,
    error, setError,
    attachments, previews,
    videoAttachment, setVideoAttachment,
    audioAttachment, setAudioAttachment,
    showEmoji, setShowEmoji,
    videoUploadProgress,
    mediaAspectRatio, setMediaAspectRatio,
    imageInputRef, videoInputRef, audioInputRef, cameraInputRef, emojiBtnRef,
    handleFileSelect, handleVideoSelect, handleAudioSelect,
    removeImage, handleEmojiSelect, handleCloseEmoji,
    uploadImages, uploadVideo, uploadAudio,
    sendMentionNotifications,
    reset,
  };
}
