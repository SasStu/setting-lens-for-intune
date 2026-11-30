import { deviceIdFromUrl } from './core/url';

chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (!info.url) return;
  void chrome.action.setBadgeText({ tabId, text: deviceIdFromUrl(info.url) ? 'RSOP' : '' });
});
