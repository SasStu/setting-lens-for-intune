import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeviceWatcher, deviceIdFromUrl } from '../src/core/url';

const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const current = `https://intune.microsoft.com/#view/Microsoft_Intune_ManagedDevices/ManagedDeviceMenu.MenuView/~/overview/managedDeviceId/${ID}`;
const legacy = `https://intune.microsoft.com/#view/Microsoft_Intune_Devices/DeviceSettingsMenuBlade/~/deviceConfiguration/mdmDeviceId/${ID.toUpperCase()}`;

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

describe('createDeviceWatcher', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it('reports once after the URL settles and skips repeats', () => {
    const seen: (string | null)[] = [];
    const w = createDeviceWatcher((id) => seen.push(id), 400);
    w.push('https://intune.microsoft.com/#home');
    w.push(current);
    w.push(current.replace('overview', 'deviceConfiguration'));
    vi.advanceTimersByTime(400);
    expect(seen).toEqual([ID]);
    w.push(legacy);
    vi.advanceTimersByTime(400);
    expect(seen).toEqual([ID]);
    w.push('https://intune.microsoft.com/#home');
    vi.advanceTimersByTime(400);
    expect(seen).toEqual([ID, null]);
    w.dispose();
  });
});
