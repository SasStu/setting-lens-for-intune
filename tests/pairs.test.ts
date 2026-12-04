import { describe, expect, it } from 'vitest';
import { acceptPair, machineIdFor, withPair } from '../src/devicepages/pairs';

const MID = '0123456789abcdef0123456789abcdef01234567';
const AAD = 'aaaaaaaa-1111-4222-8333-444444444444';
const msg = { type: 'defenderPair', machineId: MID, entraId: AAD };
const from = 'https://security.microsoft.com/machines/v2/x/overview';

describe('acceptPair', () => {
  it('accepts a well-formed pair from Defender', () => {
    expect(acceptPair(msg, from)).toEqual({ machineId: MID, entraId: AAD });
    expect(acceptPair({ ...msg, machineId: MID.toUpperCase(), entraId: AAD.toUpperCase() }, from)).toEqual({ machineId: MID, entraId: AAD });
  });
  it('rejects other senders, types and formats', () => {
    expect(acceptPair(msg, 'https://example.test/machines')).toBeNull();
    expect(acceptPair(msg, undefined)).toBeNull();
    expect(acceptPair({ ...msg, type: 'other' }, from)).toBeNull();
    expect(acceptPair({ ...msg, machineId: 'x' }, from)).toBeNull();
    expect(acceptPair({ ...msg, entraId: 'x' }, from)).toBeNull();
    expect(acceptPair('text', from)).toBeNull();
  });
});

describe('withPair and machineIdFor', () => {
  it('replaces an older pair for the same machine and finds a machine by Entra id', () => {
    const p = withPair(withPair({}, { machineId: MID, entraId: 'old' }), { machineId: MID, entraId: AAD });
    expect(p).toEqual({ [MID]: AAD });
    expect(machineIdFor(p, AAD.toUpperCase())).toBe(MID);
    expect(machineIdFor(p, 'none')).toBeNull();
  });
  it('keeps at most 500 pairs, dropping the oldest', () => {
    let p = {};
    for (let i = 0; i < 501; i++) p = withPair(p, { machineId: i.toString(16).padStart(40, '0'), entraId: AAD });
    expect(Object.keys(p)).toHaveLength(500);
    expect(Object.keys(p)[0]).toBe('1'.padStart(40, '0'));
  });
});
