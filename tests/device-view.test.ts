// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { categoryIds } from '../src/core/tree';
import { fixtureTemplate } from '../src/dev/template';
import { when } from '../src/panel/labels';
import { noActions, type ViewState } from '../src/panel/state';
import { settingsTree } from '../src/panel/template';
import { render } from '../src/panel/view';
import { compared } from './reference-case';

let root: HTMLElement;
beforeEach(() => { document.body.innerHTML = '<div id="app"></div>'; root = document.getElementById('app') as HTMLElement; });
const q = (sel: string) => root.querySelector<HTMLElement>(sel);
const text = () => root.textContent ?? '';
const picker = () => q('#template') as HTMLSelectElement | null;
/** Opens every category, so every row is drawn. */
const openAll = (s: ViewState) => { s.expanded = new Set(categoryIds(settingsTree(s, s.model!.settings).roots)); return s; };
const row = (name: string) => [...root.querySelectorAll<HTMLElement>('.tree [data-key]')].find((r) => r.querySelector(':scope > .row .name')?.textContent === name);

describe('reference bar and pin button', () => {
  it('shows the pinned device with Reload and Unpin, and a reload problem', async () => {
    const { state } = await compared();
    const reloadReference = vi.fn();
    const unpinReference = vi.fn();
    state.reference!.message = 'The reference device could not be reloaded: Graph returned 500.';
    render(root, state, { ...noActions(), reloadReference, unpinReference });
    expect(q('#reference')?.textContent).toContain(`Reference: CONTOSO-PC-001, loaded ${when('2026-11-28T08:30:00Z')}`);
    expect(q('#reference p.warn')?.textContent).toBe(state.reference!.message);
    q('#reference-reload')!.click();
    q('#reference-unpin')!.click();
    expect([reloadReference.mock.calls.length, unpinReference.mock.calls.length]).toEqual([1, 1]);
  });
  it('says the reference is kept but not compared while a device of another platform is shown', async () => {
    const { state } = await compared();
    state.model = { ...state.model!, platform: 'ios' };
    render(root, state, noActions());
    expect(q('#reference .reference-name')?.textContent).toBe('Reference: CONTOSO-PC-001 (Windows), not compared: this is an iOS/iPadOS device');
    expect([q('#reference-reload'), q('#reference-unpin')].every((b) => b !== null)).toBe(true);
    state.model = { ...state.model!, platform: 'macos' };
    render(root, state, noActions());
    expect(q('#reference .reference-name')?.textContent).toBe('Reference: CONTOSO-PC-001 (Windows), not compared: this is a macOS device');
    state.reference!.model = { ...state.reference!.model, platform: 'ios' };
    render(root, state, noActions());
    expect(q('#reference-platform')?.textContent).toBe('The reference device is an iOS/iPadOS device; only devices of the same platform can be compared.');
  });
  it('says while the reference reloads', async () => {
    const { state } = await compared();
    state.reference!.loading = true;
    render(root, state, noActions());
    expect([q('#reference')?.textContent?.includes('Reloading'), (q('#reference-reload') as HTMLButtonElement).disabled]).toEqual([true, true]);
  });
  it('has no bar without a reference; the header offers to pin once the device has loaded', async () => {
    const { state } = await compared();
    state.reference = null;
    state.compareWith = 'template';
    const pinReference = vi.fn();
    render(root, state, { ...noActions(), pinReference });
    expect([q('#reference'), q('#pin')?.textContent]).toEqual([null, 'Use as reference']);
    q('#pin')!.click();
    expect(pinReference).toHaveBeenCalledTimes(1);
    state.progress = 'Loading per-setting status, 1 profile left';
    render(root, state, noActions());
    expect((q('#pin') as HTMLButtonElement).disabled).toBe(true);
  });
  it('marks the reference device itself', async () => {
    const { state } = await compared();
    state.model = state.reference!.model;
    render(root, state, noActions());
    expect([q('#pin'), q('header .tag')?.textContent, text().includes('This is the reference device.')]).toEqual([null, 'Reference device', true]);
  });
});

describe('Compare with', () => {
  it('offers None, the templates and the reference device, and passes the choice on', async () => {
    const { state } = await compared();
    state.template.list = [fixtureTemplate];
    const pickReference = vi.fn();
    const pickTemplate = vi.fn();
    render(root, state, { ...noActions(), pickReference, pickTemplate });
    expect(q('label[for="template"]')?.textContent).toBe('Compare with');
    expect([...picker()!.options].map((o) => o.textContent)).toEqual(['None', 'Contoso template for Windows, Version 2', 'Reference device: CONTOSO-PC-001']);
    expect([picker()!.querySelector('optgroup')?.label, picker()!.value]).toEqual(['Templates', 'reference']);
    picker()!.value = fixtureTemplate.id;
    picker()!.dispatchEvent(new Event('change'));
    picker()!.value = 'reference';
    picker()!.dispatchEvent(new Event('change'));
    picker()!.value = '';
    picker()!.dispatchEvent(new Event('change'));
    expect([pickTemplate.mock.calls, pickReference.mock.calls.length]).toEqual([[[fixtureTemplate.id], [null]], 1]);
  });
  it('offers the reference for other platforms, and says when the platforms differ', async () => {
    const mac = await compared();
    mac.state.model = { ...mac.state.model!, platform: 'macos' };
    mac.state.reference!.model = { ...mac.state.reference!.model, platform: 'macos' };
    render(root, mac.state, noActions());
    expect([...picker()!.options].map((o) => o.textContent)).toEqual(['None', 'Reference device: CONTOSO-PC-001']);
    const other = await compared();
    other.state.model = { ...other.state.model!, platform: 'macos' };
    render(root, other.state, noActions());
    expect([picker(), text().includes('The reference device is a Windows device; only devices of the same platform can be compared.')]).toEqual([null, true]);
  });
  it('counts the labels, says it is no compliance result, and filters by label', async () => {
    const { state } = await compared();
    const setFilter = vi.fn();
    render(root, state, { ...noActions(), setFilter });
    expect(q('p.note.compared')?.textContent).toBe('Same 4, Different 1, Different status 0, Only on reference 1, Only on this device 1, Not compared 1. Compares what Intune configures and reports for the two devices. This is not a compliance result.');
    const chips = [...root.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="Device comparison"] [data-device]')];
    expect(chips.map((c) => c.textContent)).toEqual(['All', 'All differences · 3', 'Different · 1', 'Different status · 0', 'Only on reference · 1', 'Only on this device · 1', 'Not compared · 1']);
    expect(chips.map((c) => c.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false', 'false', 'false', 'false']);
    chips[3].click();
    expect(setFilter).toHaveBeenCalledWith({ device: 'differentStatus' });
    chips[2].click();
    expect(setFilter).toHaveBeenCalledWith({ device: 'different' });
    chips[1].click();
    expect(setFilter).toHaveBeenCalledWith({ device: 'differences' });
    expect(root.querySelectorAll('[data-baseline]').length).toBe(0);
  });
  it('notes different primary users', async () => {
    const { state } = await compared();
    state.model = { ...state.model!, user: { id: '00000000-0000-0000-0000-0000000000c3', upn: 'megan@contoso.test' } };
    render(root, state, noActions());
    expect(q('p.note.compared')?.textContent).toContain('The two devices have different primary users, so user settings can differ for that alone.');
  });
});

describe('rows', () => {
  it('shows the label under each row, and with its chip the settings only the reference has', async () => {
    const c = await compared();
    render(root, openAll(c.state), noActions());
    const changed = row(c.changed)!;
    const line = changed.querySelector<HTMLElement>(':scope > p.match')!;
    expect([line.className, line.textContent?.startsWith('Different value. Reference: '), changed.querySelector('button')?.getAttribute('aria-describedby')]).toEqual(['match device-different', true, line.id]);
    expect(row(c.added)!.querySelector(':scope > p.match')?.textContent).toBe('Only on this device');
    expect(row(c.removed)).toBeUndefined();
    c.state.filter.device = 'onlyA';
    render(root, c.state, noActions());
    const removed = row(c.removed)!;
    expect([removed.classList.contains('reference-row'), removed.querySelector(':scope > .row .tag')?.textContent, removed.querySelector(':scope > .row .st')]).toEqual([true, 'From the reference device', null]);
  });
});

describe('Assignments', () => {
  it('labels profiles and entries, lists those only the reference has, and says what still loads for the reference', async () => {
    const { state } = await compared({ tab: 'assignments', openSections: new Set(['configuration', 'apps']) }, true);
    render(root, state, noActions());
    const conf = q('[data-section="configuration"]')!;
    expect(conf.querySelectorAll('.bdg.device-same').length).toBe(conf.querySelectorAll('li').length);
    const apps = q('[data-section="apps"]')!;
    expect([apps.querySelectorAll('.bdg.device-differentStatus').length, apps.querySelector('.bdg.device-differentStatus')?.textContent]).toEqual([1, 'Different status']);
    expect(apps.querySelector('p.match.device-differentStatus')?.textContent).toMatch(/^Different state\. Reference: /);
    expect(apps.querySelector('.reference-row')?.textContent).toContain('From the reference device');
    state.reference!.sections.apps = { phase: 'loading', data: null, message: '', progress: 'Loading' };
    render(root, state, noActions());
    expect(q('#sec-apps')?.textContent).toContain('Loading for the reference device');
  });
});

describe('Export menu', () => {
  it('offers only the device comparison while the reference is compared', async () => {
    const { state } = await compared();
    state.exportMenu.open = true;
    render(root, state, noActions());
    expect(q('#export-only-template')?.parentElement?.textContent).toBe('Only the device comparison');
    expect((q('#export-only-template') as HTMLInputElement).disabled).toBe(false);
  });
});
