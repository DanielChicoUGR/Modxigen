/**
 * Navigation as compact HTML. The tree is on every page, so its size multiplies: marks are references to one set of
 * shapes and there is no element that does nothing. Links and toggles are separate controls, so both work with the
 * keyboard and without JavaScript. The styles are in SiteNav.astro.
 */
import { escapeHtml } from '../rich/html';
import { icons, type IconName } from '../ui/icons';
import { marks } from '../ui/marks';
import type { AnyKind } from '../../lib/i18n';
import { t } from '../../lib/i18n';
import { href } from '../../lib/url';
import type { NavNode } from './nodes';

/** Over this many entries, branches away from the current page are links to their own page, where they open. */
const WHOLE_TREE = 700;
/** Entries shown around the current one in a very long list. */
const NEIGHBORS = 60;

/** Long names may break at "::", "/", "_" and capitals; short ones never need to. */
const breakable = (text: string): string =>
  text.length < 24 ? escapeHtml(text) : text.split(/(?<=::|[/_.,<])|(?<=[a-z\d])(?=[A-Z])/).map(escapeHtml).join('<wbr>');

const sizes = new WeakMap<NavNode[], number>();
function size(nodes: NavNode[]): number {
  let total = sizes.get(nodes);
  if (total === undefined) {
    total = nodes.reduce((sum, node) => sum + 1 + size(node.children), 0);
    sizes.set(nodes, total);
  }
  return total;
}

const same = (url: string, current: string | undefined): boolean => url === current;
const holds = (node: NavNode, current: string | undefined): boolean =>
  same(node.url, current) || node.children.some((child) => holds(child, current));

export interface TreeOptions {
  /** URL of the page being shown, as in the model. */
  current?: string;
  /** Names in the code font. */
  code: boolean;
  /** Page that lists everything, for the end of a list that was cut. */
  all: string;
}

/** The tree, and the kinds it uses, which `shapes()` needs. */
export function renderTree(nodes: NavNode[], options: TreeOptions): { html: string; kinds: Set<AnyKind> } {
  const { current, code } = options;
  const whole = size(nodes) <= WHOLE_TREE;
  const kinds = new Set<AnyKind>();
  const chevron = '<svg class="icon" viewBox="0 0 16 16"><use href="#mark--chevron"/></svg>';

  function row(node: NavNode): string {
    kinds.add(node.kind);
    const here = same(node.url, current) ? ' aria-current="page"' : '';
    const link = `<a class="tree-row${code ? ' is-code' : ''}" href="${escapeHtml(href(node.url))}"${here}>`
      + `<svg class="icon" viewBox="0 0 16 16"><use href="#mark--${node.kind}"/></svg><span>${breakable(node.label)}</span></a>`;
    const open = node.children.length > 0 && holds(node, current);
    if (node.children.length === 0 || (!whole && !open)) return `<li>${link}</li>`;
    const label = escapeHtml(t('tree.expand', { name: node.label }));
    return `<li>${link}<details${open ? ' open' : ''}><summary aria-label="${label}">${chevron}</summary>${list(node.children, node.url)}</details></li>`;
  }

  function list(level: NavNode[], all: string): string {
    let shown = level;
    if (level.length > NEIGHBORS * 3) {
      const at = Math.max(level.findIndex((node) => holds(node, current)), 0);
      shown = level.slice(Math.max(at - NEIGHBORS, 0), at + NEIGHBORS);
    }
    const rest = shown.length < level.length
      ? `<li><a class="tree-row" href="${escapeHtml(href(all))}"><span>${escapeHtml(`${t('list.showAll')} (${level.length})`)}</span></a></li>`
      : '';
    return `<ul class="tree" role="list">${shown.map(row).join('')}${rest}</ul>`;
  }

  return { html: list(nodes, options.all), kinds };
}

/** The shapes that the marks refer to. Once per page. */
export function shapes(kinds: Iterable<AnyKind>): string {
  const symbol = (id: string, icon: IconName) =>
    `<symbol id="mark--${id}" viewBox="0 0 16 16"><path d="${icons[icon]}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></symbol>`;
  return `<svg hidden aria-hidden="true">${symbol('chevron', 'chevron')}${[...new Set(kinds)].map((kind) => symbol(kind, marks[kind])).join('')}</svg>`;
}
