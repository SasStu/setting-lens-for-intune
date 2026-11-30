/**
 * Sets up the report like the panel: Expand all, Collapse all, search, the theme button (Auto, Dark, Light), counters
 * that show only conflicts or errors, issue entries that open the row they name, and everything open for printing.
 * Its source text is copied into the exported file (see toHtml), so it imports nothing and uses nothing outside
 * itself. The report page and the preview call it directly, because extension pages block inline scripts.
 */
export function wire(doc: Document): void {
  const all = (selector: string, root?: Element) => Array.prototype.slice.call((root || doc).querySelectorAll(selector)) as HTMLElement[];
  const setOpen = (open: boolean) => all('details').forEach((d) => { (d as HTMLDetailsElement).open = open; });
  const input = doc.getElementById('filter') as HTMLInputElement | null;
  let only = '';

  const filter = () => {
    const q = (input ? input.value : '').trim().toLowerCase();
    const active = q !== '' || only !== '';
    all('[data-search]').forEach((row) => {
      const text = row.getAttribute('data-search') || '';
      const flags = (row.getAttribute('data-flags') || '').split(' ');
      const hit = (q === '' || text.indexOf(q) >= 0) && (only === '' || flags.indexOf(only) >= 0);
      row.hidden = !hit;
      if (active && hit && row.tagName === 'DETAILS') (row as HTMLDetailsElement).open = true;
    });
    all('[data-group]').forEach((group) => {
      const shown = all('[data-search]', group).some((r) => !r.hidden);
      group.hidden = active && !shown;
      if (active && shown) (group as HTMLDetailsElement).open = true;
    });
    all('[data-only]').forEach((c) => {
      if (c.getAttribute('data-only')) c.setAttribute('aria-pressed', String(c.getAttribute('data-only') === only));
    });
  };
  const reset = () => {
    only = '';
    if (input) input.value = '';
    filter();
  };
  /** Opens a row or group and everything around it, clearing a filter that hides it. */
  const reveal = (target: HTMLElement | null) => {
    if (!target) return;
    for (let n: HTMLElement | null = target; n; n = n.parentElement) if (n.hidden) { reset(); break; }
    for (let n: HTMLElement | null = target; n; n = n.parentElement) if (n.tagName === 'DETAILS') (n as HTMLDetailsElement).open = true;
    if (target.scrollIntoView) target.scrollIntoView({ block: 'center' });
    target.classList.add('flash');
    setTimeout(() => target.classList.remove('flash'), 1600);
  };

  const THEMES = ['auto', 'dark', 'light'];
  const NAMES: Record<string, string> = { auto: 'Auto', dark: 'Dark', light: 'Light' };
  const theme = doc.getElementById('theme');
  if (theme) {
    theme.addEventListener('click', () => {
      const now = doc.documentElement.getAttribute('data-theme') || 'auto';
      const next = THEMES[(THEMES.indexOf(now) + 1) % THEMES.length];
      if (next === 'auto') doc.documentElement.removeAttribute('data-theme');
      else doc.documentElement.setAttribute('data-theme', next);
      const label = theme.querySelector('.theme-label');
      if (label) label.textContent = NAMES[next];
      theme.setAttribute('aria-label', `Theme: ${NAMES[next]}`);
    });
  }

  const onClick = (selector: string, run: (el: HTMLElement) => void) => all(selector).forEach((el) => el.addEventListener('click', (e) => {
    e.preventDefault();
    run(el);
  }));
  onClick('#expand-all', () => setOpen(true));
  onClick('#collapse-all', () => setOpen(false));
  onClick('[data-only]', (el) => {
    const v = el.getAttribute('data-only') || '';
    only = v === '' || v === only ? '' : v;
    filter();
  });
  onClick('[data-goto]', (el) => reveal(doc.getElementById(el.getAttribute('data-goto') || '')));
  onClick('a[data-reveal]', (el) => reveal(doc.getElementById((el.getAttribute('href') || '').slice(1))));
  if (input) input.addEventListener('input', filter);
  if (doc.defaultView) {
    doc.defaultView.addEventListener('beforeprint', () => {
      reset();
      setOpen(true);
    });
  }
}
