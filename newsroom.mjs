import { articleFile, categories, fetchJson, isArticleId, limits, readArticle } from './editorial.mjs';
import { articleBody, cover, el, fullDate, store } from './interface.mjs';

const draftKey = 'pp-editorial-draft';
const labels = {
  es: {
    title: 'Redacción', description: 'Escribe un artículo, revisa cómo se verá y exporta el archivo para publicarlo.',
    publication: 'Cómo publicar', instructions: 'Guarda el JSON y ejecuta node publish.mjs seguido de la ruta del archivo. Sube editorial.json al repositorio de PixelPulse para que todos puedan leerlo.',
    draft: 'Guardar borrador', preview: 'Vista previa', export: 'Exportar artículo (JSON)', new: 'Nuevo artículo',
    open: 'Editar artículo publicado', choose: 'Selecciona un artículo', edit: 'Abrir',
    headline: 'Título', summary: 'Resumen', body: 'Contenido', help: 'Separa los párrafos con una línea en blanco. Escribe ## antes de un subtítulo.',
    category: 'Categoría', lang: 'Idioma', author: 'Autoría', image: 'Imagen de portada (opcional)',
    imageHelp: 'Usa una URL HTTPS o una ruta como assets/portada.webp.',
    alt: 'Texto alternativo de la imagen', featured: 'Mostrar como nota principal', close: 'Cerrar vista previa',
    stored: 'Borrador guardado en este navegador.', failed: 'El navegador no pudo guardar el borrador.',
    downloaded: 'Archivo exportado. Para publicarlo, sigue los pasos de «Cómo publicar».',
    invalid: 'Completa el título, el resumen, el contenido y la autoría.',
    invalidImage: 'Revisa la ruta de la imagen de portada y añade su texto alternativo.',
    discard: '¿Descartar los cambios que aún no guardaste?',
    unavailable: 'No se pudieron cargar los artículos publicados. Puedes seguir escribiendo.',
    defaultAuthor: 'Redacción PixelPulse'
  },
  en: {
    title: 'Newsroom', description: 'Write an article, preview the layout and export the file for publication.',
    publication: 'How to publish', instructions: 'Save the JSON and run node publish.mjs followed by the file path. Push editorial.json to the PixelPulse repository to make it available to readers.',
    draft: 'Save draft', preview: 'Preview', export: 'Export article (JSON)', new: 'New article',
    open: 'Edit a published article', choose: 'Select an article', edit: 'Open',
    headline: 'Title', summary: 'Summary', body: 'Content', help: 'Leave a blank line between paragraphs. Start a subheading with ##.',
    category: 'Category', lang: 'Language', author: 'Byline', image: 'Cover image (optional)',
    imageHelp: 'Use an HTTPS URL or a path like assets/cover.webp.',
    alt: 'Cover image alternative text', featured: 'Show as the lead story', close: 'Close preview',
    stored: 'Draft saved in this browser.', failed: 'Your browser could not save the draft.',
    downloaded: 'File exported. Follow the steps under “How to publish” to make it public.',
    invalid: 'Enter a title, summary, content and byline.',
    invalidImage: 'Check the cover image path and provide alternative text.',
    discard: 'Discard unsaved changes?',
    unavailable: 'Published articles could not be loaded. You can keep writing.',
    defaultAuthor: 'PixelPulse Newsroom'
  }
};

export function mountEditor(container, language, back, translateCategory) {
  const t = (key) => labels[language][key];
  const fields = {};
  const empty = { title: '', summary: '', body: '', author: t('defaultAuthor'), image: '', imageAlt: '',
    lang: language, cats: [categories[0]], featured: false, id: '', date: '' };
  let current = empty;
  let dirty = false;
  const published = new Map();

  function control(key, label, tag, attributes, children = [], help = '') {
    fields[key] = el(tag, { id: 'editor-' + key, ...attributes }, ...children);
    if (help) fields[key].setAttribute('aria-describedby', 'hint-' + key);
    return el('label', { class: 'form-field' }, el('span', { text: t(label) }), fields[key],
      help ? el('small', { id: 'hint-' + key, text: t(help) }) : null);
  }

  const status = el('p', { class: 'editor-status', role: 'status' });
  const publishedSelect = el('select', { id: 'published-articles', disabled: true }, el('option', { value: '', text: t('choose') }));
  const openButton = el('button', { type: 'button', class: 'btn outline', disabled: true, text: t('edit'), on: { click: () => {
    if (published.has(publishedSelect.value) && canReplace()) load(published.get(publishedSelect.value));
  } } });
  publishedSelect.addEventListener('change', () => { openButton.disabled = !publishedSelect.value; });

  const form = el('form', { class: 'editor-form' },
    control('title', 'headline', 'input', { required: true, maxlength: limits.title }),
    control('summary', 'summary', 'textarea', { required: true, maxlength: limits.summary, rows: 3 }),
    control('body', 'body', 'textarea', { required: true, maxlength: limits.body, rows: 12 }, [], 'help'),
    el('div', { class: 'form-row' },
      control('category', 'category', 'select', {}, categories.map((category) => el('option', { value: category, text: translateCategory(category) }))),
      control('lang', 'lang', 'select', {}, [el('option', { value: 'es', text: 'Español' }), el('option', { value: 'en', text: 'English' })])),
    control('author', 'author', 'input', { required: true, maxlength: limits.author }),
    el('div', { class: 'form-row' },
      control('image', 'image', 'input', { maxlength: limits.image }, [], 'imageHelp'),
      control('imageAlt', 'alt', 'input', { maxlength: limits.imageAlt })),
    el('label', { class: 'check-field' }, (fields.featured = el('input', { type: 'checkbox' })), t('featured')),
    el('div', { class: 'editor-actions' },
      el('button', { type: 'button', class: 'btn primary', text: t('draft'), on: { click: saveDraft } }),
      el('button', { type: 'button', class: 'btn outline', text: t('preview'), on: { click: showPreview } }),
      el('button', { type: 'submit', class: 'btn outline', text: t('export') })),
    status
  );
  form.addEventListener('input', () => { dirty = true; status.textContent = ''; });
  form.addEventListener('submit', (event) => { event.preventDefault(); exportArticle(); });

  const previewContent = el('article', { class: 'reader' });
  const dialog = el('dialog', { class: 'preview-dialog', 'aria-label': t('preview') },
    el('form', { method: 'dialog', class: 'preview-controls' }, el('button', { class: 'btn outline', autofocus: true, text: t('close') })),
    previewContent);

  container.replaceChildren(back, el('section', { class: 'editor' },
    el('h1', { text: t('title') }), el('p', { class: 'editor-intro', text: t('description') }),
    el('details', { class: 'publication' }, el('summary', { text: t('publication') }), el('p', { text: t('instructions') })),
    el('div', { class: 'editor-tools' },
      el('div', {}, el('label', { for: 'published-articles', text: t('open') }),
        el('div', { class: 'editor-picker' }, publishedSelect, openButton)),
      el('button', { type: 'button', class: 'btn outline', text: t('new'), on: { click: () => {
        if (canReplace()) { load(empty); fields.title.focus(); }
      } } })),
    form, dialog
  ));
  load({ ...empty, ...store.read(draftKey, {}) });

  fetchJson('editorial.json').then((data) => {
    for (const article of data.items.map(readArticle).filter(Boolean)) {
      published.set(article.id, article);
      publishedSelect.append(el('option', { value: article.id, text: article.title }));
    }
    publishedSelect.disabled = !published.size;
  }).catch(() => {
    publishedSelect.closest('.editor-picker').after(el('p', { class: 'credit', text: t('unavailable') }));
  });

  function canReplace() {
    return !dirty || window.confirm(t('discard'));
  }

  function load(article) {
    current = article;
    for (const key of ['title', 'summary', 'body', 'author', 'image', 'imageAlt', 'lang']) fields[key].value = article[key] || '';
    fields.category.value = article.cats?.[0] || categories[0];
    fields.featured.checked = article.featured === true;
    publishedSelect.value = published.has(article.id) ? article.id : '';
    openButton.disabled = !publishedSelect.value;
    dirty = false;
    status.textContent = '';
  }

  function formValues() {
    const values = Object.fromEntries(['title', 'summary', 'body', 'author', 'image', 'imageAlt', 'lang']
      .map((key) => [key, fields[key].value.trim()]));
    const mainCategory = fields.category.value;
    const cats = mainCategory === current.cats?.[0] ? current.cats : [mainCategory];
    return { ...values, id: current.id, date: current.date, cats, featured: fields.featured.checked };
  }

  function saveDraft() {
    const stored = store.write(draftKey, formValues());
    if (stored) dirty = false;
    status.textContent = t(stored ? 'stored' : 'failed');
  }

  function validatedArticle() {
    if (!form.reportValidity()) return null;
    const values = formValues();
    if (!isArticleId(values.id)) {
      const slug = values.title.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
        .replace(/[^a-z0-9]+/g, '-').slice(0, 70).replace(/^-|-$/g, '') || 'nota';
      const suffix = Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => byte.toString(16).padStart(2, '0')).join('');
      values.id = slug + '-' + suffix;
    }
    values.date ||= new Date().toISOString();
    const article = readArticle(values);
    if (!article) {
      status.textContent = values.title && values.summary && values.body && values.author ? t('invalidImage') : t('invalid');
      return null;
    }
    return article;
  }

  function showPreview() {
    const article = validatedArticle();
    if (!article) return;
    previewContent.lang = article.lang;
    previewContent.replaceChildren(el('h1', { text: article.title }),
      el('div', { class: 'reader-meta' }, el('p', { class: 'meta' },
        el('span', { class: 'category', text: translateCategory(article.cats[0]) }),
        el('time', { datetime: article.date, text: fullDate(article.date, language) })),
        el('span', { text: article.author })),
      article.image ? cover(article, 'reader-cover', article.imageAlt, 'eager') : null,
      el('p', { class: 'lead', text: article.summary }), articleBody(article.body));
    dialog.showModal();
  }

  function exportArticle() {
    const article = validatedArticle();
    if (!article) return;
    current = article;
    const stored = store.write(draftKey, article);
    if (stored) dirty = false;
    const url = URL.createObjectURL(new Blob([articleFile([article])], { type: 'application/json' }));
    const link = el('a', { href: url, download: article.id + '.json' });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    status.textContent = t('downloaded') + (stored ? '' : ' ' + t('failed'));
  }
}
