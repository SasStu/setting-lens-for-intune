// @vitest-environment jsdom
// Apps and scripts asked for while the device still loads: they wait, and load as soon as it is done.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { idleSection } from '../src/assign/types';
import { isQueued, takeQueued, toggleQueued } from '../src/panel/queue';
import { canPin } from '../src/panel/reference';
import { initialState, noActions } from '../src/panel/state';
import { render } from '../src/panel/view';
import { ready } from './export/cases';

let root: HTMLElement;
beforeEach(() => { document.body.innerHTML = '<div id="app"></div>'; root = document.getElementById('app') as HTMLElement; });
const button = (sel: string) => root.querySelector<HTMLButtonElement>(sel);
const look = (sel: string) => [button(sel)?.textContent, button(sel)?.disabled, button(sel)?.getAttribute('aria-pressed')];

describe('the queue', () => {
  it('a second click takes a section out again', () => {
    const s = initialState();
    toggleQueued(s, 'apps'); toggleQueued(s, 'scripts'); toggleQueued(s, 'apps');
    expect([isQueued(s, 'apps'), isQueued(s, 'scripts')]).toEqual([false, true]);
  });
  it('hands over what was queued or opened, once, and empties itself', () => {
    const s = initialState();
    toggleQueued(s, 'apps'); s.openSections.add('apps').add('scripts');
    expect(takeQueued(s, 'windows')).toEqual(['apps', 'scripts']);
    s.openSections.clear();
    expect(takeQueued(s, 'windows')).toEqual([]);
  });
  it('leaves out sections that are off, load with the device, or have nothing for the platform', () => {
    const s = initialState();
    toggleQueued(s, 'apps'); toggleQueued(s, 'scripts'); s.openSections.add('compliance');
    expect(takeQueued(s, 'ios')).toEqual(['apps']);
    toggleQueued(s, 'apps'); toggleQueued(s, 'scripts'); s.off = ['apps'];
    expect(takeQueued(s, 'windows')).toEqual(['scripts']);
  });
  it('still hands over an opened section without anything for the platform, which then says so', () => {
    const s = initialState(); s.openSections.add('scripts');
    expect(takeQueued(s, 'ios')).toEqual(['scripts']);
  });
});

it('a device with something queued cannot be the reference yet, so a waiting compare does not drop it', async () => {
  const s = await ready();
  const before = canPin(s);
  s.sections.apps = idleSection(); toggleQueued(s, 'apps');
  expect([before, canPin(s)]).toEqual([true, false]);
});

describe('the buttons', () => {
  it('are on the loading screen', () => {
    const s = initialState(); s.phase = 'loading';
    const loadSection = vi.fn();
    render(root, s, { ...noActions(), loadSection });
    expect([look('#load-apps'), look('#load-scripts')]).toEqual([['Load apps', false, null], ['Load scripts', false, null]]);
    button('#load-apps')!.click();
    expect(loadSection.mock.calls).toEqual([['apps']]);
    toggleQueued(s, 'apps'); s.off = ['scripts'];
    render(root, s, noActions());
    expect([look('#load-apps'), button('#load-scripts')]).toEqual([['Apps queued', false, 'true'], null]);
  });
  it('read queued in the header until the device is done, and a click asks again', async () => {
    const s = await ready(); s.sections.apps = idleSection(); s.sections.scripts = idleSection(); s.openSections.clear();
    s.progress = 'Loading per-setting status, 3 profiles left'; toggleQueued(s, 'apps');
    const loadSection = vi.fn();
    render(root, s, { ...noActions(), loadSection });
    expect([look('#load-apps')[0], look('#load-scripts')[0]]).toEqual(['Apps queued', 'Load scripts']);
    button('#load-apps')!.click();
    expect(loadSection.mock.calls).toEqual([['apps']]);
    s.sections.apps = { ...idleSection(), phase: 'loading' };
    render(root, s, noActions());
    expect(look('#load-apps')).toEqual(['Loading apps', true, null]);
  });
  it('an opened section waits too and says so in Assignments', async () => {
    const s = await ready(); s.sections.apps = idleSection(); s.openSections.clear(); s.openSections.add('apps'); s.tab = 'assignments';
    render(root, s, noActions());
    expect(look('#load-apps').slice(0, 2)).toEqual(['Apps queued', true]);
    expect(root.querySelector('#sec-apps')?.textContent).toContain('Queued');
    expect(root.querySelector('[data-section="apps"] .sec-body')?.textContent).toContain('Loads when the profiles are done');
  });
});
