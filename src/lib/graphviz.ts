/**
 * Diagrams as SVG, drawn by Graphviz while the site is built. Colors become the CSS variables of the site, so one drawing
 * serves both themes, and links get the deployment base.
 */
import { spawn } from 'node:child_process';
import type { Graph } from '../model/types';
import { nameOf, site, urlOf } from './site';
import { href } from './url';

export interface Drawing {
  /** Without ids, except those of gradients, which start with `UID`. */
  svg: string;
  /** Natural size in CSS pixels: text is as big as in the rest of the page. */
  width: number;
  height: number;
  /** Has links inside, so it is not just a picture. */
  linked: boolean;
}

/** Stands for the id of the diagram in the page, which is not known until it is placed there. */
export const UID = '__uid__';

const drawings = new Map<string, Promise<Drawing | undefined>>();

/** Undefined when Graphviz is missing or does not understand the source. Equal sources are drawn once. */
export function drawDot(source: string): Promise<Drawing | undefined> {
  let drawing = drawings.get(source);
  if (!drawing) {
    drawing = runDot(resolveRefs(source)).then((svg) => (svg ? clean(svg) : undefined));
    drawings.set(source, drawing);
  }
  return drawing;
}

const TIME_LIMIT = 20_000;
/** Fonts only matter for measuring: a common sans is close to ours. The text is painted with the site's. */
const DEFAULTS = [
  '-Tsvg', '-Gbgcolor=transparent', '-Gfontname=Helvetica', '-Nfontname=Helvetica', '-Efontname=Helvetica',
  '-Gfontsize=13', '-Nfontsize=13', '-Efontsize=12', '-Nmargin=0.16,0.08', '-Earrowsize=0.8',
];

function runDot(source: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const dot = spawn('dot', DEFAULTS, { stdio: ['pipe', 'pipe', 'ignore'], timeout: TIME_LIMIT });
    const output: Buffer[] = [];
    dot.on('error', () => resolve(undefined));
    dot.stdout.on('data', (chunk: Buffer) => output.push(chunk));
    dot.on('close', (code) => {
      const svg = Buffer.concat(output).toString('utf8');
      resolve(code === 0 && svg.includes('</svg>') ? svg : undefined);
    });
    // The process may end before it reads everything; "close" already tells what happened.
    dot.stdin.on('error', () => {});
    dot.stdin.end(source);
  });
}

let idsByName: Map<string, string> | undefined;

/** Doxygen lets a diagram link to the docs with URL="\ref name", and leaves that text for us. */
function resolveRefs(source: string): string {
  if (!source.includes('\\ref')) return source;
  idsByName ??= new Map(Object.keys(site.urls).map((id) => [nameOf(id), id]));
  return source.replace(/\b(URL|href)\s*=\s*"\\ref\s+([^"]+)"/g, (_, attribute: string, name: string) => {
    const id = idsByName!.get(name.trim().replace(/\(\)$/, ''));
    const url = id && urlOf(id);
    return url ? `${attribute}="${url}"` : `${attribute}=""`;
  });
}

// ---------- From Graphviz's SVG to ours ----------

/** Colors a diagram has when its author says nothing. */
const PLAIN: Record<string, string> = {
  black: 'var(--diagram-edge)', white: 'var(--diagram-node)', lightgrey: 'var(--band-strong)', lightgray: 'var(--band-strong)',
};

/**
 * A color the author chose, made for white paper. In the dark theme grounds go down and ink goes up, with the same hue.
 */
function adapt(color: string, role: 'ground' | 'ink'): string {
  const lightness = role === 'ground' ? 'min(l, 0.36)' : 'max(l, 0.72)';
  return `light-dark(${color}, oklch(from ${color} ${lightness} c h))`;
}

function recolor(tag: string, name: string, attributes: string): string {
  // Graphviz writes nothing for black text.
  const all = tag === 'text' && !/ fill=/.test(attributes) ? `${attributes} fill="black"` : attributes;
  return all.replace(/ (fill|stroke)="([^"]*)"/g, (whole, attribute: string, color: string) => {
    if (color === 'none' || color === 'transparent' || color.startsWith('url(')) return whole;
    if (tag === 'text' && color === 'black') return ' fill="var(--diagram-node-ink)"';
    if (PLAIN[color]) return ` ${attribute}="${PLAIN[color]}"`;
    const isGround = attribute === 'fill' && tag !== 'text' && name !== 'edge';
    return ` ${attribute}="${adapt(color, isGround ? 'ground' : 'ink')}"`;
  });
}

const SHAPES = 'polygon|ellipse|path|polyline';

function clean(raw: string): Drawing {
  const box = /viewBox="([\d.\s-]+)"/.exec(raw)?.[1]?.trim().split(/\s+/).map(Number) ?? [];
  const [, , width = 0, height = 0] = box;
  let linked = false;
  const body = raw
    .slice(raw.indexOf('>', raw.indexOf('<svg')) + 1, raw.lastIndexOf('</svg>'))
    .replace(/<!--[\s\S]*?-->\s*/g, '')
    // Nodes and edges: their title has the names, which become data for the script that marks neighbors.
    .replace(/<g id="[^"]*" class="(node|edge|cluster|graph)([^"]*)"([^>]*)>\s*(?:<title>([\s\S]*?)<\/title>)?([\s\S]*?)(?=<g id="(?:node|edge|clust)\d+"|$)/g,
      (_, kind: string, classes: string, rest: string, title = '', content: string) => {
        const painted = content
          .replace(/<g id="a_[^"]*">/g, '<g>')
          .replace(/<a ([^>]*)>/g, (_link, attributes: string) => {
            const target = /xlink:href="([^"]*)"/.exec(attributes)?.[1];
            if (!target) return '<a>';
            linked = true;
            return `<a href="${href(target)}">`;
          })
          .replace(new RegExp(`<(text|${SHAPES})\\b([^>]*?)(/?)>`, 'g'), (_shape, tag: string, attributes: string, end: string) =>
            `<${tag}${recolor(tag, kind, attributes).replace(/ font-family="[^"]*"/, '')}${end}>`);
        return `<g class="${kind}${classes}"${kind === 'graph' ? rest : ''}${names(kind, title)}>${kind === 'node' ? withGround(painted) : painted}`;
      })
    .replace(/\bid="([^"]+)"/g, `id="${UID}-$1"`)
    .replace(/url\(#/g, `url(#${UID}-`)
    .replace(/>\s*\n\s*</g, '><')
    .trim();
  return { svg: `<svg viewBox="${box.join(' ')}" width="${Math.ceil(width)}" height="${Math.ceil(height)}">${body}</svg>`, width, height, linked };
}

/** Only the first shape of a node is its ground. The others are second borders and lids, and must not hide it. */
const withGround = (node: string): string =>
  node.replace(new RegExp(`(<(?:polygon|ellipse|path)\\b[^>]*) fill="none"`), '$1 fill="var(--diagram-node)"');

/** Titles are 'a' for a node and 'a->b' or 'a:port->b' for an edge, already escaped for XML. */
function names(kind: string, title: string): string {
  if (kind === 'node') return ` data-node="${title}"`;
  if (kind !== 'edge') return '';
  const [from = '', to = ''] = title.split(/&#45;(?:&gt;|&#45;)/).map((end) => end.split(':')[0]);
  return ` data-from="${from}" data-to="${to}"`;
}

// ---------- Graphs of the model ----------

export interface GraphDrawing { source: string; shown: number; total: number }

/** More than this is a wall of boxes: only what is nearest to the root is drawn. */
const MAX_NODES = 32;
/** From this size on, outside things that the root does not touch itself, such as headers of the library, are left out. */
const CROWDED = 14;

/** Size of a character of the code font at the size of the labels (12px). */
const CHAR = 7.3;
const LINE = 16;
const MAX_LABEL = 30;

/** Takes from a name the scopes it shares with `scope`, longest first. Both are written with "::" or with ".". */
export function withoutScope(name: string, scope: string): string {
  // Unnamed namespaces have the name of a file in theirs, so any separator may turn out not to be one. Trying it is harmless.
  const ends = [scope.length, ...Array.from(scope.matchAll(/::|\./g), (match) => match.index).reverse()];
  for (const end of ends) {
    if (end === 0) continue;
    for (const separator of ['::', '.']) {
      const prefix = scope.slice(0, end) + separator;
      if (name.startsWith(prefix)) return name.slice(prefix.length);
    }
  }
  return name;
}

/** Writes one of Doxygen's graphs in dot. `scope` is left out of the names: "cache::Store" is "Store" inside "cache". */
export function graphSource(graph: Graph, kind: 'inheritance' | 'collaboration' | 'includes' | 'includedBy', scope = ''): GraphDrawing {
  const kept = nearest(graph);
  const nodes = graph.nodes.filter((node) => kept.has(node.key));
  const edges = graph.edges.filter((edge) => kept.has(edge.from) && kept.has(edge.to));
  // Bases go above in small hierarchies. Many names side by side do not fit, so big ones grow sideways.
  const direction = kind === 'inheritance' ? (nodes.length <= 4 ? 'BT' : 'RL') : kind === 'includedBy' ? 'RL' : 'LR';
  const lines = [
    `digraph { rankdir=${direction}; nodesep=0.16; ranksep=${direction === 'BT' ? 0.4 : 0.5};`,
    'node [shape=box, fixedsize=true, fontname=Courier, fontsize=12]; edge [fontname=Courier, fontsize=11];',
  ];
  for (const node of nodes) {
    const label = breakLabel(withoutScope(node.label, scope));
    const width = Math.max(...label.map((line) => line.length)) * CHAR + 18;
    const height = label.length * LINE + 10;
    const url = node.id && node.key !== graph.root ? urlOf(node.id) : undefined;
    const attributes = [
      `label=${quote(label.join('\n'))}`, `width=${(width / 72).toFixed(3)}`, `height=${(height / 72).toFixed(3)}`,
      ...(node.key === graph.root ? ['class="is-root"'] : node.id ? [] : ['class="is-external"']),
      ...(url ? [`URL=${quote(url)}`] : []),
    ];
    lines.push(`${quote(node.key)} [${attributes.join(', ')}];`);
  }
  for (const edge of edges) {
    const [, access = '', what = edge.relation] = /^(?:(public|protected|private)-)?(.*)$/.exec(edge.relation) ?? [];
    const inherits = what === 'inheritance';
    // Color alone would not say what is special about it.
    const text = edge.label ? shortList(edge.label) : inherits && access !== 'public' ? access : '';
    const attributes = [
      `class="${[inherits ? 'inherits' : what, access === 'public' ? '' : access].filter(Boolean).join(' ')}"`,
      ...(inherits ? ['arrowhead=onormal'] : ['arrowhead=vee', ...(what === 'usage' ? ['style=dashed'] : [])]),
      ...(text ? [`label=${quote(text)}`] : []),
    ];
    lines.push(`${quote(edge.from)} -> ${quote(edge.to)} [${attributes.join(', ')}];`);
  }
  lines.push('}');
  return { source: lines.join('\n'), shown: nodes.length, total: graph.nodes.length };
}

/** Keys of the nodes to draw, taken in rings around the root. */
function nearest(graph: Graph): Set<string> {
  const linked = new Map(graph.nodes.map((node) => [node.key, node.id !== undefined]));
  const neighbors = new Map<string, string[]>(graph.nodes.map((node) => [node.key, []]));
  for (const { from, to } of graph.edges) {
    neighbors.get(from)?.push(to);
    neighbors.get(to)?.push(from);
  }
  const kept = new Set([graph.root]);
  const crowded = graph.nodes.length > CROWDED;
  for (let ring = [graph.root], distance = 1; ring.length > 0; distance++) {
    const next = new Set(ring.flatMap((key) => neighbors.get(key) ?? []).filter((key) => !kept.has(key)));
    // What the project documents goes first, in case not everything fits.
    ring = Array.from(next)
      .filter((key) => linked.get(key) || !crowded || distance === 1)
      .sort((a, b) => Number(linked.get(b)) - Number(linked.get(a)));
    // Half a ring would suggest that the rest does not exist, except around the root, where it is all there is.
    if (distance > 1 && kept.size + ring.length > MAX_NODES) break;
    for (const key of ring.slice(0, MAX_NODES - kept.size)) kept.add(key);
  }
  return kept;
}

const quote = (text: string): string => `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;

/** Two lines at most for long names, cut at a "::", "/", "<" or ",". */
function breakLabel(label: string): string[] {
  if (label.length <= MAX_LABEL) return [label];
  const cuts = Array.from(label.matchAll(/::|[/<,]/g), (match) => (match.index ?? 0) + match[0].length);
  const middle = label.length / 2;
  const cut = cuts.filter((at) => at > 4 && at < label.length - 2).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0];
  return (cut ? [label.slice(0, cut), label.slice(cut).trimStart()] : [label])
    .map((line) => (line.length > MAX_LABEL + 6 ? `${line.slice(0, MAX_LABEL + 5)}…` : line));
}

/** Several members of the same type share an arrow: past three, the rest are a number. */
function shortList(label: string): string {
  const names = label.split('\n');
  return names.length <= 3 ? label : [...names.slice(0, 2), `+${names.length - 2}`].join('\n');
}
