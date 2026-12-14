// Which tracked files go into the public repository, and what must never be in them.
import { inflateSync } from 'node:zlib';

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

/**
 * A PDF is read as a PDF, not as text: compressed data can hold any byte run, also one that reads like a mail address.
 * The text outside the streams (metadata and plain objects) is scanned with its line numbers kept; each stream on its own,
 * inflated when it is FlateDecode and as it is without a filter. A stream that cannot be read is reported, not scanned.
 * @param {string} path repo-relative, forward slashes
 * @param {Uint8Array} bytes the file
 * @param {string[]} secrets as for findPrivateTraces
 */
export function findPdfTraces(path, bytes, secrets) {
  const buf = Buffer.from(bytes);
  const text = buf.toString('latin1');
  const problems = [];
  const streams = [];
  let outside = '';
  let last = 0;
  // "endstream" does not match: there is no word boundary inside it.
  const keyword = /\bstream\r?\n/g;
  for (let m = keyword.exec(text); m; m = keyword.exec(text)) {
    const start = m.index + m[0].length;
    const dict = text.slice(text.lastIndexOf('obj', m.index), m.index);
    const length = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict);
    let end = length ? start + Number(length[1]) : -1;
    if (end < 0 || !/^\r?\n?endstream/.test(text.slice(end, end + 12))) {
      // An indirect or wrong /Length: the data ends at the line break before "endstream".
      const at = text.indexOf('endstream', start);
      end = at < 0 ? text.length : at - (text.slice(at - 2, at) === '\r\n' ? 2 : text[at - 1] === '\n' ? 1 : 0);
    }
    const data = buf.subarray(start, end);
    const filter = /\/Filter\s*(?:\/(\w+)|\[([^\]]*)\])/.exec(dict);
    const filters = filter ? (filter[1] ? [filter[1]] : [...filter[2].matchAll(/\/(\w+)/g)].map((x) => x[1])) : [];
    let read = null;
    if (filters.length === 0) read = data.toString('latin1');
    else if (filters.length === 1 && filters[0] === 'FlateDecode') { try { read = inflateSync(data).toString('latin1'); } catch { read = null; } }
    streams.push(read);
    // Keep the line count, so lines after the stream keep their numbers in the file.
    outside += text.slice(last, start) + '\n'.repeat(data.toString('latin1').split('\n').length - 1);
    last = end;
    keyword.lastIndex = end;
  }
  outside += text.slice(last);
  problems.push(...findPrivateTraces([{ path, text: outside }], secrets));
  streams.forEach((read, i) => {
    if (read === null) problems.push(`${path}: stream ${i + 1} could not be read`);
    else problems.push(...findPrivateTraces([{ path: `${path} stream ${i + 1}`, text: read }], secrets));
  });
  return problems;
}
