// npm run examples: example exports (HTML, Markdown, PDF) in docs/examples, made by the export code from the synthetic
// contoso.test fixture device (the same data as the preview page and the store screenshots); never from a real tenant.
// The PDF is printed by headless Edge or Chrome (set BROWSER to the executable to pick one) with a throwaway profile.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = join(import.meta.dirname, '..');
const out = process.env.EXAMPLES_OUT ?? join(root, 'docs', 'examples');
const NAME = 'SettingLens_CONTOSO-PC-001_example';

// The same text on every machine: the export formats dates with toLocaleString, so use US English in UTC.
process.env.TZ = 'UTC';
const toLocale = Date.prototype.toLocaleString;
Date.prototype.toLocaleString = function (locales, options) { return toLocale.call(this, locales ?? 'en-US', options); };

// The state the panel has with every assignment section open (as preview.html?open=all) and no filter chosen, exported
// with everything loaded; the HTML opens as the panel does, the PDF shows every row. The export time is fixed so the files only change when the export code or the fixtures do.
const entry = `
import { SOURCES } from './assign/registry';
import { loadSection, SECTIONS } from './assign/sections';
import { fixtureContext, fixtureGraph } from './dev/assignments';
import { fixtureRaw } from './dev/fixture';
import { buildModel } from './core/model';
import { initialState } from './panel/state';
import { toHtml } from './export/html';
import { toMarkdown } from './export/markdown';
import { buildReport, openingFilter } from './export/report';

export async function examples() {
  const state = initialState();
  state.phase = 'ready';
  state.model = await buildModel(await fixtureRaw({ legacy: true }));
  state.loadedAt = state.model.collectedAt;
  const ctx = fixtureContext(fixtureGraph().graph, 'windows');
  for (const x of SECTIONS) {
    const src = SOURCES[x.id];
    if (!src) continue;
    await loadSection(state.sections, src, ctx, () => {}, () => true);
    state.openSections.add(x.id);
    for (const it of state.sections[x.id].data?.items ?? []) {
      if (it.more && src.more) state.more.set(x.id + ':' + it.id, await src.more(ctx, it));
    }
  }
  const report = buildReport(state, new Date(new Date(state.loadedAt).getTime() + 60000), 'all');
  return { html: toHtml(report, openingFilter(state, 'all', 'html')), pdf: toHtml(report, openingFilter(state, 'all', 'pdf')), markdown: toMarkdown(report) };
}
`;

const bundle = await build({
  stdin: { contents: entry, resolveDir: join(root, 'src'), sourcefile: 'examples-entry.ts', loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'warning',
});
const tmp = mkdtempSync(join(tmpdir(), 'setting-lens-examples-'));
try {
  const mod = join(tmp, 'examples.mjs');
  writeFileSync(mod, bundle.outputFiles[0].text);
  const { examples } = await import(pathToFileURL(mod).href);
  const { html, pdf, markdown } = await examples();

  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, `${NAME}.html`), html);
  writeFileSync(join(out, `${NAME}.md`), markdown);
  console.log(`wrote ${NAME}.html and ${NAME}.md`);

  const browser = [
    process.env.BROWSER,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/microsoft-edge',
    '/usr/bin/google-chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find((p) => p && existsSync(p));
  if (!browser) throw new Error('No Edge or Chrome found for the PDF: set BROWSER to the browser executable');
  // As "Save as PDF" in the panel prints it: every node open.
  const printable = join(tmp, 'print.html');
  writeFileSync(printable, pdf.replace(/<details(?![^>]*\bopen\b)/g, '<details open'));
  execFileSync(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${join(tmp, 'profile')}`,
    '--no-pdf-header-footer', '--virtual-time-budget=5000', `--print-to-pdf=${join(out, `${NAME}.pdf`)}`, pathToFileURL(printable).href], { stdio: 'ignore' });
  console.log(`wrote ${NAME}.pdf`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
