import { describe, expect, it } from 'vitest';
import { settingIdHash } from '../src/core/hash';

describe('settingIdHash', () => {
  it('matches the id the settings report uses', async () => {
    expect(await settingIdHash('device_vendor_msft_policy_config_chromeintunev1~policy~googlechrome_webrtceventlogcollectionallowed'))
      .toBe('fecc6a20-3a5b-c3e6-d8c2-a229217084f8');
  });
  it('is lower-case guid shaped', async () => {
    expect(await settingIdHash('x')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });
});
