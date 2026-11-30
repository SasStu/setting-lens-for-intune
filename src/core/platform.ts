/**
 * Everything that differs per platform (design "Approach"). Values were confirmed against tenants and the admin center
 * (docs/graph-notes.md#platforms); values not recorded there yet are left out.
 */
export type PlatformId = 'windows' | 'ios' | 'macos' | 'android' | 'linux';

export interface Platform {
  id: PlatformId;
  label: string;
  /** managedDevice.operatingSystem values. */
  os: RegExp;
  /** configurationPolicies.platforms values (the field is a comma list). */
  catalogPlatforms: string[];
  /** configurationPolicies.technologies that hold device settings, not enrollment (the field is a comma list). */
  catalogTechnologies: string[];
  /** $filter for configurationCategories (docs/graph-notes.md#settings-catalog-order-and-categories). Categories it misses are read one by one. */
  categoryFilter: string;
  /** deviceConfigurations @odata.type values of the platform; null when it has none. */
  legacyType: RegExp | null;
  /** Intents, Administrative Templates, EPM and the Windows update collections. */
  windowsSources: boolean;
  /** Per-setting reports that answer for the platform (docs/graph-notes.md#reports-and-per-setting-status). */
  settingReports: { catalog: boolean; legacy: boolean };
  /**
   * platformName segment of the Catalog profile link; the technology segment is the policy's own technologies (docs/graph-notes.md#admin-center-link-forms).
   * Null while the form is not verified: such profiles get no link.
   */
  catalogPlatformName: string | null;
  /** Catalog definition ids whose value is a script body: shown as its size (design, Linux scripts). */
  hiddenValue?: RegExp;
}

export const PLATFORMS: readonly Platform[] = [
  {
    id: 'windows', label: 'Windows', os: /^windows$/i,
    catalogPlatforms: ['windows10'], catalogTechnologies: ['mdm', 'endpointPrivilegeManagement'],
    categoryFilter: "platforms has 'windows10' and technologies has 'mdm'",
    legacyType: /^#microsoft\.graph\.(windows|editionUpgrade|sharedPC)/i, windowsSources: true,
    settingReports: { catalog: true, legacy: true }, catalogPlatformName: 'windows10',
  },
  {
    id: 'ios', label: 'iOS/iPadOS', os: /^(ios|ipados)$/i,
    catalogPlatforms: ['iOS'], catalogTechnologies: ['mdm', 'appleRemoteManagement'],
    categoryFilter: "platforms has 'iOS' and (technologies has 'mdm' or technologies has 'appleRemoteManagement')",
    legacyType: /^#microsoft\.graph\.ios/i, windowsSources: false,
    settingReports: { catalog: true, legacy: true }, catalogPlatformName: 'iOS',
  },
  {
    id: 'macos', label: 'macOS', os: /^macos$/i,
    catalogPlatforms: ['macOS'], catalogTechnologies: ['mdm', 'appleRemoteManagement'],
    categoryFilter: "platforms has 'macOS' and (technologies has 'mdm' or technologies has 'appleRemoteManagement')",
    legacyType: /^#microsoft\.graph\.macOS/i, windowsSources: false,
    settingReports: { catalog: true, legacy: true }, catalogPlatformName: 'macOS',
  },
  {
    id: 'android', label: 'Android', os: /^android/i,
    catalogPlatforms: ['androidEnterprise', 'aosp'], catalogTechnologies: ['android'],
    categoryFilter: "platforms has 'androidEnterprise' and technologies has 'android'",
    legacyType: /^#microsoft\.graph\.(android|aosp)/i, windowsSources: false,
    // Android Enterprise form read from the admin center (live check); AOSP Catalog profiles get no link.
    settingReports: { catalog: true, legacy: true }, catalogPlatformName: 'androidEnterprise',
  },
  {
    // Intune names the distribution: "Linux (ubuntu)" (live check).
    id: 'linux', label: 'Linux', os: /^linux( \(.*\))?$/i,
    catalogPlatforms: ['linux'], catalogTechnologies: ['linuxMdm'],
    categoryFilter: "platforms has 'linux' and technologies has 'linuxMdm'",
    legacyType: null, windowsSources: false,
    settingReports: { catalog: true, legacy: false }, catalogPlatformName: 'linux',
    hiddenValue: /^linux_customconfig_script$/i,
  },
];

export function platformFor(operatingSystem: string | null | undefined): Platform | null {
  if (!operatingSystem) return null;
  return PLATFORMS.find((p) => p.os.test(operatingSystem.trim())) ?? null;
}

export function platformById(id: PlatformId): Platform {
  return PLATFORMS.find((p) => p.id === id) as Platform;
}

const list = (v: unknown) => String(v ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);

export function catalogMatches(p: Platform, policy: { platforms?: unknown; technologies?: unknown }): boolean {
  const platforms = list(policy.platforms);
  const technologies = list(policy.technologies);
  return p.catalogPlatforms.some((x) => platforms.includes(x.toLowerCase())) && p.catalogTechnologies.some((x) => technologies.includes(x.toLowerCase()));
}

export function legacyMatches(p: Platform, odataType: string): boolean {
  return p.legacyType !== null && p.legacyType.test(odataType);
}
