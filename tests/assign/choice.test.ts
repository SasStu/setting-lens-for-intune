import { describe, expect, it } from 'vitest';
import { OPTIONAL_SECTIONS, offSections, scopesToGrant, sectionRows, shownSections } from '../../src/assign/choice';
import { OPTIONAL_SECTION_IDS } from '../../src/settings/settings';

const APPS = 'DeviceManagementApps.Read.All';
const SCRIPTS = 'DeviceManagementScripts.Read.All';
const CONFIG = 'DeviceManagementServiceConfig.Read.All';

describe('choice', () => {
  it('derives the optional sections from the registry, in the settings order', () => {
    expect(OPTIONAL_SECTIONS.map((s) => s.id)).toEqual([...OPTIONAL_SECTION_IDS]);
    expect(OPTIONAL_SECTIONS.map((s) => s.scopes)).toEqual([[APPS], [SCRIPTS], [CONFIG], [APPS]]);
  });
  it('turns off what is not included and hides it from the section list', () => {
    expect(offSections(['apps', 'enrollment'])).toEqual(['scripts', 'appProtection']);
    expect(shownSections(['scripts', 'appProtection']).map((s) => s.id)).toEqual(['configuration', 'compliance', 'updates', 'apps', 'enrollment']);
  });
  it('gives one row per optional section with its status', () => {
    expect(sectionRows(['apps', 'scripts'], [APPS])).toEqual([
      { id: 'apps', title: 'Apps', included: true, scopes: [APPS], status: 'granted' },
      { id: 'scripts', title: 'Scripts and remediations', included: true, scopes: [SCRIPTS], status: 'missing' },
      { id: 'enrollment', title: 'Enrollment', included: false, scopes: [CONFIG], status: 'missing' },
      { id: 'appProtection', title: 'App protection', included: false, scopes: [APPS], status: 'granted' },
    ]);
  });
  it('says unknown while signed out', () => {
    expect(sectionRows(['apps'], null).every((r) => r.status === 'unknown')).toBe(true);
  });
  it('asks only for missing scopes of included sections, each once', () => {
    expect(scopesToGrant(['apps', 'appProtection', 'scripts', 'enrollment'], [SCRIPTS])).toEqual([APPS, CONFIG]);
    expect(scopesToGrant(['scripts'], [])).toEqual([SCRIPTS]);
    expect(scopesToGrant(['apps'], [APPS])).toEqual([]);
    expect(scopesToGrant([], [])).toEqual([]);
  });
  it('compares scopes without case', () => {
    expect(scopesToGrant(['apps'], [APPS.toLowerCase()])).toEqual([]);
  });
});
