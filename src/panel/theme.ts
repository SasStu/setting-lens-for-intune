/**
 * Panel theme. 'auto' follows the Intune admin center's mode, which the content script stores as `portalTheme`,
 * and the browser or OS (prefers-color-scheme) before an admin center page has been open. panel.css reads data-theme.
 */
export type Theme = 'auto' | 'dark' | 'light';

/** The admin center's light or dark mode, as last seen by the content script. */
export type Mode = 'dark' | 'light';

export const THEME_LABEL: Record<Theme, string> = { auto: 'Auto', dark: 'Dark', light: 'Light' };

export const nextTheme = (t: Theme): Theme => (t === 'auto' ? 'dark' : t === 'dark' ? 'light' : 'auto');

export const parseTheme = (v: unknown): Theme => (v === 'dark' || v === 'light' ? v : 'auto');

export const parseMode = (v: unknown): Mode | null => (v === 'dark' || v === 'light' ? v : null);

export function applyTheme(root: HTMLElement, t: Theme, portal: Mode | null = null): void {
  const mode = t === 'auto' ? portal : t;
  if (mode) root.dataset.theme = mode;
  else delete root.dataset.theme;
}

type ThemeStorage = {
  local: { get(keys: string[]): Promise<Record<string, unknown>> };
  onChanged: { addListener(l: (changes: Record<string, { newValue?: unknown }>, area: string) => void): void };
};

/**
 * Shows the theme chosen in the panel, with the admin center mode for Auto, and follows both when they change.
 * The panel and the options page use it.
 */
export async function followStoredTheme(root: HTMLElement, storage: ThemeStorage, onChange?: (t: Theme) => void): Promise<void> {
  let theme: Theme = 'auto';
  let portal: Mode | null = null;
  storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !('theme' in changes || 'portalTheme' in changes)) return;
    if ('theme' in changes) theme = parseTheme(changes.theme.newValue);
    if ('portalTheme' in changes) portal = parseMode(changes.portalTheme.newValue);
    applyTheme(root, theme, portal);
    onChange?.(theme);
  });
  const stored = await storage.local.get(['theme', 'portalTheme']);
  theme = parseTheme(stored.theme);
  portal = parseMode(stored.portalTheme);
  applyTheme(root, theme, portal);
  onChange?.(theme);
}
