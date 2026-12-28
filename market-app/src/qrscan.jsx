// Reads a QR code with the website's camera (28 Dec 2026). The reader (jsQR) is only downloaded when this opens.
// onRead gets the text of each code seen; return true from it to stop. Nothing is recorded or sent anywhere.
import React, { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { T } from './ui';
import { useTheme } from './theme';

export const canScan = () => Platform.OS === 'web' && typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
export function QrScan({ onRead, height = 240 }) {
  const c = useTheme(), video = useRef(null), read = useRef(onRead); read.current = onRead;
  const [state, setState] = useState('start');
  useEffect(() => {
    let on = true, stream = null, timer = null;
    (async () => {
      try {
        const [{ default: jsQR }, s] = await Promise.all([import('jsqr'), navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } })]);
        stream = s;
        if (!on) { s.getTracks().forEach(t => t.stop()); return; }
        const v = video.current; v.srcObject = s; v.setAttribute('playsinline', ''); v.muted = true; await v.play().catch(() => {});
        setState('on');
        const cv = document.createElement('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true });
        const look = () => {
          if (!on) return;
          if (v.videoWidth) {
            const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight)); cv.width = Math.round(v.videoWidth * k); cv.height = Math.round(v.videoHeight * k);
            ctx.drawImage(v, 0, 0, cv.width, cv.height);
            const hit = jsQR(ctx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
            if (hit && hit.data && read.current(hit.data)) return;
          }
          timer = setTimeout(look, 180);
        };
        look();
      } catch (e) { if (on) setState(e && e.name === 'NotAllowedError' ? 'blocked' : 'none'); }
    })();
    return () => { on = false; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()); };
  }, []);
  return (
    <View style={{ height, borderRadius: 12, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }} testID="qr-scan">
      {state === 'start' || state === 'on' ? <video ref={video} playsInline muted autoPlay style={{ position: 'absolute', width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
      {state === 'on' ? <View pointerEvents="none" style={{ width: height * 0.62, height: height * 0.62, borderRadius: 14, borderWidth: 2, borderColor: c.brand }} />
        : <T size={13} style={{ color: '#fff', padding: 20, textAlign: 'center' }}>{state === 'start' ? 'Starting the camera…' : state === 'blocked' ? 'Camera access is off for this site. Type the code instead.' : 'The camera didn’t start. Type the code instead.'}</T>}
    </View>
  );
}
