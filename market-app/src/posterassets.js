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
export const frameArtModule = id => FILES[id] || null;      // the phone app reads the file itself (src/posternative.native.jsx)
export const frameArtUrl = id => { try { return FILES[id] ? Asset.fromModule(FILES[id]).uri : null; } catch { return null; } };
