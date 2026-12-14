// @vitest-environment jsdom
// The comparison chips in the Assignments and Issues tabs.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fixtureTemplate, fixtureTemplateItems } from '../src/dev/template';
import { comparison } from '../src/panel/template';
import { issueLists } from '../src/panel/labels';
import { noActions, type ViewState } from '../src/panel/state';
import { render } from '../src/panel/view';
import { ready } from './export/cases';
import { compared } from './reference-case';

let root: HTMLElement;
beforeEach(() => { document.body.innerHTML = '<div id="app"></div>'; root = document.getElementById('app') as HTMLElement; });
const q = (sel: string) => root.querySelector<HTMLElement>(sel);
const all = (sel: string) => [...root.querySelectorAll<HTMLElement>(sel)];
const pressed = (attr: string) => all(`[${attr}]`).filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.getAttribute(attr));
const names = (section: string) => all(`[data-section="${section}"] .list > li .name`).map((n) => n.textContent);
/** The fixture device with the invented template picked. */
async function picked(patch: Partial<ViewState> = {}, apps = false): Promise<ViewState> {
  const s = await ready(patch, apps);
  s.template = { list: [fixtureTemplate], picked: fixtureTemplate.id, items: fixtureTemplateItems({}), message: '' };
  return s;
}

describe('comparison chips in Assignments and Issues', () => {
  it('are not there while nothing is compared', async () => {
    for (const tab of ['assignments', 'issues'] as const) {
      render(root, await ready({ tab }), noActions());
      expect([all('[data-device]').length, all('[data-baseline]').length, q('#compared-with')]).toEqual([0, 0, null]);
    }
  });
  it('show the device chips and say where to change the comparison', async () => {
    for (const tab of ['assignments', 'issues'] as const) {
      const { state } = await compared({ tab });
      const setFilter = vi.fn();
      render(root, state, { ...noActions(), setFilter });
      expect(q('#compared-with')?.textContent).toBe('Compared with the reference device CONTOSO-PC-001. Change this in Settings.');
      expect(all('[data-device]').map((b) => b.textContent)).toEqual(['All', 'All differences', 'Different', 'Different status', 'Only on reference', 'Only on this device', 'Not compared']);
      expect([all('[data-baseline]').length, q('#template')]).toEqual([0, null]);
      q('#device-different')!.click();
      expect(setFilter).toHaveBeenCalledWith({ device: 'different' });
    }
  });
  it('show the template chips with the template name', async () => {
    for (const tab of ['assignments', 'issues'] as const) {
      render(root, await picked({ tab }), noActions());
      expect(q('#compared-with')?.textContent).toBe('Compared with Contoso template for Windows, Version 2. Change this in Settings.');
      expect(all('[data-baseline]').map((b) => b.textContent)).toEqual(['All', 'Different', 'Not set', 'Compare manually']);
    }
  });
  it('keep one selection for every tab', async () => {
    const { state } = await compared();
    state.filter.device = 'onlyB';
    for (const tab of ['settings', 'assignments', 'issues'] as const) {
      state.tab = tab;
      render(root, state, noActions());
      expect([tab, pressed('data-device')]).toEqual([tab, ['onlyB']]);
    }
  });
});

describe('Assignments under the comparison filter', () => {
  it('filters profiles and entries by their own label against the reference device', async () => {
    const { state } = await compared({ tab: 'assignments' }, true);
    state.openSections = new Set(['configuration', 'apps']);
    render(root, state, noActions());
    const profiles = names('configuration');
    const apps = names('apps');
    state.filter.device = 'differentStatus';
    render(root, state, noActions());
    expect([names('configuration'), names('apps').length]).toEqual([[], 1]);
    state.filter.device = 'different';
    render(root, state, noActions());
    expect([names('configuration'), names('apps').length]).toEqual([[], 0]);
    expect([profiles.length > 0, apps.length > 1]).toEqual([true, true]);
    state.filter.device = 'onlyB';
    render(root, state, noActions());
    expect([names('configuration'), names('apps')]).toEqual([[], []]);
    state.filter.device = 'onlyA';
    render(root, state, noActions());
    expect([names('configuration'), names('apps').length, all('[data-section="apps"] .reference-row').length]).toEqual([[], 1, 1]);
  });
  it('shows the profiles with a setting of the chosen template label and hides apps', async () => {
    const s = await picked({ tab: 'assignments' }, true);
    s.openSections = new Set(['configuration', 'apps']);
    // Each profile by its own source's label, not by the setting's.
    const different = new Set(comparison(s, s.model!.settings)!.settings.flatMap((x) => x.sources.filter((_, i) => x.baseline?.sources[i] === 'different').map((y) => y.profileName)));
    render(root, s, noActions());
    const every = names('configuration');
    s.filter.baseline = 'different';
    render(root, s, noActions());
    expect(names('configuration')).toEqual(every.filter((n) => different.has(n!)));
    expect([names('configuration').length > 0, names('configuration').length < every.length, names('apps')]).toEqual([true, true, []]);
    expect(q('#not-set-note')).toBeNull();
    s.filter.baseline = 'notSet';
    render(root, s, noActions());
    expect([names('configuration'), q('#not-set-note')?.textContent]).toEqual([[], 'Settings the template has but no profile sets belong to no profile; see Settings.']);
  });
  it('works together with the search', async () => {
    const { state } = await compared({ tab: 'assignments' }, true);
    state.openSections = new Set(['apps']);
    state.filter.device = 'differentStatus';
    render(root, state, noActions());
    const [app] = names('apps');
    state.profileFilter = { ...state.profileFilter, query: app! };
    render(root, state, noActions());
    expect(names('apps')).toEqual([app]);
    state.profileFilter = { ...state.profileFilter, query: 'Contoso no such app' };
    render(root, state, noActions());
    expect(names('apps')).toEqual([]);
  });
});

describe('Issues under the comparison filter', () => {
  it('says how many issues the filter hides; the tab badge keeps counting everything', async () => {
    const { state } = await compared({ tab: 'issues' });
    render(root, state, noActions());
    const badge = q('#tab-issues .bdg')?.textContent;
    const groups = all('.issue-group').length;
    expect([groups > 0, q('#issues-hidden')]).toEqual([true, null]);
    state.filter.device = 'onlyB';
    render(root, state, noActions());
    const l = issueLists(state.model!, state);
    const total = l.conflicts.length + l.errors.length + l.notReported.length + l.gaps.length + l.unmatched.length + l.itemErrors.length;
    expect([q('#tab-issues .bdg')?.textContent, all('.issue-group').length, q('#issues-hidden')?.textContent])
      .toEqual([badge, 0, `${total} issues hidden by the comparison filter`]);
    expect(q('.tab-issues .empty')?.textContent).toBe('No issues match.');
  });
});
