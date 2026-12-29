/** What a file defines, in order, for the outline of its source and for its page. */
import type { AnyKind } from '../../lib/i18n';
import { compound, enumOf, memberOf } from '../../lib/site';
import type { Id, SourceFile } from '../../model/types';
import { isType } from '../reference/model';

export interface Definition {
  id: Id;
  line: number;
  kind: AnyKind;
  /** With its class in front when the class is defined in another file. */
  label: string;
  /** 0 for what stands on its own in this file, 1 for its members… */
  depth: number;
}

export function definitions(file: SourceFile): Definition[] {
  const here = new Set<Id>(file.lines.flatMap((line) => (line.def ? [line.def] : [])));
  const depths = new Map<Id, number>();
  const isInType = (owner: Id | undefined): owner is Id => {
    const c = compound(owner);
    return c !== undefined && isType(c);
  };

  function depthUnder(owner: Id | undefined): number {
    if (!isInType(owner) || !here.has(owner)) return 0;
    let depth = depths.get(owner);
    if (depth === undefined) depths.set(owner, (depth = depthUnder(compound(owner)!.parent) + 1));
    return depth;
  }

  const seen = new Set<Id>();
  return file.lines.flatMap((line, i): Definition[] => {
    const id = line.def;
    if (!id || seen.has(id) || enumOf(id)) return [];
    seen.add(id);
    const c = compound(id);
    const member = c ? undefined : memberOf(id);
    if ((!c && !member) || c?.kind === 'namespace') return [];
    const owner = c ? c.parent : member!.owner;
    const name = c ? c.title : member!.name;
    if (!name) return [];
    const depth = depthUnder(owner);
    const label = depth === 0 && isInType(owner) ? `${compound(owner)!.title}::${name}` : name;
    return [{ id, line: line.n ?? i + 1, kind: c ? c.kind : member!.kind, label, depth }];
  });
}
