import { PORTAL_HOST } from './constants';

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

export interface DeviceWatcher { push(url: string | null | undefined): void; dispose(): void }

export function createDeviceWatcher(onChange: (deviceId: string | null) => void, delayMs = 400): DeviceWatcher {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let current: string | null | undefined;
  return {
    push(url) {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const id = deviceIdFromUrl(url);
        if (id !== current) {
          current = id;
          onChange(id);
        }
      }, delayMs);
    },
    dispose() {
      clearTimeout(timer);
    },
  };
}
