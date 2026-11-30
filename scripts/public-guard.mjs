// Which tracked files go into the public repository, and what must never be in them.
const PRIVATE_DIRS = ['docs/plans/', 'spikes/'];
const TERMS = [
  [/spike/i, 'spike'],
  [/docs\/plans/i, 'docs/plans'],
  [/lab tenant/i, 'lab tenant'],
  [/RSOPTEST/i, 'RSOPTEST'],
  [/second tenant/i, 'second tenant'],
];
const MAIL = /[a-z0-9._%+-]+@([a-z0-9.-]+\.[a-z]{2,})/gi;
const MAIL_OK = /^(contoso\.test|fabrikam\.test)$/i;
const TENANT = /([a-z0-9-]+)\.onmicrosoft\.com/gi;

/** @param {string} path repo-relative, forward slashes */
export const isPublic = (path) => !PRIVATE_DIRS.some((d) => path.startsWith(d));

/**
 * @param {{ path: string, text: string }[]} files
 * @param {string[]} secrets values from config/local.json; reported by kind only, never by value
 */
export function findPrivateTraces(files, secrets) {
  const problems = [];
  for (const { path, text } of files) {
    text.split(/\r?\n/).forEach((line, i) => {
      const at = `private trace in ${path}:${i + 1}`;
      for (const [re, name] of TERMS) if (re.test(line)) problems.push(`${at} (${name})`);
      for (const m of line.matchAll(MAIL)) if (!MAIL_OK.test(m[1])) problems.push(`${at} (mail address)`);
      for (const m of line.matchAll(TENANT)) if (m[1].toLowerCase() !== 'contoso') problems.push(`${at} (tenant domain)`);
      if (secrets.some((s) => s && line.includes(s))) problems.push(`${at} (value from config/local.json)`);
    });
  }
  return problems;
}
