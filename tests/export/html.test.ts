// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { esc, toHtml } from '../../src/export/html';
import { wire } from '../../src/export/wire';
import { report } from './sample';

/** Loads an exported file into this document the way a browser would, running its one script. */
const load = (html: string) => {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const scripts = [...parsed.querySelectorAll('script')].map((s) => s.textContent ?? '');
  parsed.querySelectorAll('script').forEach((s) => s.remove());
  document.body.replaceChildren(...[...parsed.body.childNodes].map((n) => document.importNode(n, true)));
  for (const text of scripts) new Function('document', text)(document);
};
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
    expect(counters.map((c) => c.getAttribute('data-only'))).toEqual(['', 'error']);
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
  it('names turned-off sections in the header only when there are some', () => {
    expect(toHtml(report({ turnedOff: ['Apps'] }))).toContain('Turned off in options: Apps.');
    expect(toHtml(report())).not.toContain('Turned off in options');
  });
});
