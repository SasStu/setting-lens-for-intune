import { describe, expect, it, vi } from 'vitest';
import { entraDeviceId, entraObjectId, findManagedDevice, managedDevicePlatform, pickManagedDevice } from '../src/devicepages/lookup';

const AAD = 'aaaaaaaa-1111-4222-8333-444444444444';
const OID = 'cccccccc-dddd-4eee-8fff-000000000001';

describe('pickManagedDevice', () => {
  it('takes the most recent sync and handles none', () => {
    expect(pickManagedDevice([])).toBeNull();
    expect(pickManagedDevice([{ id: 'a', lastSyncDateTime: '2026-11-01T00:00:00Z' }, { id: 'b', lastSyncDateTime: '2026-12-01T00:00:00Z' }, { id: 'c', lastSyncDateTime: null }])).toBe('b');
    expect(pickManagedDevice([{ id: 'c', lastSyncDateTime: null }])).toBe('c');
  });
});

describe('Graph lookups', () => {
  it('filters managed devices by Entra device id', async () => {
    const getAll = vi.fn().mockResolvedValue([{ id: 'm1', lastSyncDateTime: '2026-12-01T00:00:00Z' }]);
    expect(await findManagedDevice({ getAll }, AAD)).toBe('m1');
    expect(getAll).toHaveBeenCalledWith(`/deviceManagement/managedDevices?$filter=azureADDeviceId eq '${AAD}'&$select=id,lastSyncDateTime`);
  });
  it('maps between the Entra object id and device id', async () => {
    const get = vi.fn().mockResolvedValueOnce({ deviceId: AAD.toUpperCase() }).mockResolvedValueOnce({ id: OID });
    expect(await entraDeviceId({ get }, OID)).toBe(AAD);
    expect(get).toHaveBeenLastCalledWith(`/devices/${OID}?$select=deviceId`);
    expect(await entraObjectId({ get }, AAD)).toBe(OID);
    expect(get).toHaveBeenLastCalledWith(`/devices(deviceId='${AAD}')?$select=id`);
  });
  it('reads the platform of a managed device, other for an OS the panel does not support', async () => {
    const get = vi.fn().mockResolvedValueOnce({ operatingSystem: 'iOS' }).mockResolvedValueOnce({ operatingSystem: 'Windows' }).mockResolvedValueOnce({ operatingSystem: 'Chrome OS' });
    expect(await managedDevicePlatform({ get }, AAD)).toBe('ios');
    expect(get).toHaveBeenLastCalledWith(`/deviceManagement/managedDevices/${AAD}?$select=operatingSystem`);
    expect(await managedDevicePlatform({ get }, AAD)).toBe('windows');
    expect(await managedDevicePlatform({ get }, AAD)).toBe('other');
  });
  it('refuses ids that are not GUIDs before calling Graph', async () => {
    const getAll = vi.fn();
    await expect(findManagedDevice({ getAll }, "x' or 1 eq 1")).rejects.toThrow('not a GUID');
    expect(getAll).not.toHaveBeenCalled();
  });
});
