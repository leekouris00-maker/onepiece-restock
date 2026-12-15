// Card scanner camera for the iPhone / Android app. The website reads frames from a <video> with
// tesseract.js (app/scan.jsx, src/ocr.js); the app takes quick, silent pictures and reads them with the
// phone's own text reader (Apple Vision on iPhone, ML Kit on Android, via expo-text-extractor).
// The text then goes through the same findCodes / decide as the website.
import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { File } from 'expo-file-system';
import { extractTextFromImage, isSupported } from 'expo-text-extractor';
import { Asset as LibraryAsset, requestPermissionsAsync as askToSavePhotos } from 'expo-media-library';

export const appCamera = true;
export const canRead = !!isSupported;
export { useCameraPermissions };

const drop = uri => { try { const f = new File(uri); if (f.exists) f.delete(); } catch {} };
export const forget = photo => photo && drop(photo.uri);

// Full-screen camera ("cover", like the website's video).
// ref.snap() → a quick, silent picture for the reader; ref.photo() → a full-quality picture with the shutter sound
// (photo mode). Both give { uri, width, height } or null.
export const AppCamera = forwardRef(function AppCamera({ torch, onReady }, ref) {
  const cam = useRef(null);
  useImperativeHandle(ref, () => ({
    snap: async () => (cam.current ? cam.current.takePictureAsync({ quality: 0.6, shutterSound: false }) : null),
    photo: async () => (cam.current ? cam.current.takePictureAsync({ quality: 0.92, shutterSound: true, exif: false }) : null),
  }), []);
  return <CameraView ref={cam} style={StyleSheet.absoluteFill} facing="back" enableTorch={!!torch} animateShutter={false} onCameraReady={onReady} />;
});

// Read the text in part of a picture (x, y, w, h in the picture's pixels). Small parts are enlarged and big
// ones shrunk so the print is a good size for the reader. Returns all the lines as one string.
export async function readRegion(photo, x, y, w, h, outW = 1400) {
  const W = photo.width, H = photo.height;
  const ox = Math.max(0, Math.round(x)), oy = Math.max(0, Math.round(y));
  const cw = Math.max(1, Math.min(Math.round(w), W - ox)), ch = Math.max(1, Math.min(Math.round(h), H - oy));
  const out = await manipulateAsync(photo.uri, [{ crop: { originX: ox, originY: oy, width: cw, height: ch } }, { resize: { width: Math.round(Math.min(2400, Math.max(600, outW))) } }],
    { compress: 0.9, format: SaveFormat.JPEG });
  try { return (await extractTextFromImage(out.uri)).join('\n'); } finally { drop(out.uri); }
}

// The whole picture, or the card outline in it, then done with the file
export async function readSnap(photo, region) {
  try { return region ? await readRegion(photo, ...region) : (await extractTextFromImage(photo.uri)).join('\n'); } finally { drop(photo.uri); }
}

// Photo mode: put a picture in the camera roll (asks once for "add photos only", not the whole library),
// keep a small copy for the thumbnail and delete the full-size file (keep = true leaves it for the card reader,
// which then calls forget). → { ok: true, thumb } or { denied: true }
export async function saveToPhotos(photo, keep = false) {
  try {
    const p = await askToSavePhotos(true, ['photo']);
    if (!p.granted) return { denied: true };
    await LibraryAsset.create(photo.uri);
    const t = await manipulateAsync(photo.uri, [{ resize: { width: 160 } }], { compress: 0.8, format: SaveFormat.JPEG }).catch(() => null);
    return { ok: true, thumb: t ? t.uri : null };
  } finally { if (!keep) drop(photo.uri); }
}

// Photo button: pick a picture from the library → { uri, width, height } or null
export async function pickPicture() {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  return { uri: a.uri, width: a.width, height: a.height };
}
