// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readEntraId, watchEntraId } from '../src/content/defender-reader';

const AAD = 'aaaaaaaa-1111-4222-8333-444444444444';
const HW = 'bbbbbbbb-1111-4222-8333-444444444444';
const item = (label: string, value: string) => `<div class="item-1296"><div class="title-1297">${label}</div><div class="message-1298">${value}</div></div>`;
const page = (...items: string[]) => { document.body.innerHTML = `<section>${items.join('')}</section>`; return document.body; };
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('readEntraId', () => {
  it('reads the value next to the label and never the hardware UUID', () => {
    expect(readEntraId(page(item('Hardware UUID', HW), item('Device AAD id', AAD.toUpperCase())))).toBe(AAD);
  });
  it('knows the other label names, in any case', () => {
    for (const l of ['Entra device ID', 'Microsoft Entra device ID', 'Azure AD device ID', 'DEVICE AAD ID']) expect(readEntraId(page(item(l, AAD)))).toBe(AAD);
  });
  it('returns null without the label, with a non-GUID value or with two GUIDs', () => {
    expect(readEntraId(page(item('Hardware UUID', HW)))).toBeNull();
    expect(readEntraId(page(item('Device AAD id', '-')))).toBeNull();
    expect(readEntraId(page(item('Device AAD id', `${AAD} ${HW}`)))).toBeNull();
  });
});

describe('watchEntraId', () => {
  it('reports the id once it appears and again when it changes', async () => {
    const body = page();
    const seen: string[] = [];
    const stop = watchEntraId(body, (id) => seen.push(id));
    body.innerHTML = item('Device AAD id', AAD);
    await flush();
    body.innerHTML = item('Device AAD id', HW);
    await flush();
    stop();
    body.innerHTML = item('Device AAD id', AAD);
    await flush();
    expect(seen).toEqual([AAD, HW]);
  });
});
