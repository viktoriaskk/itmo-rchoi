import { categories, sections, recipes, getRecipe, recipeIngredients, formatAmount, shoppingItems } from './data.js';
import { journey, eventLabel, activeStudy, startStudy, endStudy, track, download, safeImport, summarize } from './analytics.js';

const paths = {
  brand: '<path d="M3 12h18c-.7 5.3-4 8-9 8s-8.3-2.7-9-8Zm7-2C7 8 13 7 10 3m5 6c-2-2 2-3 0-5"/>',
  basket: '<path d="M3 10h18l-2 10H5L3 10Zm4 0 4-7m6 7-4-7M9 14v2m6-2v2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4.5 4.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  list: '<path d="M10 6h10m-10 6h10m-10 6h10M5 6h.01M5 12h.01M5 18h.01"/>',
  save: '<path d="M6 4h12v16l-6-4-6 4V4Z"/>',
  copy: '<rect x="8" y="8" width="11" height="12" rx="2"/><path d="M15 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
};

const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
const main = document.querySelector('main');
const notification = document.querySelector('#notification');
const stateKey = 'na-uzhin-menu-v1';
const sessionRecords = new Map();
const emptyState = () => ({ menu: {}, pantry: [], checked: [], generated: false, saved: false });
let state = readState();
let category = 0;
let search = '';
let route = '';
let draftServings;
let toastTimer;
let filterTimer;
let importMessage = '';

document.querySelectorAll('[data-icon]').forEach((slot) => { slot.innerHTML = icon(slot.dataset.icon); });

function readState() {
  try {
    const saved = JSON.parse(localStorage.getItem(stateKey));
    if (!saved) return emptyState();
    const menu = Object.fromEntries(Object.entries(saved.menu ?? {}).filter(([id, n]) => getRecipe(id) && Number.isInteger(n) && n >= 1 && n <= 12));
    return {
      menu,
      pantry: Array.isArray(saved.pantry) ? saved.pantry : [],
      checked: Array.isArray(saved.checked) ? saved.checked : [],
      generated: saved.generated === true,
      saved: saved.saved === true,
    };
  } catch {
    return emptyState();
  }
}

function persist() {
  try {
    localStorage.setItem(stateKey, JSON.stringify(state));
    return true;
  } catch {
    showToast('Сохранение в браузере недоступно. Список можно скопировать.');
    return false;
  }
}

function showToast(text) {
  clearTimeout(toastTimer);
  notification.textContent = text;
  notification.classList.add('visible');
  toastTimer = setTimeout(() => notification.classList.remove('visible'), 2900);
}

function countText(number, forms) {
  const ending = number % 10;
  const tens = number % 100;
  return `${number} ${tens >= 11 && tens <= 14 ? forms[2] : ending === 1 ? forms[0] : ending >= 2 && ending <= 4 ? forms[1] : forms[2]}`;
}

const dishCount = (n) => countText(n, ['блюдо', 'блюда', 'блюд']);
const recipeCount = (n) => countText(n, ['рецепт', 'рецепта', 'рецептов']);
const portionCount = (n) => countText(n, ['порция', 'порции', 'порций']);
const photo = (recipe, props = '') => `<img src="./assets/${recipe.id}.jpg" alt="" ${props}>`;
const timeLabel = (recipe) => `<span class="time-chip">${icon('clock')} ${recipe.time} мин</span>`;
const removeLabel = (recipe) => `Убрать из меню: ${recipe.title}`;
const heading = (title, subtitle) => `<section class="content-heading"><h1>${title}</h1><p>${subtitle}</p></section>`;

function updateHeader() {
  document.querySelector('#header-count').textContent = Object.keys(state.menu).length;
  for (const link of document.querySelectorAll('[data-nav]')) {
    if (link.dataset.nav === (route.startsWith('recipe/') ? 'recipes' : route)) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  }
}

function setPage() {
  const next = location.hash.slice(1);
  if (next === 'main') {
    main.focus();
    return;
  }
  route = ['recipes', 'menu', 'shopping', 'study'].includes(next) || next.startsWith('recipe/') ? next : 'recipes';
  const currentRecipe = getRecipe(route.split('/')[1]);
  draftServings = currentRecipe ? state.menu[currentRecipe.id] ?? currentRecipe.servings : undefined;
  if (route === 'recipes') track('catalog_open');
  if (route === 'menu') track('menu_open', { dishes: Object.keys(state.menu).length });
  if (currentRecipe) track('recipe_select', { recipe: currentRecipe.id, via: 'details' });
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
  main.focus({ preventScroll: true });
}

function render() {
  updateHeader();
  const currentRecipe = getRecipe(route.split('/')[1]);
  if (route.startsWith('recipe/')) {
    main.innerHTML = currentRecipe ? recipePage(currentRecipe) :
      heading('Рецепт не найден', 'Вернитесь в каталог, чтобы выбрать блюдо.') + '<a class="button" href="#recipes">К рецептам</a>';
  } else {
    main.innerHTML = { recipes: catalogPage, menu: menuPage, shopping: shoppingPage, study: studyPage }[route]();
  }
  const searchInput = main.querySelector('input[type="search"]');
  if (searchInput) searchInput.value = search;
  const message = main.querySelector('#study-import-message');
  if (message) message.textContent = importMessage;
}

function catalogPage() {
  return `<section class="hero">
    <div class="hero-copy"><h1>Что сегодня<br>на ужин?</h1><p>Выбирайте блюда и собирайте один список покупок на всё меню.</p><button class="button button-lime" data-action="jump-catalog">${icon('list')} Выбрать рецепты</button></div>
    <div class="hero-art"><img src="./assets/hero.jpg" alt="" fetchpriority="high"></div>
  </section>
  <div class="catalog-layout">
    <section aria-labelledby="catalog-title" id="catalog">
      <div class="catalog-title"><h2 id="catalog-title" tabindex="-1">Рецепты на каждый день</h2><span class="result-count" role="status">${recipeCount(filteredRecipes().length)}</span></div>
      <div class="filter-area">
        <div class="chips" aria-label="Фильтры рецептов">${categories.map((label, i) => `<button class="chip" data-action="filter" data-id="${i}" aria-pressed="${i === category}">${label}</button>`).join('')}</div>
        <label class="search-field">${icon('search')}<input type="search" aria-label="Поиск по названию и ингредиентам" placeholder="Поиск рецепта" autocomplete="off"></label>
      </div>
      <div id="recipe-results">${recipeResults()}</div>
    </section>
    ${menuAside()}
  </div>`;
}

function filteredRecipes() {
  const normalize = (text) => text.toLowerCase().replaceAll('ё', 'е');
  const query = normalize(search.trim());
  return recipes.filter((recipe) => {
    if (category === 1 && recipe.time > 25) return false;
    if (category === 2 && !recipe.vegetarian) return false;
    if (category === 3 && recipe.vegetarian) return false;
    const text = [recipe.title, recipe.description, ...recipeIngredients(recipe, 2).map((item) => item.name)].join(' ');
    return query.split(/\s+/).every((word) => normalize(text).includes(word));
  });
}

function recipeResults() {
  const results = filteredRecipes();
  return results.length ? `<div class="recipe-grid">${results.map(recipeCard).join('')}</div>` :
    '<div class="empty"><h2>Рецепты не найдены</h2><p>Попробуйте другое название или сбросьте фильтры.</p><button class="button button-light" data-action="reset-filters">Сбросить фильтры</button></div>';
}

function recipeCard(recipe) {
  const selected = Object.hasOwn(state.menu, recipe.id);
  return `<article class="recipe-card">
    <a class="card-image" href="#recipe/${recipe.id}" aria-label="Открыть рецепт: ${recipe.title}">${photo(recipe, 'loading="lazy" decoding="async"')}${timeLabel(recipe)}</a>
    <div class="card-body"><span class="card-type">${recipe.type}</span><h3 class="card-title"><a href="#recipe/${recipe.id}">${recipe.title}</a></h3></div>
    <button class="icon-button card-add" data-action="toggle-recipe" data-id="${recipe.id}" aria-pressed="${selected}" aria-label="${selected ? removeLabel(recipe) : 'Добавить в меню: ' + recipe.title}">${icon(selected ? 'check' : 'plus')}</button>
  </article>`;
}

function updateResults() {
  main.querySelector('#recipe-results').innerHTML = recipeResults();
  main.querySelector('.result-count').textContent = recipeCount(filteredRecipes().length);
  main.querySelectorAll('.chip').forEach((button) => button.setAttribute('aria-pressed', Number(button.dataset.id) === category));
}

function menuAside() {
  const list = Object.entries(state.menu);
  const content = list.length ? `<ul class="aside-list">${list.map(([id, count]) => {
    const recipe = getRecipe(id);
    return `<li>${photo(recipe)}<a href="#recipe/${id}">${recipe.title}<br><small>${portionCount(count)}</small></a><button class="icon-button" data-action="remove-recipe" data-id="${id}" aria-label="${removeLabel(recipe)}">${icon('close')}</button></li>`;
  }).join('')}</ul><a class="button full" href="#menu">Открыть меню · ${list.length}</a>` :
    '<p>Добавьте блюда, чтобы собрать меню и список продуктов.</p><a class="button button-light full" href="#menu">Перейти к меню</a>';
  return `<aside class="menu-aside"><div class="aside-heading"><h2>Моё меню</h2><span class="brand-icon">${icon('basket')}</span></div>${content}</aside>`;
}

function servingsControl(recipe, value) {
  return `<div class="servings-control" role="group" aria-label="Количество порций">
    <button class="icon-button" data-action="servings" data-id="${recipe.id}" data-delta="-1" aria-label="Уменьшить число порций: ${recipe.title}" ${value <= 1 ? 'disabled' : ''}>${icon('minus')}</button>
    <span class="servings-count" aria-live="polite">${value}</span>
    <button class="icon-button" data-action="servings" data-id="${recipe.id}" data-delta="1" aria-label="Увеличить число порций: ${recipe.title}" ${value >= 12 ? 'disabled' : ''}>${icon('plus')}</button>
  </div>`;
}

function recipePage(recipe) {
  const selected = Object.hasOwn(state.menu, recipe.id);
  return `<a class="back-link" href="#recipes">Все рецепты</a>
  <section class="recipe-top">
    ${photo(recipe, 'class="recipe-photo"')}
    <div class="recipe-info">${timeLabel(recipe)}<h1>${recipe.title}</h1><p>${recipe.description}</p>
      ${selected ? `<a class="button" href="#menu">${icon('check')} В меню · ${portionCount(state.menu[recipe.id])}</a>` :
        `<button class="button" data-action="add-recipe" data-id="${recipe.id}">${icon('plus')} Добавить в меню</button>`}</div>
  </section>
  <div class="recipe-columns">
    <section class="surface"><div class="flex-between"><h2>Ингредиенты</h2><div><span>Порции </span>${servingsControl(recipe, draftServings)}</div></div>
      <ul class="ingredient-list">${recipeIngredients(recipe, draftServings).map((item) => `<li><span>${item.name}</span><strong>${formatAmount(item.quantity, item.unit)}</strong></li>`).join('')}</ul></section>
    <section class="surface"><h2>Как приготовить</h2><ol class="step-list">${recipe.steps.map((step) => `<li>${step}</li>`).join('')}</ol><p>Соль и перец — по вкусу.</p></section>
  </div>`;
}

function menuPage() {
  const list = Object.entries(state.menu);
  const title = heading('Моё меню', 'Настройте порции и соберите покупки для выбранных блюд.');
  if (!list.length) return title + '<section class="empty"><h2>Меню пока пустое</h2><p>Выберите блюда из каталога. Здесь можно будет изменить количество порций.</p><a class="button" href="#recipes">Выбрать рецепты</a></section>';
  const portions = list.reduce((sum, [, count]) => sum + count, 0);
  return title + `<div class="detail-layout">
    <section class="plan-list" aria-label="Блюда в меню">${list.map(([id, count]) => {
      const recipe = getRecipe(id);
      return `<article class="plan-row">${photo(recipe)}<div><h2><a href="#recipe/${id}">${recipe.title}</a></h2><p>${recipe.time} мин · ${portionCount(count)}</p></div>${servingsControl(recipe, count)}
      <button class="icon-button" data-action="remove-recipe" data-id="${id}" aria-label="${removeLabel(recipe)}">${icon('close')}</button></article>`;
    }).join('')}</section>
    <aside class="menu-aside summary"><h2>Ваше меню</h2><dl><div><dt>Блюда</dt><dd>${list.length}</dd></div><div><dt>Порции</dt><dd>${portions}</dd></div><div><dt>Ингредиенты</dt><dd>${shoppingItems(state.menu).length}</dd></div></dl>
    <button class="button" data-action="generate">${icon('list')} Собрать список покупок</button><a class="button button-light" href="#recipes">Добавить блюдо</a></aside>
  </div>`;
}

function shoppingPage() {
  const title = heading('Список покупок', 'Отметьте продукты, которые уже есть дома. В магазине отмечайте купленное.');
  if (!Object.keys(state.menu).length) return title + '<section class="empty"><h2>Покупать пока нечего</h2><p>Добавьте блюда в меню и соберите для них список продуктов.</p><a class="button" href="#recipes">Выбрать рецепты</a></section>';
  if (!state.generated) return title + '<section class="empty"><h2>Соберите список из меню</h2><p>Общие ингредиенты будут объединены автоматически.</p><a class="button" href="#menu">Перейти к меню</a></section>';
  const items = shoppingItems(state.menu);
  const toBuy = items.filter((item) => !state.pantry.includes(item.id));
  const atHome = items.filter((item) => state.pantry.includes(item.id));
  const checked = toBuy.filter((item) => state.checked.includes(item.id)).length;
  const groups = sections.map((section) => {
    const group = toBuy.filter((item) => item.section === section);
    if (!group.length) return '';
    return `<section class="surface shopping-group"><h2>${section}</h2>${group.map(shoppingRow).join('')}</section>`;
  }).join('');
  const pantry = atHome.length ? `<section class="surface"><h2>Уже есть дома</h2><ul class="house-list">${atHome.map((item) =>
    `<li><span>${item.name} · ${formatAmount(item.quantity, item.unit)}</span><button class="button button-light pantry-button" data-action="pantry" data-id="${item.id}" aria-label="Вернуть в покупки: ${item.name}">Вернуть</button></li>`).join('')}</ul></section>` : '';
  return title + `<div class="detail-layout">
    <div class="shop-groups">${groups || '<section class="empty"><h2>Всё уже есть дома</h2><p>Можно вернуть любой продукт в покупки.</p></section>'}${pantry}</div>
    <aside class="menu-aside summary">
      <h2>К покупке</h2><dl><div><dt>Отмечено</dt><dd>${checked} из ${toBuy.length}</dd></div><div><dt>Уже есть дома</dt><dd>${atHome.length}</dd></div></dl>
      ${state.saved ? `<p class="shop-head-note" role="status">Список сохранён в этом браузере</p><button class="button" data-action="copy-list">${icon('copy')} Скопировать список</button>` :
        `<button class="button" data-action="save-list">${icon('save')} Сохранить список</button>`}
      <div class="store-links"><button class="button button-light" data-action="download-list">Скачать список</button><a class="button button-light" href="#menu">Изменить меню</a></div>
      <div id="copy-fallback"></div>
    </aside>
  </div>`;
}

function shoppingRow(item) {
  const checked = state.checked.includes(item.id);
  return `<div class="shopping-row" data-checked="${checked}">
    <label class="shopping-label"><input type="checkbox" data-shopping-check="${item.id}" ${checked ? 'checked' : ''}><span>${item.name} · <b>${formatAmount(item.quantity, item.unit)}</b><small>${item.recipes.join(' · ')}</small></span></label>
    <button class="button button-light pantry-button" data-action="pantry" data-id="${item.id}" aria-label="Уже есть дома: ${item.name}">Есть дома</button>
  </div>`;
}

function studyPage() {
  const session = activeStudy();
  const { counts, median, filtered } = summarize(sessionRecords.values());
  const rate = (part, total) => total ? new Intl.NumberFormat('ru', { style: 'percent', maximumFractionDigits: 1 }).format(part / total) : '—';
  const duration = median === null ? '—' : `${Math.round(median / 1000)} с`;
  const actions = session && !session.ended ?
    '<a class="button" href="#recipes">Вернуться к заданию</a><button class="button button-light" data-action="study-end">Завершить и скачать сессию</button>' :
    '<button class="button" data-action="study-start">Начать тестирование</button>';
  const trace = session ? `<details class="details-box"><summary>События этой сессии · ${session.events.length}</summary>
    ${session.events.length ? `<ol class="study-list">${session.events.map((event) => `<li>${eventLabel(event.name)} · ${Math.round(event.ms / 1000)} с</li>`).join('')}</ol>` : '<p>События появятся, когда вы начнёте работать с каталогом.</p>'}
    </details>` : '';
  return heading('Режим исследования', 'Для участников тестирования и команды проекта.') + `<div class="study-layout">
    <section class="surface">
      <h2>Пройти тестирование</h2><p>В этом режиме браузер записывает действия и время между ними. Имя, контакты и поисковые запросы в запись не входят. В конце можно скачать файл сессии и передать его организатору.</p>
      ${session?.ended ? '<p>Сессия завершена. Файл можно скачать повторно.</p>' : ''}
      <div class="study-actions">${actions}${session?.ended ? '<button class="button button-light" data-action="study-export">Скачать файл сессии</button>' : ''}</div>
      ${trace ? `<div class="study-nav">${trace}</div>` : ''}
    </section>
    <section class="surface">
      <h2>Воронка по сессиям</h2><p>Загрузите файлы участников. Повторная загрузка обновляет сессию по её идентификатору.</p>
      <div class="study-actions"><input class="study-select" aria-label="Загрузить файлы сессий" type="file" accept=".json,application/json" multiple id="study-files"><span role="status" id="study-import-message"></span></div>
      <div class="study-metrics">
        <div><strong>${sessionRecords.size}</strong><span>Загружено сессий</span></div>
        <div><strong>${rate(counts.at(-1), counts[0])}</strong><span>Сохранили список</span></div>
        <div><strong>${duration}</strong><span>Медианное время до сохранения</span></div>
        <div><strong>${rate(filtered, counts[0])}</strong><span>Воспользовались поиском или фильтром</span></div>
      </div>
      <table class="study-table"><thead><tr><th scope="col">Шаг</th><th scope="col">Дошли</th><th scope="col">Потери</th></tr></thead><tbody>
        ${journey.map(([, name], index) => `<tr><th scope="row">${name}</th><td>${counts[index]}</td><td>${index > 0 ? rate(counts[index - 1] - counts[index], counts[index - 1]) : '—'}</td></tr>`).join('')}
      </tbody></table>
    </section>
  </div>`;
}

function updateCatalog() {
  updateHeader();
  updateResults();
  main.querySelector('.menu-aside').outerHTML = menuAside();
}

function menuChanged() {
  const remaining = new Set(shoppingItems(state.menu).map((item) => item.id));
  state.pantry = state.pantry.filter((id) => remaining.has(id));
  state.checked = [];
  state.saved = false;
  if (!remaining.size) state.generated = false;
  return persist();
}

function selectRecipe(id, servings) {
  if (Object.hasOwn(state.menu, id)) return;
  if (route === 'recipes') track('recipe_select', { recipe: id, via: 'quick_add' });
  state.menu[id] = servings;
  track('menu_add', { recipe: id, servings });
  if (menuChanged()) showToast('Блюдо добавлено в меню');
}

function unselectRecipe(id) {
  delete state.menu[id];
  if (menuChanged()) showToast('Блюдо убрано из меню');
}

function focusAction(action, id, delta) {
  const buttons = [...main.querySelectorAll('[data-action]')];
  const replacement = buttons.find((button) => button.dataset.action === action &&
    (id === undefined || button.dataset.id === id) &&
    (delta === undefined || button.dataset.delta === delta) && !button.disabled);
  if (replacement) {
    replacement.focus({ preventScroll: true });
  } else if (action === 'servings') {
    buttons.find((button) => button.dataset.action === action && button.dataset.id === id && !button.disabled)
      ?.focus({ preventScroll: true });
  }
}

function changeServings(id, delta) {
  const before = state.menu[id] ?? draftServings;
  const count = Math.min(12, Math.max(1, before + Number(delta)));
  if (count === before) return;
  if (Object.hasOwn(state.menu, id)) {
    state.menu[id] = count;
    menuChanged();
  }
  draftServings = count;
  track('servings_change', { recipe: id, servings: count });
  render();
  focusAction('servings', id, delta);
}

function clearFilters() {
  category = 0;
  search = '';
  main.querySelector('input[type="search"]').value = '';
  updateResults();
  focusAction('filter', '0');
}

function listText() {
  const items = shoppingItems(state.menu).filter((item) => !state.pantry.includes(item.id));
  if (!items.length) return 'Список покупок\nВсё необходимое уже есть дома.';
  const groups = sections.map((section) => {
    const group = items.filter((item) => item.section === section);
    return group.length ? [section, ...group.map((item) =>
      `${state.checked.includes(item.id) ? '✓' : '•'} ${item.name} — ${formatAmount(item.quantity, item.unit)}`)].join('\n') : '';
  }).filter(Boolean);
  return ['Список покупок · На ужин', ...groups].join('\n\n');
}

function saveList(method) {
  const wasSaved = state.saved;
  state.saved = true;
  if (!persist()) {
    state.saved = wasSaved;
    if (method !== 'download') return;
  }
  if (!wasSaved) track('list_save', { method });
  render();
  if (method === 'download') {
    download('na-uzhin-pokupki.txt', listText());
    focusAction('download-list');
  } else {
    showToast('Список сохранён в этом браузере');
    focusAction('copy-list');
  }
}

async function copyList() {
  try {
    await navigator.clipboard.writeText(listText());
    showToast('Список скопирован');
  } catch {
    const target = document.querySelector('#copy-fallback');
    target.innerHTML = '<textarea class="file-fallback" readonly aria-label="Список покупок для копирования"></textarea>';
    const value = target.querySelector('textarea');
    value.value = listText();
    value.focus();
    value.select();
    showToast('Текст выделен. Его можно скопировать вручную.');
  }
}

function exportStudy() {
  const session = activeStudy();
  download(`na-uzhin-session-${session.id}.json`, JSON.stringify(session, null, 2), 'application/json');
}

function togglePantry(id) {
  const present = state.pantry.includes(id);
  const name = shoppingItems(state.menu).find((item) => item.id === id).name;
  state.pantry = present ? state.pantry.filter((item) => item !== id) : [...state.pantry, id];
  state.checked = state.checked.filter((item) => item !== id);
  state.saved = false;
  track('pantry_toggle', { ingredient: id, atHome: !present });
  if (persist()) showToast(present ? `${name} снова в покупках` : `${name} отмечено как «есть дома»`);
  render();
  focusAction('pantry', id);
}

main.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, id, delta } = button.dataset;

  switch (action) {
    case 'jump-catalog':
      main.querySelector('#catalog-title').focus({ preventScroll: true });
      main.querySelector('#catalog').scrollIntoView({ block: 'start' });
      break;
    case 'filter':
      if (category === Number(id)) break;
      category = Number(id);
      track('catalog_filter', { method: 'category', category });
      updateResults();
      break;
    case 'reset-filters':
      clearFilters();
      break;
    case 'toggle-recipe':
      if (Object.hasOwn(state.menu, id)) unselectRecipe(id);
      else selectRecipe(id, getRecipe(id).servings);
      updateCatalog();
      focusAction('toggle-recipe', id);
      break;
    case 'add-recipe':
      selectRecipe(id, draftServings);
      render();
      main.querySelector('.recipe-info a').focus({ preventScroll: true });
      break;
    case 'remove-recipe':
      unselectRecipe(id);
      if (route === 'recipes') {
        updateCatalog();
        focusAction('toggle-recipe', id);
      } else {
        render();
        (main.querySelector('.plan-row a') ?? main.querySelector('.empty a')).focus({ preventScroll: true });
      }
      break;
    case 'servings':
      changeServings(id, delta);
      break;
    case 'generate':
      state.generated = true;
      persist();
      track('list_generate', { dishes: Object.keys(state.menu).length, items: shoppingItems(state.menu).length });
      location.hash = 'shopping';
      break;
    case 'pantry':
      togglePantry(id);
      break;
    case 'save-list':
      saveList('browser');
      break;
    case 'copy-list':
      void copyList();
      break;
    case 'download-list':
      saveList('download');
      break;
    case 'study-start':
      startStudy();
      location.hash = 'recipes';
      break;
    case 'study-end':
      endStudy();
      exportStudy();
      render();
      focusAction('study-export');
      break;
    case 'study-export':
      exportStudy();
      break;
  }
});

main.addEventListener('input', (event) => {
  if (!event.target.matches('input[type="search"]')) return;
  search = event.target.value;
  updateResults();
  clearTimeout(filterTimer);
  if (search.trim()) filterTimer = setTimeout(() => track('catalog_filter', { method: 'search' }), 250);
});

main.addEventListener('change', async (event) => {
  const id = event.target.dataset.shoppingCheck;
  if (id) {
    state.checked = event.target.checked ? [...state.checked, id] : state.checked.filter((checked) => checked !== id);
    persist();
    render();
    main.querySelector(`[data-shopping-check="${id}"]`).focus({ preventScroll: true });
    return;
  }
  if (event.target.id !== 'study-files') return;
  let invalid = 0;
  for (const file of event.target.files) {
    try {
      if (file.size > 160000) throw new Error('Файл слишком большой');
      const record = safeImport(await file.text());
      sessionRecords.set(record.id, record);
    } catch {
      invalid += 1;
    }
  }
  importMessage = invalid ? `Не удалось прочитать ${invalid} файлов.` : 'Файлы обработаны.';
  if (route !== 'study') return;
  render();
  main.querySelector('#study-import-message').textContent = importMessage;
});

window.addEventListener('hashchange', setPage);
setPage();
