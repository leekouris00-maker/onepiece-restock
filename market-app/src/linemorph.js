// A chart's line bends into its new shape when the range changes, instead of jumping (3 Jan 2027).
// Both lines are read at the same evenly spaced places across the chart, and the picture in between is drawn from the
// heights part way from one to the other. At rest the chart draws its own exact line; this only covers the change.
import { useEffect, useRef, useState } from 'react';
import { reduceMotion } from './fx';
import { mix, mixColor } from './linemath';

export { pathOf, smoothHeights, stepHeights } from './linemath';
const MS = 380;

// heights: where the line is going. frame: the size it is drawn at; a new size snaps, so turning the phone doesn't wobble.
// Gives { hs, col } while it is on its way and null once it is there.
export function useLineMorph(heights, col, frame) {
  const sig = heights ? heights.map(v => Math.round(v * 2)).join(',') : '';
  const [now, setNow] = useState(null), cur = useRef(null), raf = useRef(0);
  const was = useRef({ sig: '', frame });
  const moved = !!heights && !!cur.current && was.current.sig !== sig && was.current.frame === frame && !reduceMotion();
  useEffect(() => {
    const from = cur.current;
    was.current = { sig, frame };
    cancelAnimationFrame(raf.current);
    if (!heights || !moved || !from) { cur.current = heights ? { hs: heights, col, key: col } : null; setNow(null); return undefined; }
    const t0 = Date.now(), start = from.key || col;
    const step = () => {
      const t = Math.min(1, (Date.now() - t0) / MS), k = 1 - Math.pow(1 - t, 3);
      if (t >= 1) { cur.current = { hs: heights, col, key: col }; setNow(null); return; }
      cur.current = { hs: mix(from.hs, heights, k), col: mixColor(start, col, k), key: k > 0.5 ? col : start };
      setNow(cur.current);
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [sig, frame]);
  // the very first draw after a change still shows the old line, so the new one never flashes before it starts to move
  return now || (moved ? cur.current : null);
}
