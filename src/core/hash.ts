/** First 16 bytes of SHA-256 over UTF-16LE, formatted like System.Guid(byte[]). */
export async function settingIdHash(definitionId: string): Promise<string> {
  const bytes = new Uint8Array(definitionId.length * 2);
  for (let i = 0; i < definitionId.length; i++) {
    const c = definitionId.charCodeAt(i);
    bytes[i * 2] = c & 0xff;
    bytes[i * 2 + 1] = c >> 8;
  }
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = (...idx: number[]) => idx.map((i) => d[i].toString(16).padStart(2, '0')).join('');
  return `${hex(3, 2, 1, 0)}-${hex(5, 4)}-${hex(7, 6)}-${hex(8, 9)}-${hex(10, 11, 12, 13, 14, 15)}`;
}
