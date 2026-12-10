// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { esc, toHtml } from '../../src/export/html';
import { wire } from '../../src/export/wire';
import { emptyFilter } from '../../src/core/filter';
import { buildReport } from '../../src/export/report';
import { mixed } from './cases';
import { chip, load, pressed, reading, visible } from './load';
import { report } from './sample';

const details = () => [...document.querySelectorAll('details')];

describe('toHtml', () => {
  it('names the extension in the footer', () => {
    expect(toHtml(report())).toContain(' with Setting Lens for Intune.</p>');
  });
  it('escapes every value', () => {
    expect(esc(`<a href="x">'&`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
    const html = toHtml(report({ device: { ...report().device, name: '<img src=x onerror=alert(1)>' } }));
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img');
  });
  it('is a standalone document whose one script is the toolbar code, with no report data', () => {
    const html = toHtml(report());
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<meta charset="utf-8">');
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    expect(html.match(/<script/gi)).toHaveLength(1);
    expect(scripts).toEqual([`(${wire.toString()})(document)`]);
    for (const value of ['CONTOSO', 'Defender', '7-Zip', 'adele']) expect(scripts[0]).not.toContain(value);
  });
  it('has the parts in order, the panel colours and print rules', () => {
    const html = toHtml(report());
    const at = (s: string) => html.indexOf(s);
    expect(at('<h2 class="part">Settings</h2>')).toBeGreaterThan(-1);
    expect(at('<h2 class="part">Settings</h2>')).toBeLessThan(at('<h2 class="part">Assignments</h2>'));
    expect(at('<h2 class="part">Assignments</h2>')).toBeLessThan(at('<h2 class="part" id="issues">Issues</h2>'));
    expect(html).toContain('--brand: #0f6cbd');
    expect(html).toContain('prefers-color-scheme: dark');
    expect(html).toContain('@media print');
  });
  it('opens categories and sections and keeps settings and items closed', () => {
    load(toHtml(report()));
    const groups = [...document.querySelectorAll('details[data-group]')] as HTMLDetailsElement[];
    const rows = [...document.querySelectorAll('details[data-search]')] as HTMLDetailsElement[];
    expect(groups.map((g) => g.querySelector('summary .name')?.textContent)).toEqual(['Defender', 'Apps', 'Scripts', 'Assignment errors']);
    expect(groups.every((g) => g.open)).toBe(true);
    expect(rows.map((r) => r.querySelector('summary .name')?.textContent)).toEqual(['Allow Archive Scanning', '7-Zip']);
    expect(rows.some((r) => r.open)).toBe(false);
  });
  it('shows states as badges with an icon and names sections not loaded', () => {
    load(toHtml(report()));
    const badge = (label: string) => [...document.querySelectorAll('.st')].find((b) => b.textContent === label);
    expect(badge('Failed')?.className).toBe('st err');
    expect(badge('Installed')?.className).toBe('st ok');
    expect(badge('Succeeded')?.querySelector('svg path')).not.toBeNull();
    expect(document.body.textContent).toContain('Not loaded when exported.');
  });
  it('has a theme button and dark colours that follow it, like the panel', () => {
    const html = toHtml(report());
    expect(html).toContain(':root[data-theme="dark"]');
    expect(html).toContain(':root:not([data-theme="light"])');
    load(html);
    expect(document.querySelector('#theme .theme-label')?.textContent).toBe('Auto');
  });
  it('makes the counters filters and links each issue to the row it names', () => {
    load(toHtml(report()));
    const counters = [...document.querySelectorAll('.counter')];
    expect(counters.map((c) => c.tagName)).toEqual(['BUTTON', 'BUTTON']);
    expect(counters.map((c) => c.getAttribute('data-switch'))).toEqual(['', 'errors']);
    const item = [...document.querySelectorAll('details[data-search]')].find((d) => d.querySelector('summary .name')?.textContent === '7-Zip')!;
    expect(item.getAttribute('data-flags')).toBe('error');
    const link = document.querySelector('.issues a[data-reveal]') as HTMLAnchorElement;
    expect([link.textContent, link.getAttribute('href')]).toEqual(['7-Zip', `#${item.id}`]);
    (counters[1] as HTMLButtonElement).click();
    const shown = (details() as HTMLDetailsElement[]).filter((d) => !d.hidden).map((d) => d.querySelector('summary .name')?.textContent);
    expect(shown).toEqual(['Apps', '7-Zip', 'Assignment errors']);
  });
  it('names an issue without a link when its row is not in the report', () => {
    const r = report();
    r.issues[0].entries[0].key = 'gone';
    load(toHtml(r));
    expect(document.querySelector('.issues a')).toBeNull();
    expect(document.querySelector('.issues li')?.textContent).toContain('7-Zip');
  });
  it('runs its toolbar: search hides what does not match, Expand all opens everything', () => {
    load(toHtml(report()));
    const input = document.getElementById('filter') as HTMLInputElement;
    input.value = '7-zip';
    input.dispatchEvent(new Event('input'));
    const shown = (details() as HTMLDetailsElement[]).filter((d) => !d.hidden).map((d) => d.querySelector('summary .name')?.textContent);
    expect(shown).toEqual(['Apps', '7-Zip', 'Assignment errors']);
    input.value = '';
    input.dispatchEvent(new Event('input'));
    (document.getElementById('expand-all') as HTMLButtonElement).click();
    expect((details() as HTMLDetailsElement[]).every((d) => d.open && !d.hidden)).toBe(true);
  });
  it('has the panel chips, with everything shown unless told otherwise', () => {
    load(toHtml(report()));
    expect([...document.querySelectorAll('[data-chip]')].map((c) => c.textContent)).toEqual(['Conflicts', 'Multiple profiles', 'Errors', 'Only not reported', 'Hide not applicable', 'Show not reported']);
    expect([...document.querySelectorAll('[data-chip]')].map((c) => c.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false', 'false', 'false', 'true']);
    expect(document.getElementById('showing')?.hidden).toBe(true);
  });
  it('opens with the given search and chips, the search escaped', () => {
    const query = '"><script>alert(1)</script>';
    const html = toHtml(report(), { ...emptyFilter(), query, errors: true });
    expect(html.match(/<script/gi)).toHaveLength(1);
    load(html);
    expect((document.getElementById('filter') as HTMLInputElement).value).toBe(query);
    expect([pressed('errors'), pressed('showNotReported')]).toEqual([true, false]);
    expect(document.querySelector('[data-switch="errors"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(document.getElementById('showing')?.textContent).toBe(`Filtered in this report: Search "${query}", Errors`);
    expect([...document.querySelectorAll('details.node')].some(visible)).toBe(false);
    expect([...document.querySelectorAll('[data-empty]')].filter(visible).map((n) => n.textContent)).toEqual(['No settings match.', 'No assignments match.', 'No issues match.']);
  });
  it('shows every row and the higher conflict count without the script', async () => {
    const r = buildReport(await mixed(), new Date('2026-11-28T10:00:00Z'), 'all');
    load(toHtml(r, emptyFilter()), false);
    expect([...document.querySelectorAll('details, li')].every(visible)).toBe(true);
    expect(reading(document.querySelector('[data-switch="conflicts"]'))).toBe(`${r.counters.find((c) => c.label === 'Conflicts')!.n}Conflicts`);
  });
  it('holds both readings of a conflict between unreported profiles', async () => {
    load(toHtml(buildReport(await mixed(), new Date('2026-11-28T10:00:00Z'), 'all')));
    const row = [...document.querySelectorAll('details.node')].find((d) => d.querySelector('.name')?.textContent === 'Unreported conflict')!;
    const outcome = () => reading(row.querySelector('.sources .source dd'));
    expect([reading(row.querySelector('.value')), outcome()]).toEqual(['Conflict', 'Conflict']);
    chip('showNotReported').click();
    expect([reading(row.querySelector('.value')), outcome()]).toEqual(['90', 'Duplicate']);
    expect([...document.querySelectorAll('.issues li')].filter((li) => visible(li) && li.textContent?.startsWith('Unreported conflict')).length)
      .toBeLessThan([...document.querySelectorAll('.issues li')].filter((li) => li.textContent?.startsWith('Unreported conflict')).length);
  });
  it('names turned-off sections in the header only when there are some', () => {
    expect(toHtml(report({ turnedOff: ['Apps'] }))).toContain('Turned off in options: Apps.');
    expect(toHtml(report())).not.toContain('Turned off in options');
  });
});
