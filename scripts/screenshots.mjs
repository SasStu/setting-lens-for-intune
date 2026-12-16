// npm run screenshots: store screenshots (1280x800) and the two promotional tiles (440x280, 1400x560) from the preview page,
// run after npm run build.
// They show only the synthetic contoso.test fixture data of dist/preview; never take store images from a real tenant.
// Uses headless Edge or Chrome (set BROWSER to the executable to pick one) with a throwaway profile.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = join(import.meta.dirname, '..');
const preview = join(root, 'dist', 'preview');
const out = join(root, 'docs', 'store-screenshots');
if (!existsSync(join(preview, 'preview.js'))) throw new Error('dist/preview is missing: run npm run build first');

const browser = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/microsoft-edge',
  '/usr/bin/google-chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => p && existsSync(p));
if (!browser) throw new Error('No Edge or Chrome found: set BROWSER to the browser executable');

const W = 1280;
const H = 800;
const PANEL = 420;

/** One store image: a caption on the left and one or more panels from preview.html on the right. */
const shots = [
  { file: '01-settings', theme: 'light', title: 'Which profile sets this?', lines: ['Search any setting and see its effective value on the device and every profile that sets it.', 'Each profile with its value, status and how it reaches the device. Conflicts are marked in red.'], panels: ['tab=settings&open=all&q=archive'] },
  { file: '02-issues', theme: 'dark', title: 'Conflicts and errors at a glance', lines: ['The Issues tab collects conflicts, errors, settings that are not reported and resolution gaps.'], panels: ['tab=issues&open=all'] },
  { file: '03-assignments', theme: 'light', title: 'Every assignment that reaches it', lines: ['Configuration, compliance, updates, apps, scripts and remediations, enrollment and app protection.', 'Each with its group, include or exclude, assignment filter and state.'], panels: ['tab=assignments&open=all'] },
  { file: '04-platforms', theme: 'dark', title: 'Windows, Apple, Android and Linux', lines: ['iOS/iPadOS and macOS (including .mobileconfig payloads), Android Enterprise and Linux devices.'], panels: ['tab=settings&open=all&platform=macos', 'tab=settings&open=all&platform=android'] },
  { file: '05-export', theme: 'light', title: 'Export the whole device', lines: ['HTML, Markdown, PDF or CSV, with everything loaded or only what the filters show. Secrets stay masked.'], panels: ['tab=settings&open=all&export=html'], wide: true },
  { file: '06-compare', theme: 'dark', title: 'Compare with a baseline or another device', lines: ['Left: the settings next to a Microsoft security baseline of your tenant.', 'Right: the open device next to a pinned reference device. Not a compliance result.'], panels: ['tab=settings&open=all&template=1&baseline=different', 'tab=settings&open=all&reference=1&device=differences'] },
  /** Promotional tiles: the small one has no panel, which would be unreadable at that size. */
  { file: 'promo-small-440x280', theme: 'light', w: 440, h: 280, tile: true, title: 'Which profile sets this?' },
  { file: 'promo-large-1400x560', theme: 'light', w: 1400, h: 560, big: true, title: 'Which profile sets this?', lines: ['Search any Intune setting on a device and see which profiles set it.'], panels: ['tab=settings&open=all&q=archive'] },
];

const icon = readFileSync(join(root, 'assets', 'icons', 'icon-large.svg'), 'utf8').trim();

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const page = (s) => {
  const dark = s.theme === 'dark';
  const w = s.w ?? W;
  const h = s.h ?? H;
  const background = dark ? 'linear-gradient(135deg, #10243e, #1b1b1f)' : 'linear-gradient(135deg, #e8f1fb, #f7f7f9)';
  if (s.tile) {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
html, body { margin: 0; width: ${w}px; height: ${h}px; overflow: hidden; }
body { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; font-family: "Segoe UI", system-ui, sans-serif;
  background: ${background}; color: ${dark ? '#f3f3f3' : '#1b1b1f'}; }
svg { width: 88px; height: 88px; margin-bottom: 14px; }
.name { font-size: 28px; font-weight: 600; line-height: 1.2; margin-bottom: 10px; }
.claim { font-size: 24px; line-height: 1.2; opacity: .8; }
</style></head><body>${icon}<div class="name">Setting Lens for Intune</div><div class="claim">${esc(s.title)}</div></body></html>`;
  }
  const width = s.wide ? 760 : PANEL;
  // The wrapper clips the dashed right border that preview.html draws at the panel edge.
  const frames = s.panels.map((q) => `<div class="frame" style="width:${width - 2}px"><iframe src="preview.html?w=${width}&theme=${s.theme}&${q}" width="${width}" height="${h - 48}"></iframe></div>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
html, body { margin: 0; width: ${w}px; height: ${h}px; overflow: hidden; }
body { display: flex; align-items: center; gap: ${s.big ? 64 : 40}px; padding: 0 ${s.big ? 64 : 40}px; box-sizing: border-box; font-family: "Segoe UI", system-ui, sans-serif;
  background: ${background}; color: ${dark ? '#f3f3f3' : '#1b1b1f'}; }
.text { flex: 1; min-width: 0; }
h1 { font-size: ${s.big ? 60 : 40}px; font-weight: 600; line-height: 1.15; margin: 0 0 20px; }
p { font-size: ${s.big ? 26 : 20}px; line-height: 1.45; margin: 0 0 12px; opacity: .85; }
.brand { font-size: ${s.big ? 20 : 16}px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; opacity: .7; margin-bottom: 16px; }
.panels { display: flex; gap: 20px; }
.frame { overflow: hidden; border-radius: 8px; box-shadow: 0 8px 28px #0005; background: ${dark ? '#1f1f1f' : '#fff'}; }
iframe { display: block; border: 0; }
</style></head><body><div class="text"><div class="brand">Setting Lens for Intune</div><h1>${esc(s.title)}</h1>${s.lines.map((l) => `<p>${esc(l)}</p>`).join('')}</div><div class="panels">${frames}</div></body></html>`;
};

/** Waits up to 30 seconds for a file that another process writes, until its size holds for a quarter second. */
function waitForFile(path) {
  const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  let last = -1;
  for (let waited = 0; waited < 30000; waited += 250) {
    const size = existsSync(path) ? statSync(path).size : -1;
    if (size > 0 && size === last) return;
    last = size;
    sleep(250);
  }
}

mkdirSync(out, { recursive: true });
for (const s of shots) {
  const html = join(preview, `store-${s.file}.html`);
  writeFileSync(html, page(s));
  const png = join(out, `${s.file}.png`);
  rmSync(png, { force: true });
  // A fresh profile per image: a headless Edge can outlive its screenshot, and a second start on its profile writes nothing.
  const profile = mkdtempSync(join(tmpdir(), 'setting-lens-shots-'));
  try {
    execFileSync(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`,
      `--window-size=${s.w ?? W},${s.h ?? H}`, '--force-device-scale-factor=1', '--virtual-time-budget=5000', `--screenshot=${png}`, pathToFileURL(html).href], { stdio: 'ignore' });
    // Edge's launcher can exit before its browser process has written the image: wait for the file to appear and stop growing.
    waitForFile(png);
  } finally {
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch { /* a profile still in use is left in the temp folder */ }
  }
  if (!existsSync(png)) throw new Error(`the browser wrote no docs/store-screenshots/${s.file}.png`);
  console.log(`wrote docs/store-screenshots/${s.file}.png`);
}
