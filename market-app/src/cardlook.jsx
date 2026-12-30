// Which version of a card is in the picture? One door for the website and the app (30 Dec 2026).
// Website: src/artmatchweb.js, straight on the page. iPhone/Android app: src/cardlook.native.jsx, the same matching in a
// hidden web view. (Keep this file .jsx: with a .js name Metro would pick it over the .native.jsx one in the app.)
import { checkCard, matchCard } from './artmatchweb';

export { canMatch } from './artmatchweb';
// a scanner picture (a canvas here, { data } in the app) against the versions of the number read
export const lookAt = (snap, number, cards, others) => checkCard({ canvas: snap }, number, cards, others);
// an eBay listing's photo against every printing of its number
export const lookAtListing = (url, cards) => matchCard({ url }, cards);
// the app needs this on the screen that asks; the website doesn't
export const PictureMatcher = () => null;
