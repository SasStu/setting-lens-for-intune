/**
 * Apple property lists (.mobileconfig, preference files) as plain values for the settings tree.
 * Parsed with DOMParser as XML; values are only ever shown as text, never inserted as markup.
 */
export type PlistValue =
  | { kind: 'string' | 'integer' | 'real' | 'date'; text: string }
  | { kind: 'bool'; value: boolean }
  | { kind: 'data'; bytes: number }
  | { kind: 'array'; items: PlistValue[] }
  | { kind: 'dict'; entries: [string, PlistValue][] };

export type PlistDict = Extract<PlistValue, { kind: 'dict' }>;
export type Unreadable = 'signed' | 'binary' | 'invalid' | 'empty';
export type Decoded = { ok: true; root: PlistValue } | { ok: false; reason: Unreadable };

const BOM = 0xfeff;

function base64Bytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s+/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const dataBytes = (b64: string) => Math.max(0, Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0));

/** A base64 file as Graph returns it. Signed files (CMS, DER starts with 0x30) and binary property lists are not read. */
export function decodePlist(b64: string | null | undefined): Decoded {
  if (!b64) return { ok: false, reason: 'empty' };
  let bytes: Uint8Array;
  try { bytes = base64Bytes(b64); } catch { return { ok: false, reason: 'invalid' }; }
  if (bytes.length === 0) return { ok: false, reason: 'empty' };
  if ([...'bplist'].every((c, i) => bytes[i] === c.charCodeAt(0))) return { ok: false, reason: 'binary' };
  if (bytes[0] === 0x30) return { ok: false, reason: 'signed' };
  const text = new TextDecoder('utf-8').decode(bytes);
  return parsePlistXml(text.charCodeAt(0) === BOM ? text.slice(1) : text);
}

export function parsePlistXml(text: string): Decoded {
  const doc = new DOMParser().parseFromString(text, 'text/xml');
  if (doc.getElementsByTagName('parsererror').length > 0 || doc.documentElement?.nodeName !== 'plist') return { ok: false, reason: 'invalid' };
  const first = doc.documentElement.children[0];
  const root = first ? value(first) : null;
  return root ? { ok: true, root } : { ok: false, reason: 'invalid' };
}

function value(el: Element): PlistValue | null {
  const text = el.textContent ?? '';
  switch (el.nodeName) {
    case 'string': return { kind: 'string', text };
    case 'integer': case 'real': case 'date': return { kind: el.nodeName, text: text.trim() };
    case 'true': return { kind: 'bool', value: true };
    case 'false': return { kind: 'bool', value: false };
    case 'data': return { kind: 'data', bytes: dataBytes(text.replace(/\s+/g, '')) };
    case 'array': return { kind: 'array', items: [...el.children].map(value).filter((v): v is PlistValue => v !== null) };
    case 'dict': {
      const kids = [...el.children];
      const entries: [string, PlistValue][] = [];
      for (let i = 0; i + 1 < kids.length; i += 2) {
        if (kids[i].nodeName !== 'key') return null;
        const v = value(kids[i + 1]);
        if (v) entries.push([kids[i].textContent ?? '', v]);
      }
      return { kind: 'dict', entries };
    }
    default: return null;
  }
}
