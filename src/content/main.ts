import { watchPortalMode } from './portal';

// Content script on the Intune admin center: stores its light or dark mode so the panel's Auto theme can follow it.
// It reads one class list and writes one value; it never reads page content or sends anything anywhere.
watchPortalMode(document.body, (portalTheme) => { void chrome.storage.local.set({ portalTheme }); });
