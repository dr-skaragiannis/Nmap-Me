// Static HTML edition in html/: the whole game as plain files that work from any
// folder or static host (GitHub Pages), and even when index.html is opened from disk.
// The app bundle is inlined into index.html, because browsers refuse to load an
// external <script type="module"> from file://.
import { execSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = 'html';
// VITE_EDITION=static: with no class server set, the game runs the server's API in the browser
// (src/game/localServer.ts), so accounts, leaderboard, profiles, chat and the educator view all work.
execSync(`npx vite build --base ./ --outDir ${OUT} --emptyOutDir`, { stdio: 'inherit', env: { ...process.env, VITE_EDITION: 'static' } });

const index = join(OUT, 'index.html');
let html = readFileSync(index, 'utf8');
const m = /<script type="module" crossorigin src="\.\/assets\/(index-[\w-]+\.js)"><\/script>/.exec(html);
if (!m) throw new Error('entry script not found in html/index.html');
// "</script" inside the code would end the inline tag early; "<\/script" means the same to JS.
const js = readFileSync(join(OUT, 'assets', m[1]), 'utf8').replace(/<\/script/gi, '<\\/script');
// A replacer function, so "$&" and friends inside the minified code are kept literally.
html = html.replace(m[0], '').replace('</body>', () => `<script type="module">${js}</script>\n</body>`);
// From file:// a crossorigin stylesheet is refused (no CORS there); same-folder files don't need it.
html = html.replace(/ crossorigin(?=[\s>])/g, '');
writeFileSync(index, html);
rmSync(join(OUT, 'assets', m[1]));
writeFileSync(join(OUT, '.nojekyll'), '');
console.log(`html/ ready: ${readdirSync(join(OUT, 'assets')).length} assets, entry inlined (${(js.length / 1024).toFixed(0)} KB)`);
