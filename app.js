import { categories, fetchJson, imageUrl, readArticle, webUrl } from './editorial.mjs?v=2';
import { articleBody, cover, el, fullDate, icon, store } from './interface.mjs';

const messages = {
  es: {
    skip: 'Saltar al contenido', navigation: 'Navegación principal', information: 'Información de PixelPulse',
    home: 'Noticias de videojuegos', saved: 'Guardadas', editor: 'Redacción', theme: 'Cambiar tema',
    tagline: 'Noticias propias, guías y análisis de PixelPulse.', search: 'Buscar artículos, guías, juegos…',
    categories: 'Categorías', filters: 'Filtros', source: 'Medio', language: 'Idioma', all: 'Todas',
    allSources: 'Todos los medios', both: 'Español e inglés', featured: 'Destacadas',
    latest: 'Últimas noticias', results: 'Resultados', more: 'Ver más noticias', read: 'Leer artículo',
    loading: 'Cargando noticias…', empty: 'No hay noticias que coincidan con estos filtros.',
    emptySaved: 'Todavía no tienes noticias guardadas.', error: 'No se pudieron cargar todas las noticias.',
    missing: 'Esta noticia ya no está disponible.', back: 'Volver a la portada', save: 'Guardar',
    remove: 'Quitar de guardadas', copy: 'Copiar enlace', copied: 'Enlace copiado',
    copyFailed: 'El enlace está en la barra de direcciones.', storageFailed: 'El navegador no pudo guardar el cambio.',
    by: 'Por', coverage: 'Cobertura', credit: 'Resumen del medio', noSummary: 'El medio no incluyó un resumen.',
    automated: 'Edición de titulares', originalReport: 'Noticia de PixelPulse', sourceNote: 'Fuente oficial',
    generated: 'Artículo redactado automáticamente por PixelPulse a partir del comunicado oficial.',
    about: 'Acerca de', privacy: 'Privacidad', contact: 'Contacto',
    pc: 'PC', playstation: 'PlayStation', xbox: 'Xbox', nintendo: 'Nintendo', mobile: 'Móvil',
    esports: 'Esports', releases: 'Lanzamientos'
  },
  en: {
    skip: 'Skip to content', navigation: 'Main navigation', information: 'About PixelPulse',
    home: 'Gaming news', saved: 'Saved', editor: 'Newsroom', theme: 'Switch theme',
    tagline: 'Original news, guides and analysis from PixelPulse.', search: 'Search articles, guides, games…',
    categories: 'Categories', filters: 'Filters', source: 'Outlet', language: 'Language', all: 'All',
    allSources: 'All outlets', both: 'Spanish and English', featured: 'Featured',
    latest: 'Latest news', results: 'Results', more: 'Show more news', read: 'Read article',
    loading: 'Loading news…', empty: 'No stories match these filters.',
    emptySaved: 'You have no saved stories yet.', error: 'Some stories could not be loaded.',
    missing: 'This story is no longer available.', back: 'Back to the homepage', save: 'Save',
    remove: 'Remove from saved', copy: 'Copy link', copied: 'Link copied',
    copyFailed: 'The link is in your address bar.', storageFailed: 'Your browser could not save the change.',
    by: 'By', coverage: 'Coverage', credit: 'Summary from', noSummary: 'The outlet did not provide a summary.',
    automated: 'Headline roundup', originalReport: 'PixelPulse report', sourceNote: 'Official source',
    generated: 'Written automatically by PixelPulse using the official announcement.',
    about: 'About', privacy: 'Privacy', contact: 'Contact',
    pc: 'PC', playstation: 'PlayStation', xbox: 'Xbox', nintendo: 'Nintendo', mobile: 'Mobile',
    esports: 'Esports', releases: 'Releases'
  }
};

const $ = (id) => document.getElementById(id);
const langs = ['all', 'es', 'en'];
const pageSize = 12;
const params = new URLSearchParams(location.search);
const route = params.has('redaccion') ? 'editor' : params.has('nota') || params.has('cobertura') ? 'reader'
  : params.has('guardadas') ? 'saved' : 'home';
const defaultSource = route === 'home' ? 'PixelPulse' : 'all';
const readPreference = (key) => {
  try { return localStorage.getItem(key); } catch (error) { return null; }
};
const savedLanguage = readPreference('pp-lang');
const savedItems = store.read('pp-saved', []);
const state = {
  lang: langs.includes(savedLanguage) ? savedLanguage : 'all',
  category: 'all', source: defaultSource, query: '', shown: pageSize, items: [],
  saved: new Set(Array.isArray(savedItems) ? savedItems : []), loaded: false, failed: false, incomplete: false
};

const uiLanguage = () => state.lang === 'en' ? 'en' : 'es';
const t = (key) => messages[uiLanguage()][key];
const normalize = (value) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const publishedUrl = (id) => '?nota=' + encodeURIComponent(id);

function setLanguage() {
  document.documentElement.lang = uiLanguage();
  document.querySelectorAll('[data-i18n]').forEach((node) => { node.textContent = t(node.dataset.i18n); });
  document.querySelectorAll('[data-i18n-aria]').forEach((node) => node.setAttribute('aria-label', t(node.dataset.i18nAria)));
  $('q').placeholder = t('search');
  if (route !== 'reader') document.title = (route === 'home' ? t('home') : t(route)) + ' · PixelPulse';
}

function toast(message) {
  $('toast').textContent = message;
  $('toast').classList.add('visible');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $('toast').classList.remove('visible'), 2600);
}

function toggleSaved(item) {
  const next = new Set(state.saved);
  if (!next.delete(item.url)) next.add(item.url);
  if (!store.write('pp-saved', [...next])) {
    toast(t('storageFailed'));
    return false;
  }
  state.saved = next;
  return true;
}

function setSaveLabel(button, item, compact) {
  const saved = state.saved.has(item.url);
  const label = (saved ? t('remove') : t('save')) + (compact ? ' · ' + item.title : '');
  button.setAttribute('aria-pressed', String(saved));
  button.setAttribute('aria-label', label);
  button.title = label;
  if (!compact) button.lastChild.textContent = saved ? t('remove') : t('save');
}

function saveButton(item, compact = false) {
  const button = el('button', {
    type: 'button', class: compact ? 'btn save-icon' : 'btn primary save-button',
    on: { click: () => {
      if (!toggleSaved(item)) return;
      setSaveLabel(button, item, compact);
      if (route === 'saved') {
        renderBrowse();
        ($('grid').querySelector('.save-icon') || $('q')).focus();
      }
    } }
  }, icon('bookmark'), compact ? null : el('span'));
  setSaveLabel(button, item, compact);
  return button;
}

function copyLink() {
  const link = location.href;
  const fallback = () => {
    const field = el('textarea', { class: 'copy-field', 'aria-label': t('copy') });
    const button = document.activeElement;
    field.value = link;
    document.body.append(field);
    field.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch (error) { /* El enlace sigue visible. */ }
    field.remove();
    button?.focus();
    toast(t(copied ? 'copied' : 'copyFailed'));
  };
  const write = navigator.clipboard?.writeText(link);
  if (write) write.then(() => toast(t('copied')), fallback);
  else fallback();
}

function meta(item) {
  return el('p', { class: 'meta' },
    el('span', { class: 'category', text: topic(item) }),
    item.date ? el('time', { datetime: item.date, text: fullDate(item.date, uiLanguage()) }) : null,
    !item.original ? el('span', { text: item.source }) : null
  );
}

function titleLink(item) {
  return el('a', { href: item.url, text: item.title });
}

function topic(item) {
  if (item.officialSource) return t('originalReport');
  return item.automated ? t('automated') : t(item.cats[0]) || t('coverage');
}

function feature(item) {
  return el('article', { class: 'feature', lang: item.lang },
    cover(item, 'feature-cover', '', 'eager'),
    el('div', { class: 'feature-content' },
      el('span', { class: 'feature-category', text: topic(item) }),
      el('h2', { text: item.title }),
      el('p', { text: item.summary }),
      el('a', { class: 'btn primary', href: item.url }, t('read'), icon('arrow'))
    )
  );
}

function card(item, inRail = false) {
  return el('article', { class: inRail ? 'rail-story' : 'card', lang: item.lang },
    el('a', { class: 'thumb-link', href: item.url, tabindex: '-1', 'aria-hidden': 'true' }, cover(item, 'thumb')),
    el('h3', {}, titleLink(item)),
    meta(item),
    inRail ? null : el('p', { class: 'card-summary', text: item.summary }),
    inRail ? null : saveButton(item, true)
  );
}

function visibleItems() {
  const query = normalize(state.query.trim());
  return state.items.filter((item) =>
    (route !== 'saved' || state.saved.has(item.url)) &&
    (route !== 'home' || !item.automated || item.officialSource) &&
    (state.lang === 'all' || item.lang === state.lang) &&
    (state.category === 'all' || item.cats.includes(state.category)) &&
    (state.source === 'all' || item.source === state.source) &&
    (!query || normalize([item.title, item.summary, item.body, item.source].join(' ')).includes(query))
  );
}

function filterChanged() {
  state.shown = pageSize;
  renderFilters();
  renderBrowse();
}

function renderFilters() {
  const categoryButtons = ['all', ...categories].map((category) => el('button', {
    type: 'button', text: t(category), 'aria-pressed': String(state.category === category),
    on: { click: (event) => {
      state.category = category;
      $('cats').querySelector('[aria-pressed="true"]').setAttribute('aria-pressed', 'false');
      event.currentTarget.setAttribute('aria-pressed', 'true');
      state.shown = pageSize;
      renderBrowse();
    } }
  }));
  $('cats').replaceChildren(...categoryButtons);
  const sources = [...new Set(state.items.filter((item) => state.lang === 'all' || item.lang === state.lang)
    .map((item) => item.source))].sort((a, b) => a.localeCompare(b, uiLanguage()));
  if (route === 'home' && !sources.includes(defaultSource)) sources.unshift(defaultSource);
  if (state.source !== 'all' && !sources.includes(state.source)) state.source = defaultSource;
  $('source').replaceChildren(el('option', { value: 'all', text: t('allSources') }),
    ...sources.map((source) => el('option', { value: source, text: source })));
  $('source').value = state.source;
  $('langs').replaceChildren(...[[ 'all', t('both') ], ['es', 'Español'], ['en', 'English']]
    .map(([value, text]) => el('option', { value, text })));
  $('langs').value = state.lang;
}

function renderBrowse() {
  const top = $('top'), grid = $('grid'), status = $('status'), latest = $('latestTitle');
  top.replaceChildren();
  grid.replaceChildren();
  top.hidden = latest.hidden = $('more').hidden = true;
  const list = visibleItems();
  const filtered = state.category !== 'all' || state.source !== defaultSource || state.query.trim();
  const headline = list.find((item) => item.officialSource) || list.find((item) => item.original && item.featured)
    || list.find((item) => item.original) || list[0];
  const showFeature = route === 'home' && !filtered && headline;
  if (showFeature) {
    const rail = list.filter((item) => item !== headline && item.original)
      .concat(list.filter((item) => item !== headline && !item.original)).slice(0, 2);
    top.append(feature(headline));
    if (rail.length) top.append(el('aside', { class: 'rail' },
      el('h2', { text: t('featured') }), ...rail.map((item) => card(item, true))));
    top.classList.toggle('single', !rail.length);
    top.hidden = false;
  }
  if (list.length) {
    latest.textContent = t(filtered || route === 'saved' ? 'results' : 'latest');
    latest.hidden = route === 'saved' && !filtered;
    grid.append(...list.slice(0, state.shown).map((item) => card(item)));
    $('more').hidden = list.length <= state.shown;
  }
  status.textContent = !state.loaded ? t('loading') : state.failed || state.incomplete ? t('error')
    : !list.length ? t(route === 'saved' && !filtered ? 'emptySaved' : 'empty') : '';
  status.hidden = !status.textContent;
}

function backLink() {
  return el('a', { class: 'back', href: './' }, icon('back'), t('back'));
}

function reportCredit(item) {
  const source = item.officialSource;
  if (!source) return null;
  return el('aside', { class: 'report-credit' },
    el('h2', { text: t('sourceNote') }),
    el('p', {}, el('a', { href: source.url, target: '_blank', rel: 'noopener noreferrer', text: source.title })),
    el('p', { class: 'credit', text: source.publisher + ' · ' + fullDate(source.date, uiLanguage()) }),
    el('p', { class: 'credit', text: t('generated') }));
}

function renderReader() {
  const item = params.has('nota')
    ? state.items.find((entry) => entry.original && entry.id === params.get('nota'))
    : state.items.find((entry) => !entry.original && entry.link === params.get('cobertura'));
  if (!item) {
    const failure = params.has('nota') ? state.editorialFailed || state.editionFailed : state.coverageFailed;
    $('detail').replaceChildren(backLink(), el('p', { class: 'status', role: 'status', text: t(failure ? 'error' : 'missing') }));
    return;
  }
  document.title = item.title + ' · PixelPulse';
  document.querySelector('meta[name="description"]').content = item.summary;
  $('detail').replaceChildren(backLink(),
    el('article', { class: 'reader', lang: item.lang },
      el('h1', { text: item.title }),
      el('div', { class: 'reader-meta' }, meta(item), item.original ? el('span', { text: t('by') + ' ' + item.author }) : null),
      item.image ? cover(item, 'reader-cover', item.imageAlt || '', 'eager') : null,
      el('div', { class: 'reader-actions' }, saveButton(item),
        el('button', { type: 'button', class: 'btn outline', on: { click: copyLink } }, icon('link'), t('copy'))),
      el('p', { class: 'lead', text: item.summary || t('noSummary') }),
      item.original ? articleBody(item.body) : el('p', { class: 'credit', text: t('credit') + ' · ' + item.source }),
      reportCredit(item)
    )
  );
}

function externalItems(data) {
  if (!Array.isArray(data?.items)) throw new Error('news.json');
  const items = new Map();
  for (const item of data.items) {
    const link = webUrl(item?.link);
    if (!link || typeof item.title !== 'string' || !item.title.trim()) continue;
    if (items.has(link)) continue;
    items.set(link, {
      title: item.title, link, url: '?cobertura=' + encodeURIComponent(link),
      summary: typeof item.summary === 'string' ? item.summary : '', image: imageUrl(item.image),
      source: typeof item.source === 'string' && item.source.trim() ? item.source : t('coverage'),
      cats: Array.isArray(item.cats) ? item.cats.filter((category) => categories.includes(category)) : [],
      lang: item.lang === 'en' ? 'en' : 'es', date: Number.isFinite(Date.parse(item.date)) ? item.date : '', original: false
    });
  }
  return [...items.values()];
}

function editorialItems(data) {
  if (!Array.isArray(data?.items)) throw new Error('editorial');
  return data.items.map(readArticle).filter(Boolean).map((item) =>
    ({ ...item, source: 'PixelPulse', original: true, url: publishedUrl(item.id) }));
}

const theme = () => document.documentElement.dataset.theme;
function renderTheme() {
  $('themeBtn').replaceChildren(icon(theme() === 'light' ? 'sun' : 'moon'));
}

async function start() {
  setLanguage();
  renderTheme();
  if (route === 'editor' || route === 'saved') $(route === 'editor' ? 'editorLink' : 'savedLink').setAttribute('aria-current', 'page');
  if (route === 'editor' || route === 'reader') {
    $('browse').hidden = true;
    $('detail').hidden = false;
    $('detail').append(el('p', { class: 'status', role: 'status', text: t('loading') }));
  } else {
    $('browse').hidden = false;
    $('pageTitle').textContent = t(route === 'saved' ? 'saved' : 'home');
    $('tagline').hidden = route === 'saved';
    renderFilters();
    renderBrowse();
  }

  $('themeBtn').addEventListener('click', () => {
    document.documentElement.dataset.theme = theme() === 'light' ? 'dark' : 'light';
    try { localStorage.setItem('pp-theme', theme()); } catch (error) { /* El tema sigue activo en esta página. */ }
    renderTheme();
  });

  if (route === 'editor') {
    try {
      const { mountEditor } = await import('./newsroom.mjs');
      mountEditor($('detail'), uiLanguage(), backLink(), t);
    } catch (error) {
      $('detail').replaceChildren(backLink(), el('p', { class: 'status', text: t('error') }));
    }
    return;
  }

  $('q').addEventListener('input', (event) => {
    state.query = event.target.value;
    state.shown = pageSize;
    renderBrowse();
  });
  $('source').addEventListener('change', (event) => {
    state.source = event.target.value;
    state.shown = pageSize;
    renderBrowse();
  });
  $('langs').addEventListener('change', (event) => {
    state.lang = event.target.value;
    try { localStorage.setItem('pp-lang', state.lang); } catch (error) { /* Sigue activo en esta página. */ }
    setLanguage();
    $('pageTitle').textContent = t(route === 'saved' ? 'saved' : 'home');
    filterChanged();
    $('langs').focus();
  });
  $('more').addEventListener('click', () => {
    const firstNew = state.shown;
    state.shown += pageSize;
    renderBrowse();
    $('grid').children[firstNew]?.querySelector('h3 a')?.focus();
  });

  const editorialOnly = route === 'reader' && params.has('nota');
  const [owned, reports, editions, coverage] = await Promise.allSettled([
    fetchJson('editorial.json').then(editorialItems),
    fetchJson('reports.json').then(editorialItems),
    fetchJson('editions.json').then(editorialItems),
    editorialOnly ? [] : fetchJson('news.json').then(externalItems)
  ]);
  state.editorialFailed = owned.status === 'rejected' || reports.status === 'rejected';
  state.editionFailed = editions.status === 'rejected';
  state.coverageFailed = coverage.status === 'rejected';
  state.failed = state.editorialFailed && state.editionFailed && state.coverageFailed;
  state.incomplete = state.editorialFailed || state.editionFailed || state.coverageFailed;
  state.items = [
    ...(owned.value || []), ...(reports.value || []), ...(editions.value || []),
    ...(coverage.value || [])
  ].sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
  state.loaded = true;
  if (route === 'reader') renderReader();
  else {
    renderFilters();
    renderBrowse();
  }
}

start();
