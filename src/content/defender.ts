import { machineIdFromUrl } from '../core/url';
import { watchEntraId } from './defender-reader';

// Runs on security.microsoft.com only after the user allowed it in the options. It reads one label's value on device
// pages and sends it with the machine id from the URL to the service worker; it reads nothing else and sends nowhere else.
// After an in-page navigation the previous device's details can still be on the page, so a value the last device
// already reported is not taken for a new machine id.
let lastMachine: string | null = null;
let lastEntra: string | null = null;
const report = (entraId: string) => {
  const machineId = machineIdFromUrl(location.href);
  if (!machineId || (machineId === lastMachine && entraId === lastEntra)) return;
  if (machineId !== lastMachine && entraId === lastEntra) return;
  lastMachine = machineId;
  lastEntra = entraId;
  void chrome.runtime.sendMessage({ type: 'defenderPair', machineId, entraId });
};
watchEntraId(document.body, report);
