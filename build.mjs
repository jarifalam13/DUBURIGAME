// Builds Life as Duburi 3.0 twice from the same source:
//   dist/life-as-duburi-3.html   everything in one file (about 64 MB): open it in a browser, no internet needed
//   docs/                        index.html, app.js and the pictures and sounds as files, for GitHub Pages
//     node build.mjs [single|docs|artifact]      (artifact: like docs/, for a claude.ai page, in .artifact/)

import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), only = process.argv[2];
const b64 = (f) => readFileSync(join(here, 'assets', f)).toString('base64');
const css = readFileSync(join(here, 'src/ui/style.css'), 'utf8').replace('url(archivo.woff2)', `url(data:font/woff2;base64,${b64('archivo.woff2')})`).replaceAll('url(logo-mask.webp)', `url(data:image/webp;base64,${b64('logo-mask.webp')})`);
const icon = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#06303d"/><circle cx="16" cy="16" r="9" fill="none" stroke="#d8963a" stroke-width="3"/><circle cx="16" cy="16" r="3.4" fill="#9fe6f5"/></svg>');
const page = (script, head = '') => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Life as Duburi 3.0</title>${head}
<meta name="description" content="Pilot Duburi 4.5 and Dubomini 2.0 through a RoboSub course in a swimming pool. 1 to 4 players, by Team BRACU Duburi.">
<link rel="icon" href="${icon}">
<style>${css}</style>
</head>
<body>
<div id="app"><div class="boot">Loading</div></div>
<noscript><p style="padding:24px;color:#e3eef3">This game needs JavaScript and WebGL2.</p></noscript>
${script}
</body>
</html>
`;
const base = { entryPoints: { app: join(here, 'src/main.js') }, bundle: true, minify: true, format: 'iife', platform: 'browser', target: ['es2022'], legalComments: 'none', logLevel: 'warning' };
const kinds = ['.jpg', '.png', '.webp', '.mp3', '.gz'], loader = (k) => Object.fromEntries(kinds.map((e) => [e, k]));
const size = (f) => (statSync(f).isDirectory() ? readdirSync(f).reduce((n, x) => n + size(join(f, x)), 0) : statSync(f).size), mb = (n) => `${(n / 1048576).toFixed(1)} MB`;

if (!only || only === 'single') {
  const r = await build({ ...base, write: false, loader: { ...loader('dataurl'), '.gz': 'binary' } }), out = join(here, 'dist/life-as-duburi-3.html');
  mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, page(`<script>${r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}</script>`)); console.log(`dist/life-as-duburi-3.html  ${mb(size(out))}`);
}
async function folder(name, extra, head, plugins = []) {
  const out = join(here, name); rmSync(out, { recursive: true, force: true });
  await build({ ...base, outdir: out, assetNames: 'assets/[name]', loader: { ...loader('file'), ...extra }, plugins });
  writeFileSync(join(out, 'index.html'), page('<script src="app.js"></script>', head)); console.log(`${`${name}/`.padEnd(27)} ${mb(size(out))}`); return out;
}
if (!only || only === 'docs') writeFileSync(join(await folder('docs', {}), '.nojekyll'), '');
// the large figures as files of their own, written as text
const asText = { name: 'text', setup(b) { b.onLoad({ filter: /fig\d\.glb\.gz$/ }, ({ path }) => { const f = `assets/${path.split(/[\\/]/).pop().split('.')[0]}.txt`, to = join(b.initialOptions.outdir, f); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, 'data:application/gzip;base64,' + readFileSync(path).toString('base64')); return { contents: `export default ${JSON.stringify(f)}`, loader: 'js' }; }); } };
if (only === 'artifact') await folder('.artifact', { '.gz': 'binary' }, '\n<meta name="claude:search" content="Life as Duburi 3.0, a 3D underwater robotics game. You fly the Duburi 4.5 or Dubomini 2.0 vehicle through a RoboSub course in an indoor swimming pool: gate, slalom, bin, torpedoes and octagon. One to four players in split screen with keyboards, gamepads or an autopilot, an opening scene at the pool side, and a leaderboard. Realistic water, dark blue menus. Also: AUV simulator, submarine robot game, BRACU Duburi game.">', [asText]);
