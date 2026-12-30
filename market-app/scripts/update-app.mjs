// Sends the app's current code to every iPhone that has it, without a new build or an Apple review (30 Dec 2026).
//   npm run update-app -- "Fixed the blank trade page"
// For bug fixes, wording and prices of things that already exist. Not for new features (Apple reviews those), and not
// after adding a package with its own phone code or changing app.json: those need a new build with a higher "version".
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
const say = process.argv.slice(2).join(' ').trim(), stop = m => { console.error('\nNot sent: ' + m + '\n'); process.exit(1); };
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
if (!say) stop('say what changed, for example:  npm run update-app -- "Fixed the blank trade page"');
if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'ios-app') stop('switch to the app first:  git checkout ios-app');
if (git('status', '--porcelain', '--', '.')) stop('there are changes that aren’t saved in git. Commit them, or run  git status  to see them.');
git('fetch', 'origin', 'ios-app');
if (git('rev-parse', 'HEAD') !== git('rev-parse', 'origin/ios-app')) stop('this isn’t the newest version. Run  git pull  first.');
// A build gets its database address from eas.json. Expo's update command reads only what is saved on Expo's own servers,
// so the app is put together here, with eas.json's values, checked, and then sent as it is (--skip-bundler).
const env = { ...process.env, ...JSON.parse(fs.readFileSync('eas.json', 'utf8')).build.base.env };
const win = process.platform === 'win32', run = args => spawnSync('npx', win ? args.map(a => (/\s/.test(a) ? '"' + a.replace(/"/g, "'") + '"' : a)) : args, { stdio: 'inherit', env, shell: win }).status;
fs.rmSync('dist', { recursive: true, force: true });
if (run(['expo', 'export', '--platform', 'ios', '--output-dir', 'dist', '--clear'])) stop('the app didn’t build. The reason is above.');
const files = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(f => (f.isDirectory() ? files(d + '/' + f.name) : [d + '/' + f.name]));
const code = files('dist').filter(f => /\.(hbc|js)$/.test(f)).map(f => fs.readFileSync(f, 'latin1')).join('');
for (const k of ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY', 'EXPO_PUBLIC_RC_IOS_KEY']) if (!env[k] || !code.includes(env[k])) stop(k + ' isn’t in the finished app, so nobody could sign in or buy Pro. Check eas.json.');
if (process.env.TRY_ONLY) { console.log('Checked. Not sent (TRY_ONLY).'); process.exit(0); }
process.exit(run(['eas-cli', 'update', '--channel', 'production', '--environment', 'production', '--platform', 'ios', '--skip-bundler', '--input-dir', 'dist', '--message', say]) ?? 1);
