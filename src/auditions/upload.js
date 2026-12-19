// Photos are shrunk on the phone before upload (fast on slow networks); videos go up as they are (max 50 MB).
import { supabase } from '../lib/supabase';

const BUCKET = 'myvotehub-auditions';
export const MAX_VIDEO_MB = 50;

function shrink(file, max = 1080, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read the photo'))), 'image/jpeg', quality);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error('That file is not a photo we can read. Try a JPG or PNG.'));
    img.src = URL.createObjectURL(file);
  });
}

async function put(path, body, contentType) {
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, { contentType, upsert: false });
  if (error) throw new Error(/exceeded|too large|413/i.test(error.message) ? `The file is too big (max ${MAX_VIDEO_MB} MB)` : 'Upload failed. Check your internet and try again.');
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

const folder = () => `entries/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}`;

export async function uploadPhoto(file) {
  return put(`${folder()}/photo.jpg`, await shrink(file), 'image/jpeg');
}

export async function uploadVideo(file) {
  if (!file.type.startsWith('video/')) throw new Error('Choose a video file');
  if (file.size > MAX_VIDEO_MB * 1024 * 1024) throw new Error(`The video is ${Math.round(file.size / 1048576)} MB. Keep it under ${MAX_VIDEO_MB} MB (about 1 minute).`);
  const ext = (file.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
  return put(`${folder()}/video.${ext}`, file, file.type);
}
