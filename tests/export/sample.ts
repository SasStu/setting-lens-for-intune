import type { Report } from '../../src/export/report';

/** A small report for the writer tests. */
export const report = (patch: Partial<Report> = {}): Report => ({
  title: 'Setting Lens: CONTOSO-PC-001',
  device: { name: 'CONTOSO-PC-001', os: '10.0.26100', user: 'adele@contoso.test', lastSync: '2026-11-28T08:00:00Z', serial: 'CNT-0001' },
  loadedAt: '2026-11-28T09:00:00Z', exportedAt: '2026-11-28T10:00:00Z',
  counters: [{ label: 'Settings', n: 2 }, { label: 'Errors', n: 1 }],
  filters: ['Search settings: "archive"'],
  settings: [{ category: 'Defender', settings: [{ key: 'defender/archive', name: 'Allow Archive Scanning', scope: 'device', value: 'Allowed', outcome: 'Single', status: 'Succeeded', flags: [], own: null,
    search: ['Allow Archive Scanning', 'Contoso Defender baseline', 'Allowed'],
    sources: [{ profile: 'Contoso Defender baseline', type: 'Settings catalog', value: 'Allowed', status: 'Succeeded', via: ["Group 'Contoso devices' (device)"] }] }] }],
  sections: [{ title: 'Apps', status: 'loaded', message: '', note: '', incomplete: [],
    items: [{ key: 'apps:7z', name: '7-Zip', type: 'Win32 app', intent: 'Required', resolution: 'Applies', state: 'Failed', tone: 'err', errorCode: '0x87D1041C (-2016345060)', reason: 'Assigned.', via: [],
      detail: [{ name: 'Dependency', value: 'VC Runtime', state: 'Installed', tone: 'ok', errorCode: null }], flags: ['error'] }] },
  { title: 'Scripts', status: 'notLoaded', message: '', note: '', incomplete: [], items: [] }],
  issues: [{ title: 'Assignment errors', entries: [{ name: '7-Zip', detail: 'Apps > Failed', key: 'apps:7z', flags: ['error'] }] }],
  incomplete: ['Per-setting status of X is unavailable.'],
  turnedOff: [], template: null,
  ...patch,
});
