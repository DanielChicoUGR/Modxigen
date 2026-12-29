/** Behavior of the search dialog. The list is a combobox popup: the focus stays in the field and the arrows move the choice. */
import { icons, type IconName } from '../ui/icons';
import { marks as kindMarks } from '../ui/marks';
import { searchText, type TextHit } from './fulltext';
import { loadSymbols, type Loaded } from './load';
import { search, type Hit } from './match';

const NAMES = 12;
const NAMES_WITH_TEXT = 8;
const PAGES = 6;

const dialog = document.querySelector<HTMLDialogElement>('#site-search')!;
const input = dialog.querySelector('input')!;
const list = document.getElementById('site-search-results')!;
const message = dialog.querySelector<HTMLElement>('[data-search-message]')!;
const status = dialog.querySelector<HTMLElement>('[data-search-status]')!;
const texts = dialog.dataset as Record<string, string>;

let options: HTMLAnchorElement[] = [];
let active = -1;
/** Rises with every change of the query, so that late answers to an old one are dropped. */
let turn = 0;

// ---------- Drawing ----------

function element(tag: string, className: string, ...children: (Node | string)[]): HTMLElement {
  const made = document.createElement(tag);
  if (className) made.className = className;
  made.append(...children);
  return made;
}

function icon(name: IconName): SVGElement {
  const holder = document.createElement('template');
  holder.innerHTML = `<svg class="icon" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
  return holder.content.firstElementChild as SVGElement;
}

/** Text that may break after "::", "/" and "_", so that a phone does not cut it in the middle of a word. */
const breakable = (text: string): (Node | string)[] =>
  text.split(/(?<=::|[/_])/).flatMap((part, i) => (i > 0 ? [document.createElement('wbr'), part] : [part]));

/** The name with the letters that matched marked. */
function highlighted(name: string, marked: number[]): Node[] {
  const parts: Node[] = [];
  const set = new Set(marked);
  for (let at = 0; at < name.length;) {
    let end = at + 1;
    while (end < name.length && set.has(end) === set.has(at)) end += 1;
    const text = name.slice(at, end);
    parts.push(set.has(at) ? element('mark', '', text) : document.createTextNode(text));
    at = end;
  }
  return parts;
}

function option(url: string, ...children: Node[]): HTMLAnchorElement {
  const link = element('a', 'hit', ...children) as HTMLAnchorElement;
  link.href = url;
  link.tabIndex = -1;
  link.role = 'option';
  link.ariaSelected = 'false';
  return link;
}

function nameOption(hit: Hit, kindNames: Loaded['kindNames']): HTMLAnchorElement {
  const isPath = hit.kind === 'file' || hit.kind === 'dir';
  const isTitle = hit.kind === 'page' || hit.kind === 'group';
  const scope = hit.scope && element('span', 'hit-scope', ...breakable(hit.scope + (isPath ? '/' : '::')), document.createElement('wbr'));
  const name = element('span', isTitle ? 'hit-name is-title' : 'hit-name', ...(scope ? [scope] : []), element('b', '', ...highlighted(hit.name, hit.marks)));
  const kind = element('span', 'hit-kind', (kindNames.get(hit.kind) ?? '') + (hit.same > 1 ? ` × ${hit.same}` : ''));
  const brief = hit.brief ? [element('span', 'hit-brief', hit.brief)] : [];
  return option(hit.url, icon(kindMarks[hit.kind]), name, kind, ...brief);
}

function textOption(hit: TextHit): HTMLAnchorElement {
  const name = element('span', 'hit-name is-title', hit.title);
  if (hit.section) name.append(element('span', 'hit-scope', ` › ${hit.section}`));
  const excerpt = element('span', 'hit-brief is-excerpt');
  // Pagefind sends escaped text where the only elements are the marks around the words it found.
  excerpt.innerHTML = hit.excerpt;
  return option(hit.url, icon('page'), name, excerpt);
}

function group(title: string, id: string, items: HTMLAnchorElement[]): HTMLElement[] {
  if (items.length === 0) return [];
  const heading = element('div', 'search-group', title);
  heading.id = id;
  const box = element('div', '', heading, ...items);
  box.role = 'group';
  box.setAttribute('aria-labelledby', id);
  return [box];
}

function choose(index: number, scroll = true) {
  options[active]?.setAttribute('aria-selected', 'false');
  active = index;
  const chosen = options[active];
  if (!chosen) return input.removeAttribute('aria-activedescendant');
  chosen.ariaSelected = 'true';
  input.setAttribute('aria-activedescendant', chosen.id);
  if (scroll) chosen.scrollIntoView({ block: 'nearest' });
}

function show(names: HTMLAnchorElement[], pages: HTMLAnchorElement[]) {
  // The reader may already be moving through the names when the text results arrive.
  const chosen = options[active]?.href;
  const moved = active > 0;
  options = [...names, ...pages];
  options.forEach((item, i) => { item.id = `site-search-hit-${i}`; });
  list.replaceChildren(...group(texts.names!, 'site-search-names', names), ...group(texts.text!, 'site-search-text', pages));
  input.ariaExpanded = String(options.length > 0);
  active = -1;
  if (options.length > 0) choose(moved ? Math.max(options.findIndex((item) => item.href === chosen), 0) : 0, moved);
}

function say(title: string, detail = '') {
  message.replaceChildren(...(title ? [element('strong', '', title)] : []), detail);
}

// ---------- Searching ----------

async function update() {
  const query = input.value.trim();
  const mine = (turn += 1);
  if (!query) {
    show([], []);
    say('', texts.hint);
    status.textContent = '';
    return;
  }
  // Only a slow answer gets a message; otherwise it would flash with every letter.
  const waiting = setTimeout(() => { if (mine === turn && options.length === 0) say('', texts.loading); }, 300);

  const loadedOrNot = await loadSymbols().catch(() => undefined);
  if (mine !== turn) return clearTimeout(waiting);
  const hits = loadedOrNot ? search(loadedOrNot.symbols, query, NAMES) : [];
  const drawNames = (limit: number) => hits.slice(0, limit).map((hit) => nameOption(hit, loadedOrNot!.kindNames));
  if (hits.length > 0) {
    say('');
    show(drawNames(NAMES), []);
  }

  let found: TextHit[] | undefined;
  let failed = false;
  try { found = await searchText(query, PAGES + NAMES); } catch { failed = true; }
  clearTimeout(waiting);
  if (mine !== turn || (!found && !failed)) return;

  const known = new Set(hits.slice(0, NAMES_WITH_TEXT).flatMap((hit) => {
    const { href, pathname } = new URL(hit.url, location.href);
    return [href, pathname];
  }));
  // A page that is already above by its name does not need a second line, unless the match is in another of its sections.
  const pages = (found ?? []).filter((hit) => {
    const { href, pathname } = new URL(hit.url, location.href);
    return !known.has(hit.section ? href : pathname);
  }).slice(0, PAGES);
  show(drawNames(pages.length > 0 ? NAMES_WITH_TEXT : NAMES), pages.map(textOption));

  const total = options.length;
  if (total > 0) say('', failed ? texts.textFailed : '');
  else if (failed && !loadedOrNot) say(texts.failed!);
  else say(texts.empty!.replace('{query}', query), texts.emptyHint);
  status.textContent = total > 0 ? (total === 1 ? texts.one! : texts.other!).replace('{n}', String(total)) : message.textContent;
}

// ---------- Opening, closing and keys ----------

function open() {
  if (dialog.open) return;
  // Drawers are popovers and would stay above the page.
  document.querySelector<HTMLElement>(':popover-open')?.hidePopover();
  dialog.showModal();
  input.select();
  void loadSymbols().catch(() => undefined);
  if (!input.value) void update();
}

document.addEventListener('click', (event) => {
  if ((event.target as Element).closest('[data-search-open]')) open();
});

document.addEventListener('keydown', (event) => {
  const command = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k';
  const target = event.target as HTMLElement;
  const typing = target.isContentEditable || target.matches('input, textarea, select');
  const slash = event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !typing;
  if (!command && !slash) return;
  event.preventDefault();
  if (command && dialog.open) dialog.close();
  else open();
});

dialog.addEventListener('click', (event) => {
  const target = event.target as Element;
  const link = target.closest('a');
  // A result on this same page only moves the scroll, so the dialog has to get out of the way. A new tab leaves it open.
  if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey) dialog.close();
  if (target.closest('[data-search-close]') || target === dialog) dialog.close();
});

input.addEventListener('input', () => void update());
input.addEventListener('keydown', (event) => {
  if (event.isComposing) return;
  const { length } = options;
  if (event.key === 'ArrowDown' && length > 0) choose((active + 1) % length);
  else if (event.key === 'ArrowUp' && length > 0) choose((active - 1 + length) % length);
  else if (event.key === 'Enter' && active >= 0) {
    // A real click keeps what the reader expects from Ctrl, Cmd and Shift.
    const { ctrlKey, metaKey, shiftKey } = event;
    options[active]!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey, metaKey, shiftKey }));
  } else if (event.key === 'Escape') dialog.close(); // A search field would only empty itself, and need a second one.
  else return;
  event.preventDefault();
});
list.addEventListener('pointermove', (event) => {
  const index = options.indexOf((event.target as Element).closest('a') as HTMLAnchorElement);
  if (index >= 0 && index !== active) choose(index, false);
});
