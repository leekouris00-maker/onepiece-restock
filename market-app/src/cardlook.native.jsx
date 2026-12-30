// Which version of a card is in the picture? The app's side (30 Dec 2026): the website's own matching, run in a small
// hidden web view (src/MatchDom.jsx). See src/cardlook.jsx for the website's side.
//   <PictureMatcher /> goes on each screen that asks. It has to be on that screen and not at the root: the scanner is a
//   full-screen sheet, and iOS takes the screens under one out of the window, which would pause a web view there.
// Pictures are downloaded by the app and handed in as data: addresses, so no host's rules for web pages get in the way.
// Every answer comes back: a problem or 25 seconds without one gives { status: 'off' }, and the person picks as before.
import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import MatchDom from './MatchDom';
import { cardPictures, listingPictures } from './artmatchweb';
import { pictureData } from './posternative.native';

export const canMatch = () => true;
const LIMIT = 25000;
const off = why => ({ status: 'off', k: null, group: [], results: [], compared: 0, why, other: null });
const keysOf = cards => [...new Set((cards || []).map(c => (typeof c === 'string' ? c : c && c.k)).filter(k => k && /^[tj]:/.test(k)))];

const hosts = [];                       // the mounted matchers, newest last
let seq = 0;
function ask(job) {
  const host = hosts[hosts.length - 1];
  if (!host) return Promise.resolve(off('no matcher on this screen'));
  return new Promise(done => host({ ...job, id: ++seq }, done));
}

export function lookAt(snap, number, cards, others = []) {
  const keys = keysOf(cards);
  if (!snap || !snap.data) return Promise.resolve(off('no picture'));
  if (!keys.length) return Promise.resolve(off('no pictures to compare with'));
  return ask({ kind: 'number', photo: snap.data, number, cards: keys, others: others.map(([n, l]) => [n, keysOf(l)]) });
}
export async function lookAtListing(url, cards) {
  const photo = await pictureData(listingPictures(url)), keys = keysOf(cards);
  if (!photo) return off('the photo couldn’t be read');
  if (!keys.length) return off('no pictures to compare with');
  return ask({ kind: 'card', photo, cards: keys });
}

const getPicture = k => pictureData(cardPictures(k));
const DOM = { scrollEnabled: false, bounces: false, style: { flex: 1, backgroundColor: 'transparent' } };

export const PictureMatcher = memo(function PictureMatcher() {
  const line = useRef([]), timer = useRef(null);         // [{ job, done }], one at a time, in order
  const [job, setJob] = useState(null), [life, setLife] = useState(0);
  const next = useCallback(() => {
    clearTimeout(timer.current);
    const head = line.current[0];
    setJob(head ? head.job : null);
    if (!head) return;
    // no answer: this one is given up, and the web view is started afresh for the next
    timer.current = setTimeout(() => { if (line.current[0] === head) { line.current.shift(); head.done(off('took too long')); setLife(n => n + 1); next(); } }, LIMIT);
  }, []);
  const onDone = useCallback(async (id, answer) => {
    const head = line.current[0];
    if (!head || head.job.id !== id) return;             // already given up on
    line.current.shift(); next();
    head.done({ results: [], ...answer });
  }, [next]);
  useEffect(() => {
    const host = (j, done) => { line.current.push({ job: j, done }); if (line.current.length === 1) next(); };
    hosts.push(host);
    return () => {
      hosts.splice(hosts.indexOf(host), 1); clearTimeout(timer.current);
      for (const w of line.current.splice(0)) w.done(off('closed'));
    };
  }, [next]);
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', left: 0, top: 0, width: 2, height: 2, opacity: 0.02 }}>
      <MatchDom key={life} job={job} getPicture={getPicture} onDone={onDone} dom={DOM} />
    </View>
  );
});
