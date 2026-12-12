// Writes src/posterfonts.data.js: the four poster fonts (public/fonts, SIL Open Font License) as data: addresses,
// for the bounty poster inside the iPhone/Android app (src/PosterDom.jsx), which draws without the website.
// Run again after changing a font:  node scripts/poster-fonts.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const files = ['poster-head.woff2', 'poster-sc.woff2', 'poster-italic.woff2', 'poster-num.woff2'];
const lines = files.map(f => `  '${f}': 'data:font/woff2;base64,${readFileSync(join(root, 'public/fonts', f)).toString('base64')}',`);
writeFileSync(join(root, 'src/posterfonts.data.js'),
  '// Made by scripts/poster-fonts.mjs from public/fonts (SIL Open Font License, see public/fonts/LICENSE.txt). Do not edit.\n'
  + `export default {\n${lines.join('\n')}\n};\n`);
console.log('wrote src/posterfonts.data.js');
