import { wire } from '../export/wire';

export const REPORT_KEY = 'exportReport';

/**
 * Puts the exported HTML into this page and opens the print dialog. DOMParser never runs scripts, the export holds
 * no report data (its values are escaped by toHtml), and every script element is dropped all the same. The page blocks
 * inline scripts, so it sets up the toolbar (wire) itself. The page keeps its icons.
 */
export function showReport(doc: Document, html: string | undefined, print: () => void): void {
  if (!html) {
    doc.title = 'Setting Lens report';
    doc.body.textContent = 'No report to show. Export again from the panel.';
    return;
  }
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  parsed.querySelectorAll('script').forEach((s) => s.remove());
  const icons = [...doc.head.querySelectorAll('link[rel="icon"]')];
  doc.head.replaceChildren(...[...parsed.head.childNodes].map((n) => doc.importNode(n, true)), ...icons);
  doc.body.replaceChildren(...[...parsed.body.childNodes].map((n) => doc.importNode(n, true)));
  doc.title = parsed.title;
  wire(doc);
  print();
}
