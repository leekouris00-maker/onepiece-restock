// A QR code drawn on the phone (no website involved, so it shows even without signal).
import React, { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import QRCode from 'qrcode';

export function QR({ value, size = 240 }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(value, { margin: 2, width: Math.round(size * 2), errorCorrectionLevel: 'M', color: { dark: '#0a0d0b', light: '#ffffff' } })
      .then(s => alive && setSrc(s), () => alive && setSrc(null));
    return () => { alive = false; };
  }, [value, size]);
  return (
    <View style={{ width: size, height: size, borderRadius: 12, overflow: 'hidden', backgroundColor: '#ffffff' }}>
      {src ? <Image source={{ uri: src }} style={{ width: size, height: size }}
        accessibilityLabel={`QR code for ${value}`} /> : null}
    </View>
  );
}
