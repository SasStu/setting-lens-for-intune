// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { REPORT_KEY, showReport } from '../../src/report/show';
import { toHtml } from '../../src/export/html';
import { report } from './sample';

describe('report page', () => {
  beforeEach(() => {
    document.head.innerHTML = '<meta charset="utf-8"><title>Setting Lens report</title><link rel="icon" href="icons/icon-16.png">';
    document.body.innerHTML = '';
  });
  it('shows the stored report and prints it', () => {
    const print = vi.fn();
    showReport(document, toHtml(report()), print);
    expect(document.title).toBe('Setting Lens: CONTOSO-PC-001');
    expect(document.querySelector('h1')?.textContent).toBe('CONTOSO-PC-001');
    expect(document.querySelector('style')?.textContent).toContain('@media print');
    expect(document.querySelector('link[rel="icon"]')).not.toBeNull();
    expect(document.querySelectorAll('title')).toHaveLength(1);
    expect(print).toHaveBeenCalledOnce();
  });
  it('sets up the toolbar itself, since the page blocks the inline script', () => {
    showReport(document, toHtml(report()), () => {});
    expect(document.querySelector('script')).toBeNull();
    (document.getElementById('collapse-all') as HTMLButtonElement).click();
    expect([...document.querySelectorAll('details')].some((d) => d.open)).toBe(false);
    (document.getElementById('expand-all') as HTMLButtonElement).click();
    expect([...document.querySelectorAll('details')].every((d) => d.open)).toBe(true);
  });
  it('never runs or keeps a script from the report', () => {
    showReport(document, '<!doctype html><html><head><title>x</title></head><body><script>window.ran = 1</script><p>ok</p></body></html>', () => {});
    expect(document.querySelector('script')).toBeNull();
    expect((window as unknown as { ran?: number }).ran).toBeUndefined();
  });
  it('asks to export again without a stored report', () => {
    const print = vi.fn();
    showReport(document, undefined, print);
    expect(document.body.textContent).toContain('Export again from the panel');
    expect(print).not.toHaveBeenCalled();
  });
  it('uses one storage key', () => {
    expect(REPORT_KEY).toBe('exportReport');
  });
});
