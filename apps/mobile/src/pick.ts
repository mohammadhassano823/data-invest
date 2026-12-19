import * as ImagePicker from 'expo-image-picker';
import type { Picked } from './api';

/** Lets the person take a photo or choose one. Returns null if they cancel. */
export async function pickPhoto(camera = false): Promise<Picked | null> {
  const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error('Please allow access in your phone settings to continue.');
  const r = camera
    ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 })
    : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
  if (r.canceled || !r.assets[0]) return null;
  const a = r.assets[0];
  const mime = a.mimeType ?? 'image/jpeg';
  return { uri: a.uri, name: a.fileName ?? `photo.${mime.includes('png') ? 'png' : 'jpg'}`, mime };
}
