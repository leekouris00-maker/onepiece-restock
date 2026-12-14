// Drag and drop for binder pockets (web, arrange mode). Press a card and drag it onto another pocket: it moves
// there and the cards after it shift along (onto an empty pocket it just moves). Hold it near the left or right
// edge of the binder to turn the page. Nothing re-renders while the card follows your finger: the floating copy
// is moved directly, and React only hears about it when the pocket under your finger changes.
// Tapping (no drag) still works as before: tap a card, tap a pocket to swap.
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

const START = 6;          // px moved before a press becomes a drag
const EDGE = 34;          // px from the binder's left/right edge that turns the page
const EDGE_WAIT = 550;    // ms held at the edge before the page turns

const pocketAt = (x, y) => {
  const el = document.elementFromPoint(x, y);
  const p = el && el.closest && el.closest('[id^="pk-"]');
  return p ? Number(p.id.slice(3)) : null;
};

export function useBinderDrag({ enabled, hasCard, onDrop, onEdge, areaId }) {
  const [from, setFrom] = useState(null);       // pocket being dragged
  const [over, setOver] = useState(null);       // pocket under the finger
  const [edgeDir, setEdgeDir] = useState(0);    // -1 / 1 while held at the left / right edge (the page is about to turn)
  const live = useRef({});
  live.current.hasCard = hasCard; live.current.onDrop = onDrop; live.current.onEdge = onEdge;
  const justDropped = useRef(0);

  useEffect(() => {
    if (Platform.OS !== 'web' || !enabled || typeof document === 'undefined') return undefined;
    // the browser mustn't scroll or swipe pages while a card is pressed in arrange mode
    const css = document.createElement('style');
    css.textContent = `#${areaId} [id^="pk-"]{touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}`;
    document.head.appendChild(css);
    let s = null;           // { i, x, y, ghost, dx, dy, over, edgeT, edgeDir, id }
    const clear = () => {
      if (!s) return;
      if (s.ghost) s.ghost.remove();
      clearTimeout(s.edgeT);
      document.body.style.cursor = '';
      s = null; setFrom(null); setOver(null); setEdgeDir(0);
    };
    const down = e => {
      if (e.button != null && e.button !== 0) return;
      const el = e.target.closest && e.target.closest('[id^="pk-"]');
      if (!el || !document.getElementById(areaId)?.contains(el)) return;
      if (e.target.closest('[aria-label^="Take "]')) return;               // the − button
      const i = Number(el.id.slice(3));
      if (!live.current.hasCard(i)) return;
      s = { i, x: e.clientX, y: e.clientY, el, id: e.pointerId, over: i };
    };
    const move = e => {
      if (!s || e.pointerId !== s.id) return;
      if (!s.ghost) {
        if (Math.hypot(e.clientX - s.x, e.clientY - s.y) < START) return;
        const r = s.el.getBoundingClientRect();
        const g = s.el.cloneNode(true);
        g.removeAttribute('id');
        Object.assign(g.style, { position: 'fixed', left: '0px', top: '0px', width: r.width + 'px', height: r.height + 'px', margin: '0', zIndex: '9999',
          pointerEvents: 'none', opacity: '0.95', boxShadow: '0 12px 30px rgba(0,0,0,0.55)', borderRadius: '6px', transition: 'none', willChange: 'transform' });
        document.body.appendChild(g);
        s.ghost = g; s.dx = s.x - r.left; s.dy = s.y - r.top;
        document.body.style.cursor = 'grabbing';
        setFrom(s.i); setOver(s.i);
      }
      e.preventDefault();
      s.ghost.style.transform = `translate(${e.clientX - s.dx}px, ${e.clientY - s.dy}px) scale(1.06) rotate(-2deg)`;
      const o = pocketAt(e.clientX, e.clientY);
      if (o !== s.over) { s.over = o; setOver(o); }
      // near the edge of the binder: turn the page after a moment
      const area = document.getElementById(areaId)?.getBoundingClientRect();
      const dir = area && e.clientX < area.left + EDGE ? -1 : area && e.clientX > area.right - EDGE ? 1 : 0;
      if (dir !== s.edgeDir) {
        clearTimeout(s.edgeT); s.edgeDir = dir; setEdgeDir(dir);
        if (dir) {
          const turn = () => { if (!s) return; live.current.onEdge(dir); s.edgeT = setTimeout(turn, EDGE_WAIT + 250); };
          s.edgeT = setTimeout(turn, EDGE_WAIT);
        }
      }
    };
    const up = e => {
      if (!s || e.pointerId !== s.id) return;
      if (s.ghost) {
        const to = pocketAt(e.clientX, e.clientY), fromI = s.i;
        justDropped.current = Date.now();                                    // swallow the click that follows
        clear();
        if (to != null && to !== fromI) live.current.onDrop(fromI, to);
      } else s = null;
    };
    const cancel = () => clear();
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointermove', move, { passive: false });
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', cancel);
    return () => {
      clear(); css.remove();
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', cancel);
    };
  }, [enabled, areaId]);

  // true for a moment after a drop, so the pocket's tap handler can ignore the click that follows
  const wasDrag = () => Date.now() - justDropped.current < 400;
  return { from, over, edgeDir, wasDrag };
}
