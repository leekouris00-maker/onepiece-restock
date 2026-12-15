const STUBS = {
  'react': 'react.mjs',
  'react-native': 'react-native.mjs',
  '@react-native-async-storage/async-storage': 'storage.mjs',
};
export async function resolve(specifier, context, next) {
  const inSrc = /\/src\//.test(context.parentURL || '');
  const stub = STUBS[specifier] || (inSrc && /^\.\/(data|prefs)$/.test(specifier) ? 'data.mjs' : null);
  if (stub) return { url: new URL('./stubs/' + stub, import.meta.url).href, shortCircuit: true };
  // the app's own files import each other without ".js" (the bundler adds it)
  if (inSrc && /^\.\.?\//.test(specifier) && !/\.[a-z]+$/.test(specifier)) return next(specifier + '.js', context);
  return next(specifier, context);
}
