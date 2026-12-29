/** The source page: marks the lines of the address (#L42, #L10-L20), and shows or hides documentation comments. */
export {}; // A module, so that its names are its own.

const root = document.documentElement;
const code = document.getElementById('source--code')!;
const selection = document.querySelector<HTMLElement>('[data-selection]')!;
const selectionText = selection.querySelector('[data-selection-text]')!;
const extend = selection.querySelector<HTMLButtonElement>('[data-extend]')!;
const comments = document.querySelector<HTMLInputElement>('[data-comments]');

// ---------- Marked lines ----------

interface Range { from: number; to: number }
let marked: Range | undefined;
/** The address that this script has just put, for lines that the reader is already looking at. */
let placed = '';

function fromAddress(): Range | undefined {
  const found = /^#L(\d+)(?:-L?(\d+))?$/.exec(location.hash);
  if (!found) return undefined;
  const [a, b] = [Number(found[1]), Number(found[2] ?? found[1])];
  return { from: Math.min(a, b), to: Math.max(a, b) };
}

const linesOf = ({ from, to }: Range): HTMLElement[] => {
  const lines: HTMLElement[] = [];
  for (let line = document.getElementById(`L${from}`); line && Number(line.id.slice(1)) <= to; line = line.nextElementSibling as HTMLElement | null) lines.push(line);
  return lines;
};

function mark() {
  for (const line of code.querySelectorAll('[data-marked]')) line.removeAttribute('data-marked');
  marked = fromAddress();
  const lines = marked ? linesOf(marked) : [];
  for (const line of lines) line.dataset.marked = '';
  selection.hidden = lines.length === 0;
  if (!marked || lines.length === 0) return;
  const { from, to } = marked;
  const text = from === to ? selection.dataset.one! : selection.dataset.many!;
  selectionText.textContent = text.replace('{n}', String(from)).replace('{from}', String(from)).replace('{to}', String(to));
  // An address that points to a hidden comment has to show it.
  if (comments && !comments.checked && lines.every((line) => line.offsetParent === null)) comments.click();
}

addEventListener('hashchange', () => {
  mark();
  const isOwn = location.hash === placed;
  placed = '';
  // The browser finds "#L42" by itself, but no element is called "L10-L20".
  if (!isOwn && marked && marked.from !== marked.to) document.getElementById(`L${marked.from}`)?.scrollIntoView();
});

code.addEventListener('click', (event) => {
  const number = (event.target as Element).closest<HTMLAnchorElement>('.line-number');
  if (!number || event.ctrlKey || event.metaKey || event.button !== 0) return;
  event.preventDefault();
  const line = Number(number.dataset.n);
  const start = (event.shiftKey || extend.ariaPressed === 'true') && marked ? marked.from : line;
  const [from, to] = start < line ? [start, line] : [line, start];
  extend.ariaPressed = 'false';
  // The reader is already looking at the line: changing the address must not move the page.
  const { scrollX, scrollY } = window;
  placed = from === to ? `#L${from}` : `#L${from}-L${to}`;
  location.replace(placed);
  scrollTo(scrollX, scrollY);
  stopAt(number);
  number.focus({ preventScroll: true });
  if (event.shiftKey) getSelection()?.removeAllRanges();
});

// Tab stops at one number only, and the arrows move from there: a stop on each would bury the rest of the page.
let stop: HTMLElement | undefined;
const isShown = (line: Element): boolean => (line as HTMLElement).offsetParent !== null;

function stopAt(number: HTMLElement | null | undefined) {
  if (!number) return;
  if (stop) stop.tabIndex = -1;
  stop = number;
  stop.tabIndex = 0;
}

code.addEventListener('keydown', (event) => {
  const step = event.key === 'ArrowDown' ? 'nextElementSibling' : event.key === 'ArrowUp' ? 'previousElementSibling' : undefined;
  if (!step || event.target !== stop) return;
  event.preventDefault();
  let line = stop!.parentElement![step];
  while (line && !isShown(line)) line = line[step];
  stopAt(line?.querySelector<HTMLElement>('.line-number'));
  stop!.focus();
});

extend.addEventListener('click', () => { extend.ariaPressed = String(extend.ariaPressed !== 'true'); });

selection.querySelector('[data-clear]')!.addEventListener('click', () => {
  const { scrollX, scrollY } = window;
  location.replace('#');
  history.replaceState(null, '', location.pathname + location.search);
  scrollTo(scrollX, scrollY);
});

// ---------- Documentation comments ----------

if (comments) {
  comments.checked = root.dataset.docComments !== 'hidden';
  comments.addEventListener('change', () => {
    // Keep the first visible line of code where it is.
    const top = (document.querySelector('.source-bar')?.getBoundingClientRect().bottom ?? 0) + 1;
    const anchor = [...code.children].find((line) => !line.classList.contains('is-doc') && line.getBoundingClientRect().bottom > top);
    const before = anchor?.getBoundingClientRect().top ?? 0;
    if (comments.checked) delete root.dataset.docComments;
    else root.dataset.docComments = 'hidden';
    try {
      if (comments.checked) localStorage.removeItem('modxigen-doc-comments');
      else localStorage.setItem('modxigen-doc-comments', 'hidden');
    } catch { /* Storage is blocked: the choice lasts for this page. */ }
    if (stop && !isShown(stop.parentElement!)) stopAt(anchor?.querySelector<HTMLElement>('.line-number'));
    if (anchor && before < innerHeight && scrollY > 0) scrollBy(0, anchor.getBoundingClientRect().top - before);
  });
}

mark();
stopAt([...code.children].find((line) => (marked ? line.id === `L${marked.from}` : isShown(line)))?.querySelector<HTMLElement>('.line-number'));
if (marked && marked.from !== marked.to) document.getElementById(`L${marked.from}`)?.scrollIntoView();
