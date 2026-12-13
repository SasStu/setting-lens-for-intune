/** SettingLens_<device>_<yyyy-mm-dd>.<ext>, with "template-comparison" after the device for that export; characters other than letters, digits, dot, dash and underscore become "_". */
/** `comparison`: only the template comparison (true) or only the device comparison ('device'). */
export function exportFileName(device: string, date: Date, ext: string, comparison: boolean | 'device' = false): string {
  const safe = device.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+|[._]+$/g, '') || 'device';
  const kind = comparison === 'device' ? 'device-comparison_' : comparison ? 'template-comparison_' : '';
  return `SettingLens_${safe}_${kind}${date.toISOString().slice(0, 10)}.${ext}`;
}

/** Saves text through a temporary blob link: no downloads permission needed. */
export function downloadText(doc: Document, name: string, type: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = doc.createElement('a');
  a.href = url;
  a.download = name;
  doc.body.append(a);
  a.click();
  a.remove();
  // The download starts asynchronously; free the URL once it surely has.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
