import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BaselineTemplate } from '../src/collect/baselines';
import type { BaselineItem } from '../src/core/baseline';
import { createTemplatePicker } from '../src/panel/template';
import { initialState, type ViewState } from '../src/panel/state';
import { ready } from './export/cases';

const T1: BaselineTemplate = { id: 't1', name: 'Contoso one', version: 'Version 1', settings: 1 };
const T2: BaselineTemplate = { ...T1, id: 't2', name: 'Contoso two' };
const items = (name: string): BaselineItem[] => [{ id: 'device_x', parentId: null, name, category: [], recommended: 'On', expected: null }];
const settle = () => new Promise((r) => { setTimeout(r, 0); });
const later = <T>() => { let resolve!: (v: T) => void; let reject!: (e: Error) => void; const promise = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };

describe('template picker', () => {
  let s: ViewState;
  const list = vi.fn(async () => [T1, T2]);
  const read = vi.fn(async (t: BaselineTemplate) => items(t.name));
  const draw = vi.fn();
  const make = () => createTemplatePicker({ state: s, draw, list, items: read });
  beforeEach(async () => {
    s = await ready();
    list.mockReset().mockImplementation(async () => [T1, T2]);
    read.mockReset().mockImplementation(async (t) => items(t.name));
    draw.mockReset();
  });

  it('starts with None and reads only the list', async () => {
    expect(initialState().template).toEqual({ list: null, picked: null, items: null, message: '' });
    await make().deviceReady();
    expect([s.template.list, s.template.picked, read.mock.calls.length]).toEqual([[T1, T2], null, 0]);
    expect(draw).toHaveBeenCalled();
  });
  it('reads nothing for other platforms', async () => {
    s.model = { ...s.model!, platform: 'ios' };
    await make().deviceReady();
    expect(list).not.toHaveBeenCalled();
  });
  it('reads a template once it is picked, and drops everything with None', async () => {
    const p = make();
    await p.deviceReady();
    s.filter.baseline = 'different';
    await p.pick('t1');
    expect([s.template.picked, s.template.items?.[0].name, s.filter.baseline]).toEqual(['t1', 'Contoso one', 'all']);
    s.filter.baseline = 'different';
    await p.pick(null);
    expect([s.template.picked, s.template.items, s.filter.baseline]).toEqual([null, null, 'all']);
  });
  it('a newer choice wins over a slow older one', async () => {
    const slow = later<BaselineItem[]>();
    read.mockImplementationOnce(() => slow.promise);
    const p = make();
    await p.deviceReady();
    const first = p.pick('t1');
    await p.pick('t2');
    slow.resolve(items('late'));
    await first;
    expect([s.template.picked, s.template.items?.[0].name]).toEqual(['t2', 'Contoso two']);
  });
  it('another device: a running load is dropped and starts again, the choice stays; a loaded template is kept', async () => {
    const slow = later<BaselineItem[]>();
    read.mockImplementationOnce(() => slow.promise);
    const p = make();
    await p.deviceReady();
    const first = p.pick('t1');
    p.deviceLeaves();
    slow.resolve(items('late'));
    await first;
    expect([s.template.picked, s.template.items]).toEqual(['t1', null]);
    await p.deviceReady();
    expect([s.template.items?.[0].name, read.mock.calls.length, list.mock.calls.length]).toEqual(['Contoso one', 2, 1]);
    p.deviceLeaves();
    await p.deviceReady();
    expect(read).toHaveBeenCalledTimes(2);
  });
  it('a refresh reads list and template again', async () => {
    const p = make();
    await p.deviceReady();
    await p.pick('t1');
    p.deviceLeaves(true);
    expect([s.template.picked, s.template.items, s.template.list]).toEqual(['t1', null, null]);
    await p.deviceReady();
    expect([list.mock.calls.length, read.mock.calls.length, s.template.items?.length]).toEqual([2, 2, 1]);
  });
  it('a template that is gone after a refresh is no longer picked', async () => {
    const p = make();
    await p.deviceReady();
    await p.pick('t1');
    p.deviceLeaves(true);
    list.mockImplementation(async () => [T2]);
    await p.deviceReady();
    expect([s.template.picked, s.template.message]).toEqual([null, 'The picked template is no longer in this tenant.']);
  });
  it('says what could not be read and tries again', async () => {
    list.mockRejectedValueOnce(new Error('Graph returned 500.'));
    const p = make();
    await p.deviceReady();
    expect([s.template.message, s.phase]).toEqual(['The templates could not be read: Graph returned 500.', 'ready']);
    await p.deviceReady();
    expect([s.template.message, s.template.list?.length]).toEqual(['', 2]);
    read.mockRejectedValueOnce(new Error('Graph returned 1 of 2 settings of the template.'));
    await p.pick('t1');
    expect([s.template.message, s.template.items]).toEqual(['The template could not be read: Graph returned 1 of 2 settings of the template.', null]);
    await p.deviceReady();
    expect([s.template.message, s.template.items?.length]).toEqual(['', 1]);
    await settle();
  });
});
