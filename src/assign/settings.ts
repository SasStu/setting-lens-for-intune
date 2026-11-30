import type { ProfileType, Resolution, Setting, SettingRow, Source, Status } from '../core/types';

/** The status of one setting row; `fromProfile` when it is the policy's state, not the setting's own (PROFILE badge). */
export interface RowStatus { status: Status; errorCode: number | null; fromProfile?: boolean }

/**
 * Settings of one assignment item for the Settings tab. Each item has its own keys and branch, so its settings never
 * merge with configuration settings or other items and never count as conflicts (assignment settings design).
 */
export function itemSettings(
  rows: SettingRow[], item: { id: string; name: string; resolution: Resolution; via: string[] }, type: ProfileType, statusOf: (r: SettingRow) => RowStatus,
  extra: (r: SettingRow) => Partial<Source> = () => ({}),
): Setting[] {
  return rows.map((r) => {
    const st = statusOf(r);
    const from = st.fromProfile ? { statusFrom: 'profile' as const } : {};
    return {
      key: r.key, parentKey: r.parentKey, scope: r.scope, displayName: r.displayName, categoryPath: r.categoryPath,
      outcome: 'Single', reported: st.status, ...(st.fromProfile ? { reportedFrom: 'profile' as const } : {}), effectiveValue: r.displayValue,
      sources: [{
        profileId: item.id, profileName: item.name, profileType: type, resolution: item.resolution, resolutionGap: false, via: item.via,
        displayValue: r.displayValue, rawValue: r.rawValue, reported: [{ userId: null, status: st.status, errorCode: st.errorCode }], reportedSummary: st.status, ...from, ...extra(r),
      }],
    };
  });
}
