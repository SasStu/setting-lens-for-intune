// The id Edge and Chrome give an extension whose manifest has this `key` (base64 SubjectPublicKeyInfo):
// the first 16 bytes of the key's SHA-256, each hex digit 0-f written as a letter a-p.
import { createHash } from 'node:crypto';

/** @param {string} key the manifest `key` value */
export function extensionId(key) {
  const hex = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}
