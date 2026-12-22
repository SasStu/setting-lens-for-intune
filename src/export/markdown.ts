import { PART_TEXT } from './html';
import { COMPARE_NOTE, countsLine, DEVICE_NOTE, deviceCountsLine, OTHER_USER_NOTE } from '../panel/labels';
import type { Report, ReportItem } from './report';

/** One cell or inline text: Markdown syntax escaped, line breaks joined, a leading formula character guarded like the CSV. */
export function md(v: unknown): string {
  const text = String(v ?? '').replace(/\r?\n|\r/g, ' ').replace(/\\/g, '\\\\').replace(/([|`*_[\]<])/g, '\\$1');
  return /^[=+\-@]/.test(text) ? `'${text}` : text;
}
/** Marks a source profile row under its setting (a downwards arrow with tip rightwards). */
const SOURCE_MARK = String.fromCharCode(0x21b3);
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : 'unknown');
const table = (head: string[], rows: string[][]) =>
  [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
// The <br> between lines of a cell is written here, never taken from data, so it is not escaped.
const nameCell = (i: ReportItem) => [md(i.name), ...i.detail.map((d) =>
  `${md(d.name)}${d.value ? `: ${md(d.value)}` : ''}${d.state ? `, ${md(d.state)}` : ''}${d.errorCode ? `, error code ${md(d.errorCode)}` : ''}`)].join('<br>');

export function toMarkdown(r: Report): string {
  const out: string[] = [
    `# ${r.comparison ? (r.reference ? 'Device comparison: ' : 'Template comparison: ') : ''}${md(r.device.name)}`, '',
    `${md(r.device.os)}. Primary user ${md(r.device.user)}. Serial ${md(r.device.serial)}. Last sync ${md(when(r.device.lastSync))}.`, '',
    `Loaded ${md(when(r.loadedAt))}, exported ${md(when(r.exportedAt))} with Setting Lens for Intune.`, '',
    ...(r.comparison ? [] : [r.counters.map((c) => `**${c.n}** ${md(c.label)}`).join(', '), '']),
  ];
  if (r.template) out.push(`Compared with ${md(r.template.name)}. ${countsLine(r.template.counts)} ${COMPARE_NOTE}`, '');
  if (r.reference) {
    out.push(`Compared with the reference device ${md(r.reference.name)}, loaded ${md(when(r.reference.loadedAt))}. ${deviceCountsLine(r.reference.counts)} ${DEVICE_NOTE}`
      + `${r.reference.otherUser ? ` ${OTHER_USER_NOTE}` : ''}`, '');
  }
  // The template's column, or the reference device's.
  const extra = r.template ? ['Template'] : r.reference ? ['Comparison'] : [];
  if (r.filters.length > 0) out.push(`Filters: ${r.filters.map(md).join(', ')}`, '');
  if (r.turnedOff.length > 0) out.push(`Turned off in options: ${r.turnedOff.map(md).join(', ')}.`, '');
  out.push(r.comparison && r.template ? '## Settings of the template' : '## Settings', '');
  if (r.settings.length === 0) out.push('No settings match.', '');
  for (const g of r.settings) {
    // Each source profile gets its own row under its setting. A Markdown viewer sizes columns by content, and one cell
    // with every profile and its assignment squeezed the setting column to a word per line (live check).
    out.push(`### ${md(g.category)}`, '', table(['Setting', 'Value', 'Outcome', 'Status', 'Assignment', ...extra], g.settings.flatMap((s) => [
      [`**${md(s.name)}**${s.scope ? ` (${md(s.scope)})` : ''}${s.flags.includes('referenceRow') ? ', from the reference device' : ''}`, md(s.value), md(s.outcome), md(s.status), '', ...(extra.length > 0 ? [md(s.match?.text)] : [])],
      ...s.sources.map((x) => [`${SOURCE_MARK} ${md(x.profile)} (${md(x.type)})`, md(x.value), '', md(x.status), x.via.map(md).join('; '), ...(extra.length > 0 ? [md(x.match)] : [])]),
    ])), '');
  }
  if (!r.comparison) out.push('## Assignments', '');
  for (const p of r.sections) {
    out.push(`### ${md(p.title)}`, '');
    if (p.status !== 'loaded') { out.push(`${PART_TEXT[p.status]}${p.message ? ` ${md(p.message)}` : ''}`, ''); continue; }
    if (p.note) out.push(md(p.note), '');
    if (p.items.length > 0 || !p.note) {
      out.push(p.items.length === 0 ? 'Nothing assigned matches.' : table(['Name', 'Type', 'Intent', 'Assignment', 'State', ...(r.reference ? ['Comparison'] : [])], p.items.map((i) => [
        `${nameCell(i)}${i.fromReference ? '<br>From the reference device' : ''}`, md(i.type), md(i.intent), `${md(i.resolution)}${i.via.length > 0 ? ` (${i.via.map(md).join('; ')})` : ''}${i.filterWarning ? `<br>Check filters: ${md(i.filterWarning)}` : ''}`,
        `${md(i.state)}${i.errorCode ? `, error code ${md(i.errorCode)}` : ''}`, ...(r.reference ? [md(i.device?.text)] : []),
      ])), '');
    }
    for (const t of p.incomplete) out.push(`- ${md(t)}`);
    if (p.incomplete.length > 0) out.push('');
  }
  if (!r.comparison) out.push('## Issues', '');
  if (r.issues.length === 0 && !r.comparison) out.push('No issues found in what was loaded.', '');
  for (const g of r.issues) out.push(`### ${md(g.title)} (${g.entries.length})`, '', ...g.entries.map((e) => `- ${md(e.name)}: ${md(e.detail)}`), '');
  if (r.incomplete.length > 0) out.push('## Incomplete data', '', ...r.incomplete.map((t) => `- ${md(t)}`), '');
  return out.join('\n');
}
