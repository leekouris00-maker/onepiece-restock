// Sideways-scrolling rows that also work with a mouse and keyboard (13 Dec 2026).
// Lee: "unable to select the options to the right on browser" (the poster's Customise slots ran off the edge and a
// mouse wheel or trackpad-less mouse couldn't reach them). A drop-in for <ScrollView horizontal>:
//   * mouse wheel: scrolling up/down moves the row sideways while it can still move (then the page scrolls as usual)
//   * click and drag: drag the row sideways; a drag never counts as a tap on the chip under the pointer
//   * ‹ › buttons at the ends, only on computers (mouse/trackpad) and only while there is more that way
//   * keyboard: Tab reaches every chip (the row follows focus); ← → move between chips in the row
// On a phone (and in the iPhone app) it's a plain ScrollView: swiping already works there.
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from './theme';

const WEB = Platform.OS === 'web';
const finePointer = () => WEB && typeof window !== 'undefined' && !!window.matchMedia
  && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

export const HScroll = forwardRef(function HScroll({ children, style, arrows = true, ...p }, ref) {
  const inner = useRef(null);
  useImperativeHandle(ref, () => inner.current);
  if (!WEB) return <ScrollView ref={inner} horizontal showsHorizontalScrollIndicator={false} style={style} {...p}>{children}</ScrollView>;
  return <WebHScroll inner={inner} style={style} arrows={arrows} {...p}>{children}</WebHScroll>;
});

// more that way: the row fades out at that edge instead of a chip being cut in half (30 Dec 2026)
const EDGE = 28;
const fade = ({ left, right }) => (left || right ? { maskImage: `linear-gradient(90deg,${left ? `transparent,#000 ${EDGE}px` : '#000,#000'},${right ? `#000 calc(100% - ${EDGE}px),transparent` : '#000,#000'})` } : null);

function WebHScroll({ inner, children, style, arrows, onScroll, ...p }) {
  const c = useTheme();
  const [ends, setEnds] = useState({ left: false, right: false });
  const [fine, setFine] = useState(finePointer);
  const node = () => inner.current && (inner.current.getScrollableNode ? inner.current.getScrollableNode() : inner.current);

  const measure = useCallback(() => {
    const n = node();
    if (!n) return;
    const left = n.scrollLeft > 2, right = n.scrollLeft + n.clientWidth < n.scrollWidth - 2;
    setEnds(e => (e.left === left && e.right === right ? e : { left, right }));
  }, []);

  useEffect(() => {
    const n = node();
    if (!n) return undefined;
    // mouse wheel → sideways, but only while the row can still move that way
    const wheel = (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;    // trackpads already scroll sideways; pinch-zoom alone
      if (n.scrollWidth <= n.clientWidth + 1) return;
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const can = dy > 0 ? n.scrollLeft + n.clientWidth < n.scrollWidth - 1 : n.scrollLeft > 0;
      if (!can) return;
      e.preventDefault();
      n.scrollLeft += dy;
    };
    // click and drag (mouse only; touch swipes natively)
    let down = null, dragged = false;
    const pdown = (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || n.scrollWidth <= n.clientWidth + 1) return;
      down = { x: e.clientX, left: n.scrollLeft }; dragged = false;
    };
    const pmove = (e) => {
      if (!down) return;
      const dx = e.clientX - down.x;
      if (!dragged && Math.abs(dx) < 6) return;
      if (!dragged) { dragged = true; n.style.cursor = 'grabbing'; n.style.userSelect = 'none'; }
      n.scrollLeft = down.left - dx;
    };
    const pup = () => {
      if (!down) return;
      down = null; n.style.cursor = ''; n.style.userSelect = '';
      if (dragged) setTimeout(() => { dragged = false; }, 0);      // the click that ends a drag is swallowed below first
    };
    const click = (e) => { if (dragged) { e.preventDefault(); e.stopPropagation(); dragged = false; } };
    // ← → between the row's chips
    const key = (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const items = Array.from(n.querySelectorAll('[tabindex="0"], button, a[href]')).filter(el => !el.closest('[aria-hidden="true"]'));
      const at = items.indexOf(document.activeElement);
      if (at < 0) return;
      const next = items[at + (e.key === 'ArrowRight' ? 1 : -1)];
      if (!next) return;
      e.preventDefault();
      next.focus();
    };
    const focus = (e) => { if (e.target && e.target.scrollIntoView) e.target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); };
    n.addEventListener('wheel', wheel, { passive: false });
    n.addEventListener('pointerdown', pdown);
    window.addEventListener('pointermove', pmove);
    window.addEventListener('pointerup', pup);
    n.addEventListener('click', click, true);
    n.addEventListener('keydown', key);
    n.addEventListener('focusin', focus);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro) { ro.observe(n); if (n.firstElementChild) ro.observe(n.firstElementChild); }
    const mq = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : null;
    const mqChange = () => setFine(finePointer());
    if (mq && mq.addEventListener) mq.addEventListener('change', mqChange);
    measure();
    return () => {
      n.removeEventListener('wheel', wheel);
      n.removeEventListener('pointerdown', pdown);
      window.removeEventListener('pointermove', pmove);
      window.removeEventListener('pointerup', pup);
      n.removeEventListener('click', click, true);
      n.removeEventListener('keydown', key);
      n.removeEventListener('focusin', focus);
      if (ro) ro.disconnect();
      if (mq && mq.removeEventListener) mq.removeEventListener('change', mqChange);
    };
  }, [measure]);

  const page = (dir) => {
    const n = node();
    if (n) n.scrollBy({ left: dir * Math.max(120, n.clientWidth * 0.8), behavior: 'smooth' });
  };
  const show = arrows && fine;
  const btn = (dir) => (
    <Pressable onPress={() => page(dir)} accessibilityRole="button" accessibilityLabel={dir > 0 ? 'Scroll right' : 'Scroll left'} focusable={false}
      tabIndex={-1}
      style={({ hovered }) => ({ position: 'absolute', top: '50%', [dir > 0 ? 'right' : 'left']: -4, marginTop: -16, width: 32, height: 32,
        borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.edge,
        backgroundColor: hovered ? c.raise : c.panel, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 8, zIndex: 2 })}>
      <Ionicons name={dir > 0 ? 'chevron-forward' : 'chevron-back'} size={16} color={c.ink} />
    </Pressable>
  );
  return (
    <View style={{ position: 'relative' }}>
      <ScrollView ref={inner} horizontal showsHorizontalScrollIndicator={false} style={[style, fade(ends)]} scrollEventThrottle={32}
        onScroll={(e) => { measure(); if (onScroll) onScroll(e); }} onContentSizeChange={measure} onLayout={measure} {...p}>
        {children}
      </ScrollView>
      {show && ends.left ? btn(-1) : null}
      {show && ends.right ? btn(1) : null}
    </View>
  );
}
