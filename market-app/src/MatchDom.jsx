'use dom';
// Picture matching inside the iPhone/Android app (30 Dec 2026). An Expo DOM component, like the wanted poster
// (src/PosterDom.jsx): this file runs in a hidden web view, which has the canvas the app itself lacks, so the scanner
// compares pictures with exactly the website's code (src/artlook.js, src/artmatch.js). Draws nothing.
// Used only by src/cardlook.native.jsx.
//   job           null, or { id, kind: 'number' | 'card', photo (a data: address), number, cards: [k], others: [[number, [k]]] }
//   getPicture    asks the app for a card's picture as a data: address (the app may read any host; a web page may not)
//   onDone        the answer to a job, once
import React, { useEffect, useRef } from 'react';
import { makeMatcher } from './artlook';

// only what the scanner reads: the full answer also carries every candidate's working figures
const slim = r => ({ status: r.status, k: r.k || null, group: r.group || [], drawing: r.drawing || [], compared: r.compared || 0, by: r.by || null,
  sure: Number.isFinite(r.sure) ? r.sure : r.sure == null ? null : 99, miss: !!r.miss, other: r.other || null, read: r.read || null, why: r.why || null, ms: r.ms || 0 });

export default function MatchDom({ job, getPicture, onDone }) {
  const ask = useRef(getPicture), tell = useRef(onDone), last = useRef(0), matcher = useRef(null);
  ask.current = getPicture; tell.current = onDone;
  if (!matcher.current) matcher.current = makeMatcher({ cardPictures: async k => [await ask.current(k)].filter(Boolean) });
  useEffect(() => {
    if (!job || !job.id || job.id === last.current) return;
    last.current = job.id;
    const { id, photo } = job;
    (job.kind === 'card' ? matcher.current.matchCard({ data: photo }, job.cards) : matcher.current.checkCard({ data: photo }, job.number, job.cards, job.others || []))
      .then(slim, e => ({ status: 'off', group: [], compared: 0, why: String((e && e.message) || e) }))
      .then(r => tell.current(id, r));
  }, [job && job.id]);
  return null;
}
