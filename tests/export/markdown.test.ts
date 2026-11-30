import { describe, expect, it } from 'vitest';
import { md, toMarkdown } from '../../src/export/markdown';
import { report } from './sample';

describe('toMarkdown', () => {
  it('names the extension under the title', () => {
    expect(toMarkdown(report())).toContain(' with Setting Lens for Intune.');
  });
  it('escapes table and inline syntax, joins lines and guards formulas', () => {
    expect(md('a|b')).toBe('a\\|b');
    expect(md('*x* _y_ `z` [l](u) <b>')).toBe('\\*x\\* \\_y\\_ \\`z\\` \\[l\\](u) \\<b>');
    expect(md('line1\r\nline2')).toBe('line1 line2');
    expect(md('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(md('back\\slash')).toBe('back\\\\slash');
  });
  it('has the headings in order and one table per category and section', () => {
    const text = toMarkdown(report());
    expect(text.startsWith('# CONTOSO-PC-001')).toBe(true);
    const at = (s: string) => text.indexOf(s);
    expect(at('## Settings')).toBeGreaterThan(-1);
    expect(at('## Settings')).toBeLessThan(at('## Assignments'));
    expect(at('## Assignments')).toBeLessThan(at('## Issues'));
    expect(text).toContain('### Defender\n\n| Setting | Value | Outcome | Status | Assignment |');
    // Each source profile on its own row under its setting: no cell holds every profile.
    expect(text).toContain(`| **Allow Archive Scanning** (device) | Allowed | Single | Succeeded |  |\n| ${String.fromCharCode(0x21b3)} Contoso Defender baseline (Settings catalog) | Allowed |  | Succeeded | Group 'Contoso devices' (device) |`);
    expect(text).toContain('| 7-Zip<br>Dependency: VC Runtime, Installed | Win32 app | Required | Applies | Failed, error code 0x87D1041C (-2016345060) |');
    expect(text).toContain('### Scripts\n\nNot loaded when exported.');
  });
  it('keeps a value with a pipe or a line break inside its cell', () => {
    const r = report();
    r.settings[0].settings[0].value = 'a|b\nc';
    expect(toMarkdown(r)).toContain('| **Allow Archive Scanning** (device) | a\\|b c | Single |');
  });
  it('names turned-off sections in the header only when there are some', () => {
    expect(toMarkdown(report({ turnedOff: ['Apps', 'Scripts and remediations'] }))).toContain('Turned off in options: Apps, Scripts and remediations.');
    expect(toMarkdown(report())).not.toContain('Turned off in options');
  });
});
