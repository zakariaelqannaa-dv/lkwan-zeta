import { supabase } from '../supabaseClient';

// Insert/update a post, tolerating databases where the media_aspect_ratio
// column has not been added yet (see schema.sql / migration snippet):
// if PostgREST rejects the payload because of that column, retry without it
// so posting keeps working; the ratio simply isn't persisted until the
// migration is run.
function isMissingAspectRatioColumn(error) {
  const message = error?.message || '';
  return message.includes('media_aspect_ratio');
}

export async function insertPost(payload) {
  let result = await supabase.from('posts').insert([payload]).select().single();
  if (result.error && payload.media_aspect_ratio && isMissingAspectRatioColumn(result.error)) {
    const { media_aspect_ratio, ...withoutRatio } = payload;
    result = await supabase.from('posts').insert([withoutRatio]).select().single();
  }
  return result;
}

export async function updatePost(id, payload) {
  let result = await supabase.from('posts').update(payload).eq('id', id);
  if (result.error && 'media_aspect_ratio' in payload && isMissingAspectRatioColumn(result.error)) {
    const { media_aspect_ratio, ...withoutRatio } = payload;
    result = await supabase.from('posts').update(withoutRatio).eq('id', id);
  }
  return result;
}
