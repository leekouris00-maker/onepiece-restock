// Hold a card picture to see it big (5 Dec 2026). On iPhone a long press on a picture used to bring up
// Safari's "Save Image" menu; now pictures can't be dragged, saved or selected, and holding one (~0.45 s)
// opens that card's picture full size over the page. Tap anywhere to close.
import React, { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { haptic } from './haptic';
import { tiltDrag } from './fx';

const web = Platform.OS === 'web' && typeof document !== 'undefined';
// 17 Dec 2026: only the newest host opens. In the iPhone app the card page is a pull-down sheet, and a picture
// layer owned by the page underneath can't show over a sheet (iOS drops it, and it can then sit unseen over the
// list after the sheet closes, swallowing touches). So the card page has its own host, and that one answers.
let hosts = [];
export function openZoom(card) { const f = hosts[hosts.length - 1]; if (f) f(card); }

// No "Save Image" callout, no drag, no text selection on pictures (whole app)
export function installPictureStyle() {
  if (!web || document.getElementById('pic-style')) return;
  const s = document.createElement('style');
  s.id = 'pic-style';
  s.textContent = 'img{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;-webkit-user-drag:none}'
    + '[data-cardart]{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}';
  document.head.appendChild(s);
}

// The tap that ends a hold must not also open whatever the picture sits in (a list row, a binder pocket)
let swallowUntil = 0;
if (web) {
  window.addEventListener('click', e => { if (Date.now() < swallowUntil) { e.stopPropagation(); e.preventDefault(); swallowUntil = 0; } }, true);
  window.addEventListener('contextmenu', e => { if (e.target && e.target.closest && e.target.closest('[data-cardart]')) e.preventDefault(); }, true);
}

// Attach to the picture's element: hold still for 450 ms → zoom. Moving (scrolling) cancels it.
export function useHoldToZoom(ref, card, enabled) {
  useEffect(() => {
    const el = web && enabled ? ref.current : null;
    if (!el || !el.addEventListener) return;
    el.setAttribute('data-cardart', '');
    let t = null, x = 0, y = 0;
    const stop = () => { clearTimeout(t); t = null; };
    const start = e => {
      if (el.closest('[data-nozoom],[id^="pk-"]')) return;
      if (e.touches && e.touches.length > 1) return stop();
      const p = e.touches ? e.touches[0] : e; x = p.clientX; y = p.clientY;
      stop();
      t = setTimeout(() => { t = null; swallowUntil = Date.now() + 1200; haptic(); openZoom(card.current); }, 450);
    };
    const move = e => { const p = e.touches ? e.touches[0] : e; if (t && Math.hypot(p.clientX - x, p.clientY - y) > 10) stop(); };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: true });
    el.addEventListener('touchend', stop);
    el.addEventListener('touchcancel', stop);
    return () => { stop(); el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', stop); el.removeEventListener('touchcancel', stop); };
  }, [enabled]);
}

// Put once in the root layout. `render(card, width)` draws the picture (CardArt, passed in to avoid an import loop).
export function ZoomHost({ render }) {
  const [card, setCard] = useState(null);
  const { width, height } = useWindowDimensions();
  useEffect(() => { const f = c => setCard(c); hosts.push(f); return () => { hosts = hosts.filter(x => x !== f); }; }, []);
  const w = Math.min(width - 64, (height - 140) * 63 / 88, 460);      // room for it to lean and lift
  return (
    <Modal visible={!!card} transparent animationType="fade" onRequestClose={() => setCard(null)}>
      {/* 16 Dec 2026: the big picture leans under your finger as you drag across it (the mouse on a computer); a tap,
          but not the end of a drag, closes it */}
      <Pressable onPress={() => { if (Date.now() - tiltDrag.at > 400) setCard(null); }} accessibilityRole="button" accessibilityLabel="Close the big picture"
        style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.88)', alignItems: 'center', justifyContent: 'center' }}>
        {card ? <View>{render(card, w)}</View> : null}
      </Pressable>
    </Modal>
  );
}
