// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { wire } from '../../src/export/wire';
import { chip, pressed, search } from './load';

const CHIPS: [key: string, show: string | null, label: string][] = [['conflicts', 'conflict', 'Conflicts'], ['multipleProfiles', 'multiple', 'Multiple profiles'],
  ['errors', 'error', 'Errors'], ['notReported', 'notReported', 'Only not reported'], ['hideNotApplicable', null, 'Hide not applicable'], ['showNotReported', null, 'Show not reported']];
const page = (on: string[] = ['showNotReported'], q = '') => {
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-unreported-conflicts');
  document.body.innerHTML = `
    <p id="showing" hidden></p>
    <div class="counters"><button class="counter" data-switch="" id="c-all">Settings</button><button class="counter" data-switch="conflicts" aria-pressed="false" id="c-conflict">Conflicts</button>
      <button class="counter" data-switch="errors" aria-pressed="false" id="c-error">Errors</button><button class="counter" data-goto="g3" id="c-gaps">Gaps</button></div>
    <div class="toolbar"><button id="expand-all">Expand all</button><button id="collapse-all">Collapse all</button>
      <button id="theme"><span class="theme-label">Auto</span></button><input id="filter" type="search" value="${q}">
      ${CHIPS.map(([key, show, label]) => `<button data-chip="${key}"${show ? ` data-show="${show}"` : ''} aria-pressed="${on.includes(key)}">${label}</button>`).join('')}</div>
    <div data-part="settings"><details data-group id="g1" open><summary>Defender<span data-count id="n1">4</span></summary>
      <details data-search="allow archive scanning&#10;allowed" data-flags="conflict error" id="s1"><summary>Allow Archive Scanning</summary><p>source</p></details>
      <details data-search="real-time monitoring" data-flags="multiple" id="s2"><summary>Real-time monitoring</summary></details>
      <details data-search="camera&#10;conflict" data-flags="conflict multiple notReported" data-search-own="camera&#10;90" data-flags-own="multiple notReported" id="s3"><summary>Camera</summary></details>
      <details data-search="tamper" data-flags="notReported unreported" id="s4"><summary>Tamper</summary></details>
    </details><p data-empty id="e-settings" hidden>No settings match.</p></div>
    <div data-part="assignments"><details data-group data-keep id="g2" open><summary>Apps<span data-count id="n2">2</span></summary>
      <details data-search="7-zip win32 app" data-flags="error" id="i1"><summary>7-Zip</summary></details>
      <details data-search="old tool" data-flags="notApplicable" id="i2"><summary>Old tool</summary></details>
      <p data-empty id="e-apps" hidden>Nothing assigned matches.</p>
    </details><p data-empty id="e-assignments" hidden>No assignments match.</p></div>
    <div data-part="issues"><details data-group id="g3"><summary>Resolution gaps</summary><ul><li data-search="x" data-flags=""><a href="#s2" data-reveal id="link">Real-time monitoring</a></li>
      <li data-search="tamper" data-flags="notReported unreported" id="l4"><a href="#s4" data-reveal id="link4">Tamper</a></li></ul></details>
      <details data-group id="g4"><summary>Conflicts<span data-count id="n4">1</span></summary><ul><li data-search="camera" data-flags="conflict multiple" data-when-counted id="l3"><a href="#s3" data-reveal>Camera</a></li></ul></details>
      <p data-empty id="e-issues" hidden>No issues match.</p></div>`;
  wire(document);
};
const el = (id: string) => document.getElementById(id) as HTMLDetailsElement;
const hidden = (...ids: string[]) => ids.map((id) => el(id).hidden);
const input = () => document.getElementById('filter') as HTMLInputElement;

describe('wire', () => {
  beforeEach(() => page());
  it('opens and closes everything', () => {
    el('expand-all').click();
    expect([...document.querySelectorAll('details')].every((d) => d.open)).toBe(true);
    el('collapse-all').click();
    expect([...document.querySelectorAll('details')].some((d) => d.open)).toBe(false);
  });
  it('hides rows that do not match, opens the matches and hides groups left empty', () => {
    search('ARCHIVE');
    expect(hidden('s1', 's2', 'g1', 'g2')).toEqual([false, true, false, true]);
    expect([el('s1').open, el('g1').open]).toEqual([true, true]);
  });
  it('restores everything when the search is cleared', () => {
    search('archive');
    search('');
    expect([...document.querySelectorAll('details, li')].some((d) => (d as HTMLElement).hidden)).toBe(false);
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

  describe('chips', () => {
    it('combine, so a row must match each', () => {
      chip('conflicts').click();
      expect(hidden('s1', 's2', 's3', 'i1')).toEqual([false, true, false, true]);
      chip('multipleProfiles').click();
      expect(hidden('s1', 's2', 's3')).toEqual([true, true, false]);
      expect([pressed('conflicts'), pressed('multipleProfiles')]).toEqual([true, true]);
      search('nothing');
      expect(hidden('s3', 'g1')).toEqual([true, true]);
    });
    it('Hide not applicable hides those rows only, and keeps a section it leaves empty', () => {
      chip('hideNotApplicable').click();
      expect(hidden('i1', 'i2', 's1')).toEqual([false, true, false]);
      el('i1').remove();
      search('');
      expect(hidden('g2', 'e-apps', 'e-assignments')).toEqual([false, false, true]);
    });
    it('Show not reported hides what no profile reports and switches the reading of their conflicts', () => {
      const off = () => document.documentElement.getAttribute('data-unreported-conflicts');
      expect(off()).toBeNull();
      chip('showNotReported').click();
      expect(off()).toBe('off');
      expect(hidden('s3', 's4', 'l3', 'g4', 'l4')).toEqual([false, true, true, true, false]);
      search('conflict');
      expect(hidden('s3')).toEqual([true]);
      search('90');
      expect(hidden('s3')).toEqual([false]);
      search('');
      chip('notReported').click();
      expect(off()).toBeNull();
      expect(hidden('s1', 's3', 's4')).toEqual([true, false, false]);
    });
    it('leave issues alone for Show not reported and Hide not applicable', () => {
      chip('showNotReported').click();
      chip('hideNotApplicable').click();
      expect(hidden('l4', 'g3')).toEqual([false, false]);
      chip('notReported').click();
      expect(hidden('l4', 'g3')).toEqual([false, false]);
    });
  });

  it('counts the visible rows of each group', () => {
    const counts = () => ['n1', 'n2', 'n4'].map((id) => el(id).textContent);
    expect(counts()).toEqual(['4', '2', '1']);
    chip('showNotReported').click();
    expect(counts()).toEqual(['3', '2', '0']);
    chip('errors').click();
    expect(counts()).toEqual(['1', '1', '0']);
  });
  it('says so when a part has nothing left', () => {
    expect(hidden('e-settings', 'e-apps', 'e-assignments', 'e-issues')).toEqual([true, true, true, true]);
    search('zip');
    expect(hidden('e-settings', 'e-apps', 'e-assignments', 'e-issues')).toEqual([false, true, true, false]);
    search('archive');
    expect(hidden('e-settings', 'e-assignments')).toEqual([true, false]);
  });

  describe('counters', () => {
    it('switch the matching chip, and show it', () => {
      el('c-error').click();
      expect(hidden('s1', 's2', 'i1')).toEqual([false, true, false]);
      expect([pressed('errors'), el('c-error').getAttribute('aria-pressed')]).toEqual([true, 'true']);
      chip('conflicts').click();
      expect(el('c-conflict').getAttribute('aria-pressed')).toBe('true');
      expect(hidden('s1', 'i1', 'g2')).toEqual([false, true, true]);
      el('c-error').click();
      expect([pressed('errors'), pressed('conflicts')]).toEqual([false, true]);
    });
    it('Settings clears the search and the "show only" chips, not the other two', () => {
      chip('hideNotApplicable').click();
      chip('errors').click();
      search('zip');
      el('c-all').click();
      expect(CHIPS.map(([key]) => key).filter(pressed)).toEqual(['hideNotApplicable', 'showNotReported']);
      expect(input().value).toBe('');
      expect(hidden('s1', 's2', 'i2')).toEqual([false, false, true]);
    });
    it('open the group they point to', () => {
      el('c-gaps').click();
      expect(el('g3').open).toBe(true);
    });
  });

  describe('issue links', () => {
    it('open the row, clearing a filter that hides it', () => {
      el('collapse-all').click();
      el('c-conflict').click();
      search('archive');
      expect(el('s2').hidden).toBe(true);
      el('link').click();
      expect([el('s2').hidden, el('s2').open, el('g1').open, input().value]).toEqual([false, true, true, '']);
      expect(pressed('conflicts')).toBe(false);
    });
    it('keep the filter when the row is shown', () => {
      chip('multipleProfiles').click();
      el('link').click();
      expect(pressed('multipleProfiles')).toBe(true);
    });
    it('turn Show not reported on when no profile reports the row', () => {
      chip('showNotReported').click();
      el('link').click();
      expect(pressed('showNotReported')).toBe(false);
      el('link4').click();
      expect([pressed('showNotReported'), el('s4').hidden, el('s4').open]).toEqual([true, false, true]);
    });
  });

  describe('start', () => {
    it('applies the chips and the search in the markup', () => {
      page(['conflicts'], 'Archive ');
      expect(hidden('s1', 's3', 'g2')).toEqual([false, true, true]);
      expect(el('c-conflict').getAttribute('aria-pressed')).toBe('true');
      expect(document.documentElement.getAttribute('data-unreported-conflicts')).toBe('off');
    });
    it('names what hides rows, and nothing when all are shown', () => {
      const line = () => (el('showing').hidden ? null : el('showing').textContent);
      expect(line()).toBeNull();
      page(['conflicts', 'hideNotApplicable'], ' Archive ');
      expect(line()).toBe('Filtered in this report: Search "Archive", Conflicts, Hide not applicable');
      page([]);
      expect(line()).toBe('Filtered in this report: Not reported hidden');
      page(['notReported', 'showNotReported']);
      expect(line()).toBe('Filtered in this report: Only not reported');
    });
  });

  it('prints what the chips show, opened, without a reset', () => {
    el('collapse-all').click();
    chip('errors').click();
    el('collapse-all').click();
    window.dispatchEvent(new Event('beforeprint'));
    expect(pressed('errors')).toBe(true);
    expect(hidden('s1', 's2')).toEqual([false, true]);
    expect([el('g1').open, el('s1').open, el('i1').open]).toEqual([true, true, true]);
  });
});
