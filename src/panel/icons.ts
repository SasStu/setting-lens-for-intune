/** Inline stroke icons on a 16 px grid, built with createElementNS so no markup is ever parsed (extension CSP, tenant text safety). */
const NS = 'http://www.w3.org/2000/svg';
type Shape = ['path' | 'circle' | 'rect', Record<string, string>];
const P = (d: string): Shape => ['path', { d }];

export const ICONS = {
  chevronDown: [P('M4 6l4 4 4-4')],
  chevronRight: [P('M6 4l4 4-4 4')],
  search: [['circle', { cx: '7', cy: '7', r: '4.5' }], P('M10.5 10.5L14 14')],
  refresh: [P('M13 8a5 5 0 1 1-1.5-3.6'), P('M13 2.5v3h-3')],
  theme: [['circle', { cx: '8', cy: '8', r: '5.5' }], ['path', { d: 'M8 2.5a5.5 5.5 0 0 1 0 11z', fill: 'currentColor' }]],
  moon: [P('M13 9.6A5.5 5.5 0 1 1 6.4 3a4.4 4.4 0 0 0 6.6 6.6z')],
  sun: [['circle', { cx: '8', cy: '8', r: '2.8' }], P('M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1')],
  options: [P('M3 5h6M12 5h1M3 11h1M7 11h6'), ['circle', { cx: '10.5', cy: '5', r: '1.5' }], ['circle', { cx: '5.5', cy: '11', r: '1.5' }]],
  device: [['rect', { x: '3', y: '3.5', width: '10', height: '7', rx: '1' }], P('M1.5 12.5h13')],
  person: [['circle', { cx: '8', cy: '5.5', r: '2.5' }], P('M3 13.5c.8-2.5 2.8-3.5 5-3.5s4.2 1 5 3.5')],
  external: [P('M9 3h4v4'), P('M13 3L7.5 8.5'), P('M12 9.5V13H3V4h3.5')],
  copy: [['rect', { x: '5', y: '5', width: '8.5', height: '8.5', rx: '1.2' }], P('M3 10.5V3.2C3 2.5 3.5 2 4.2 2h6.3')],
  layers: [P('M8 2l6 3-6 3-6-3z'), P('M2 8.5l6 3 6-3')],
  check: [P('M3.5 8.5l3 3 6-7')],
  dismiss: [P('M5 5l6 6M11 5l-6 6')],
  minus: [P('M4.5 8h7')],
  dashed: [['circle', { cx: '8', cy: '8', r: '5', 'stroke-dasharray': '2 2' }]],
  warning: [P('M8 2.5l6 10.5H2z'), P('M8 6.5v3'), P('M8 11.4v.1')],
  question: [['circle', { cx: '8', cy: '8', r: '6' }], P('M6.3 6.3a1.8 1.8 0 1 1 2.4 1.7c-.5.2-.7.6-.7 1v.4'), P('M8 11.4v.1')],
} satisfies Record<string, Shape[]>;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, size = 16): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  const attrs: Record<string, string> = {
    width: String(size), height: String(size), viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
    'stroke-width': '1.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false', class: 'icon',
  };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  for (const [tag, shapeAttrs] of ICONS[name] as Shape[]) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(shapeAttrs)) el.setAttribute(k, v);
    svg.append(el);
  }
  return svg;
}
