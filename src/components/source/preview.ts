/** A look at what a name is, without leaving the code: its full name and its one-sentence description. */
import type { SymbolInfo } from '../search/match';
import { loadSymbols, type Loaded } from '../search/load';

const card = document.querySelector<HTMLElement>('#source--preview')!;
const [name, kind, brief] = ['name', 'kind', 'brief'].map((part) => card.querySelector<HTMLElement>(`[data-${part}]`)!) as [HTMLElement, HTMLElement, HTMLElement];

let byUrl: Map<string, SymbolInfo> | undefined;
let kindNames: Loaded['kindNames'];
let timer: ReturnType<typeof setTimeout> | undefined;
let shown: HTMLAnchorElement | undefined;

function hide() {
  clearTimeout(timer);
  shown?.removeAttribute('aria-describedby');
  shown = undefined;
  if (card.matches(':popover-open')) card.hidePopover();
}

async function show(link: HTMLAnchorElement) {
  shown = link;
  if (!byUrl) {
    const loaded = await loadSymbols().catch(() => undefined);
    if (!loaded) return;
    kindNames = loaded.kindNames;
    byUrl = new Map(loaded.symbols.map((symbol) => [new URL(symbol.url, location.href).href, symbol]));
  }
  const symbol = byUrl.get(link.href);
  // The pointer may have left while the index was loading.
  if (!symbol || shown !== link) return;
  name.textContent = symbol.scope ? `${symbol.scope}${symbol.kind === 'file' ? '/' : '::'}${symbol.name}` : symbol.name;
  kind.textContent = kindNames.get(symbol.kind) ?? '';
  brief.textContent = symbol.brief;
  brief.hidden = symbol.brief === '';
  card.showPopover();
  const at = link.getBoundingClientRect();
  const { offsetWidth, offsetHeight } = card;
  const below = at.bottom + 6;
  card.style.left = `${Math.max(8, Math.min(at.left, innerWidth - offsetWidth - 16))}px`;
  card.style.top = `${below + offsetHeight < innerHeight ? below : at.top - offsetHeight - 6}px`;
  link.setAttribute('aria-describedby', card.id);
}

const linkOf = (event: Event) => (event.target as Element).closest<HTMLAnchorElement>('.listing a:not(.line-number)');

function wait(link: HTMLAnchorElement | null, delay: number) {
  if (link === (shown ?? null)) return;
  hide();
  if (link) timer = setTimeout(() => void show(link), delay);
}

document.addEventListener('pointerover', (event) => { if (event.pointerType === 'mouse') wait(linkOf(event), 250); });
document.addEventListener('focusin', (event) => { const link = linkOf(event); wait(link?.matches(':focus-visible') ? link : null, 100); });
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') hide(); });
addEventListener('scroll', hide, { passive: true, capture: true });
