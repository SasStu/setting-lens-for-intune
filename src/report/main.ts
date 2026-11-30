import { REPORT_KEY, showReport } from './show';

void (async () => {
  const stored = await chrome.storage.session.get(REPORT_KEY);
  // Read once: a reload of this tab asks to export again instead of printing an old report.
  await chrome.storage.session.remove(REPORT_KEY);
  // Print after the first paint, so the dialog previews the laid-out report.
  showReport(document, stored[REPORT_KEY] as string | undefined, () => requestAnimationFrame(() => setTimeout(() => window.print(), 0)));
})();
