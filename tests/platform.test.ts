import { describe, expect, it } from 'vitest';
import { catalogMatches, legacyMatches, platformById, platformFor } from '../src/core/platform';

describe('platformFor', () => {
  it('picks the entry for each OS name', () => {
    expect(platformFor('Windows')?.id).toBe('windows');
    expect(platformFor('iOS')?.id).toBe('ios');
    expect(platformFor('iPadOS')?.id).toBe('ios');
    expect(platformFor('macOS')?.id).toBe('macos');
    expect(platformFor('Android')?.id).toBe('android');
    expect(platformFor('AndroidEnterprise')?.id).toBe('android');
    expect(platformFor('Linux')?.id).toBe('linux');
    expect(platformFor('Linux (ubuntu)')?.id).toBe('linux');
    expect(platformFor('Linuxish')).toBeNull();
  });
  it('gives null for an OS outside the table', () => {
    expect(platformFor('Windows Holographic')).toBeNull();
    expect(platformFor('ChromeOS')).toBeNull();
    expect(platformFor(undefined)).toBeNull();
  });
});

describe('profile filters', () => {
  it('keeps Catalog profiles of the platform and its technologies', () => {
    const ios = platformById('ios');
    expect(catalogMatches(ios, { platforms: 'iOS', technologies: 'mdm,appleRemoteManagement' })).toBe(true);
    expect(catalogMatches(ios, { platforms: 'iOS', technologies: 'enrollment' })).toBe(false);
    expect(catalogMatches(ios, { platforms: 'macOS', technologies: 'mdm' })).toBe(false);
    const win = platformById('windows');
    expect(catalogMatches(win, { platforms: 'windows10', technologies: 'mdm' })).toBe(true);
    expect(catalogMatches(win, { platforms: 'windows10', technologies: 'mdm,microsoftSense' })).toBe(true);
    expect(catalogMatches(win, { platforms: 'windows10', technologies: 'endpointPrivilegeManagement' })).toBe(true);
    expect(catalogMatches(win, { platforms: 'windows10', technologies: 'enrollment' })).toBe(false);
    expect(catalogMatches(platformById('linux'), { platforms: 'linux', technologies: 'linuxMdm' })).toBe(true);
    expect(catalogMatches(platformById('linux'), { platforms: 'linux', technologies: 'microsoftSense' })).toBe(false);
    expect(catalogMatches(platformById('android'), { platforms: 'androidEnterprise', technologies: 'android' })).toBe(true);
    expect(catalogMatches(platformById('android'), { platforms: 'android,iOS', technologies: 'exchangeOnline' })).toBe(false);
  });
  it('keeps legacy profiles of the platform only', () => {
    expect(legacyMatches(platformById('ios'), '#microsoft.graph.iosGeneralDeviceConfiguration')).toBe(true);
    expect(legacyMatches(platformById('ios'), '#microsoft.graph.macOSGeneralDeviceConfiguration')).toBe(false);
    expect(legacyMatches(platformById('macos'), '#microsoft.graph.macOSCustomAppConfiguration')).toBe(true);
    expect(legacyMatches(platformById('android'), '#microsoft.graph.androidWorkProfileCustomConfiguration')).toBe(true);
    expect(legacyMatches(platformById('android'), '#microsoft.graph.aospDeviceOwnerDeviceConfiguration')).toBe(true);
    expect(legacyMatches(platformById('windows'), '#microsoft.graph.windows10CustomConfiguration')).toBe(true);
    expect(legacyMatches(platformById('windows'), '#microsoft.graph.sharedPCConfiguration')).toBe(true);
    expect(legacyMatches(platformById('linux'), '#microsoft.graph.windows10CustomConfiguration')).toBe(false);
  });
  it('reads the Windows-only sources for Windows only', () => {
    expect(platformById('windows').windowsSources).toBe(true);
    for (const id of ['ios', 'macos', 'android', 'linux'] as const) expect(platformById(id).windowsSources).toBe(false);
  });
  it('hides the Linux script body only', () => {
    const hidden = platformById('linux').hiddenValue;
    expect(hidden?.test('linux_customconfig_script')).toBe(true);
    expect(hidden?.test('linux_customconfig_executioncontext')).toBe(false);
  });
});
