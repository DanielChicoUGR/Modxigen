/**
 * Ids for elements that need one for the machinery of a page (copy buttons, diagrams). The double hyphen keeps them apart
 * from anchors of the model, which never have it. `page` is any object that lives as long as the page: `Astro.request`.
 */
const counters = new WeakMap<object, Map<string, number>>();

export function pageId(page: object, prefix: string): string {
  const counts = counters.get(page) ?? new Map<string, number>();
  counters.set(page, counts);
  const n = (counts.get(prefix) ?? 0) + 1;
  counts.set(prefix, n);
  return `${prefix}--${n}`;
}

/** True the first time it is asked on a page, for parts that all the uses of a component share. */
export const isFirst = (page: object, what: string): boolean => pageId(page, what).endsWith('--1');
