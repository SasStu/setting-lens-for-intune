import { deviceIdFromUrl, machineIdFromUrl, targetFromUrl } from './core/url';
import { syncScripts } from './devicepages/access';
import { acceptPair, PAIRS_KEY, withPair, type Pairs } from './devicepages/pairs';

// The Defender script is registered at runtime, exactly while its optional site access is granted (options page).
const resync = () => { void syncScripts(chrome.permissions, chrome.scripting); };
chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  resync();
});
chrome.runtime.onStartup.addListener(resync);
chrome.permissions.onAdded.addListener(resync);
chrome.permissions.onRemoved.addListener(resync);

const pairs = async (): Promise<Pairs> => ((await chrome.storage.session.get(PAIRS_KEY))[PAIRS_KEY] as Pairs | undefined) ?? {};
// One write at a time, so two pairs arriving together do not overwrite each other.
let writes = Promise.resolve();
chrome.runtime.onMessage.addListener((msg, sender) => {
  const pair = acceptPair(msg, sender.url);
  if (!pair) return;
  writes = writes.then(async () => { await chrome.storage.session.set({ [PAIRS_KEY]: withPair(await pairs(), pair) }); }).catch(() => {});
  if (sender.tab?.id !== undefined) void chrome.action.setBadgeText({ tabId: sender.tab.id, text: 'RSOP' });
});

chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (!info.url) return;
  const url = info.url;
  void (async () => {
    const machineId = machineIdFromUrl(url);
    const known = deviceIdFromUrl(url) !== null || targetFromUrl(url)?.kind === 'entra' || (machineId !== null && machineId in (await pairs()));
    await chrome.action.setBadgeText({ tabId, text: known ? 'RSOP' : '' });
  })();
});
