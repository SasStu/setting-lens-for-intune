import { describe, expect, it } from 'vitest';
import { winningIntents, type Intent } from '../../src/assign/intents';

/**
 * Microsoft's table "How conflicts between app intents are resolved" (learn.microsoft.com/intune/app-management/deployment/assign-groups),
 * row by row: the intents that reach the device through user groups and through device groups, and the intent Intune applies.
 */
const R: Intent = 'Required', A: Intent = 'Available', U: Intent = 'Uninstall', W: Intent = 'AvailableWithoutEnrollment';
const rows: [string, Intent[], Intent[], Intent[]][] = [
  ['1 user Required, user Available', [R, A], [], [R, A]],
  ['2 user Required, user Uninstall', [R, U], [], [R]],
  ['3 user Available, user Uninstall', [A, U], [], [U]],
  ['4 user Required, device Required', [R], [R], [R]],
  ['5 user Required, device Uninstall', [R], [U], [R]],
  ['6 user Available, device Required', [A], [R], [R, A]],
  ['7 user Available, device Uninstall', [A], [U], [A]],
  ['8 user Uninstall, device Required', [U], [R], [R]],
  ['9 user Uninstall, device Uninstall', [U], [U], [U]],
  ['10 device Required, device Uninstall', [], [R, U], [R]],
  ['11 device Required, device Available', [], [R, A], [R, A]],
  ['12 device Available, device Uninstall', [], [A, U], [U]],
  ['13 user Required and Available, user Available', [R, A, A], [], [R, A]],
  ['14 user Required and Available, user Uninstall', [R, A, U], [], [R, A]],
  ['15 user Required and Available, device Required', [R, A], [R], [R, A]],
  ['16 user Required and Available, device Uninstall', [R, A], [U], [R, A]],
  ['17 user Available without enrollment, user Required and Available', [W, R, A], [], [R, A]],
  ['18 user Available without enrollment, user Required', [W, R], [], [R]],
  ['19 user Available without enrollment, user Available', [W, A], [], [A]],
  ['20 user Available without enrollment, device Required', [W], [R], [R, W]],
  ['21 user Available without enrollment, device Uninstall', [W], [U], [U, W]],
];

describe('winningIntents', () => {
  it.each(rows)('row %s', (_name, user, device, expected) => {
    expect(winningIntents(new Set(user), new Set(device))).toEqual(expected);
  });
  it('a single intent wins on its own, and nothing reaching gives none', () => {
    expect(winningIntents(new Set([A]), new Set())).toEqual([A]);
    expect(winningIntents(new Set([W]), new Set())).toEqual([W]);
    expect(winningIntents(new Set(), new Set([U]))).toEqual([U]);
    expect(winningIntents(new Set(), new Set())).toEqual([]);
  });
});
