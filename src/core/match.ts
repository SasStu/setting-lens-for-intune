// Match keys: what an entry is, without the profile it comes from or its place in a list. On one device such entries add up,
// so their keys (SettingRow.key) stay per profile; between two devices the same entry from another profile is the same setting.

/** Payloads whose entries simply add up on the device: an entry is found by its path, whichever payload it is in. */
const COMBINED = /^com\.apple\.(servicemanagement|TCC\.configuration-profile-policy|notificationsettings|system-extension-policy|syspolicy\.kernel-extension-policy|associated-domains|airprint|loginitems\.managed)$/i;
/** Payloads that are one thing each, and the key that names it. */
const PAYLOAD_ID: Record<string, string> = {
  'com.apple.extensiblesso': 'extensionidentifier', 'com.apple.webcontent-filter': 'pluginbundleid', 'com.apple.wifi.managed': 'ssid_str',
  'com.apple.vpn.managed': 'userdefinedname', 'com.apple.webclip.managed': 'url',
};
/** Keys that name an entry of a list, lower case. */
const ENTRY_ID = ['bundleid', 'bundleidentifier', 'identifier'];

/** 53 bit text hash (cyrb53): keeps match keys short. Not for secrets: callers give null for content with one. */
export function hash(text: string): string {
  let a = 0xdeadbeef; let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** Reads a plain value by its lower case key; undefined when there is none. */
type Lookup = (key: string) => string | undefined;
const named = (v: string | undefined) => (v?.trim() ? `[${v.trim().toLowerCase()}]` : null);
const byContent = (content: string | null) => (content === null ? null : `[#${hash(content)}]`);

/** The part of a match key for a payload: nothing when its entries add up, else its name, else its content. null: it cannot be matched. */
export function payloadPart(type: string, get: Lookup, content: () => string | null): string | null {
  if (COMBINED.test(type)) return '';
  const id = PAYLOAD_ID[type.toLowerCase()];
  return id ? named(get(id)) : byContent(content());
}

/** The part for every entry of a list: its app, when only this entry names it, else its content. Never its place. */
export function entryParts(entries: { get: Lookup; content: () => string | null }[]): (string | null)[] {
  const ids = entries.map((e) => named(ENTRY_ID.map((k) => e.get(k)).find((v) => v?.trim())));
  return entries.map((e, i) => (ids[i] !== null && ids.filter((x) => x === ids[i]).length === 1 ? ids[i] : byContent(e.content())));
}
