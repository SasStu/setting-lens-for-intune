// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { wire } from '../../src/export/wire';

const page = () => {
  document.documentElement.removeAttribute('data-theme');
  document.body.innerHTML = `
    <div class="counters"><button class="counter" data-only="" id="c-all">Settings</button><button class="counter" data-only="conflict" aria-pressed="false" id="c-conflict">Conflicts</button>
      <button class="counter" data-only="error" aria-pressed="false" id="c-error">Errors</button><button class="counter" data-goto="g3" id="c-gaps">Gaps</button></div>
    <div class="toolbar"><button id="expand-all">Expand all</button><button id="collapse-all">Collapse all</button>
      <button id="theme"><span class="theme-label">Auto</span></button><input id="filter" type="search"></div>
    <details data-group id="g1" open><summary>Defender</summary>
      <details data-search="allow archive scanning allowed" data-flags="conflict error" id="s1"><summary>Allow Archive Scanning</summary><p>source</p></details>
      <details data-search="real-time monitoring" data-flags="" id="s2"><summary>Real-time monitoring</summary></details>
    </details>
    <details data-group id="g2" open><summary>Apps</summary>
      <details data-search="7-zip win32 app" data-flags="error" id="i1"><summary>7-Zip</summary></details>
    </details>
    <details data-group id="g3"><summary>Resolution gaps</summary><ul><li data-search="x" data-flags=""><a href="#s2" data-reveal id="link">Real-time monitoring</a></li></ul></details>`;
  wire(document);
};
const el = (id: string) => document.getElementById(id) as HTMLDetailsElement;
const search = (q: string) => {
  const input = document.getElementById('filter') as HTMLInputElement;
  input.value = q;
  input.dispatchEvent(new Event('input'));
};

describe('wire', () => {
  beforeEach(page);
  it('opens and closes everything', () => {
    el('expand-all').click();
    expect([...document.querySelectorAll('details')].every((d) => d.open)).toBe(true);
    el('collapse-all').click();
    expect([...document.querySelectorAll('details')].some((d) => d.open)).toBe(false);
  });
  it('hides rows that do not match, opens the matches and hides groups left empty', () => {
    search('ARCHIVE');
    expect(el('s1').hidden).toBe(false);
    expect(el('s1').open).toBe(true);
    expect(el('s2').hidden).toBe(true);
    expect(el('g1').hidden).toBe(false);
    expect(el('g1').open).toBe(true);
    expect(el('g2').hidden).toBe(true);
  });
  it('restores everything when the search is cleared', () => {
    search('archive');
    search('');
    expect([...document.querySelectorAll('details')].some((d) => d.hidden)).toBe(false);
  });
  it('clears the search and opens everything before printing', () => {
    search('archive');
    window.dispatchEvent(new Event('beforeprint'));
    expect((document.getElementById('filter') as HTMLInputElement).value).toBe('');
    expect([...document.querySelectorAll('details')].every((d) => d.open && !d.hidden)).toBe(true);
  });
  it('cycles the theme Auto, Dark, Light like the panel', () => {
    const theme = el('theme');
    const label = () => document.querySelector('.theme-label')?.textContent;
    theme.click();
    expect([document.documentElement.getAttribute('data-theme'), label()]).toEqual(['dark', 'Dark']);
    theme.click();
    expect([document.documentElement.getAttribute('data-theme'), label()]).toEqual(['light', 'Light']);
    theme.click();
    expect([document.documentElement.hasAttribute('data-theme'), label()]).toEqual([false, 'Auto']);
  });
  it('shows only conflicts or errors from a counter, and all again from Settings or a second click', () => {
    el('c-error').click();
    expect(['s1', 's2', 'i1'].map((id) => el(id).hidden)).toEqual([false, true, false]);
    expect(el('c-error').getAttribute('aria-pressed')).toBe('true');
    el('c-conflict').click();
    expect(['s1', 's2', 'i1', 'g2'].map((id) => el(id).hidden)).toEqual([false, true, true, true]);
    expect(el('c-error').getAttribute('aria-pressed')).toBe('false');
    el('c-conflict').click();
    expect([...document.querySelectorAll('details')].some((d) => d.hidden)).toBe(false);
    el('c-error').click();
    el('c-all').click();
    expect([...document.querySelectorAll('details')].some((d) => d.hidden)).toBe(false);
  });
  it('combines a counter with the search', () => {
    el('c-error').click();
    search('zip');
    expect(['s1', 'i1'].map((id) => el(id).hidden)).toEqual([true, false]);
  });
  it('opens the row an issue names, clearing a filter that hides it', () => {
    el('collapse-all').click();
    el('c-conflict').click();
    expect(el('s2').hidden).toBe(true);
    el('link').click();
    expect([el('s2').hidden, el('s2').open, el('g1').open]).toEqual([false, true, true]);
    expect(el('c-conflict').getAttribute('aria-pressed')).toBe('false');
  });
  it('opens the group a counter points to', () => {
    el('c-gaps').click();
    expect(el('g3').open).toBe(true);
  });
});
