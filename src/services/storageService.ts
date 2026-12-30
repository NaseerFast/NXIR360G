import { getDownloadURL, ref, uploadBytes, uploadString } from 'firebase/storage';
import { storage } from '../firebase';

export function sanitizeStorageSegment(raw: string): string {
  return (raw || 'file')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || 'file';
}

export async function uploadFileToStorage(path: string, file: File): Promise<string> {
  const storageRef = ref(storage, path);
  const snapshot = await uploadBytes(storageRef, file, {
    contentType: file.type || 'application/octet-stream',
  });
  return getDownloadURL(snapshot.ref);
}

export async function uploadDataUrlToStorage(path: string, dataUrl: string): Promise<string> {
  if (!dataUrl.startsWith('data:')) {
    return dataUrl;
  }
  const storageRef = ref(storage, path);
  const snapshot = await uploadString(storageRef, dataUrl, 'data_url');
  return getDownloadURL(snapshot.ref);
}
