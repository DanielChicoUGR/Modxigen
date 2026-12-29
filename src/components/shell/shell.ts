/** Small helpers of the page frame. Everything here improves something that already works without it. */

const root = document.documentElement;
const systemDark = matchMedia('(prefers-color-scheme: dark)');

// ---------- Theme ----------

const toggles = document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]');
const shownTheme = () => root.dataset.theme ?? (systemDark.matches ? 'dark' : 'light');

function syncToggles() {
  const shown = shownTheme();
  for (const toggle of toggles) {
    toggle.dataset.shown = shown;
    toggle.ariaLabel = toggle.title = (shown === 'dark' ? toggle.dataset.toLight : toggle.dataset.toDark) ?? '';
  }
}

function chooseTheme() {
  const next = shownTheme() === 'dark' ? 'light' : 'dark';
  const followsSystem = next === (systemDark.matches ? 'dark' : 'light');
  if (followsSystem) delete root.dataset.theme;
  else root.dataset.theme = next;
  try {
    if (followsSystem) localStorage.removeItem('modxigen-theme');
    else localStorage.setItem('modxigen-theme', next);
  } catch { /* Storage is blocked: the choice lasts for this page. */ }
  syncToggles();
}

for (const toggle of toggles) toggle.addEventListener('click', chooseTheme);
systemDark.addEventListener('change', syncToggles);
syncToggles();

// ---------- Drawers ----------

for (const [id, wide] of [['site-nav', '(width >= 64rem)'], ['page-outline', '(width >= 80rem)']] as const) {
  const drawer = document.getElementById(id);
  if (!drawer) continue;
  const close = () => { if (drawer.matches(':popover-open')) drawer.hidePopover(); };
  drawer.addEventListener('click', (event) => { if ((event.target as Element).closest('a')) close(); });
  // It covers the page, also the button that opens it: what has the focus cannot be behind.
  drawer.addEventListener('focusout', ({ relatedTarget }) => { if (relatedTarget && !drawer.contains(relatedTarget as Node)) close(); });
  // An open drawer has to go back to its column when the window grows.
  matchMedia(wide).addEventListener('change', close);
}

// ---------- Outline: mark the part being read ----------

const outline = document.getElementById('page-outline');
const entries = [...(outline?.querySelectorAll<HTMLAnchorElement>('[data-outline-list] a') ?? [])].flatMap((link) => {
  const target = document.getElementById(decodeURIComponent(link.hash.slice(1)));
  return target ? [{ link, target }] : [];
});

if (outline && entries.length > 0) {
  let current: HTMLAnchorElement | undefined;
  let queued = false;

  const update = () => {
    queued = false;
    // Entries are in page order, so the last one above the reading line is found by halving.
    const readingLine = innerHeight * 0.25;
    let low = 0;
    let high = entries.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (entries[middle]!.target.getBoundingClientRect().top <= readingLine) low = middle + 1;
      else high = middle;
    }
    const atEnd = scrollY > 0 && innerHeight + scrollY >= root.scrollHeight - 2;
    const link = entries[atEnd ? entries.length - 1 : Math.max(low - 1, 0)]!.link;
    if (link === current) return;
    current?.removeAttribute('aria-current');
    link.setAttribute('aria-current', 'location');
    current = link;
    const box = outline.getBoundingClientRect();
    const row = link.getBoundingClientRect();
    if (row.top < box.top || row.bottom > box.bottom) outline.scrollTop += row.top - box.top - box.height / 2;
  };

  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('resize', update);
  update();
}
