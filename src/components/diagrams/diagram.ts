/** Diagrams: marks what touches the box under the pointer, and opens a drawing in a window with zoom and drag. */

// ---------- Neighbors ----------

function point(target: EventTarget | null): void {
  const node = target instanceof Element ? target.closest<SVGGElement>('.node') : null;
  const svg = node?.closest('svg') ?? null;
  for (const other of document.querySelectorAll<SVGSVGElement>('svg[data-pointing]')) if (other !== svg) release(other);
  if (!node || !svg || svg.dataset.pointing === node.dataset.node) return;
  release(svg);
  svg.dataset.pointing = node.dataset.node;
  const near = new Set([node.dataset.node]);
  for (const edge of svg.querySelectorAll<SVGGElement>('.edge')) {
    const { from, to } = edge.dataset;
    if (from !== node.dataset.node && to !== node.dataset.node) continue;
    edge.dataset.near = '';
    near.add(from).add(to);
  }
  for (const other of svg.querySelectorAll<SVGGElement>('.node')) if (near.has(other.dataset.node)) other.dataset.near = '';
}

function release(svg: SVGSVGElement): void {
  delete svg.dataset.pointing;
  for (const part of svg.querySelectorAll<SVGElement>('[data-near]')) delete part.dataset.near;
}

/** With nothing under the pointer, what has the keyboard focus stays marked. */
document.addEventListener('pointerover', (event) => {
  const target = event.target as Element;
  point(target.closest('.node') ? target : document.activeElement);
});
document.addEventListener('focusin', (event) => point(event.target));

// ---------- Window ----------

const MIN = 0.1;
const MAX = 6;

let dialog: HTMLDialogElement | undefined;
let stage: HTMLElement;
/** What is in the window and the place it came from. */
let shown: { svg: SVGSVGElement; home: Element } | undefined;
let view = { x: 0, y: 0, scale: 1 };

function draw(): void {
  if (shown) shown.svg.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
}

/** Changes the scale around a point of the stage, by default its center. */
function zoom(factor: number, x = stage.clientWidth / 2, y = stage.clientHeight / 2): void {
  const scale = Math.min(MAX, Math.max(MIN, view.scale * factor));
  const ratio = scale / view.scale;
  view = { scale, x: x - (x - view.x) * ratio, y: y - (y - view.y) * ratio };
  draw();
}

function pan(x: number, y: number): void {
  view.x += x;
  view.y += y;
  draw();
}

function fit(): void {
  if (!shown) return;
  const { width, height } = shown.svg.viewBox.baseVal;
  const scale = Math.min(1.75, (stage.clientWidth - 32) / width, (stage.clientHeight - 32) / height);
  view = { scale, x: (stage.clientWidth - width * scale) / 2, y: (stage.clientHeight - height * scale) / 2 };
  draw();
}

function show(figure: Element): void {
  const svg = figure.querySelector<SVGSVGElement>('.diagram-view > svg');
  if (!svg) return;
  dialog ??= build();
  if (!dialog) return;
  // Moved, not copied: a copy would repeat the ids of the page. Its place keeps the height, so the text does not jump.
  const home = svg.parentElement!;
  home.style.minHeight = `${home.offsetHeight}px`;
  shown = { svg, home };
  dialog.querySelector('p')!.textContent = figure.querySelector('figcaption > span')?.textContent ?? '';
  stage.append(svg);
  dialog.showModal();
  fit();
  stage.focus();
}

function build(): HTMLDialogElement | undefined {
  const template = document.querySelector<HTMLTemplateElement>('[data-diagram-window]');
  const made = template?.content.querySelector('dialog')?.cloneNode(true) as HTMLDialogElement | undefined;
  if (!made) return undefined;
  document.body.append(made);
  stage = made.querySelector('.diagram-stage')!;
  made.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('button');
    if (button?.dataset.zoom === 'in') zoom(1.35);
    if (button?.dataset.zoom === 'out') zoom(1 / 1.35);
    if (button?.dataset.zoom === 'fit') fit();
    if (button && 'close' in button.dataset) made.close();
    // A link to another part of this same page must show it.
    const link = (event.target as Element).closest('a');
    if (link && !event.defaultPrevented) made.close();
  });
  made.addEventListener('close', () => {
    if (!shown) return;
    release(shown.svg);
    shown.svg.style.transform = '';
    shown.home.append(shown.svg);
    (shown.home as HTMLElement).style.minHeight = '';
    shown = undefined;
  });
  listen();
  return made;
}

function listen(): void {
  addEventListener('resize', () => { if (shown) fit(); });
  stage.addEventListener('wheel', (event) => {
    event.preventDefault();
    const box = stage.getBoundingClientRect();
    zoom(Math.exp(-event.deltaY * (event.deltaMode === 0 ? 0.002 : 0.06)), event.clientX - box.x, event.clientY - box.y);
  }, { passive: false });

  // One pointer drags, two pinch.
  const pointers = new Map<number, { x: number; y: number }>();
  let moved = 0;
  stage.addEventListener('pointerdown', (event) => {
    if (pointers.size === 0) moved = 0;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  });
  stage.addEventListener('pointermove', (event) => {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    const now = { x: event.clientX, y: event.clientY };
    const other = Array.from(pointers).find(([id]) => id !== event.pointerId)?.[1];
    if (other) {
      const box = stage.getBoundingClientRect();
      const ratio = Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(before.x - other.x, before.y - other.y));
      zoom(ratio, (now.x + other.x) / 2 - box.x, (now.y + other.y) / 2 - box.y);
    } else pan(now.x - before.x, now.y - before.y);
    moved += Math.hypot(now.x - before.x, now.y - before.y);
    // Capture only once it is a drag: before that, a click must still reach the link under it.
    if (moved > 5 && !stage.hasPointerCapture(event.pointerId)) stage.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, now);
  });
  for (const end of ['pointerup', 'pointercancel'] as const) stage.addEventListener(end, (event) => pointers.delete(event.pointerId));
  stage.addEventListener('click', (event) => { if (moved > 5) event.preventDefault(); }, { capture: true });
  stage.addEventListener('dragstart', (event) => event.preventDefault());

  stage.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const actions: Record<string, () => void> = {
      '+': () => zoom(1.35), '=': () => zoom(1.35), '-': () => zoom(1 / 1.35), '0': fit,
      ArrowLeft: () => pan(80, 0), ArrowRight: () => pan(-80, 0), ArrowUp: () => pan(0, 80), ArrowDown: () => pan(0, -80),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  });
  // Tab may reach a box that is out of sight: bring it in.
  stage.addEventListener('focusin', (event) => {
    if (event.target === stage) return;
    stage.scrollTo(0, 0);
    const box = (event.target as Element).getBoundingClientRect();
    const frame = stage.getBoundingClientRect();
    if (box.left < frame.left || box.right > frame.right || box.top < frame.top || box.bottom > frame.bottom) {
      pan(frame.x + frame.width / 2 - box.x - box.width / 2, frame.y + frame.height / 2 - box.y - box.height / 2);
    }
  });
}

document.addEventListener('click', (event) => {
  const button = (event.target as Element).closest('[data-diagram-open]');
  if (button) show(button.closest('[data-diagram]')!);
});

export {};
