// npm run new-key: gives the unpacked and release builds an extension id of your own.
// Writes a new public key to config/manifest-key.txt and its id to config/extension-id.txt. The private key is
// not kept: unpacked loads only need the public key, and the stores assign their own ids.
// Afterwards: rebuild, and register https://<new id>.chromiumapp.org/ as a redirect URI in your app registration.
import { generateKeyPairSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { extensionId } from './extension-id.mjs';

const root = join(import.meta.dirname, '..');
const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const key = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const id = extensionId(key);
writeFileSync(join(root, 'config', 'manifest-key.txt'), `${key}\n`);
writeFileSync(join(root, 'config', 'extension-id.txt'), `${id}\n`);
console.log(`new extension id: ${id}\nredirect URI:     https://${id}.chromiumapp.org/`);
