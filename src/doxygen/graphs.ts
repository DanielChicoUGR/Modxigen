/** Graphs that Doxygen computes for files and classes. */
import type { Graph, GraphKind, Id } from '../model/types';
import type { Resolve } from './code';
import { readableType } from './names';
import { child, children, field, textOf, type El } from './xml';

const KINDS: Record<GraphKind, string> = {
  includes: 'incdepgraph',
  includedBy: 'invincdepgraph',
  inheritance: 'inheritancegraph',
  collaboration: 'collaborationgraph',
};

function graph(el: El, owner: Id, resolve: Resolve, name: (label: string) => string): Graph | undefined {
  const raw = children(el, 'node');
  const nodes = raw.map((node) => {
    const id = resolve(child(node, 'link')?.attrs.refid);
    return { key: node.attrs.id ?? '', label: name(readableType(field(node, 'label') ?? '')), ...(id ? { id } : {}) };
  });
  const root = nodes.find((node) => node.id === owner) ?? nodes[0];
  // A single node says nothing.
  if (!root || nodes.length < 2) return undefined;
  const edges = raw.flatMap((node) => children(node, 'childnode').map((edge) => {
    const label = children(edge, 'edgelabel').map((part) => textOf(part).trim()).filter(Boolean).join('\n');
    return {
      from: node.attrs.id ?? '', to: edge.attrs.refid ?? '', relation: edge.attrs.relation ?? 'usage', ...(label ? { label } : {}),
    };
  }));
  return { root: root.key, nodes, edges };
}

/** `name` has the last word on the label of a node. */
export function graphs(
  compound: El, owner: Id, resolve: Resolve, name: (label: string) => string,
): Partial<Record<GraphKind, Graph>> {
  const found: Partial<Record<GraphKind, Graph>> = {};
  for (const kind of Object.keys(KINDS) as GraphKind[]) {
    const el = child(compound, KINDS[kind]);
    const result = el && graph(el, owner, resolve, name);
    if (result) found[kind] = result;
  }
  return found;
}
