# Extension key

- `manifest-key.txt`: public key (base64 SubjectPublicKeyInfo) for the manifest's `key` field. It keeps the extension id fixed for unpacked loads, so the Entra redirect URI stays valid. It is a public key, safe to commit. The private key was not kept; it is not needed for unpacked loads, and the stores assign their own ids.
- `extension-id.txt`: the id derived from that key (first 16 bytes of SHA-256 over the key, hex digits mapped 0-f to a-p).
- Redirect URI for the app registration: `https://<extension id>.chromiumapp.org/`
- `npm run new-key` replaces both files with a new key and its id, for a copy with an id of its own. `scripts/extension-id.mjs` derives the id, and a test checks that the two files match.

Local tenant settings (client id, tenant id) go in `config/local.json`, which is git-ignored.
