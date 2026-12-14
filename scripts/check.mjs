// npm run check: release scans that tests do not cover. Run after npm run build:store.
// 1. No en dash or em dash in source, tests, docs (with the privacy policy), scripts, deploy, the README, CHANGELOG or LICENSE (house style).
// 2. The store build has no manifest key and no dev defaults (both belong to the unpacked dev build only),
//    and its description fits the stores' 132 character limit, and the Chrome Web Store host permission paragraph in
//    docs/store-listing.md fits its 1000 character field. The release build, when built, has the key that gives
//    the id in config/extension-id.txt and no dev defaults either.
// 3. config/local.json (tenant ids for the dev build) is not tracked.
// 4. The old names (Intune RSOA, Intune RSOP) do not come back in the source, the user-facing docs or the manifests.
// 5. Public files hold no private trace (see public-guard.mjs for which files are public and what counts): references
//    to the private notes, mail addresses or tenant domains other than the synthetic ones, or values from config/local.json.
//    PDFs are read as PDFs: the text outside their streams and each stream, inflated where it is compressed.
import { execSync } from 'node:child_process';
import { extensionId } from './extension-id.mjs';
import { findOldNames } from './name-guard.mjs';
import { findPdfTraces, findPrivateTraces, isPublic } from './public-guard.mjs';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const problems = [];

const DASH = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);
const walk = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
for (const p of [...['src', 'tests', 'docs', 'scripts', 'deploy', '.github'].flatMap((d) => (existsSync(join(root, d)) ? walk(join(root, d)) : [])), ...['README.md', 'CHANGELOG.md', 'LICENSE'].map((f) => join(root, f)).filter(existsSync)]) {
  if (/\.(png|ico)$/.test(p)) continue;
  if (DASH.test(readFileSync(p, 'utf8'))) problems.push(`en or em dash in ${p.slice(root.length + 1)}`);
}

const storeManifest = join(root, 'dist', 'store', 'manifest.json');
if (!existsSync(storeManifest)) problems.push('dist/store is missing: run npm run build:store first');
else {
  const manifest = JSON.parse(readFileSync(storeManifest, 'utf8'));
  if ('key' in manifest) problems.push('the store manifest has a key');
  if (manifest.description.length > 132) problems.push(`the store manifest description has ${manifest.description.length} characters (132 at most)`);
  for (const f of readdirSync(join(root, 'dist', 'store')).filter((f) => f.endsWith('.js'))) {
    // esbuild writes the defaults as { clientId: "<guid>", ... }; the store build has none.
    if (/clientId["']?\s*:\s*["'][0-9a-f-]{36}/i.test(readFileSync(join(root, 'dist', 'store', f), 'utf8'))) problems.push(`dev defaults in dist/store/${f}`);
  }
}

// The Chrome Web Store has one host permission field of 1000 characters: the first paragraph under its heading.
{
  const lines = readFileSync(join(root, 'docs', 'store-listing.md'), 'utf8').split(/\r?\n/);
  const at = lines.findIndex((l) => l.startsWith('## Host permission justification'));
  const text = at < 0 ? undefined : lines.slice(at + 1).find((l) => l.trim() !== '');
  if (!text || text.startsWith('#')) problems.push('docs/store-listing.md has no host permission justification paragraph');
  else if (text.length > 1000) problems.push(`the host permission justification in docs/store-listing.md has ${text.length} characters (1000 at most)`);
}

// The release build (when built) carries the committed key, so its id is the one in config/extension-id.txt,
// and like the store build it has no dev defaults.
const releaseDir = join(root, 'dist', 'release');
if (existsSync(join(releaseDir, 'manifest.json'))) {
  const manifest = JSON.parse(readFileSync(join(releaseDir, 'manifest.json'), 'utf8'));
  const id = readFileSync(join(root, 'config', 'extension-id.txt'), 'utf8').trim();
  if (!manifest.key) problems.push('the release manifest has no key');
  else if (extensionId(manifest.key) !== id) problems.push(`the release manifest key gives the id ${extensionId(manifest.key)}, not ${id} from config/extension-id.txt`);
  for (const f of readdirSync(releaseDir).filter((f) => f.endsWith('.js'))) {
    if (/clientId["']?\s*:\s*["'][0-9a-f-]{36}/i.test(readFileSync(join(releaseDir, f), 'utf8'))) problems.push(`dev defaults in dist/release/${f}`);
  }
}

if (execSync('git ls-files config/local.json', { cwd: root }).toString().trim()) problems.push('config/local.json is tracked');

const named = [
  ...walk(join(root, 'src')),
  ...['README.md', 'docs/privacy.md', 'CHANGELOG.md', 'docs/store-listing.md', 'dist/store/manifest.json', 'dist/extension/manifest.json'].map((f) => join(root, f)).filter(existsSync),
];
problems.push(...findOldNames(named.map((p) => ({ path: p.slice(root.length + 1).replaceAll('\\', '/'), text: readFileSync(p, 'utf8') }))));

// Before anything is tracked, split gives one empty name; the filter drops it.
const tracked = execSync('git ls-files', { cwd: root }).toString().trim().split('\n')
  .filter((p) => p && isPublic(p) && !/\.(png|ico)$/.test(p) && p !== 'package-lock.json' && !p.startsWith('tests/public-guard') && p !== 'scripts/public-guard.mjs');
const local = join(root, 'config', 'local.json');
const secrets = existsSync(local) ? Object.values(JSON.parse(readFileSync(local, 'utf8'))).map(String).filter((v) => v.length >= 6) : [];
// PDFs are read as PDFs (metadata and inflated streams), not as text: compressed bytes can look like a mail address by chance.
const pdf = (p) => p.endsWith('.pdf');
problems.push(...findPrivateTraces(tracked.filter((p) => !pdf(p)).map((p) => ({ path: p, text: readFileSync(join(root, p), 'utf8') })), secrets));
for (const p of tracked.filter(pdf)) problems.push(...findPdfTraces(p, readFileSync(join(root, p)), secrets));

if (problems.length) {
  console.error(problems.map((p) => `check: ${p}`).join('\n'));
  process.exit(1);
}
console.log('check: ok');
