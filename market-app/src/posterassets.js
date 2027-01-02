// Poster frames as pictures (16 Dec 2026): each frame's band is rendered from a 3D model (brushed steel with rivets,
// gilded moulding, cracked stone with iron corners, planks of driftwood…) at the poster's own size, 1080 × 1560, with
// the middle left clear. src/posterart.js lays it down where it used to draw the band with gradients, and falls back
// to the old drawing until the picture has loaded (or where there is none: Treasure Map and Storm Front are prints).
import { Asset } from 'expo-asset';

const FILES = {
  steel: require('../assets/poster/frame_steel.webp'), gold: require('../assets/poster/frame_gold.webp'), holo: require('../assets/poster/frame_holo.webp'),
  stone: require('../assets/poster/frame_stone.webp'), crimson: require('../assets/poster/frame_crimson.webp'), sail: require('../assets/poster/frame_sail.webp'),
  navy: require('../assets/poster/frame_navy.webp'), drift: require('../assets/poster/frame_drift.webp'), seaking: require('../assets/poster/frame_seaking.webp'),
};
export const frameArtUrl = id => { try { return FILES[id] ? Asset.fromModule(FILES[id]).uri : null; } catch { return null; } };

// 3 Jan 2027: whole-poster designs (scripts/posterart). plate = the poster at 1080 × 1560, thumb = 360 × 520 for lists.
const PLATES = {
  rookie: [require('../assets/poster/plate_rookie.webp'), require('../assets/poster/thumb_rookie.webp')],
  supernova: [require('../assets/poster/plate_supernova.webp'), require('../assets/poster/thumb_supernova.webp')],
  worstgen: [require('../assets/poster/plate_worstgen.webp'), require('../assets/poster/thumb_worstgen.webp')],
  warlord: [require('../assets/poster/plate_warlord.webp'), require('../assets/poster/thumb_warlord.webp')],
  emperor: [require('../assets/poster/plate_emperor.webp'), require('../assets/poster/thumb_emperor.webp')],
  king: [require('../assets/poster/plate_king.webp'), require('../assets/poster/thumb_king.webp')],
  sail: [require('../assets/poster/plate_sail.webp'), require('../assets/poster/thumb_sail.webp')],
  navy: [require('../assets/poster/plate_navy.webp'), require('../assets/poster/thumb_navy.webp')],
  drift: [require('../assets/poster/plate_drift.webp'), require('../assets/poster/thumb_drift.webp')],
  map: [require('../assets/poster/plate_map.webp'), require('../assets/poster/thumb_map.webp')],
  seaking: [require('../assets/poster/plate_seaking.webp'), require('../assets/poster/thumb_seaking.webp')],
  storm: [require('../assets/poster/plate_storm.webp'), require('../assets/poster/thumb_storm.webp')],
  black: [require('../assets/poster/plate_black.webp'), require('../assets/poster/thumb_black.webp')],
  scorch: [require('../assets/poster/plate_scorch.webp'), require('../assets/poster/thumb_scorch.webp')],
};
export const plateUrl = id => { try { return PLATES[id] ? Asset.fromModule(PLATES[id][0]).uri : null; } catch { return null; } };
export const plateModule = id => (PLATES[id] || PLATES.rookie)[0];
export const thumbModule = id => (PLATES[id] || PLATES.rookie)[1];
