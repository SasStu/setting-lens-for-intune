import { ICONS, type IconName } from '../panel/icons';
import type { PartStatus, Report, ReportItem, ReportSetting } from './report';
import { wire } from './wire';

/** The one way a value gets into the document: as text, never as markup. */
export const esc = (v: unknown) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : 'unknown');
export const PART_TEXT: Record<Exclude<PartStatus, 'loaded'>, string> = {
  notLoaded: 'Not loaded when exported.', loading: 'Still loading when exported.', needsPermission: 'Needs permission.', error: 'Failed to load.',
};

/** A panel icon as SVG text. The shapes are the panel's own constants, escaped all the same. */
const svg = (name: IconName, size = 16) => `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor"`
  + ` stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">`
  + (ICONS[name] as [string, Record<string, string>][]).map(([tag, attrs]) => `<${tag}${Object.entries(attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join('')}/>`).join('')
  + '</svg>';
const TONE_OF: Record<string, string> = { Succeeded: 'ok', Error: 'err', 'Not applicable': 'na', 'Not reported': 'nr' };
const TONE_ICON: Record<string, IconName> = { ok: 'check', err: 'dismiss', na: 'minus', nr: 'dashed', unk: 'question', warn: 'warning' };
/** A state as a panel badge: icon and text, so it reads in black and white too. */
const badge = (label: string, tone?: string | null) => {
  const t = tone ?? TONE_OF[label] ?? 'unk';
  return `<span class="st ${t}">${svg(TONE_ICON[t] ?? 'question', 12)}${esc(label)}</span>`;
};
const twisty = `<span class="twisty">${svg('chevronRight')}</span>`;
/** What the search looks in, lowercased. */
const searchText = (parts: string[]) => esc(parts.filter(Boolean).join(' ').toLowerCase());
/** A category, section or issue group: open by default, hidden by the search when nothing in it matches. */
const group = (name: string, count: string, body: string, id = '') => `<details class="grp" data-group open${id ? ` id="${id}"` : ''}><summary class="row cat">${twisty}`
  + `<span class="name">${esc(name)}</span><span class="counts">${esc(count)}</span></summary><div class="grp-body">${body}</div></details>`;
/** Counters filter like the panel's; Gaps goes to Issues. */
const COUNTER_ONLY: Record<string, string> = { Settings: '', Conflicts: 'conflict', Errors: 'error', 'Not reported': 'notreported' };
const ISSUE_FLAG: Record<string, string> = { Conflicts: 'conflict', Errors: 'error', 'Assignment errors': 'error', 'Not reported': 'notreported' };
const field = (label: string, value: string) => (value ? `<dt>${esc(label)}</dt><dd>${value}</dd>` : '');

const DARK = '--bg: #1f1f1f; --bg2: #292929; --bg3: #333333; --fg: #ffffff; --fg2: #d6d6d6; --fg3: #adadad; '
  + '--stroke: #525252; --stroke2: #383838; --brand: #479ef5; --brandbg: #0e2a47; '
  + '--ok: #54b054; --okbg: #0b2a0b; --err: #ee8a8f; --errbg: #3b0d12; --warn: #faa06b; --warnbg: #3d1a05; --unk: #c6b1de; --unkbg: #2a1f38;';
const CSS = `
:root {
  color-scheme: light dark;
  --bg: #ffffff; --bg2: #f5f5f5; --bg3: #ebebeb; --fg: #242424; --fg2: #424242; --fg3: #616161;
  --stroke: #d1d1d1; --stroke2: #e0e0e0; --brand: #0f6cbd; --brandbg: #ebf3fc;
  --ok: #0e700e; --okbg: #f1faf1; --err: #b10e1c; --errbg: #fdf3f4; --warn: #8a3707; --warnbg: #fff4ec; --unk: #5c2e91; --unkbg: #f7f4fb;
}
/* Auto follows the browser; the theme button sets data-theme like the panel. */
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${DARK} } }
:root[data-theme="dark"] { color-scheme: dark; ${DARK} }
:root[data-theme="light"] { color-scheme: light; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
body { margin: 0 auto; max-width: 1100px; padding: 0 16px 32px; background: var(--bg); color: var(--fg); font: 13px/18px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; overflow-wrap: anywhere; }
.icon { flex: none; }
h1 { font-size: 18px; line-height: 24px; font-weight: 600; margin: 0; }
h2.part { display: flex; align-items: center; gap: 8px; margin: 20px 6px 6px; font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--fg3); }
h2.part::after { content: ""; flex: 1; height: 1px; background: var(--stroke2); }
.head { padding: 16px 0 12px; display: flex; flex-direction: column; gap: 10px; border-bottom: 1px solid var(--stroke2); }
.title { display: flex; gap: 10px; align-items: center; }
.device-tile { width: 40px; height: 40px; border-radius: 6px; background: var(--brandbg); color: var(--brand); display: flex; align-items: center; justify-content: center; flex: none; }
.os { margin: 0; font-size: 12px; color: var(--fg3); }
.meta { margin: 0; font-size: 12px; color: var(--fg3); display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; }
.meta-item { display: inline-flex; align-items: center; gap: 4px; }
.counters { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 6px; }
.counter { display: flex; flex-direction: column; padding: 6px 8px; border: 1px solid var(--stroke2); border-radius: 6px; }
.counter .n { font-size: 18px; line-height: 24px; font-weight: 600; }
.counter .label { font-size: 11px; line-height: 14px; color: var(--fg3); overflow-wrap: normal; }
.counter.err .n { color: var(--err); }
button.counter { font: inherit; color: inherit; background: none; text-align: left; cursor: pointer; }
button.counter:hover { border-color: var(--stroke); background: var(--bg2); }
button.counter[aria-pressed="true"] { border-color: var(--brand); background: var(--brandbg); }
.ti { display: none; }
:root:not([data-theme]) .ti-auto, :root[data-theme="dark"] .ti-dark, :root[data-theme="light"] .ti-light { display: inline-flex; }
.link { color: var(--brand); text-decoration: none; }
.link:hover { text-decoration: underline; }
.flash > summary, li.flash, h2.flash { outline: 2px solid var(--brand); outline-offset: -2px; }
.toolbar { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 8px 0; background: var(--bg); border-bottom: 1px solid var(--stroke2); }
.tool { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 8px; border: 0; border-radius: 4px; background: none; color: var(--fg2); font: inherit; font-size: 12px; cursor: pointer; }
.tool:hover { background: var(--bg3); }
.spacer { flex: 1; }
.search { display: flex; align-items: center; gap: 6px; height: 32px; min-width: 240px; padding: 0 8px; border: 1px solid var(--stroke); border-bottom: 2px solid var(--fg3); border-radius: 4px; color: var(--fg3); }
.search:focus-within { border-bottom-color: var(--brand); }
.search input { flex: 1; min-width: 0; padding: 0; border: 0; background: transparent; color: var(--fg); font: inherit; outline: none; }
summary { list-style: none; cursor: pointer; }
summary::-webkit-details-marker { display: none; }
.row { display: flex; gap: 6px; align-items: center; min-height: 32px; padding: 4px 6px; border-radius: 4px; }
.row:hover { background: var(--bg2); }
.row .name { flex: 1 1 40%; min-width: 0; }
.row.cat .name { font-weight: 600; }
.row .value { flex: 0 1 35%; min-width: 0; color: var(--fg3); font-size: 12px; text-align: right; }
.row.conflict .value { color: var(--err); font-weight: 600; }
.row > .scope, .row > .type, .row > .st { flex: none; white-space: nowrap; overflow-wrap: normal; }
.twisty { display: inline-flex; width: 16px; height: 16px; color: var(--fg3); flex: none; transition: transform 0.1s; }
details[open] > summary .twisty { transform: rotate(90deg); }
.counts { color: var(--fg3); font-size: 12px; }
.scope, .type { color: var(--fg3); font-size: 11px; }
.grp-body { padding-left: 22px; }
.st { display: inline-flex; align-items: center; gap: 4px; height: 20px; padding: 0 6px; border-radius: 4px; font-size: 11px; font-weight: 600; white-space: nowrap; overflow-wrap: normal; }
.st.ok { color: var(--ok); background: var(--okbg); }
.st.err { color: var(--err); background: var(--errbg); }
.st.na { color: var(--fg3); background: var(--bg2); }
.st.nr { color: var(--fg3); border: 1px dashed var(--stroke); }
.st.unk { color: var(--unk); background: var(--unkbg); }
.st.warn { color: var(--warn); background: var(--warnbg); }
.sources, .detail { display: flex; flex-direction: column; margin: 2px 4px 8px 22px; border: 1px solid var(--stroke2); border-radius: 6px; }
.source { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; }
.source + .source { border-top: 1px solid var(--stroke2); }
.source-head { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.source-head .icon { color: var(--fg3); }
.source-head .name { flex: 1; min-width: 12ch; font-weight: 600; }
.detail { gap: 6px; padding: 8px 10px; font-size: 12px; }
.fields { display: grid; grid-template-columns: 88px minmax(0, 1fr); gap: 2px 8px; margin: 0; font-size: 12px; }
.fields dt { color: var(--fg3); }
.fields dd { margin: 0; min-width: 0; }
.fields .v { font-weight: 600; }
ul { list-style: none; margin: 0; padding: 0; }
.mini li { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 2px 0; }
.note { margin: 4px 6px; color: var(--fg3); font-size: 12px; }
.issues li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; min-height: 28px; padding: 4px 6px; border-radius: 4px; }
.issues li:hover { background: var(--bg2); }
.path { color: var(--fg3); font-size: 12px; }
.incomplete li { color: var(--warn); padding: 2px 6px; }
@media print {
  :root, :root[data-theme] { color-scheme: light;
    --bg: #ffffff; --bg2: #f5f5f5; --bg3: #ebebeb; --fg: #000000; --fg2: #242424; --fg3: #444444; --stroke: #999999; --stroke2: #cccccc; --brand: #0f6cbd; --brandbg: #ebf3fc;
    --ok: #0e700e; --okbg: #f1faf1; --err: #b10e1c; --errbg: #fdf3f4; --warn: #8a3707; --warnbg: #fff4ec; --unk: #5c2e91; --unkbg: #f7f4fb; }
  body { max-width: none; padding: 0; }
  .toolbar { display: none; }
  .twisty { display: none; }
  h2.part { break-before: page; } h2.part:first-of-type, h2.part.tail { break-before: auto; }
  h2, summary { break-after: avoid; } .row, .source, .issues li { break-inside: avoid; }
  * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
}
`;

function settingRow(s: ReportSetting, id: string): string {
  const conflict = s.outcome === 'Conflict';
  const sources = s.sources.map((x) => `<div class="source"><div class="source-head">${svg('layers')}<span class="name">${esc(x.profile)}</span>`
    + `<span class="type">${esc(x.type)}</span>${badge(x.status)}</div><dl class="fields">${field('Value', `<span class="v">${esc(x.value)}</span>`)}`
    + `${field('Assigned', esc(x.via.join('; ')))}</dl></div>`).join('');
  const flags = [conflict ? 'conflict' : '', s.status === 'Error' ? 'error' : '', s.status === 'Not reported' ? 'notreported' : ''].filter(Boolean).join(' ');
  return `<details class="node" id="${id}" data-flags="${flags}" data-search="${searchText([s.name, s.scope, s.value, s.status, s.outcome, ...s.sources.map((x) => x.profile)])}">`
    + `<summary class="row set${conflict ? ' conflict' : ''}">${twisty}<span class="name">${esc(s.name)}</span><span class="scope">${esc(s.scope)}</span>`
    + `<span class="value">${esc(s.value)}</span>${badge(s.status)}</summary>`
    + `<div class="sources">${s.outcome && s.outcome !== 'Single' ? `<div class="source"><dl class="fields">${field('Outcome', esc(s.outcome))}</dl></div>` : ''}${sources}</div></details>`;
}

function itemRow(i: ReportItem, id: string): string {
  const detail = i.detail.length === 0 ? '' : `<ul class="mini">${i.detail.map((d) => `<li><span>${esc(d.name)}${d.value ? `: ${esc(d.value)}` : ''}</span>`
    + `${d.state ? badge(d.state, d.tone) : ''}${d.errorCode ? `<span class="path">Error code ${esc(d.errorCode)}</span>` : ''}</li>`).join('')}</ul>`;
  return `<details class="node" id="${id}" data-flags="${i.tone === 'err' ? 'error' : ''}" data-search="${searchText([i.name, i.type, i.intent, i.resolution, i.state, ...i.detail.map((d) => d.name)])}">`
    + `<summary class="row item">${twisty}<span class="name">${esc(i.name)}</span><span class="type">${esc(i.type)}</span>`
    + `${i.intent ? `<span class="type">${esc(i.intent)}</span>` : ''}${badge(i.state, i.tone)}</summary>`
    + `<div class="detail"><dl class="fields">${field('Assignment', esc(i.resolution))}${field('Via', esc(i.via.join('; ') || i.reason))}`
    + `${field('Error code', esc(i.errorCode))}</dl>${detail}</div></details>`;
}

/**
 * A standalone document that looks like the panel: inline CSS for light, dark and print, every value escaped, and one
 * script with no data in it (the toolbar code from wire.ts). The tree is native <details>, so it works without the script.
 */
export function toHtml(r: Report): string {
  // Element ids by key, so an issue can link to its row; the first place a key shows wins.
  const ids = new Map<string, string>();
  const idOf = (key: string) => {
    if (!ids.has(key)) ids.set(key, `r${ids.size + 1}`);
    return ids.get(key)!;
  };
  const counterTone = (label: string, n: number) => (n > 0 && /error|conflict/i.test(label) ? ' err' : '');
  const settings = r.settings.map((g) => group(g.category, String(g.settings.length), g.settings.map((s) => settingRow(s, idOf(s.key))).join(''))).join('');
  const sections = r.sections.map((p) => group(p.title, p.status === 'loaded' ? String(p.items.length) : PART_TEXT[p.status].replace(/\.$/, ''),
    p.status !== 'loaded' ? `<p class="note">${esc(PART_TEXT[p.status])}${p.message ? ` ${esc(p.message)}` : ''}</p>`
      : `${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}${p.items.map((i) => itemRow(i, idOf(i.key))).join('') || (p.note ? '' : '<p class="note">Nothing assigned matches.</p>')}`
        + (p.incomplete.length > 0 ? `<ul class="incomplete">${p.incomplete.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''))).join('');
  const issues = r.issues.length === 0 ? '<p class="note">No issues found in what was loaded.</p>'
    : r.issues.map((g) => group(g.title, String(g.entries.length), `<ul class="issues">${g.entries.map((e) =>
      `<li data-search="${searchText([e.name, e.detail])}" data-flags="${ISSUE_FLAG[g.title] ?? ''}">`
      + (ids.has(e.key) ? `<a class="link" href="#${ids.get(e.key)}" data-reveal>${esc(e.name)}</a>` : `<span>${esc(e.name)}</span>`)
      + `<span class="path">${esc(e.detail)}</span></li>`).join('')}</ul>`, g.title === 'Resolution gaps' ? 'gaps' : '')).join('');
  const gapsTarget = r.issues.some((g) => g.title === 'Resolution gaps') ? 'gaps' : 'issues';
  const counter = (c: { label: string; n: number }) => {
    const inner = `<span class="n">${c.n}</span><span class="label">${esc(c.label)}</span>`;
    const tone = counterTone(c.label, c.n);
    const only = COUNTER_ONLY[c.label];
    if (only !== undefined) {
      return `<button type="button" class="counter${tone}" data-only="${only}"${only ? ' aria-pressed="false" title="Show only these"' : ' title="Show all"'}>${inner}</button>`;
    }
    if (c.label === 'Gaps') return `<button type="button" class="counter${tone}" data-goto="${gapsTarget}" title="Go to Issues">${inner}</button>`;
    return `<div class="counter${tone}">${inner}</div>`;
  };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">`
    + `<title>${esc(r.title)}</title><style>${CSS}</style></head><body>`
    + `<header class="head"><div class="title"><span class="device-tile">${svg('device', 20)}</span><div><h1>${esc(r.device.name)}</h1>`
    + `<p class="os">${esc(r.device.os)}</p></div></div>`
    + `<p class="meta"><span class="meta-item">${svg('person', 14)}${esc(r.device.user)}</span><span>Serial ${esc(r.device.serial)}</span>`
    + `<span>Last sync ${esc(when(r.device.lastSync))}</span></p>`
    + `<p class="meta">Loaded ${esc(when(r.loadedAt))}, exported ${esc(when(r.exportedAt))} with Setting Lens for Intune.</p>`
    + `<div class="counters">${r.counters.map(counter).join('')}</div>`
    + (r.filters.length > 0 ? `<p class="meta">Filters: ${esc(r.filters.join(', '))}</p>` : '')
    + (r.turnedOff.length > 0 ? `<p class="meta">Turned off in options: ${esc(r.turnedOff.join(', '))}.</p>` : '')
    + '</header>'
    + '<div class="toolbar"><button class="tool" type="button" id="expand-all">Expand all</button><button class="tool" type="button" id="collapse-all">Collapse all</button>'
    + '<button class="tool" type="button" id="theme" aria-label="Theme: Auto" title="Switch the theme (Auto, Dark, Light); Auto follows the browser.">'
    + `<span class="ti ti-auto">${svg('theme')}</span><span class="ti ti-dark">${svg('moon')}</span><span class="ti ti-light">${svg('sun')}</span><span class="theme-label">Auto</span></button>`
    + `<span class="spacer"></span><label class="search">${svg('search')}<input id="filter" type="search" placeholder="Search the report" aria-label="Search the report"></label></div>`
    + `<h2 class="part">Settings</h2>${settings || '<p class="note">No settings match.</p>'}`
    + `<h2 class="part">Assignments</h2>${sections}`
    + `<h2 class="part" id="issues">Issues</h2>${issues}`
    + (r.incomplete.length > 0 ? `<h2 class="part tail">Incomplete data</h2><ul class="incomplete">${r.incomplete.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '')
    + `<script>(${wire.toString()})(document)</script>`
    + '</body></html>';
}
