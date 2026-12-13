// npm run examples: example exports (HTML, Markdown, PDF) in docs/examples, made by the export code from the synthetic
// contoso.test fixture device (the same data as the preview page and the store screenshots); never from a real tenant.
// Three sets: the whole device, "Only the template comparison" with an invented template (src/dev/template.ts), and
// "Only the device comparison" of a made-up CONTOSO-PC-002 with the pinned CONTOSO-PC-001 (src/dev/reference.ts).
// The PDFs are printed by headless Edge or Chrome (set BROWSER to the executable to pick one) with a throwaway profile.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = join(import.meta.dirname, '..');
const out = process.env.EXAMPLES_OUT ?? join(root, 'docs', 'examples');
const NAMES = {
  device: 'SettingLens_CONTOSO-PC-001_example', comparison: 'SettingLens_CONTOSO-PC-001_template-comparison_example',
  reference: 'SettingLens_CONTOSO-PC-002_device-comparison_example',
};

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
import { exampleRaw, exampleTemplate, exampleTemplateItems } from './dev/template';
import { withReference } from './dev/reference';
import { buildModel } from './core/model';
import { initialState } from './panel/state';
import { toHtml } from './export/html';
import { toMarkdown } from './export/markdown';
import { buildReport, openingFilter } from './export/report';

async function ready(raw) {
  const state = initialState();
  state.phase = 'ready';
  state.model = await buildModel(raw);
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
  return state;
}
function exported(state, only) {
  const report = buildReport(state, new Date(new Date(state.loadedAt).getTime() + 60000), 'all', only);
  return { html: toHtml(report, openingFilter(state, 'all', 'html', only)), pdf: toHtml(report, openingFilter(state, 'all', 'pdf', only)), markdown: toMarkdown(report) };
}
export async function examples() {
  const raw = await fixtureRaw({ legacy: true });
  const more = await exampleRaw(raw);
  const compared = await ready(more);
  compared.template = { list: [exampleTemplate], picked: exampleTemplate.id, items: exampleTemplateItems(more.categories), message: '' };
  return { device: exported(await ready(raw), false), comparison: exported(compared, true), reference: exported(withReference(await ready(raw), raw), true) };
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
  const made = await examples();

  mkdirSync(out, { recursive: true });
  for (const [kind, name] of Object.entries(NAMES)) {
    writeFileSync(join(out, `${name}.html`), made[kind].html);
    writeFileSync(join(out, `${name}.md`), made[kind].markdown);
    console.log(`wrote ${name}.html and ${name}.md`);
  }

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
  for (const [kind, name] of Object.entries(NAMES)) {
    const printable = join(tmp, `${kind}.html`);
    const printed = join(tmp, `${kind}.pdf`);
    writeFileSync(printable, made[kind].pdf.replace(/<details(?![^>]*\bopen\b)/g, '<details open'));
    execFileSync(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${join(tmp, 'profile')}`,
      '--no-pdf-header-footer', '--virtual-time-budget=5000', `--print-to-pdf=${printed}`, pathToFileURL(printable).href], { stdio: 'ignore' });
    // Edge can hand the work to another process and exit before anything is written.
    if (!existsSync(printed)) throw new Error(`the browser wrote no ${name}.pdf: try another one with BROWSER`);
    copyFileSync(printed, join(out, `${name}.pdf`));
    console.log(`wrote ${name}.pdf`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
