// Picture matching in the browser (16 Dec 2026; 17 Dec: full-size pictures, up to 24 candidates): where the pictures come from.
// The matching itself is src/artlook.js (pixels) and src/artmatch.js (the comparison), shared with the iPhone app.
// Used by the Deal Checker (the listing's photo against every printing of its number) and the scanner (the camera
// frame against every version of the number just read), through src/cardlook.jsx.
import { ownImage, tcgImage, jpImage } from './data';
import { photoSide } from './artmatch';
import { makeMatcher } from './artlook';

export { canMatch, MAX_CARDS } from './artlook';

// through the picture resizer the app already uses for Japanese pictures: it sends the headers a canvas needs
const resized = (url, w) => `https://wsrv.nl/?url=${encodeURIComponent(String(url).replace(/^https?:\/\//, ''))}&w=${w}&output=jpg&q=85`;
// where a card's own picture can be read from, best first
export const cardPictures = k => (!k ? [] : [ownImage(k, true), k.startsWith('t:') ? resized(`tcgplayer-cdn.tcgplayer.com/product/${k.slice(2)}_400w.jpg`, 400) : null,
  k.startsWith('j:') ? jpImage(k, 400) : null, k.startsWith('j:') ? jpImage(k, 400, true) : null, tcgImage(k, 400)].filter(Boolean));
export const listingPictures = url => (url ? [resized(String(url).replace(/s-l\d+\./, 's-l1600.'), photoSide), resized(url, photoSide), url] : []);

export const { matchCard, checkCard } = makeMatcher({ cardPictures, listingPictures });
