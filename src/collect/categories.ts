import { ZERO_GUID } from '../core/constants';
import type { Category } from '../core/types';
import type { GraphLike } from './collect';

/** Reads the categories in `ids` that `cats` does not have yet, and their parents, into `cats`. */
export async function addCategories(graph: Pick<GraphLike, 'get'>, ids: string[], cats: Record<string, Category>, failed: (id: string) => void = () => {}): Promise<void> {
  const queue = [...ids];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    if (cats[id]) continue;
    try {
      const c = await graph.get<Category>(`/deviceManagement/configurationCategories/${id}?$select=id,displayName,parentCategoryId`);
      cats[id] = { id: c.id, displayName: c.displayName, parentCategoryId: c.parentCategoryId ?? null };
      if (c.parentCategoryId && c.parentCategoryId !== ZERO_GUID && !cats[c.parentCategoryId]) queue.push(c.parentCategoryId);
    } catch {
      failed(id);
    }
  }
}
