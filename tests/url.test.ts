import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTargetWatcher, deviceIdFromUrl, machineIdFromUrl, targetFromUrl } from '../src/core/url';

const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const current = `https://intune.microsoft.com/#view/Microsoft_Intune_ManagedDevices/ManagedDeviceMenu.MenuView/~/overview/managedDeviceId/${ID}`;
const legacy = `https://intune.microsoft.com/#view/Microsoft_Intune_Devices/DeviceSettingsMenuBlade/~/deviceConfiguration/mdmDeviceId/${ID.toUpperCase()}`;

const MID = '0123456789abcdef0123456789abcdef01234567';
const OID = 'cccccccc-dddd-4eee-8fff-000000000001';
const DID = 'dddddddd-eeee-4fff-8000-000000000002';
const defender = `https://security.microsoft.com/machines/v2/${MID}/overview?tid=x`;
const entra = `https://entra.microsoft.com/#view/Microsoft_AAD_Devices/DeviceDetailsMenuBlade/~/Properties/objectId/${OID}/deviceId/`;

describe('deviceIdFromUrl', () => {
  it('reads both URL forms', () => {
    expect(deviceIdFromUrl(current)).toBe(ID);
    expect(deviceIdFromUrl(legacy)).toBe(ID);
  });
  it('ignores other pages and hosts', () => {
    expect(deviceIdFromUrl('https://intune.microsoft.com/#view/Microsoft_Intune_DeviceSettings/DevicesMenu/~/allDevices')).toBeNull();
    expect(deviceIdFromUrl(current.replace('intune.microsoft.com', 'example.test'))).toBeNull();
    expect(deviceIdFromUrl('not a url')).toBeNull();
    expect(deviceIdFromUrl(undefined)).toBeNull();
  });
});

describe('createTargetWatcher', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it('reports once after the URL settles and skips repeats', () => {
    const seen: unknown[] = [];
    const w = createTargetWatcher((t) => seen.push(t), 400);
    w.push('https://intune.microsoft.com/#home');
    w.push(current);
    w.push(current.replace('overview', 'deviceConfiguration'));
    vi.advanceTimersByTime(400);
    expect(seen).toEqual([{ kind: 'intune', id: ID }]);
    w.push(legacy);
    vi.advanceTimersByTime(400);
    expect(seen).toEqual([{ kind: 'intune', id: ID }]);
    w.push('https://intune.microsoft.com/#home');
    vi.advanceTimersByTime(400);
    expect(seen).toEqual([{ kind: 'intune', id: ID }, null]);
    w.push(defender);
    vi.advanceTimersByTime(400);
    expect(seen.at(-1)).toEqual({ kind: 'defender', machineId: MID });
    w.dispose();
  });
});

describe('machineIdFromUrl', () => {
  it('reads both Defender URL forms', () => {
    expect(machineIdFromUrl(defender)).toBe(MID);
    expect(machineIdFromUrl(`https://security.microsoft.com/machines/${MID.toUpperCase()}/timeline`)).toBe(MID);
  });
  it('ignores other pages, hosts and short ids', () => {
    expect(machineIdFromUrl('https://security.microsoft.com/machines')).toBeNull();
    expect(machineIdFromUrl(defender.replace('security.microsoft.com', 'example.test'))).toBeNull();
    expect(machineIdFromUrl(defender.replace(MID, MID.slice(1)))).toBeNull();
  });
});

describe('targetFromUrl', () => {
  it('types Intune, Defender and Entra device pages', () => {
    expect(targetFromUrl(current)).toEqual({ kind: 'intune', id: ID });
    expect(targetFromUrl(defender)).toEqual({ kind: 'defender', machineId: MID });
    expect(targetFromUrl(entra)).toEqual({ kind: 'entra', objectId: OID, deviceId: null });
    expect(targetFromUrl(`${entra}${DID.toUpperCase()}`)).toEqual({ kind: 'entra', objectId: OID, deviceId: DID });
    expect(targetFromUrl(entra.replace('entra.microsoft.com', 'portal.azure.com'))).toEqual({ kind: 'entra', objectId: OID, deviceId: null });
    expect(targetFromUrl(entra.replace('entra.microsoft.com', 'intune.microsoft.com'))).toEqual({ kind: 'entra', objectId: OID, deviceId: null });
  });
  it('returns null elsewhere', () => {
    expect(targetFromUrl('https://entra.microsoft.com/#view/Microsoft_AAD_Devices/DevicesMenuBlade/~/Devices')).toBeNull();
    expect(targetFromUrl(entra.replace('entra.microsoft.com', 'example.test'))).toBeNull();
    expect(targetFromUrl(undefined)).toBeNull();
  });
});
