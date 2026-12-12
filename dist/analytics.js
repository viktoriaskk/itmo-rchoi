import { trackMetrika } from './metrika.js';

const storageKey = 'na-uzhin-study-v1';
export const journey = [
  ['catalog_open', 'Открыл каталог'],
  ['recipe_select', 'Выбрал рецепт'],
  ['menu_add', 'Добавил блюдо'],
  ['menu_open', 'Открыл меню'],
  ['list_generate', 'Сформировал список'],
  ['list_save', 'Сохранил список'],
];
export const diagnostics = [
  ['catalog_filter', 'Уточнил поиск'],
  ['servings_change', 'Изменил порции'],
  ['pantry_toggle', 'Указал, что уже есть дома'],
];
const eventLabels = new Map([...journey, ...diagnostics]);
export const eventLabel = (name) => eventLabels.get(name);

let session = loadSession();

function loadSession() {
  try {
    return JSON.parse(sessionStorage.getItem(storageKey)) ?? null;
  } catch {
    return null;
  }
}

function remember() {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(session));
  } catch {
    // The active session can still be exported from this page.
  }
}

export function activeStudy() {
  return session;
}

export function startStudy() {
  session = { version: 1, id: crypto.randomUUID(), started: Date.now(), ended: false, events: [] };
  remember();
}

export function endStudy() {
  if (!session) return;
  session.ended = true;
  remember();
}

export function track(name, detail) {
  if (!eventLabels.has(name)) return;
  trackMetrika(name);
  if (!session || session.ended || session.events.length >= 500) return;
  const ms = Math.max(session.events.at(-1)?.ms ?? 0, Date.now() - session.started);
  session.events.push({ name, ms, ...(detail ? { detail } : {}) });
  remember();
}

export function download(name, content, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function safeImport(text) {
  const file = JSON.parse(text);
  if (file?.version !== 1 || typeof file.id !== 'string' || !/^[a-f0-9-]{36}$/i.test(file.id) ||
      !Array.isArray(file.events) || file.events.length > 500 ||
      file.events.some((event) => !eventLabels.has(event?.name) || !Number.isFinite(event.ms) || event.ms < 0)) {
    throw new Error('Нужен файл сессии из режима исследования.');
  }
  return { id: file.id, events: file.events.map(({ name, ms }) => ({ name, ms })) };
}

export function summarize(records) {
  const counts = journey.map(() => 0);
  const durations = [];
  let filtered = 0;

  for (const { events } of records) {
    let stage = 0;
    let entryTime;
    for (const event of events) {
      if (event.name !== journey[stage][0]) continue;
      if (stage === 0) entryTime = event.ms;
      counts[stage] += 1;
      stage += 1;
      if (stage === journey.length) {
        durations.push(event.ms - entryTime);
        break;
      }
    }
    if (entryTime !== undefined && events.some(({ name }) => name === 'catalog_filter')) filtered += 1;
  }

  durations.sort((a, b) => a - b);
  const middle = Math.floor(durations.length / 2);
  const median = !durations.length ? null : durations.length % 2 ?
    durations[middle] : (durations[middle - 1] + durations[middle]) / 2;

  return { counts, median, filtered };
}
