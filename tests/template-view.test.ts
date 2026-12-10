// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fixtureTemplate, fixtureTemplateItems } from '../src/dev/template';
import { noActions, type ViewState } from '../src/panel/state';
import { render } from '../src/panel/view';
import { ready } from './export/cases';

let root: HTMLElement;
beforeEach(() => { document.body.innerHTML = '<div id="app"></div>'; root = document.getElementById('app') as HTMLElement; });
/** The fixture device with the invented template picked. */
async function picked(patch: Partial<ViewState> = {}): Promise<ViewState> {
  const s = await ready(patch);
  s.template = { list: [fixtureTemplate], picked: fixtureTemplate.id, items: fixtureTemplateItems({}), message: '' };
  return s;
}
const picker = () => root.querySelector<HTMLSelectElement>('#template');
const group = () => [...root.querySelectorAll<HTMLButtonElement>('[data-baseline]')];
const rows = () => [...root.querySelectorAll('.tree [data-key]')];
const rowText = (name: string) => rows().find((r) => r.querySelector('.name')?.textContent === name)?.querySelector('.match')?.textContent ?? '';
const text = () => root.textContent ?? '';
const all = (s: ViewState) => { s.filter.query = ' '; s.expanded = new Set(); return s; };

describe('template picker in the Settings tab', () => {
  it('offers None and the templates with their version, above the chips', async () => {
    const s = await ready();
    s.template.list = [fixtureTemplate];
    render(root, s, noActions());
    expect([...picker()!.options].map((o) => o.textContent)).toEqual(['None', 'Contoso template for Windows, Version 2']);
    expect(picker()!.value).toBe('');
    expect(root.querySelector('label[for="template"]')?.textContent).toBe('Compare with template');
    expect(picker()!.compareDocumentPosition(root.querySelector('.chips')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect([group().length, text().includes('compliance result')]).toEqual([0, false]);
  });
  it('is not there for other platforms', async () => {
    const s = await picked();
    s.model = { ...s.model!, platform: 'macos' };
    render(root, s, noActions());
    expect([picker(), group().length]).toEqual([null, 0]);
  });
  it('passes the choice on', async () => {
    const pickTemplate = vi.fn();
    const s = await ready();
    s.template.list = [fixtureTemplate];
    render(root, s, { ...noActions(), pickTemplate });
    picker()!.value = fixtureTemplate.id;
    picker()!.dispatchEvent(new Event('change'));
    picker()!.value = '';
    picker()!.dispatchEvent(new Event('change'));
    expect(pickTemplate.mock.calls).toEqual([[fixtureTemplate.id], [null]]);
  });
  it('says that the list or the content loads, and what failed, while the settings stay', async () => {
    const s = await ready();
    render(root, s, noActions());
    expect([picker()!.disabled, text().includes('Loading the templates')]).toEqual([true, true]);
    s.template = { list: [fixtureTemplate], picked: fixtureTemplate.id, items: null, message: '' };
    s.filter.baseline = 'different';
    render(root, s, noActions());
    expect([picker()!.value, text().includes('Loading the template'), group().length, root.querySelectorAll('.tree > li').length > 0]).toEqual([fixtureTemplate.id, true, 0, true]);
    s.template.message = 'The template could not be read: Graph returned 500.';
    render(root, s, noActions());
    expect([root.querySelector('#template-state')?.textContent, text().includes('Loading the template')]).toEqual([s.template.message, false]);
    expect(root.querySelectorAll('.tree > li').length).toBeGreaterThan(0);
  });
});

describe('comparison in the Settings tab', () => {
  it('counts per label and says what it is', async () => {
    const s = await picked();
    render(root, s, noActions());
    const line = root.querySelector('.compared')?.textContent ?? '';
    expect(line).toMatch(/^Same as template \d+, Different from template \d+, Not set by Intune \d+, Compare manually \d+\./);
    expect(line).toContain("Compares what Intune profiles configure with Microsoft's template. This is not a compliance result.");
    expect(line).not.toMatch(/%|score|passed|failed/i);
  });
  it('one filter at a time, pressed like a chip', async () => {
    const setFilter = vi.fn();
    const s = await picked();
    render(root, s, { ...noActions(), setFilter });
    expect(group().map((b) => [b.textContent?.replace(/\d+/, 'n'), b.getAttribute('aria-pressed')])).toEqual([['All', 'true'], ['Different · n', 'false'], ['Not set · n', 'false'], ['Compare manually · n', 'false']]);
    group()[2].click();
    expect(setFilter).toHaveBeenCalledWith({ baseline: 'notSet' });
  });
  it('each number is what its filter lists', async () => {
    const s = await picked();
    for (const f of ['different', 'notSet', 'manual'] as const) {
      s.filter = { ...s.filter, baseline: f };
      render(root, s, noActions());
      // Sub-settings are listed once their parent is open.
      for (let i = 0; i < 3; i++) { for (const r of rows()) s.expanded.add(`set:${r.getAttribute('data-key')}`); render(root, s, noActions()); }
      const n = Number(/\d+/.exec(group().find((b) => b.dataset.baseline === f)!.textContent!)![0]);
      expect([f, n > 0, rows().length]).toEqual([f, true, n]);
    }
  });
  it('labels a setting and shows the recommended value next to a different one', async () => {
    const s = all(await picked());
    s.filter = { ...s.filter, query: 'a', showNotReported: true };
    render(root, s, noActions());
    expect(rowText('Allow Archive Scanning')).toMatch(/Same as template|Different from template/);
    s.filter = { ...s.filter, query: '', baseline: 'different' };
    render(root, s, noActions());
    expect(rows().length).toBeGreaterThan(0);
    for (const r of rows()) expect(document.getElementById(r.querySelector('button')!.getAttribute('aria-describedby')!)?.textContent).toMatch(/Different from template\. Recommended: .+/);
  });
  it('lists settings no profile sets only for "Not set", with the recommended value, and does not count them above', async () => {
    const s = await picked();
    const counter = () => root.querySelector('.counter .n')?.textContent;
    s.filter.query = 'contoso';
    render(root, s, noActions());
    expect([rowText('Contoso Sign-in Notice'), counter()]).toEqual(['', String(s.model!.settings.length)]);
    s.filter = { ...s.filter, query: '', baseline: 'notSet' };
    render(root, s, noActions());
    expect(rowText('Contoso Sign-in Notice')).toContain('Not set by Intune. Recommended: On');
    expect(rows().some((r) => r.textContent?.includes('Report unavailable'))).toBe(false);
    s.expanded = new Set(rows().map((r) => `set:${r.getAttribute('data-key')}`));
    render(root, s, noActions());
    expect(root.querySelector('.tree .sources')).toBeNull();
    expect(counter()).toBe(String(s.model!.settings.length));
  });
  it('changes nothing while no template is picked', async () => {
    const s = await ready();
    s.template.list = [fixtureTemplate];
    render(root, s, noActions());
    const before = root.querySelector('.tree')?.outerHTML;
    const p = await picked();
    render(root, p, noActions());
    p.template = { ...p.template, picked: null, items: null };
    render(root, p, noActions());
    expect(root.querySelector('.tree')?.outerHTML).toBe(before);
  });
});

describe('"Only the template comparison" in the Export menu', () => {
  const box = () => root.querySelector<HTMLInputElement>('#export-only-template');
  const draw = (s: ViewState) => render(root, s, { ...noActions(), setExport: (patch) => { s.exportMenu = { ...s.exportMenu, ...patch }; draw(s); } });

  it('is off at first, comes after "Only what the filters show" and stays ticked', async () => {
    const s = await picked();
    s.exportMenu.open = true;
    draw(s);
    expect([...root.querySelectorAll('.export-options label')].map((l) => l.textContent).slice(0, 2)).toEqual(['Only what the filters show', 'Only the template comparison']);
    expect([box()!.checked, box()!.disabled]).toEqual([false, false]);
    box()!.focus();
    box()!.click();
    expect([s.exportMenu.onlyTemplate, box()!.checked, document.activeElement === box()]).toEqual([true, true, true]);
  });
  it('shows only with a template picked', async () => {
    const s = await ready();
    s.template.list = [fixtureTemplate];
    draw(s);
    expect(box()).toBeNull();
    const mac = await picked();
    mac.model!.platform = 'macos';
    draw(mac);
    expect(box()).toBeNull();
  });
  it('is disabled and reads as off while the template is loading or could not be read, and comes back ticked', async () => {
    const s = await picked();
    s.exportMenu.onlyTemplate = true;
    const { items } = s.template;
    for (const message of ['', 'The template could not be read.']) {
      s.template = { ...s.template, items: null, message };
      draw(s);
      expect([box()!.disabled, box()!.checked]).toEqual([true, false]);
    }
    s.template = { ...s.template, items, message: '' };
    draw(s);
    expect([box()!.disabled, box()!.checked]).toEqual([false, true]);
  });
});
