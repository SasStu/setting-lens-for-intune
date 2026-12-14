import type { GraphMethods } from '../graph/client';
import { platformFor, type PlatformId } from '../core/platform';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const guid = (id: string): string => {
  if (!GUID.test(id)) throw new Error(`${id} is not a GUID`);
  return id.toLowerCase();
};
interface Row { id: string; lastSyncDateTime?: string | null }

/** A re-enrolled device has several Intune records with one Entra id: the most recent sync wins. */
export function pickManagedDevice(rows: Row[]): string | null {
  const time = (r: Row) => (r.lastSyncDateTime ? Date.parse(r.lastSyncDateTime) : -Infinity);
  return [...rows].sort((a, b) => time(b) - time(a))[0]?.id ?? null;
}

/** Entra device id -> Intune managed device id, or null when Intune has no device with it (checked live 2026-12-04). */
export async function findManagedDevice(graph: Pick<GraphMethods, 'getAll'>, entraId: string): Promise<string | null> {
  return pickManagedDevice(await graph.getAll<Row>(`/deviceManagement/managedDevices?$filter=azureADDeviceId eq '${guid(entraId)}'&$select=id,lastSyncDateTime`));
}

/** A managed device's platform, 'other' for an OS the panel does not support: the orange compare area needs it before the device loads. */
export async function managedDevicePlatform(graph: Pick<GraphMethods, 'get'>, id: string): Promise<PlatformId | 'other'> {
  const d = await graph.get<{ operatingSystem?: string | null }>(`/deviceManagement/managedDevices/${guid(id)}?$select=operatingSystem`);
  return platformFor(d.operatingSystem)?.id ?? 'other';
}

/** Entra object id (the Entra blade's URL) -> Entra device id. Device.Read.All, already required. */
export async function entraDeviceId(graph: Pick<GraphMethods, 'get'>, objectId: string): Promise<string | null> {
  const d = await graph.get<{ deviceId?: string | null }>(`/devices/${guid(objectId)}?$select=deviceId`);
  return d.deviceId ? d.deviceId.toLowerCase() : null;
}

/** Entra device id -> Entra object id, for the "Open in Entra" link. */
export async function entraObjectId(graph: Pick<GraphMethods, 'get'>, deviceId: string): Promise<string | null> {
  const d = await graph.get<{ id?: string }>(`/devices(deviceId='${guid(deviceId)}')?$select=id`);
  return d.id ? d.id.toLowerCase() : null;
}
