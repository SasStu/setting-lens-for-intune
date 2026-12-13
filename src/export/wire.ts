/**
 * Sets up the report like the panel: the filter chips and the search (the rules of core/filter.ts, kept equal by
 * tests/export/parity.test.ts), counters that switch a chip, Expand all, Collapse all, the theme button (Auto, Dark,
 * Light), issue entries that open the row they name, and the shown rows open for printing. The state is in the markup:
 * the chips' aria-pressed and the value of the search box, so this code holds no data.
 * Its source text is copied into the exported file (see toHtml), so it imports nothing and uses nothing outside
 * itself. The report page and the preview call it directly, because extension pages block inline scripts.
 */
export function wire(doc: Document): void {
  const all = (selector: string, root?: Element) => Array.prototype.slice.call((root || doc).querySelectorAll(selector)) as HTMLElement[];
  const setOpen = (open: boolean) => all('details').forEach((d) => { (d as HTMLDetailsElement).open = open; });
  const input = doc.getElementById('filter') as HTMLInputElement | null;
  const chips = all('[data-chip]');
  // The template filter: one button at a time, 'all' is the usual list.
  const labels = all('[data-baseline]');
  const labelOf = (button: HTMLElement) => button.getAttribute('data-baseline') || '';
  const label = () => labels.filter(isOn).map(labelOf).filter((x) => x !== 'all')[0] || '';
  const pick = (key: string) => labels.forEach((b) => b.setAttribute('aria-pressed', String(labelOf(b) === key)));
  const keyOf = (chip: HTMLElement) => chip.getAttribute('data-chip') || '';
  const isOn = (chip: HTMLElement) => chip.getAttribute('aria-pressed') === 'true';
  const pressed = (key: string) => chips.some((c) => keyOf(c) === key && isOn(c));
  const press = (key: string, on: boolean) => chips.forEach((c) => { if (keyOf(c) === key) c.setAttribute('aria-pressed', String(on)); });
  const flagsOf = (row: HTMLElement, attribute: string) => (row.getAttribute(attribute) || '').split(' ');

  const filter = () => {
    const typed = (input ? input.value : '').trim();
    const q = typed.toLowerCase();
    // The flags a row must have: one per "show only" chip.
    const only = chips.filter((c) => isOn(c) && c.getAttribute('data-show')).map((c) => c.getAttribute('data-show') || '');
    // Its labels are flags too.
    const picked = label();
    if (picked) only.push(picked);
    const active = q !== '' || only.length > 0;
    // A conflict between profiles Intune does not report counts only while not reported settings are shown.
    const counting = pressed('showNotReported') || pressed('notReported');
    const hideUnreported = !counting && !pressed('conflicts') && !picked;
    const hideNotApplicable = pressed('hideNotApplicable');
    if (counting) doc.documentElement.removeAttribute('data-unreported-conflicts');
    else doc.documentElement.setAttribute('data-unreported-conflicts', 'off');

    all('[data-search]').forEach((row) => {
      const own = !counting && row.hasAttribute('data-flags-own') ? '-own' : '';
      const flags = flagsOf(row, `data-flags${own}`);
      let hit = only.every((f) => flags.indexOf(f) >= 0) && (q === '' || (row.getAttribute(`data-search${own}`) || '').indexOf(q) >= 0);
      // Rows are details; an issue entry (li) names a problem and stays, unless its conflict does not count now.
      if (row.tagName === 'DETAILS') {
        if (hideUnreported && flags.indexOf('unreported') >= 0) hit = false;
        if (!picked && (flags.indexOf('templateRow') >= 0 || flags.indexOf('referenceRow') >= 0)) hit = false;
        if (hideNotApplicable && flags.indexOf('notApplicable') >= 0) hit = false;
      } else if (!counting && row.hasAttribute('data-when-counted')) hit = false;
      row.hidden = !hit;
      if (active && hit && row.tagName === 'DETAILS') (row as HTMLDetailsElement).open = true;
    });
    all('[data-group]').forEach((group) => {
      const shown = all('[data-search]', group).filter((r) => !r.hidden).length;
      // A section stays with its note; a category or an issue list has nothing to say without rows.
      group.hidden = shown === 0 && (active || !group.hasAttribute('data-keep'));
      if (active && shown > 0) (group as HTMLDetailsElement).open = true;
      all('[data-count]', group).forEach((n) => { n.textContent = String(shown); });
    });
    all('[data-empty]').forEach((note) => {
      note.hidden = !!note.parentElement && all('[data-search], [data-group]', note.parentElement).some((x) => !x.hidden);
    });
    all('[data-switch]').forEach((c) => {
      const key = c.getAttribute('data-switch') || '';
      if (key) c.setAttribute('aria-pressed', String(pressed(key)));
    });

    // Names everything that hides rows, so a filtered page or print does not read as the whole device.
    const line = doc.getElementById('showing');
    if (line) {
      const names = chips.filter((c) => isOn(c) && keyOf(c) !== 'showNotReported').map((c) => c.textContent || '');
      labels.filter((b) => isOn(b) && labelOf(b) !== 'all').forEach((b) => names.push(`${b.getAttribute('data-label-name') || 'Template'}: ${b.textContent}`));
      if (typed) names.unshift(`Search "${typed}"`);
      if (hideUnreported && all('details[data-search]').some((r) => flagsOf(r, 'data-flags').indexOf('unreported') >= 0)) names.push('Not reported hidden');
      line.textContent = names.length > 0 ? `Filtered in this report: ${names.join(', ')}` : '';
      line.hidden = names.length === 0;
    }
  };
  /** Opens a row or group and everything around it, clearing a filter that hides it (the panel's reveal). */
  const reveal = (target: HTMLElement | null) => {
    if (!target) return;
    if (target.closest('[hidden]')) {
      chips.forEach((c) => { if (keyOf(c) !== 'showNotReported') c.setAttribute('aria-pressed', 'false'); });
      pick('all');
      if (flagsOf(target, 'data-flags').indexOf('unreported') >= 0) press('showNotReported', true);
      if (input) input.value = '';
      filter();
    }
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
  onClick('[data-chip]', (el) => {
    press(keyOf(el), !isOn(el));
    filter();
  });
  onClick('[data-switch]', (el) => {
    const key = el.getAttribute('data-switch') || '';
    if (key) press(key, !pressed(key));
    else {
      chips.forEach((c) => { if (c.getAttribute('data-show')) c.setAttribute('aria-pressed', 'false'); });
      pick('all');
      if (input) input.value = '';
    }
    filter();
  });
  onClick('[data-baseline]', (el) => {
    pick(labelOf(el));
    filter();
  });
  onClick('[data-goto]', (el) => reveal(doc.getElementById(el.getAttribute('data-goto') || '')));
  onClick('a[data-reveal]', (el) => reveal(doc.getElementById((el.getAttribute('href') || '').slice(1))));
  if (input) input.addEventListener('input', filter);
  if (doc.defaultView) {
    doc.defaultView.addEventListener('beforeprint', () => {
      all('details').forEach((d) => { if (!d.closest('[hidden]')) (d as HTMLDetailsElement).open = true; });
    });
  }
  filter();
}
