// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { closeExportMenu, render } from '../src/panel/view';
import { initialState, noActions, type ViewState } from '../src/panel/state';
import { emptyFilter, filterProfiles } from '../src/core/filter';
import { buildModel } from '../src/core/model';
import { fixtureRaw } from '../src/dev/fixture';
import { categoryId } from '../src/core/tree';
import { ADMX_ROOT, APP_PREFS_ROOT, COMPLIANCE_ROOT, CUSTOM_ROOT, INTENT_ROOT, LEGACY_ROOT, MOBILECONFIG_ROOT, UPDATES_ROOT } from '../src/core/constants';
import type { PlatformId } from '../src/core/platform';
import { appsSource } from '../src/assign/apps';
import { itemSettings } from '../src/assign/settings';
import { complianceSource } from '../src/assign/compliance';
import { enrollmentSource } from '../src/assign/enrollment';
import { propertySettingRows } from '../src/core/generic';
import { fixtureContext, fixtureGraph } from '../src/dev/assignments';

let root: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  root = document.getElementById('app') as HTMLElement;
});
async function ready(patch: Partial<ViewState> = {}): Promise<ViewState> {
  return { ...initialState(), phase: 'ready', model: await buildModel(await fixtureRaw()), loadedAt: '2026-11-24T09:01:00Z', ...patch };
}
const text = () => root.textContent ?? '';

describe('render', () => {
  it('names the portal of the offered device', async () => {
    render(root, await ready({ pendingDevice: 'bbbbbbbb-0000-0000-0000-000000000002', pendingSource: 'defender' }), noActions());
    expect(text()).toContain('Another device is open in Defender');
    render(root, await ready({ pendingDevice: 'bbbbbbbb-0000-0000-0000-000000000002', pendingSource: 'entra' }), noActions());
    expect(text()).toContain('Another device is open in Entra');
  });

  it('shows Open in Entra for a device with an Entra id and Open in Defender only with a machine id', async () => {
    const a = { ...noActions(), openEntra: vi.fn(), openDefender: vi.fn() };
    render(root, await ready(), a);
    expect(root.querySelector('#open-defender')).toBeNull();
    expect((root.querySelector('#open-entra') as HTMLButtonElement).textContent).toBe('Open in Entra');
    (root.querySelector('#open-entra') as HTMLButtonElement).click();
    expect(a.openEntra).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222');
    const mid = '0123456789abcdef0123456789abcdef01234567';
    render(root, await ready({ defenderMachineId: mid }), a);
    expect((root.querySelector('#open-defender') as HTMLButtonElement).textContent).toBe('Open in Defender');
    (root.querySelector('#open-defender') as HTMLButtonElement).click();
    expect(a.openDefender).toHaveBeenCalledWith(mid);
  });

  it('shows the device page waiting and not-in-Intune screens', () => {
    render(root, { ...initialState(), phase: 'defenderWaiting' }, noActions());
    expect(text()).toContain("Open the device's Overview tab in Defender");
    render(root, { ...initialState(), phase: 'notInIntune', message: 'Defender' }, noActions());
    expect(text()).toContain("This device isn't in Intune. Defender knows it");
    render(root, { ...initialState(), phase: 'notInIntune', message: 'Entra' }, noActions());
    expect(text()).toContain("This device isn't in Intune. Entra knows it");
  });

  it('mentions the opt-in portals on the no-device screen', () => {
    render(root, initialState(), noActions());
    expect(text()).toContain('or in Defender or Entra, if you allowed them in the options');
  });

  it('shows the no-device state', () => {
    render(root, initialState(), noActions());
    expect(text()).toContain('Open a device in the Intune admin center');
  });

  it('shows header and counter cards', async () => {
    render(root, await ready(), noActions());
    expect(text()).toContain('CONTOSO-PC-001');
    expect(text()).toContain('adele@contoso.test');
    const counters = [...root.querySelectorAll('.counter')];
    expect(counters.map((c) => c.textContent)).toEqual(['7Settings', '1Conflicts', '1Errors', '2Not reported', '1Gaps']);
    expect(counters.map((c) => c.getAttribute('aria-label'))).toEqual([
      '7 settings, show all', '1 conflicts, show only these', '1 errors, show only these', '2 not reported, show only these', '1 resolution gaps, open Issues',
    ]);
    expect(counters[1].classList.contains('err')).toBe(true);
    expect(counters[4].classList.contains('warn')).toBe(true);
  });

  it('has labelled icon buttons and opens the device in Intune', async () => {
    const a = { ...noActions(), refresh: vi.fn(), openOptions: vi.fn(), openDevice: vi.fn() };
    const s = await ready();
    render(root, s, a);
    for (const [id, label] of [['refresh', 'Refresh'], ['options', 'Options']]) {
      const b = root.querySelector(`#${id}`) as HTMLButtonElement;
      expect(b.getAttribute('aria-label')).toBe(label);
      expect(b.querySelector('svg')).not.toBeNull();
    }
    (root.querySelector('#refresh') as HTMLButtonElement).click();
    (root.querySelector('#options') as HTMLButtonElement).click();
    expect((root.querySelector('#open-device') as HTMLButtonElement).textContent).toBe('Open in Intune');
    (root.querySelector('#open-device') as HTMLButtonElement).click();
    expect(a.refresh).toHaveBeenCalledOnce();
    expect(a.openOptions).toHaveBeenCalledOnce();
    expect(a.openDevice).toHaveBeenCalledWith(s.model!.device.id);
  });

  it('lists root categories in catalog order', async () => {
    render(root, await ready({ filter: { ...emptyFilter(), showNotReported: true } }), noActions());
    const roots = [...root.querySelectorAll('.tree > li > .row .name')].map((n) => n.textContent);
    expect(roots).toEqual(['BitLocker', 'BITS', 'Defender', 'Microsoft Edge', ADMX_ROOT]);
  });

  it('shows a conflict between unreported profiles only while not reported settings are shown', async () => {
    const s = await ready();
    s.model!.settings = s.model!.settings.map((x) => (x.outcome === 'Conflict' ? { ...x, outcome: 'Duplicate', unreportedConflict: true } : x));
    const query = s.model!.settings.find((x) => x.unreportedConflict)!.displayName;
    render(root, { ...s, filter: { ...emptyFilter(), query, showNotReported: true } }, noActions());
    expect(root.querySelectorAll('.row.set.conflict').length).toBeGreaterThan(0);
    render(root, { ...s, filter: { ...emptyFilter(), query } }, noActions());
    expect(root.querySelectorAll('.row.set.conflict')).toHaveLength(0);
  });

  it('shows sources of an expanded conflict and masks secrets', async () => {
    const s = await ready({ filter: { ...emptyFilter(), showNotReported: true } });
    const conflictKey = s.model!.settings.find((x) => x.outcome === 'Conflict')!.key;
    const parentKey = s.model!.settings.find((x) => x.displayName === 'Require Device Encryption')!.key;
    s.expanded = new Set([categoryId(['Defender']), `set:${conflictKey}`, categoryId(['BitLocker']), `set:${parentKey}`]);
    render(root, s, noActions());
    expect(text()).toContain('Contoso Defender baseline');
    expect(text()).toContain('Contoso Defender strict');
    expect(text()).toContain("All devices (device), filter include 'Corporate devices' = match");
    expect(text()).toContain('Error code 0x87D1FDE8');
    expect(text()).toContain('***');
    expect(text()).not.toContain('not-a-real-secret');
  });

  it('opens every branch while filtering and shows only matches', async () => {
    render(root, await ready({ filter: { ...emptyFilter(), query: 'archive', showNotReported: true } }), noActions());
    const rows = [...root.querySelectorAll('.row.set .name')].map((n) => n.textContent);
    expect(rows).toEqual(['Allow Archive Scanning']);
  });

  it('wires chips and counters to actions', async () => {
    const a = { ...noActions(), setFilter: vi.fn(), setTab: vi.fn() };
    render(root, await ready(), a);
    (root.querySelector('[data-chip="errors"]') as HTMLButtonElement).click();
    expect(a.setFilter).toHaveBeenCalledWith({ errors: true });
    (root.querySelectorAll('.counter')[1] as HTMLButtonElement).click();
    expect(a.setFilter).toHaveBeenLastCalledWith({ ...emptyFilter(), conflicts: true });
    expect(a.setTab).toHaveBeenLastCalledWith('settings');
  });

  it('lets a category collapse while filtering', async () => {
    const filter = { ...emptyFilter(), query: 'archive', showNotReported: true };
    render(root, await ready({ filter, collapsed: new Set([categoryId(['Defender'])]) }), noActions());
    expect([...root.querySelectorAll('.row.set .name')]).toHaveLength(0);
    expect(root.querySelector('.tree > li')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('hides not reported settings by default and has a chip to show them', async () => {
    const s = await ready();
    const all = new Set(s.model!.settings.flatMap((x) => x.categoryPath.map((_, i) => categoryId(x.categoryPath.slice(0, i + 1)))));
    const a = { ...noActions(), setFilter: vi.fn() };
    render(root, { ...s, expanded: all }, a);
    const shown = root.querySelectorAll('.row.set').length;
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(s.model!.settings.filter((x) => !x.parentKey).length);
    const chip = root.querySelector('[data-chip="showNotReported"]') as HTMLButtonElement;
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    chip.click();
    expect(a.setFilter).toHaveBeenCalledWith({ showNotReported: true });
    render(root, { ...s, expanded: all, filter: { ...emptyFilter(), showNotReported: true } }, a);
    expect(root.querySelectorAll('.row.set').length).toBeGreaterThan(shown);
  });

  it('wires expand all and collapse all', async () => {
    const a = { ...noActions(), expandAll: vi.fn(), collapseAll: vi.fn() };
    render(root, await ready(), a);
    (root.querySelector('#expand-all') as HTMLButtonElement).click();
    (root.querySelector('#collapse-all') as HTMLButtonElement).click();
    expect(a.expandAll).toHaveBeenCalledOnce();
    expect(a.collapseAll).toHaveBeenCalledOnce();
  });

  it('shows on the hide and show chips how many settings they affect', async () => {
    const s = await ready();
    const m = s.model!;
    render(root, s, noActions());
    const na = m.settings.filter((x) => x.reported === 'NotApplicable').length;
    const nr = m.settings.filter((x) => x.sources.every((src) => src.reportedSummary === 'NotReported')).length;
    expect(nr).toBeGreaterThan(0);
    expect(root.querySelector('[data-chip="hideNotApplicable"]')!.textContent).toBe(`Hide not applicable · ${na}`);
    expect(root.querySelector('[data-chip="showNotReported"]')!.textContent).toBe(`Show not reported · ${nr}`);
  });

  it('has a Multiple profiles chip after Conflicts with its count, and toggles it', async () => {
    const s = await ready();
    const m = s.model!;
    const setFilter = vi.fn();
    render(root, s, { ...noActions(), setFilter });
    const n = m.settings.filter((x) => new Set(x.sources.map((src) => src.profileId)).size >= 2).length;
    expect(n).toBeGreaterThan(0);
    const keys = [...root.querySelectorAll<HTMLElement>('[data-chip]')].map((c) => c.dataset.chip);
    expect(keys.slice(0, 2)).toEqual(['conflicts', 'multipleProfiles']);
    const chip = root.querySelector<HTMLButtonElement>('[data-chip="multipleProfiles"]')!;
    expect(chip.textContent).toBe(`Multiple profiles · ${n}`);
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    chip.click();
    expect(setFilter).toHaveBeenCalledWith({ multipleProfiles: true });
    render(root, { ...s, filter: { ...s.filter, multipleProfiles: true } }, noActions());
    expect(root.querySelector('[data-chip="multipleProfiles"]')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('wraps search in a search box and groups the tree tools', async () => {
    const s = await ready();
    render(root, s, noActions());
    expect(root.querySelector('.search svg')).not.toBeNull();
    expect(root.querySelector('.search #search')).not.toBeNull();
    expect([...root.querySelectorAll('.toolbar > .tool')].map((b) => b.id)).toEqual(['expand-all', 'collapse-all']);
    expect(root.querySelector('.toolbar > details.export > summary svg')).not.toBeNull();
    expect(root.querySelector('.toolbar > details.export > summary')!.textContent).toBe('Export');
    render(root, { ...s, tab: 'assignments' }, noActions());
    expect(root.querySelector('.search #profile-search')).not.toBeNull();
  });

  async function readyLegacy(patch: Partial<ViewState> = {}): Promise<ViewState> {
    return { ...initialState(), phase: 'ready', model: await buildModel(await fixtureRaw({ legacy: true })), loadedAt: '2026-11-24T09:01:00Z', ...patch };
  }

  it('shows the new roots after the divider and labels the new profile types', async () => {
    render(root, await readyLegacy({ filter: { ...emptyFilter(), showNotReported: true } }), noActions());
    const items = [...root.querySelectorAll('.tree > li')];
    const i = items.findIndex((li) => li.classList.contains('divider'));
    expect(items.slice(i + 1).map((li) => li.querySelector('.name')!.textContent)).toEqual([ADMX_ROOT, CUSTOM_ROOT, LEGACY_ROOT, INTENT_ROOT, UPDATES_ROOT]);
    render(root, await readyLegacy({ tab: 'assignments', openSections: new Set(['configuration', 'updates']), filter: { ...emptyFilter(), showNotReported: true } }), noActions());
    const types = [...root.querySelectorAll('.row.prof .type')].map((t) => t.textContent);
    expect(types).toEqual(expect.arrayContaining(['Custom OMA-URI', 'Legacy template', 'Endpoint security (legacy)', 'Windows update', 'Other type']));
  });

  it('lists update profiles in Assignments without "Show not reported" and says why they have no status', async () => {
    render(root, await readyLegacy({ tab: 'assignments', openSections: new Set(['updates']), expanded: new Set(['prof:u-f']) }), noActions());
    expect(root.querySelector('#sec-updates')!.textContent).not.toContain('0');
    const detail = root.querySelector('.detail')!.textContent!;
    expect(detail).toContain('Intune reports no status for this profile type in the device report.');
    render(root, await readyLegacy(), noActions());
    expect([...root.querySelectorAll('.tree > li > .row .name')].map((n) => n.textContent)).toContain(UPDATES_ROOT);
  });

  it('offers "Open in Intune" only for kinds with a verified link form', async () => {
    const open = async (id: string) => {
      render(root, await readyLegacy({ tab: 'assignments', openSections: new Set(['configuration', 'updates']), expanded: new Set([`prof:${id}`]), filter: { ...emptyFilter(), showNotReported: true } }), noActions());
      return [...root.querySelectorAll('.detail button.link')].some((b) => b.textContent === 'Open in Intune');
    };
    expect(await open('l-c')).toBe(true);
    expect(await open('l-r')).toBe(true);
    expect(await open('i-1')).toBe(true);
    expect(await open('u-f')).toBe(true);
    expect(await open('l-w')).toBe(false);
    expect(await open('l-1')).toBe(false);
  });

  it('lists a joined OMA-URI under Custom (OMA-URI) too and names each source type', async () => {
    const key = (await buildModel(await fixtureRaw({ legacy: true }))).settings.find((s) => s.displayName === 'Allow Archive Scanning')!.key;
    const open = new Set([`cat:["${CUSTOM_ROOT}"]`, `cat:["${CUSTOM_ROOT}","Defender"]`, 'cat:["Defender"]', `alias:${key}`, `set:${key}`]);
    render(root, await readyLegacy({ expanded: open }), noActions());
    const rows = [...root.querySelectorAll(`[data-key="${CSS.escape(key)}"]`)];
    expect(rows).toHaveLength(2);
    const ids = rows.map((r) => r.querySelector('button.row')!.id);
    expect(new Set(ids).size).toBe(2);
    expect(rows[0].textContent).toContain('Also listed under Custom (OMA-URI) > Defender.');
    expect(rows[1].textContent).toContain('Also listed under Defender.');
    const types = [...rows[0].querySelectorAll('.source-head .type')].map((t) => t.textContent);
    expect(types).toEqual(expect.arrayContaining(['Settings catalog', 'Custom OMA-URI']));
  });

  it('says so when a profile has no admin center link, so the device button is not mistaken for it', async () => {
    const note = async (id: string) => {
      render(root, await readyLegacy({ tab: 'assignments', openSections: new Set(['configuration', 'updates']), expanded: new Set([`prof:${id}`]), filter: { ...emptyFilter(), showNotReported: true } }), noActions());
      return root.querySelector('.detail')!.textContent!.includes('No Intune link for this profile type yet.');
    };
    expect(await note('l-w')).toBe(true);
    expect(await note('l-1')).toBe(true);
    expect(await note('l-c')).toBe(false);
  });

  it('puts a divider above the template profiles root', async () => {
    render(root, await ready({ filter: { ...emptyFilter(), showNotReported: true } }), noActions());
    const items = [...root.querySelectorAll('.tree > li')];
    const i = items.findIndex((li) => li.classList.contains('divider'));
    expect(i).toBe(items.length - 2);
    expect(items[i].textContent).toBe('Template profiles');
    expect(items[i + 1].querySelector('.name')!.textContent).toBe(ADMX_ROOT);
  });

  it('shows the theme and switches it on click', async () => {
    const a = { ...noActions(), cycleTheme: vi.fn() };
    render(root, await ready({ theme: 'dark' }), a);
    const button = root.querySelector('#theme') as HTMLButtonElement;
    expect(button.textContent).toBe('Dark');
    expect(button.querySelector('svg')).not.toBeNull();
    expect(button.getAttribute('aria-label')).toBe('Theme: Dark');
    expect(button.title).toContain('Auto, Dark, Light');
    expect(button.title).toContain('Auto follows the Intune admin center');
    expect(button.querySelector('.sr')).toBeNull();
    expect(button.querySelector('.ib-label')!.textContent).toBe('Dark');
    button.click();
    expect(a.cycleTheme).toHaveBeenCalledOnce();
  });

  it('draws a different theme icon for Auto, Dark and Light', async () => {
    const drawn: string[] = [];
    for (const theme of ['auto', 'dark', 'light'] as const) {
      render(root, await ready({ theme }), noActions());
      drawn.push(root.querySelector('#theme svg')!.innerHTML);
    }
    expect(new Set(drawn).size).toBe(3);
  });

  it('hides profiles that Intune does not report by default', async () => {
    const s = await ready({ tab: 'assignments' });
    s.model!.profiles[0].reported = [];
    const reported = s.model!.profiles.filter((p) => p.reported.length > 0).length;
    expect(reported).toBe(s.model!.profiles.length - 1);
    render(root, s, noActions());
    expect(root.querySelectorAll('.row.prof')).toHaveLength(reported);
    render(root, { ...s, filter: { ...emptyFilter(), showNotReported: true } }, noActions());
    expect(root.querySelectorAll('.row.prof')).toHaveLength(s.model!.profiles.length);
  });

  it('offers a newly opened device without reloading', async () => {
    const a = { ...noActions(), loadPending: vi.fn() };
    render(root, await ready({ pendingDevice: 'bbbbbbbb-0000-0000-0000-000000000002' }), a);
    expect(text()).toContain('CONTOSO-PC-001');
    expect(text()).toContain('Another device is open in Intune');
    (root.querySelector('#load-device') as HTMLButtonElement).click();
    expect(a.loadPending).toHaveBeenCalledOnce();
  });

  it('keeps the new device banner in the fixed header', async () => {
    render(root, await ready({ pendingDevice: 'bbbbbbbb-0000-0000-0000-000000000002' }), noActions());
    expect(root.querySelector('.top > .pending #load-device')).not.toBeNull();
  });

  it('shows no device banner without a pending device', async () => {
    render(root, await ready(), noActions());
    expect(root.querySelector('#load-device')).toBeNull();
  });

  it('marks a status that comes from the parent setting or the whole profile', async () => {
    const s = await ready({ filter: { ...emptyFilter(), showNotReported: true } });
    const child = s.model!.settings.find((x) => x.displayName === 'Recovery Key')!;
    const parent = s.model!.settings.find((x) => x.displayName === 'Require Device Encryption')!;
    child.reportedFrom = 'parent';
    child.reported = 'Succeeded';
    child.sources[0].statusFrom = 'parent';
    s.expanded = new Set([categoryId(['BitLocker']), 'set:' + parent.key, 'set:' + child.key]);
    render(root, s, noActions());
    const row = root.querySelector('[data-key="' + child.key + '"] > .row .st') as HTMLElement;
    expect(row.classList.contains('inherited')).toBe(true);
    expect(row.getAttribute('title')).toContain('parent setting');
    expect(row.textContent).toBe('Succeededparent');
    expect(row.querySelector('.from')?.textContent).toBe('parent');
    expect(text()).toContain('Intune reports no status for this setting; shown is the status of its parent setting.');
    const own = root.querySelector('[data-key="' + parent.key + '"] > .row .st') as HTMLElement;
    expect(own.classList.contains('inherited')).toBe(false);
  });

  it('shows results Intune reports that match no setting', async () => {
    const s = await ready({ tab: 'assignments' });
    const p = s.model!.profiles.find((x) => x.id === 'p-a')!;
    p.unmatchedResults = [{ name: 'Tamper Protection Blob', status: 'Succeeded', errorCode: 0 }];
    s.expanded = new Set(['prof:p-a']);
    render(root, s, noActions());
    expect(text()).toContain('Reported by Intune but not matched to a setting (1)');
    expect(text()).toContain('Tamper Protection Blob');
    render(root, { ...s, tab: 'issues' }, noActions());
    expect(text()).toContain('Unmatched results1');
    expect(text()).toContain('Tamper Protection Blob');
  });

  it('filters the profile list by search and errors', async () => {
    const a = { ...noActions(), setProfileFilter: vi.fn() };
    const s = await ready({ tab: 'assignments' });
    render(root, s, a);
    const input = root.querySelector('#profile-search') as HTMLInputElement;
    input.value = 'def';
    input.dispatchEvent(new Event('input'));
    expect(a.setProfileFilter).toHaveBeenLastCalledWith({ query: 'def' });
    (root.querySelector('[data-chip="profileErrors"]') as HTMLButtonElement).click();
    expect(a.setProfileFilter).toHaveBeenLastCalledWith({ errors: true });
    render(root, { ...s, profileFilter: { query: 'defender', errors: false } }, a);
    expect(root.querySelectorAll('.row.prof')).toHaveLength(2);
    render(root, { ...s, profileFilter: { query: 'zzz', errors: false } }, a);
    expect(text()).toContain('No profiles match.');
  });

  it('lists issues under headings with count badges', async () => {
    render(root, await ready({ tab: 'issues' }), noActions());
    const heads = [...root.querySelectorAll('.issue-group h2')].map((x) => x.textContent);
    expect(heads).toEqual(expect.arrayContaining(['Conflicts1', 'Errors1', 'Not reported2', 'Resolution gaps1']));
    expect(root.querySelector('.issue-group h2 .bdg')).not.toBeNull();
    expect(root.querySelector('.issue-group .path')).not.toBeNull();
    expect(text()).toContain('Contoso BITS pilot');
  });

  it('lists profiles with their resolution', async () => {
    render(root, await ready({ tab: 'assignments' }), noActions());
    expect(text()).toContain('Contoso legacy restrictions');
    expect(text()).toContain('Not resolved');
    expect(text()).not.toContain('in v1');
    expect(text()).toContain('Excluded');
    expect(root.querySelector('.row.prof .type.bdg')).not.toBeNull();
  });

  it('keeps focus and caret in the search box across renders', async () => {
    const s = await ready();
    render(root, s, noActions());
    const input = root.querySelector('#search') as HTMLInputElement;
    input.focus();
    input.value = 'arch';
    input.setSelectionRange(2, 2);
    render(root, { ...s, filter: { ...s.filter, query: 'arch' } }, noActions());
    const again = root.querySelector('#search') as HTMLInputElement;
    expect(document.activeElement).toBe(again);
    expect(again.selectionStart).toBe(2);
  });

  it('draws status badges and tree chevrons with icons, not characters', async () => {
    render(root, await ready({ filter: { ...emptyFilter(), query: 'archive', showNotReported: true } }), noActions());
    expect(root.querySelector('.row.set .st svg')).not.toBeNull();
    expect(root.querySelector('.row.cat .twisty svg')).not.toBeNull();
    expect(text()).not.toMatch(/[▾▸]/);
  });

  it('shows counts on the Profiles and Issues tabs', async () => {
    const s = await ready();
    const m = s.model!;
    render(root, s, noActions());
    const profiles = filterProfiles(m.profiles, { query: '', errors: false, showNotReported: false }).length;
    const issues = m.settings.filter((x) => x.outcome === 'Conflict').length + m.settings.filter((x) => x.reported === 'Error').length
      + m.profiles.filter((p) => p.resolutionGap).length;
    expect(issues).toBeGreaterThan(0);
    expect(root.querySelector('#tab-settings')!.textContent).toBe('Settings');
    expect(root.querySelector('#tab-assignments')!.textContent).toBe(`Assignments${profiles}`);
    expect(root.querySelector('#tab-issues')!.textContent).toBe(`Issues${issues}`);
    expect(root.querySelector('#tab-issues .bdg')!.classList.contains('warn')).toBe(true);
  });

  it('shows conflict and error badges before the count on a category', async () => {
    render(root, await ready({ filter: { ...emptyFilter(), showNotReported: true } }), noActions());
    const counts = [...root.querySelectorAll('.tree > li > .row .counts')];
    expect(counts.length).toBeGreaterThan(0);
    for (const c of counts) expect(c.lastElementChild!.className).toBe('n');
    const badges = [...root.querySelectorAll('.tree > li > .row .counts .bdg.err')].map((b) => b.textContent);
    expect(badges).toContain('1 conflict');
    expect(badges).toContain('1 error');
  });

  it('labels only user scoped settings', async () => {
    const s = await ready({ filter: { ...emptyFilter(), query: 'archive', showNotReported: true } });
    render(root, s, noActions());
    expect(root.querySelector('.row.set .scope')).toBeNull();
    s.model!.settings.find((x) => x.displayName === 'Allow Archive Scanning')!.scope = 'user';
    render(root, s, noActions());
    expect(root.querySelector('.row.set .scope')!.textContent).toBe('User');
  });

  it('shows each source as a card with value and assignment fields', async () => {
    const s = await ready({ filter: { ...emptyFilter(), showNotReported: true } });
    const conflictKey = s.model!.settings.find((x) => x.outcome === 'Conflict')!.key;
    s.expanded = new Set([categoryId(['Defender']), `set:${conflictKey}`]);
    render(root, s, noActions());
    const cards = [...root.querySelectorAll('.sources .source')];
    expect(cards.length).toBeGreaterThanOrEqual(2);
    expect(cards[0].querySelector('.source-head svg')).not.toBeNull();
    const terms = (c: Element) => [...c.querySelectorAll('.fields dt')].map((d) => d.textContent);
    for (const c of cards) expect(terms(c)[0]).toBe('Value');
    expect(cards.some((c) => terms(c).includes('Assigned'))).toBe(true);
  });

  it('offers theme and options on every message screen, and refresh where there is a device', () => {
    const phases = ['config', 'noDevice', 'signIn', 'notSupported', 'error', 'loading'] as const;
    for (const phase of phases) {
      const a = { ...noActions(), cycleTheme: vi.fn(), openOptions: vi.fn(), refresh: vi.fn() };
      render(root, { ...initialState(), phase, theme: 'auto', message: 'Text' }, a);
      const theme = root.querySelector('#theme') as HTMLButtonElement | null;
      expect(theme, phase).not.toBeNull();
      expect(theme!.querySelector('.ib-label')!.textContent).toBe('Auto');
      theme!.click();
      expect(a.cycleTheme, phase).toHaveBeenCalledOnce();
      (root.querySelector('#options') as HTMLButtonElement).click();
      expect(a.openOptions, phase).toHaveBeenCalledOnce();
      const refresh = root.querySelector('#refresh') as HTMLButtonElement | null;
      expect(refresh !== null, phase).toBe(phase === 'signIn' || phase === 'notSupported' || phase === 'error');
    }
  });

  it('shows message screens with an icon tile and a primary action', () => {
    render(root, { ...initialState(), phase: 'signIn' }, noActions());
    expect(root.querySelector('.message .message-icon svg')).not.toBeNull();
    expect(root.querySelector('.message button.primary')!.textContent).toBe('Sign in');
    render(root, { ...initialState(), phase: 'loading', progress: 'Reading profiles' }, noActions());
    expect(root.querySelector('.message .bar')).not.toBeNull();
    expect(text()).toContain('Reading profiles');
  });

  it('renders tenant text as text, never as markup', async () => {
    const s = await ready({ tab: 'assignments' });
    s.model!.profiles[0].name = '<img src=x onerror="window.pwned=1">';
    render(root, s, noActions());
    expect(root.querySelector('img')).toBeNull();
    expect(text()).toContain('<img src=x');
  });
});

describe('other platforms', () => {
  const ready = async (platform: PlatformId, patch: Partial<ViewState> = {}): Promise<ViewState> => ({
    ...initialState(), phase: 'ready', model: await buildModel(await fixtureRaw(platform === 'windows' ? {} : { platform })), loadedAt: '2026-11-26T09:00:00Z',
    filter: { ...emptyFilter(), showNotReported: true }, ...patch,
  });
  it('shows Apple roots under the template divider with their type labels', async () => {
    render(root, await ready('ios'), noActions());
    const items = [...root.querySelectorAll('.tree > li')];
    const i = items.findIndex((li) => li.classList.contains('divider'));
    expect(i).toBeGreaterThan(0);
    expect(items.slice(i + 1).map((li) => li.querySelector('.name')!.textContent)).toEqual([MOBILECONFIG_ROOT, LEGACY_ROOT]);
    render(root, await ready('ios', { tab: 'assignments' }), noActions());
    expect([...root.querySelectorAll('.row.prof .type')].map((t) => t.textContent)).toEqual(expect.arrayContaining(['Custom (mobileconfig)', 'Settings catalog', 'Legacy template']));
    render(root, await ready('macos'), noActions());
    expect([...root.querySelectorAll('.tree > li .name')].map((e) => e.textContent)).toContain(APP_PREFS_ROOT);
  });
  it('names the platform next to the OS version, except on Windows', async () => {
    render(root, await ready('ios'), noActions());
    expect(root.querySelector('.os')?.textContent).toBe('iOS/iPadOS 18.1');
    render(root, await ready('linux'), noActions());
    expect(root.querySelector('.os')?.textContent).toBe('Linux Ubuntu 24.04');
    render(root, await ready('windows'), noActions());
    expect(root.querySelector('.os')?.textContent).toBe('10.0.26100.2033');
  });
  it('labels Linux script profiles as scripts', async () => {
    render(root, await ready('linux', { tab: 'assignments' }), noActions());
    expect([...root.querySelectorAll('.type')].map((e) => e.textContent)).toContain('Script');
    expect([...root.querySelectorAll('.type')].map((e) => e.textContent)).not.toContain('Settings catalog');
  });
  it('lists Linux script profiles in the Scripts section too, without loading it', async () => {
    const s = await ready('linux', { tab: 'assignments' });
    s.openSections.add('scripts');
    s.openSections.add('apps');
    render(root, s, noActions());
    const scripts = root.querySelector('[data-section="scripts"]')!;
    expect(root.querySelector('#sec-scripts .bdg')!.textContent).toBe('2');
    expect(scripts.querySelectorAll('.row.prof')).toHaveLength(2);
    expect(scripts.querySelector('.type')!.textContent).toBe('Script');
    expect(root.querySelector('[data-section="apps"]')!.textContent).toContain('No apps for Linux devices.');
    expect(root.querySelector('#sec-apps .bdg')!.textContent).toBe('0');
  });
  it('says when a profile kind has no admin center link yet', async () => {
    render(root, await ready('macos', { tab: 'assignments', expanded: new Set(['prof:mac-l1']) }), noActions());
    expect(text()).toContain('No Intune link for this profile type yet.');
    render(root, await ready('ios', { tab: 'assignments', expanded: new Set(['prof:ios-l2']) }), noActions());
    expect([...root.querySelectorAll('.detail button.link')].some((b) => b.textContent === 'Open in Intune')).toBe(true);
  });
  it('shows a profile name as a link under a setting only when the profile has an admin center link', async () => {
    const s = await ready('macos');
    const setting = s.model!.settings.find((x) => x.sources.some((src) => src.profileId === 'mac-l1'))!;
    render(root, { ...s, filter: { ...s.filter, query: setting.displayName }, expanded: new Set([`set:${setting.key}`]) }, noActions());
    const head = [...root.querySelectorAll('.source-head')].find((e) => e.textContent?.includes(setting.sources.find((x) => x.profileId === 'mac-l1')!.profileName))!;
    expect(head.querySelector('button.link')).toBeNull();
    const linked = s.model!.settings.find((x) => x.sources.some((src) => src.profileType === 'SettingsCatalog'))!;
    render(root, { ...s, filter: { ...s.filter, query: linked.displayName }, expanded: new Set([`set:${linked.key}`]) }, noActions());
    expect(root.querySelector('.source-head button.link')).not.toBeNull();
  });
});

describe('assignments tab', () => {
  const readyLegacy = async (patch: Partial<ViewState> = {}): Promise<ViewState> =>
    ({ ...initialState(), phase: 'ready', model: await buildModel(await fixtureRaw({ legacy: true })), loadedAt: '2026-11-24T09:01:00Z', ...patch });
  const withSections = async (patch: Partial<ViewState> = {}) => {
    const s = await ready({ tab: 'assignments', ...patch });
    const { graph } = fixtureGraph();
    s.sections.apps = { phase: 'ready', data: await appsSource.load(fixtureContext(graph), () => {}), message: '', progress: '' };
    return s;
  };
  it('lists every section in order and shows Open to load for lazy ones not loaded', async () => {
    const s = await ready({ tab: 'assignments' });
    render(root, s, noActions());
    expect([...root.querySelectorAll('.row.sec .name')].map((e) => e.textContent)).toEqual(['Configuration', 'Compliance', 'Updates', 'Apps', 'Scripts and remediations', 'Enrollment', 'App protection']);
    expect(root.querySelector('#sec-scripts')!.textContent).toContain('Open to load');
  });
  it('opens a section through openSection', async () => {
    const a = { ...noActions(), openSection: vi.fn() };
    render(root, await ready({ tab: 'assignments' }), a);
    (root.querySelector('#sec-apps') as HTMLButtonElement).click();
    expect(a.openSection).toHaveBeenCalledWith('apps');
  });
  it('lists a loaded section with intent and state, errors in red', async () => {
    const s = await withSections();
    s.openSections.add('apps');
    render(root, s, noActions());
    const zip = [...root.querySelectorAll('[data-section="apps"] .row.prof')].find((r) => r.textContent?.includes('7-Zip'))!;
    expect(zip.textContent).toContain('Required');
    expect(zip.querySelector('.st-Error')?.textContent).toBe('Failed');
    expect(root.querySelector('#sec-apps')!.textContent).toContain('4');
  });
  it('offers Grant access for a section that needs permission', async () => {
    const a = { ...noActions(), grantSection: vi.fn() };
    const s = await ready({ tab: 'assignments' });
    s.sections.apps = { phase: 'needsPermission', data: null, message: 'Needs the delegated permission DeviceManagementApps.Read.All.', progress: '' };
    s.openSections.add('apps');
    render(root, s, a);
    expect(text()).toContain('DeviceManagementApps.Read.All');
    (root.querySelector('#grant-apps') as HTMLButtonElement).click();
    expect(a.grantSection).toHaveBeenCalledWith('apps');
  });
  it('offers Retry for a section that failed', async () => {
    const a = { ...noActions(), retrySection: vi.fn() };
    const s = await ready({ tab: 'assignments' });
    s.sections.scripts = { phase: 'error', data: null, message: 'Graph returned 500.', progress: '' };
    s.openSections.add('scripts');
    render(root, s, a);
    (root.querySelector('#retry-scripts') as HTMLButtonElement).click();
    expect(a.retrySection).toHaveBeenCalledWith('scripts');
  });
  it('moves update policies from Configuration to Updates', async () => {
    const s = await readyLegacy({ tab: 'assignments', filter: { ...emptyFilter(), showNotReported: true } });
    s.openSections.add('updates');
    render(root, s, noActions());
    const conf = root.querySelector('[data-section="configuration"]')!.textContent ?? '';
    const upd = root.querySelector('[data-section="updates"]')!.textContent ?? '';
    expect(upd).toContain('Windows update');
    expect(conf).not.toContain('Windows update');
  });
  it('shows an opened item with its child rows and its admin center link', async () => {
    const a = { ...noActions(), openItem: vi.fn() };
    const s = await withSections({ expanded: new Set(['item:apps:app-7z']) });
    s.openSections.add('apps');
    render(root, s, a);
    const li = root.querySelector('[data-section="apps"] li[aria-expanded="true"]')!;
    expect(li.textContent).toContain('Version: 24.08');
    (([...li.querySelectorAll('button.link')].find((b) => b.textContent === 'Open in Intune')) as HTMLButtonElement).click();
    expect(a.openItem).toHaveBeenCalledWith('apps', 'app-7z');
  });
});

describe('issues with assignments', () => {
  const loaded = async () => {
    const s = await ready();
    const { graph } = fixtureGraph();
    s.sections.apps = { phase: 'ready', data: await appsSource.load(fixtureContext(graph), () => {}), message: '', progress: '' };
    return s;
  };
  it('counts errors of loaded sections in the Errors counter and says so', async () => {
    render(root, await loaded(), noActions());
    const errors = [...root.querySelectorAll('.counter')][2];
    expect(errors.textContent).toBe('2Errors');
    expect(errors.getAttribute('title')).toBe('Counts settings and the assignment sections loaded so far.');
  });
  it('opens Issues from the Errors counter when a section has errors', async () => {
    const a = { ...noActions(), setTab: vi.fn() };
    render(root, await loaded(), a);
    ([...root.querySelectorAll('.counter')][2] as HTMLButtonElement).click();
    expect(a.setTab).toHaveBeenCalledWith('issues');
  });
  it('lists assignment errors in the Issues tab and opens the item', async () => {
    const a = { ...noActions(), revealItem: vi.fn() };
    render(root, { ...await loaded(), tab: 'issues' }, a);
    const link = [...root.querySelectorAll('.issue-group button.link')].find((b) => b.textContent === '7-Zip') as HTMLButtonElement;
    expect(link.parentElement!.textContent).toContain('Apps > Failed');
    link.click();
    expect(a.revealItem).toHaveBeenCalledWith('apps', 'app-7z');
  });
  it('counts assignment errors on the Issues tab badge', async () => {
    const s = await loaded();
    render(root, s, noActions());
    const withApps = Number(root.querySelector('#tab-issues .bdg')!.textContent);
    render(root, await ready(), noActions());
    expect(withApps - Number(root.querySelector('#tab-issues .bdg')!.textContent)).toBe(1);
  });
  it('names the sections not loaded yet', async () => {
    render(root, { ...await loaded(), tab: 'issues' }, noActions());
    expect(text()).toContain('Not loaded yet: Scripts and remediations. Open them in the Assignments tab to include them.');
  });
});

describe('header while loading', () => {
  it('keeps the header and the tabs in one sticky block above the tab content', async () => {
    render(root, await ready(), noActions());
    expect(root.querySelector('.top > header.head')).not.toBeNull();
    expect(root.querySelector('.top > nav.tabs')).not.toBeNull();
    expect(root.querySelector('.top .tab-settings, .top .tab-assignments')).toBeNull();
  });
  it('shows a spinner and the sections still loading', async () => {
    const s = await ready();
    s.sections.enrollment = { phase: 'loading', data: null, message: '', progress: '' };
    s.sections.appProtection = { phase: 'loading', data: null, message: '', progress: '' };
    render(root, s, noActions());
    const line = root.querySelector('.progress')!;
    expect(line.querySelector('.spinner')).not.toBeNull();
    expect(line.textContent).toContain('Loading Enrollment, App protection');
  });
  it('shows no loading line once everything is loaded', async () => {
    render(root, await ready(), noActions());
    expect(root.querySelector('.progress')).toBeNull();
  });
});

describe('assignment settings in the Settings tab', () => {
  const withCompliance = async (patch: Partial<ViewState> = {}) => {
    const s = await ready(patch);
    const rows = propertySettingRows({ osMinimumVersion: '10.0.26100' }, 'compliance:cp-win', [COMPLIANCE_ROOT, 'Contoso Windows compliance']);
    const settings = itemSettings(rows, { id: 'cp-win', name: 'Contoso Windows compliance', resolution: 'Applies', via: [] }, 'Compliance', () => ({ status: 'Error', errorCode: 0 }));
    s.sections.compliance = { phase: 'ready', data: { items: [], incomplete: [], settings }, message: '', progress: '' };
    return s;
  };
  it('puts the assignment settings roots under their own divider, not under Template profiles', async () => {
    render(root, await withCompliance({ filter: { ...emptyFilter(), showNotReported: true } }), noActions());
    const items = [...root.querySelectorAll('.tree > li')];
    const dividers = items.filter((li) => li.classList.contains('divider')).map((li) => li.textContent);
    expect(dividers).toEqual(['Template profiles', 'Assignment settings']);
    const i = items.findIndex((li) => li.textContent === 'Assignment settings');
    expect(items[i + 1].querySelector('.name')!.textContent).toBe(COMPLIANCE_ROOT);
    expect(items.slice(i + 1).every((li) => li.querySelector('.name')?.textContent !== ADMX_ROOT)).toBe(true);
  });
  it('shows the settings of a loaded section under its own root and counts them', async () => {
    const before = await ready();
    render(root, before, noActions());
    const settingsBefore = Number(root.querySelector('.counter .n')!.textContent);
    render(root, await withCompliance({ filter: { ...emptyFilter(), showNotReported: true } }), noActions());
    expect([...root.querySelectorAll('.row.cat .name')].map((e) => e.textContent)).toContain(COMPLIANCE_ROOT);
    expect(Number(root.querySelector('.counter .n')!.textContent)).toBe(settingsBefore + 1);
  });
  it('lists their errors in Issues', async () => {
    render(root, { ...await withCompliance(), tab: 'issues' }, noActions());
    expect(text()).toContain('Os minimum version');
  });
});

describe('compliance errors counted once', () => {
  it('counts a not compliant policy through its settings, not again as an assignment error', async () => {
    const s = await ready({ tab: 'issues' });
    const { graph } = fixtureGraph();
    s.sections.compliance = { phase: 'ready', data: await complianceSource.load(fixtureContext(graph), () => {}), message: '', progress: '' };
    render(root, s, noActions());
    expect([...root.querySelectorAll('.counter')][2].textContent).toBe('2Errors');
    const groups = [...root.querySelectorAll('.issue-group')].map((g) => g.textContent ?? '');
    expect(groups.find((g) => g.startsWith('Errors'))).toContain('Bit locker enabled');
    expect(groups.some((g) => g.startsWith('Assignment errors') && g.includes('Contoso Windows compliance'))).toBe(false);
  });
});

describe('section layout', () => {
  it('indents the profiles of Configuration like the items of the other sections', async () => {
    render(root, await ready({ tab: 'assignments' }), noActions());
    expect(root.querySelectorAll('[data-section="configuration"] .sec-body .row.prof').length).toBeGreaterThan(0);
  });
});

describe('links in the Settings tab for assignment settings', () => {
  const loaded = async () => {
    const s = await ready({ tab: 'settings', filter: { ...emptyFilter(), showNotReported: true } });
    const { graph } = fixtureGraph();
    s.sections.compliance = { phase: 'ready', data: await complianceSource.load(fixtureContext(graph), () => {}), message: '', progress: '' };
    s.sections.enrollment = { phase: 'ready', data: await enrollmentSource.load(fixtureContext(graph), () => {}), message: '', progress: '' };
    return s;
  };
  const open = (s: ViewState, path: string[], key: string) => {
    for (let i = 1; i <= path.length; i++) s.expanded.add(categoryId(path.slice(0, i)));
    s.expanded.add(`set:${key}`);
  };
  it('links a compliance policy to its admin center page', async () => {
    const s = await loaded();
    open(s, [COMPLIANCE_ROOT, 'Contoso Windows compliance'], 'compliance:cp-win:osMinimumVersion');
    const a = { ...noActions(), openItem: vi.fn() };
    render(root, s, a);
    const link = [...root.querySelectorAll('.source-head button.link')].find((b) => b.textContent === 'Contoso Windows compliance') as HTMLButtonElement;
    link.click();
    expect(a.openItem).toHaveBeenCalledWith('compliance', 'cp-win');
  });
  it('links the apps an enrollment status page waits for, and shows an unknown one as text', async () => {
    const s = await loaded();
    open(s, ['Enrollment', 'Contoso ESP'], 'enrollment:esp-1_Windows10EnrollmentCompletionPageConfiguration:selectedMobileAppIds');
    const a = { ...noActions(), openItem: vi.fn() };
    render(root, s, a);
    const value = root.querySelector('.source .v')!;
    expect(value.textContent).toBe('Company Portal; app-gone');
    (value.querySelector('button.link') as HTMLButtonElement).click();
    expect(a.openItem).toHaveBeenCalledWith('apps', 'app-cp');
    expect(value.querySelectorAll('button.link')).toHaveLength(1);
  });
});

describe('export menu', () => {
  it('replaces Copy as CSV with an Export menu on the Settings and Assignments tabs', async () => {
    for (const tab of ['settings', 'assignments'] as const) {
      render(root, await ready({ tab }), noActions());
      expect(root.querySelector('#csv')).toBeNull();
      expect(root.querySelector('details.export > summary')?.textContent).toContain('Export');
    }
  });
  /** The panel's own loop: every action changes the state and draws again. */
  const live = async (patch: Partial<ViewState> = {}) => {
    const s = await ready(patch);
    const exportAs = vi.fn();
    const draw = () => render(root, s, a);
    const a = { ...noActions(), exportAs, setExport: (p: Partial<ViewState['exportMenu']>) => { s.exportMenu = { ...s.exportMenu, ...p }; draw(); } };
    draw();
    const $ = <T extends HTMLElement>(selector: string) => root.querySelector(selector) as T;
    return { s, exportAs, draw, $, isOpen: () => $<HTMLDetailsElement>('details.export').open };
  };
  it('calls exportAs with the chosen format and closes the menu', async () => {
    const { exportAs, $, isOpen } = await live();
    for (const id of ['export-html', 'export-markdown', 'export-pdf', 'export-copy-markdown', 'export-copy-csv']) {
      $('#export-menu').click();
      expect(isOpen()).toBe(true);
      $(`#${id}`).click();
      expect(isOpen()).toBe(false);
      expect(document.activeElement).toBe($('#export-menu'));
    }
    expect(exportAs.mock.calls.map((c) => c[0])).toEqual(['html', 'markdown', 'pdf', 'copyMarkdown', 'copyCsv']);
    expect([...root.querySelectorAll('.export [role=menuitem]')].map((b) => b.textContent)).toEqual(['Download HTML', 'Download Markdown', 'Save as PDF', 'Copy as Markdown', 'Copy settings as CSV']);
  });
  it('has "Only what the filters show", off at first, and stays open with the focus on it when ticked', async () => {
    const { s, $, isOpen } = await live();
    $('#export-menu').click();
    expect($<HTMLInputElement>('#export-filtered').checked).toBe(false);
    expect($('#export-filtered').closest('label')?.textContent).toBe('Only what the filters show');
    $('#export-filtered').focus();
    $('#export-filtered').click();
    expect([s.exportMenu.filtered, $<HTMLInputElement>('#export-filtered').checked, isOpen()]).toEqual([true, true, true]);
    expect(document.activeElement).toBe($('#export-filtered'));
  });
  it('offers to load the missing sections first, by name, and only while some are missing', async () => {
    const { s, $, draw, isOpen } = await live();
    const label = () => $('#export-load-first')?.closest('label')?.textContent;
    $('#export-menu').click();
    expect(label()).toBe('Load Apps, Scripts and remediations first');
    expect($<HTMLInputElement>('#export-load-first').checked).toBe(false);
    $('#export-load-first').focus();
    $('#export-load-first').click();
    expect([s.exportMenu.loadFirst, isOpen(), document.activeElement === $('#export-load-first')]).toEqual([true, true, true]);
    s.sections.scripts = { phase: 'ready', data: { items: [], incomplete: [] }, message: '', progress: '' };
    draw();
    expect(label()).toBe('Load Apps first');
    s.sections.apps = { phase: 'loading', data: null, message: '', progress: 'Loading' };
    draw();
    expect(label()).toBeUndefined();
  });
  it('disables the exports while one waits', async () => {
    const { s, $, draw, exportAs } = await live();
    const entries = () => [...root.querySelectorAll<HTMLButtonElement>('.export [role=menuitem]')];
    expect(entries().some((b) => b.disabled)).toBe(false);
    s.exportMenu = { ...s.exportMenu, open: true, waiting: true };
    draw();
    expect(entries().every((b) => b.disabled)).toBe(true);
    $('#export-html').click();
    expect(exportAs).not.toHaveBeenCalled();
  });
  it('shows a notice without a spinner', async () => {
    const { s, draw } = await live();
    expect(root.querySelector('.notice')).toBeNull();
    s.notice = 'Loaded, copy again';
    draw();
    expect(root.querySelector('.notice[role=status]')?.textContent).toBe('Loaded, copy again');
    expect(root.querySelector('.spinner')).toBeNull();
  });
  it('stays open and keeps the focus when data that loads in the background draws the panel again', async () => {
    const { s, $, draw, isOpen } = await live();
    $('#export-menu').click();
    for (const id of ['export-menu', 'export-filtered', 'export-pdf']) {
      $(`#${id}`).focus();
      s.progress = `Loading ${id}`;
      draw();
      expect(isOpen()).toBe(true);
      expect(document.activeElement).toBe($(`#${id}`));
    }
  });
  it('closes with the button, Escape or a click elsewhere, without drawing the panel under that click', async () => {
    const { s, $, isOpen } = await live();
    $('#export-menu').click();
    $('#export-menu').click();
    expect(isOpen()).toBe(false);
    $('#export-menu').click();
    $('#export-pdf').focus();
    $('#export-pdf').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect([isOpen(), document.activeElement === $('#export-menu')]).toEqual([false, true]);
    $('#export-menu').click();
    closeExportMenu(root, s, $('#export-filtered'));
    expect(isOpen()).toBe(true);
    const elsewhere = $('#expand-all');
    closeExportMenu(root, s, elsewhere);
    expect([isOpen(), s.exportMenu.open, elsewhere.isConnected]).toEqual([false, false, true]);
  });
});

describe('turned-off sections', () => {
  it('leaves them out of the Assignments tab', async () => {
    render(root, await ready({ tab: 'assignments', off: ['apps', 'scripts'] }), noActions());
    expect(root.querySelector('#sec-apps')).toBeNull();
    expect(root.querySelector('#sec-scripts')).toBeNull();
    expect(root.querySelector('#sec-enrollment')).not.toBeNull();
    expect(root.querySelector('#sec-compliance')).not.toBeNull();
  });
  it('does not name them in the loading line', async () => {
    const s = await ready({ off: ['enrollment'] });
    s.sections.enrollment = { phase: 'loading', data: null, message: '', progress: 'Loading' };
    s.sections.compliance = { phase: 'loading', data: null, message: '', progress: 'Loading' };
    render(root, s, noActions());
    expect(text()).toContain('Loading Compliance');
    expect(text()).not.toContain('Enrollment');
  });
});
