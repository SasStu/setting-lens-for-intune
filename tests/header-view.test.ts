// @vitest-environment jsdom
// The orange compare area under the blue bar, and the header button row (Use as reference, Load apps, Load scripts).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { idleSection } from '../src/assign/types';
import type { SectionId, SectionPhase } from '../src/assign/types';
import { noActions, type ViewState } from '../src/panel/state';
import { render } from '../src/panel/view';
import { ready } from './export/cases';
import { compared } from './reference-case';

let root: HTMLElement;
beforeEach(() => { document.body.innerHTML = '<div id="app"></div>'; root = document.getElementById('app') as HTMLElement; });
const q = (sel: string) => root.querySelector<HTMLElement>(sel);
const button = (sel: string) => q(sel) as HTMLButtonElement | null;
const pending = <T extends ViewState>(s: T): T => { s.pendingDevice = '00000000-0000-0000-0000-0000000000c3'; return s; };
/** The text on the left and the button on the right, as in the blue bar. */
const sides = (sel: string) => [q(sel)?.firstElementChild?.tagName, q(sel)?.firstElementChild?.textContent, q(sel)?.lastElementChild?.tagName, q(sel)?.lastElementChild?.textContent];
const phase = (s: ViewState, id: SectionId, p: SectionPhase) => { s.sections[id] = { ...idleSection(), phase: p, message: p === 'error' ? 'Graph returned 500.' : '' }; };

describe('the orange compare area', () => {
  it('is not there without another device waiting', async () => {
    render(root, await ready(), noActions());
    expect(q('#compare-offer')).toBeNull();
  });
  it('offers to pin the loaded device and compare, right under the blue bar', async () => {
    render(root, pending(await ready()), noActions());
    expect(sides('#compare-offer')).toEqual(['SPAN', 'Compare the new device with CONTOSO-PC-001.', 'BUTTON', 'Use as reference and compare']);
    expect(q('#compare-offer')?.lastElementChild).toBe(q('#compare-pending'));
    expect(q('.pending')?.nextElementSibling).toBe(q('#compare-offer'));
    // Laid out as the blue bar: text left, button right.
    expect([q('.pending')?.firstElementChild?.tagName, q('.pending')?.lastElementChild?.id]).toEqual(['SPAN', 'load-device']);
  });
  it('offers the loaded device as the new reference while another one is pinned', async () => {
    const { state } = await compared();
    render(root, pending(state), noActions());
    expect(sides('#compare-offer')).toEqual(['SPAN', 'Compare the new device with CONTOSO-PC-002 instead of the reference CONTOSO-PC-001.', 'BUTTON', 'Use as new reference and compare']);
  });
  it('is not there when the loaded device already is the reference', async () => {
    const s = pending(await ready());
    s.reference = { deviceId: s.model!.device.id, model: s.model!, sections: s.sections, raw: null as never, loadedAt: null, loading: false, message: '' };
    render(root, s, noActions());
    expect([q('#compare-offer'), q('#load-device')?.textContent]).toEqual([null, 'Load this device']);
  });
  it('pins, loads and compares with one click', async () => {
    const compareWithPending = vi.fn();
    render(root, pending(await ready()), { ...noActions(), compareWithPending });
    button('#compare-pending')!.click();
    expect(compareWithPending).toHaveBeenCalledTimes(1);
  });
  it('is not there while the waiting device\'s platform is checked, or when it is another platform', async () => {
    const s = pending(await ready());
    s.pendingPlatform = 'checking';
    render(root, s, noActions());
    expect([q('#compare-offer'), q('#load-device')?.textContent]).toEqual([null, 'Load this device']);
    s.pendingPlatform = 'ios';
    render(root, s, noActions());
    expect(q('#compare-offer')).toBeNull();
    s.pendingPlatform = 'other';
    render(root, s, noActions());
    expect(q('#compare-offer')).toBeNull();
  });
  it('is there for a device of the same platform, or when its platform could not be read', async () => {
    const s = pending(await ready());
    s.pendingPlatform = 'windows';
    render(root, s, noActions());
    expect(q('#compare-offer')).not.toBeNull();
    s.pendingPlatform = 'unknown';
    render(root, s, noActions());
    expect(q('#compare-offer')).not.toBeNull();
  });
  it('can be clicked while the loaded device is still loading, and says what it waits for', async () => {
    const compareWithPending = vi.fn();
    const s = pending(await ready());
    s.progress = 'Loading per-setting status, 1 profile left';
    render(root, s, { ...noActions(), compareWithPending });
    expect([button('#compare-pending')?.disabled, ...sides('#compare-offer')]).toEqual([false, 'SPAN', 'Compare the new device with CONTOSO-PC-001 once it has finished loading (Loading per-setting status, 1 profile left).', 'BUTTON', 'Use as reference and compare']);
    button('#compare-pending')!.click();
    expect(compareWithPending).toHaveBeenCalledTimes(1);
    s.progress = '';
    render(root, s, noActions());
    expect([button('#compare-pending')?.disabled, q('#compare-offer > span')?.textContent]).toEqual([false, 'Compare the new device with CONTOSO-PC-001.']);
  });
  it('once clicked, waits for the loaded device and can be cancelled', async () => {
    const cancelCompare = vi.fn();
    const s = pending(await ready());
    s.progress = 'Loading per-setting status, 2 profiles left';
    s.compareQueued = true;
    render(root, s, { ...noActions(), cancelCompare });
    expect(sides('#compare-offer')).toEqual(['SPAN', 'Waiting for CONTOSO-PC-001 to finish loading, then compares it with the new device (Loading per-setting status, 2 profiles left).', 'BUTTON', 'Cancel']);
    button('#compare-pending')!.click();
    expect(cancelCompare).toHaveBeenCalledTimes(1);
  });
});

describe('the header button row', () => {
  it('has Use as reference as a button, disabled until the device has fully loaded', async () => {
    const pinReference = vi.fn();
    const s = await ready();
    render(root, s, { ...noActions(), pinReference });
    expect([button('#pin')?.tagName, button('#pin')?.textContent, button('#pin')?.classList.contains('outline'), button('#pin')?.closest('.head-actions') !== null]).toEqual(['BUTTON', 'Use as reference', true, true]);
    button('#pin')!.click();
    expect(pinReference).toHaveBeenCalledTimes(1);
    s.progress = 'Loading per-setting status, 1 profile left';
    render(root, s, noActions());
    expect(button('#pin')?.disabled).toBe(true);
  });
  it('has no Use as reference on the reference device, which keeps its tag', async () => {
    const s = await ready();
    s.reference = { deviceId: s.model!.device.id, model: s.model!, sections: s.sections, raw: null as never, loadedAt: null, loading: false, message: '' };
    render(root, s, noActions());
    expect([q('#pin'), q('.os .tag')?.textContent]).toEqual([null, 'Reference device']);
  });
  it('loads apps and scripts without leaving the tab, and says so while and once they load', async () => {
    const loadSection = vi.fn();
    const setTab = vi.fn();
    const s = await ready();
    render(root, s, { ...noActions(), loadSection, setTab });
    expect([button('#load-apps')?.textContent, button('#load-scripts')?.textContent, button('#load-apps')?.disabled]).toEqual(['Load apps', 'Load scripts', false]);
    button('#load-apps')!.click();
    button('#load-scripts')!.click();
    expect([loadSection.mock.calls, setTab.mock.calls.length]).toEqual([[['apps'], ['scripts']], 0]);
    phase(s, 'apps', 'loading');
    phase(s, 'scripts', 'ready');
    render(root, s, noActions());
    expect([button('#load-apps')?.textContent, button('#load-apps')?.disabled, button('#load-scripts')?.textContent, button('#load-scripts')?.disabled])
      .toEqual(['Loading apps', true, 'Scripts loaded', true]);
  });
  it('opens the section in Assignments when access needs granting or loading failed', async () => {
    for (const [id, p] of [['apps', 'needsPermission'], ['scripts', 'error']] as [SectionId, SectionPhase][]) {
      const loadSection = vi.fn();
      const setTab = vi.fn();
      const openSection = vi.fn();
      const s = await ready();
      phase(s, id, p);
      render(root, s, { ...noActions(), loadSection, setTab, openSection });
      button(`#load-${id}`)!.click();
      expect([loadSection.mock.calls.length, setTab.mock.calls, openSection.mock.calls]).toEqual([0, [['assignments']], [[id, 'open']]]);
    }
  });
  it('has no load button for a section turned off or with nothing for the platform', async () => {
    const s = await ready();
    s.off = ['apps'];
    render(root, s, noActions());
    expect([q('#load-apps'), q('#load-scripts') !== null]).toEqual([null, true]);
    s.off = [];
    s.model = { ...s.model!, platform: 'linux' };
    render(root, s, noActions());
    expect([q('#load-apps'), q('#load-scripts')]).toEqual([null, null]);
  });
});
