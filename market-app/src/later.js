// Parts of a screen below the first screenful are drawn a moment after the rest, as a low-priority update: what you see
// first (the top of the screen) appears sooner, and a tap is never stuck behind drawing what's further down.
// `when`: wait for this too (e.g. prices and your collection loaded), so the heavy first draw is the one that's split.
import { startTransition, useEffect, useState } from 'react';

export function useLater(when = true) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ready || !when) return undefined;
    const t = setTimeout(() => startTransition(() => setReady(true)), 0);
    return () => clearTimeout(t);
  }, [ready, when]);
  return ready;
}
