import { ZERO_GUID } from './constants';
import type { Category } from './types';

export function categoryPath(id: string | null | undefined, categories: Record<string, Category>): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  let current = id ?? null;
  while (current && current !== ZERO_GUID && categories[current] && !seen.has(current)) {
    seen.add(current);
    names.unshift(categories[current].displayName);
    current = categories[current].parentCategoryId ?? null;
  }
  return names.length > 0 ? names : ['Uncategorized'];
}
