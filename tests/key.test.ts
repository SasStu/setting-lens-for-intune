import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

describe('manifest key', () => {
  it('derives the committed extension id', () => {
    const key = readFileSync('config/manifest-key.txt', 'utf8').trim();
    const hex = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32);
    const id = [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
    expect(id).toBe(readFileSync('config/extension-id.txt', 'utf8').trim());
  });
});
