/** Filters the rows of an index by name, and remembers whether private members are shown. */

for (const scope of document.querySelectorAll<HTMLElement>('[data-filter-scope]')) {
  const field = scope.querySelector<HTMLInputElement>('[data-filter]');
  if (!field) continue;
  const rows = Array.from(scope.querySelectorAll<HTMLElement>('[data-name]'));
  const groups = Array.from(scope.querySelectorAll<HTMLElement>('[data-filter-group]'));
  const empty = scope.querySelector<HTMLElement>('[data-no-match]');

  const apply = () => {
    const words = field.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const row of rows) row.hidden = !words.every((word) => row.dataset.name!.includes(word));
    for (const group of groups) group.hidden = !group.querySelector('[data-name]:not([hidden])');
    if (!empty) return;
    empty.hidden = rows.some((row) => !row.hidden);
    empty.textContent = empty.hidden ? '' : (empty.dataset.text ?? '').replace('{query}', field.value.trim());
  };
  field.addEventListener('input', apply);
  field.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || field.value === '') return;
    event.preventDefault();
    field.value = '';
    apply();
  });
  // The browser may bring back what was typed when the reader returns to the page.
  apply();
}

const KEY = 'modxigen-private';
const privateSwitch = document.querySelector<HTMLInputElement>('[data-private-switch]');
if (privateSwitch) {
  try {
    if (localStorage.getItem(KEY) === 'hidden') privateSwitch.checked = false;
  } catch { /* Storage is blocked: everything is shown. */ }
  privateSwitch.addEventListener('change', () => {
    try {
      if (privateSwitch.checked) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, 'hidden');
    } catch { /* The choice lasts for this page. */ }
  });
}

export {};
