// npm run build        -> dist/extension (unpacked, fixed key, dev defaults) and dist/preview
// npm run build:store  -> dist/store (no key, no defaults, minified)
// npm run build:release -> dist/release (fixed key from config/manifest-key.txt, no defaults, minified): the
//                          unpacked build attached to GitHub releases, for use before or without the stores
import { build } from 'esbuild';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const store = process.argv.includes('--store');
const release = process.argv.includes('--release');
// Store and release builds are what users install: minified, and never with the dev defaults from config/local.json.
const shipped = store || release;
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const out = join(root, 'dist', store ? 'store' : release ? 'release' : 'extension');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

let devDefaults = {};
const local = join(root, 'config', 'local.json');
if (!shipped && existsSync(local)) {
  const l = JSON.parse(readFileSync(local, 'utf8'));
  devDefaults = { clientId: l.clientId, tenantId: l.tenantId };
}

await build({
  entryPoints: { sw: join(root, 'src/sw.ts'), panel: join(root, 'src/panel/main.ts'), options: join(root, 'src/options/options.ts'), portal: join(root, 'src/content/main.ts'), defender: join(root, 'src/content/defender.ts'), report: join(root, 'src/report/main.ts') },
  bundle: true,
  format: 'iife',
  target: 'chrome116',
  outdir: out,
  define: { DEV_DEFAULTS: JSON.stringify(devDefaults) },
  minify: shipped,
  sourcemap: shipped ? false : 'inline',
  logLevel: 'info',
});
for (const [from, to] of [['src/panel/panel.html', 'panel.html'], ['src/panel/panel.css', 'panel.css'], ['src/options/options.html', 'options.html'], ['src/report/report.html', 'report.html'], ['src/managed-schema.json', 'managed-schema.json']]) {
  copyFileSync(join(root, from), join(out, to));
}
const ICON_SIZES = [16, 32, 48, 128];
mkdirSync(join(out, 'icons'), { recursive: true });
for (const s of ICON_SIZES) copyFileSync(join(root, 'assets', 'icons', `icon-${s}.png`), join(out, 'icons', `icon-${s}.png`));
const icons = Object.fromEntries(ICON_SIZES.map((s) => [String(s), `icons/icon-${s}.png`]));
const manifest = {
  manifest_version: 3,
  name: 'Setting Lens for Intune',
  short_name: 'Setting Lens',
  version: pkg.version,
  // The stores reject a manifest description over 132 characters (npm run check enforces it).
  description: 'Search any Intune setting on a device and see which profiles set it, plus every assignment the device gets.',
  minimum_chrome_version: '116',
  icons,
  permissions: ['sidePanel', 'identity', 'storage', 'scripting'],
  host_permissions: ['https://intune.microsoft.com/*', 'https://graph.microsoft.com/*'],
  // Opt-in device pages (options page); asked for at runtime, so an update does not disable the extension.
  optional_host_permissions: ['https://security.microsoft.com/*', 'https://entra.microsoft.com/*', 'https://portal.azure.com/*'],
  background: { service_worker: 'sw.js' },
  side_panel: { default_path: 'panel.html' },
  action: { default_title: 'Setting Lens', default_icon: icons },
  options_page: 'options.html',
  // Reads the admin center's light or dark mode for the Auto theme; covered by the intune.microsoft.com host permission.
  content_scripts: [{ matches: ['https://intune.microsoft.com/*'], js: ['portal.js'], run_at: 'document_idle' }],
  storage: { managed_schema: 'managed-schema.json' },
};
if (!store) manifest.key = readFileSync(join(root, 'config', 'manifest-key.txt'), 'utf8').trim();
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));

if (!shipped) {
  const preview = join(root, 'dist', 'preview');
  rmSync(preview, { recursive: true, force: true });
  mkdirSync(preview, { recursive: true });
  await build({ entryPoints: [join(root, 'src/preview/preview.ts')], bundle: true, format: 'iife', target: 'chrome116', outfile: join(preview, 'preview.js'), logLevel: 'info' });
  copyFileSync(join(root, 'src/preview/preview.html'), join(preview, 'preview.html'));
  copyFileSync(join(root, 'src/panel/panel.css'), join(preview, 'panel.css'));
}
console.log(`built ${out}`);
