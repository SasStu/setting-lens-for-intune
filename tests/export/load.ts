/** Loads an exported file into this document the way a browser would, running its one script. */
export function load(html: string, run = true): void {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const scripts = [...parsed.querySelectorAll('script')].map((s) => s.textContent ?? '');
  parsed.querySelectorAll('script').forEach((s) => s.remove());
  document.documentElement.removeAttribute('data-unreported-conflicts');
  document.body.replaceChildren(...[...parsed.body.childNodes].map((n) => document.importNode(n, true)));
  if (run) for (const text of scripts) new Function('document', text)(document);
}

export const chip = (key: string) => document.querySelector(`[data-chip="${key}"]`) as HTMLButtonElement;
export const pressed = (key: string) => chip(key).getAttribute('aria-pressed') === 'true';
export const search = (q: string) => {
  const input = document.getElementById('filter') as HTMLInputElement;
  input.value = q;
  input.dispatchEvent(new Event('input'));
};
/** Shown: not hidden, and nothing around it is. */
export const visible = (el: Element | null) => el !== null && el.closest('[hidden]') === null;
/** The text a reader sees of an element that holds both readings of a conflict between unreported profiles. */
export const reading = (el: Element | null) => {
  if (!el) return null;
  const copy = el.cloneNode(true) as Element;
  const off = document.documentElement.getAttribute('data-unreported-conflicts') === 'off';
  copy.querySelectorAll(off ? '.uc-on' : '.uc-off').forEach((x) => x.remove());
  return copy.textContent;
};
