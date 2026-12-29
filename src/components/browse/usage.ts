/** Which types matter most, measured on the code: the ones that the most files mention. */
import type { Compound, Id } from '../../model/types';
import { compound, enumOf, memberOf, site } from '../../lib/site';

const TYPES = new Set<Compound['kind']>(['class', 'struct', 'union', 'interface', 'concept', 'exception', 'protocol']);

/** The type a name leads to: itself, or the one that has the member. Nested types count for the one around them. */
function typeOf(id: Id): Compound | undefined {
  let at = compound(id) ?? compound((enumOf(id) ?? memberOf(id))?.owner);
  while (at) {
    const parent = compound(at.parent);
    if (!parent || !TYPES.has(parent.kind)) break;
    at = parent;
  }
  return at && TYPES.has(at.kind) && !at.anonymous ? at : undefined;
}

const isHidden = (c: Compound): boolean => {
  for (let at: Compound | undefined = c; at; at = compound(at.parent)) if (at.anonymous) return true;
  return false;
};

export function mostUsedTypes(limit: number): Compound[] {
  const uses = new Map<Compound, { files: number; times: number }>();
  for (const file of Object.values(site.sources)) {
    const here = new Set<Compound>();
    for (const { ref } of file.lines.flatMap((line) => line.spans)) {
      const type = ref && typeOf(ref);
      if (!type) continue;
      const use = uses.get(type) ?? { files: 0, times: 0 };
      uses.set(type, use);
      use.times += 1;
      if (!here.has(type)) use.files += 1;
      here.add(type);
    }
  }
  return [...uses].filter(([type]) => !isHidden(type))
    .sort(([a, x], [b, y]) => y.files - x.files || y.times - x.times || (a.name < b.name ? -1 : 1))
    .slice(0, limit).map(([type]) => type);
}
