// Website only (1 Jan 2027): a file's code starts the first time something in it is used, not the moment the app opens.
// The app's shared code file holds every screen's helpers (the scanner's picture matcher, the poster painter, QR codes,
// the trade desk…), and all of it used to start up before the first screen could draw. On a mid-range phone that was
// about 0.4 s of the first visit, and the page couldn't answer a tap for 40% longer (tests-web/load_time.py).
// Files imported only for what they do when they start (import '../src/oauth') still start straight away, in order.
// The iPhone app is left exactly as it was: its builds can't be checked from here.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const before = config.transformer.getTransformOptions;
config.transformer.getTransformOptions = async (entryPoints, options, ...rest) => {
  const o = before ? await before(entryPoints, options, ...rest) : {};
  if (!options || options.platform !== 'web') return o;
  return { ...o, transform: { ...(o.transform || {}), inlineRequires: true } };
};
module.exports = config;
