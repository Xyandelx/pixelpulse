export const categories = ['pc', 'playstation', 'xbox', 'nintendo', 'mobile', 'esports', 'releases'];
export const limits = { title: 140, summary: 350, body: 40000, author: 80, image: 2048, imageAlt: 160 };
export const isArticleId = (value) => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 100;

export function imageUrl(value) {
  if (!value || typeof value !== 'string') return '';
  if (/^assets\/[a-z0-9_-]+\.(?:jpe?g|png|webp|avif)$/i.test(value)) return value;
  return webUrl(value, true);
}

export function webUrl(value, secure = false) {
  try {
    const url = new URL(value);
    if (url.username || url.password) return '';
    return (url.protocol === 'https:' || (!secure && url.protocol === 'http:')) ? url.href : '';
  } catch (error) {
    return '';
  }
}

export function readArticle(raw) {
  if (!raw || !isArticleId(raw.id) || !['es', 'en'].includes(raw.lang)) return null;
  if (!Array.isArray(raw.cats) || !raw.cats.every((cat) => categories.includes(cat))) return null;
  if (!raw.cats.length && raw.automated !== true) return null;
  if (typeof raw.date !== 'string' || !Number.isFinite(Date.parse(raw.date))) return null;

  const fields = {};
  for (const [key, limit] of Object.entries(limits)) {
    const value = raw[key] ?? '';
    if (typeof value !== 'string' || value.length > limit) return null;
    fields[key] = value.trim();
  }
  if (!fields.title || !fields.summary || !fields.body || !fields.author) return null;
  if (fields.image && (!imageUrl(fields.image) || !fields.imageAlt)) return null;

  const reference = raw.officialSource;
  const url = webUrl(reference?.url, true);
  const officialSource = url && typeof reference.title === 'string' && typeof reference.publisher === 'string'
    && typeof reference.date === 'string' && Number.isFinite(Date.parse(reference.date))
    ? { title: reference.title, publisher: reference.publisher, url, date: reference.date }
    : null;

  return {
    id: raw.id, ...fields, date: new Date(raw.date).toISOString(),
    lang: raw.lang, cats: [...new Set(raw.cats)], featured: raw.featured === true,
    ...(raw.automated === true ? { automated: true } : {}),
    ...(officialSource ? { officialSource } : {})
  };
}

export async function fetchJson(url) {
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

export function articleFile(items) {
  return JSON.stringify({ items }, null, 2) + '\n';
}
