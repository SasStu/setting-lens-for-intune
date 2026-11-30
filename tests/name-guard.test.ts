import { describe, expect, it } from 'vitest';
import { findOldNames } from '../scripts/name-guard.mjs';

describe('findOldNames', () => {
  it('names each file and line that still uses an old extension name', () => {
    expect(findOldNames([
      { path: 'src/panel/panel.html', text: '<html>\n  <title>Intune RSOA</title>' },
      { path: 'README.md', text: 'Built from Intune RSOP.' },
      { path: 'src/ok.ts', text: 'Setting Lens for Intune' },
    ])).toEqual(['old name in src/panel/panel.html:2', 'old name in README.md:1']);
  });
  it('allows the changelog line about the rename and the cache database comment', () => {
    expect(findOldNames([
      { path: 'CHANGELOG.md', text: '- Named Setting Lens for Intune (was Intune RSOA, and Intune RSOP before that), after what sets it apart.' },
      { path: 'src/collect/cache.ts', text: '// The database keeps its first name (from Intune RSOP), so existing caches stay valid.' },
    ])).toEqual([]);
  });
  it('allows those lines only in their own file', () => {
    expect(findOldNames([{ path: 'README.md', text: '- Named Setting Lens for Intune (was Intune RSOA).' }])).toEqual(['old name in README.md:1']);
  });
  it('leaves the cache database id alone', () => {
    expect(findOldNames([{ path: 'src/collect/cache.ts', text: "const DB = 'intune-rsop';" }])).toEqual([]);
  });
});
