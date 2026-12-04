/**
 * The Defender device page lists label and value pairs; `Device AAD id` holds the Entra device id (page check 2026-12-04,
 * Overview tab only). Its CSS classes are generated, so only the label text is used. The same list holds other GUIDs
 * (Hardware UUID), so only the value right after a known label counts.
 */
const LABELS = ['device aad id', 'entra device id', 'microsoft entra device id', 'azure ad device id'];
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readEntraId(root: ParentNode): string | null {
  for (const el of root.querySelectorAll('div, span, dt, th, label')) {
    if (el.childElementCount !== 0 || !LABELS.includes((el.textContent ?? '').trim().toLowerCase())) continue;
    const value = (el.nextElementSibling?.textContent ?? '').trim();
    if (GUID.test(value)) return value.toLowerCase();
  }
  return null;
}

/** Calls onId with the id each time it appears or changes. Returns a function that stops watching. */
export function watchEntraId(root: Element, onId: (entraId: string) => void): () => void {
  let last: string | null = null;
  const check = () => {
    const id = readEntraId(root);
    if (id && id !== last) {
      last = id;
      onId(id);
    }
  };
  const observer = new MutationObserver(check);
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  check();
  return () => observer.disconnect();
}
