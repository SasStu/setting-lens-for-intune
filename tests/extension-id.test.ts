import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extensionId } from '../scripts/extension-id.mjs';

describe('extensionId', () => {
  it('derives the committed extension id from the committed public key', () => {
    const key = readFileSync('config/manifest-key.txt', 'utf8').trim();
    expect(extensionId(key)).toBe(readFileSync('config/extension-id.txt', 'utf8').trim());
  });
  it('maps the first 16 bytes of the SHA-256 to the letters a to p', () => {
    expect(extensionId(Buffer.from('test').toString('base64'))).toMatch(/^[a-p]{32}$/);
  });
});
