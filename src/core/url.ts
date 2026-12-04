import { DEFENDER_HOST, ENTRA_HOSTS, PORTAL_HOST } from './constants';

const DEVICE_RE = /(?:managedDeviceId|mdmDeviceId)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

export function deviceIdFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.hostname !== PORTAL_HOST) return null;
    const m = u.hash.match(DEVICE_RE);
    return m ? m[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

const MACHINE_RE = /^\/machines\/(?:v2\/)?([0-9a-f]{40})(?:\/|$)/i;
const GUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const ENTRA_RE = new RegExp(`Microsoft_AAD_Devices/DeviceDetailsMenuBlade/.*?objectId/(${GUID})(?:/deviceId/(${GUID})?)?`, 'i');

/** A device page the panel can follow: Intune, Defender (machine id only) or the Entra device blade. */
export type Target =
  | { kind: 'intune'; id: string }
  | { kind: 'defender'; machineId: string }
  | { kind: 'entra'; objectId: string; deviceId: string | null };

const parse = (url: string | null | undefined): URL | null => { try { return url ? new URL(url) : null; } catch { return null; } };

/** The Defender machine id (40 hex) of a device page in Microsoft Defender. */
export function machineIdFromUrl(url: string | null | undefined): string | null {
  const u = parse(url);
  if (u?.hostname !== DEFENDER_HOST) return null;
  const m = u.pathname.match(MACHINE_RE);
  return m ? m[1].toLowerCase() : null;
}

export function targetFromUrl(url: string | null | undefined): Target | null {
  const id = deviceIdFromUrl(url);
  if (id) return { kind: 'intune', id };
  const machineId = machineIdFromUrl(url);
  if (machineId) return { kind: 'defender', machineId };
  const u = parse(url);
  if (!u || !ENTRA_HOSTS.includes(u.hostname)) return null;
  const m = u.hash.match(ENTRA_RE);
  return m ? { kind: 'entra', objectId: m[1].toLowerCase(), deviceId: m[2]?.toLowerCase() ?? null } : null;
}

export const targetKey = (t: Target | null): string =>
  !t ? '' : t.kind === 'intune' ? `intune:${t.id}` : t.kind === 'defender' ? `defender:${t.machineId}` : `entra:${t.objectId}`;

export interface TargetWatcher { push(url: string | null | undefined): void; dispose(): void }

export function createTargetWatcher(onChange: (target: Target | null) => void, delayMs = 400): TargetWatcher {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let current: string | undefined;
  return {
    push(url) {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const t = targetFromUrl(url);
        const key = targetKey(t);
        if (key !== current) {
          current = key;
          onChange(t);
        }
      }, delayMs);
    },
    dispose() {
      clearTimeout(timer);
    },
  };
}
