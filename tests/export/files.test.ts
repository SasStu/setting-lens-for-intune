// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { downloadText, exportFileName } from '../../src/export/files';

describe('export files', () => {
  it('names files after the device and the date, without unsafe characters', () => {
    const d = new Date('2026-11-28T10:00:00Z');
    expect(exportFileName('CONTOSO-PC-001', d, 'html')).toBe('SettingLens_CONTOSO-PC-001_2026-11-28.html');
    expect(exportFileName('a/b:c*d?"<e>|', d, 'md')).toBe('SettingLens_a_b_c_d_e_2026-11-28.md');
    expect(exportFileName('...', d, 'md')).toBe('SettingLens_device_2026-11-28.md');
    expect(exportFileName('CONTOSO-PC-001', d, 'html', true)).toBe('SettingLens_CONTOSO-PC-001_template-comparison_2026-11-28.html');
  });
  it('downloads through a blob link and frees the URL', () => {
    const create = vi.fn(() => 'blob:x');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    vi.useFakeTimers();
    const clicks: string[] = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) { clicks.push(`${this.download}|${this.href}`); };
    try {
      downloadText(document, 'r.md', 'text/markdown', '# x');
      expect(clicks).toEqual(['r.md|blob:x']);
      expect((create.mock.calls[0] as unknown[])[0]).toBeInstanceOf(Blob);
      vi.runAllTimers();
      expect(revoke).toHaveBeenCalledWith('blob:x');
      expect(document.querySelector('a[download]')).toBeNull();
    } finally {
      HTMLAnchorElement.prototype.click = click;
      vi.useRealTimers();
    }
  });
});
