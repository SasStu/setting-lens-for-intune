import { describe, expect, it } from 'vitest';
import { categoryPath } from '../src/core/categories';
import { ZERO_GUID } from '../src/core/constants';

const cats = {
  root: { id: 'root', displayName: 'Microsoft Edge', parentCategoryId: ZERO_GUID },
  mid: { id: 'mid', displayName: 'Startup', parentCategoryId: 'root' },
  loopA: { id: 'loopA', displayName: 'A', parentCategoryId: 'loopB' },
  loopB: { id: 'loopB', displayName: 'B', parentCategoryId: 'loopA' },
};

describe('categoryPath', () => {
  it('walks up to the root', () => expect(categoryPath('mid', cats)).toEqual(['Microsoft Edge', 'Startup']));
  it('returns Uncategorized for unknown or missing ids', () => {
    expect(categoryPath('nope', cats)).toEqual(['Uncategorized']);
    expect(categoryPath(undefined, cats)).toEqual(['Uncategorized']);
  });
  it('stops on cycles', () => expect(categoryPath('loopA', cats)).toEqual(['B', 'A']));
});
