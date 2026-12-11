import { imageUrl } from './editorial.mjs';

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'text') node.textContent = value;
    else if (key === 'on') {
      for (const [event, handler] of Object.entries(value)) node.addEventListener(event, handler);
    } else if (value !== false && value != null) node.setAttribute(key, value);
  }
  node.append(...children.filter((child) => child != null && child !== false));
  return node;
}

const icons = {
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H5m6 6-6-6 6-6"/>',
  bookmark: '<path d="M6 4h12v16l-6-4-6 4z"/>',
  link: '<path d="m10 14 4-4m-6.5 5.5-1 1a3 3 0 0 0 4.2 4.2l3-3a3 3 0 0 0 0-4.2m2.8-5 1-1a3 3 0 0 0-4.2-4.2l-3 3a3 3 0 0 0 0 4.2"/>',
  moon: '<path d="M20.5 14A8.5 8.5 0 0 1 10 3.5 8.5 8.5 0 1 0 20.5 14Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>'
};

export function icon(name) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  node.setAttribute('viewBox', '0 0 24 24');
  node.setAttribute('aria-hidden', 'true');
  node.innerHTML = icons[name];
  return node;
}

export const store = {
  read(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch (error) {
      return fallback;
    }
  },
  write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      return false;
    }
  }
};

export function cover(item, className, alt = '', loading = 'lazy') {
  const src = imageUrl(item.image);
  const box = el('div', { class: className, 'data-category': item.cats[0] || 'general' });
  if (src) {
    const img = el('img', { src, alt, loading, decoding: 'async', referrerpolicy: 'no-referrer' });
    img.addEventListener('error', () => img.remove());
    box.append(img);
  }
  return box;
}

export function articleBody(body) {
  const blocks = body.trim().split(/\r?\n[ \t]*\r?\n/);
  return el('div', { class: 'article-body' }, ...blocks.flatMap((block) => {
    const [line, ...rest] = block.trim().split(/\r?\n/);
    if (!line) return [];
    if (line.startsWith('## ') && line.slice(3).trim()) {
      return [
        el('h2', { text: line.slice(3).trim() }),
        rest.length ? el('p', { text: rest.join('\n') }) : null
      ];
    }
    return [el('p', { text: block.trim() })];
  }));
}

export function fullDate(value, language) {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'America/Bogota' }).format(date)
    : '';
}
