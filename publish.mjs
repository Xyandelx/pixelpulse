import { closeSync, existsSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { articleFile, readArticle } from './editorial.mjs';

const catalog = new URL('./editorial.json', import.meta.url);
const temp = new URL('./.editorial-' + process.pid + '.json', import.meta.url);
const lock = new URL('./.editorial-publish.lock', import.meta.url);
let lease;

function readArticles(file) {
  const data = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  if (!Array.isArray(data.items)) throw new Error('El archivo debe incluir una lista de artículos.');
  const items = data.items.map(readArticle);
  if (items.some((item) => !item)) throw new Error('El archivo contiene un artículo inválido.');
  if (new Set(items.map((item) => item.id)).size !== items.length) throw new Error('Hay identificadores duplicados.');
  return items;
}

try {
  const [file, extra] = process.argv.slice(2);
  if (!file || extra) throw new Error('Uso: node publish.mjs "ruta/al/articulo.json"');
  const incoming = readArticles(file);
  if (incoming.length !== 1) throw new Error('Exporta un solo artículo desde Redacción.');
  const [article] = incoming;
  if (article.image.startsWith('assets/') && !existsSync(new URL(article.image, import.meta.url))) {
    throw new Error('Añade la portada al proyecto antes de publicar: ' + article.image);
  }

  lease = openSync(lock, 'wx');
  const items = readArticles(catalog).filter((item) => item.id !== article.id);
  if (article.featured) items.forEach((item) => { item.featured = false; });
  items.push(article);
  items.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  writeFileSync(temp, articleFile(items), { flag: 'wx' });
  renameSync(temp, catalog);
  console.log('Artículo listo para desplegar: ?nota=' + article.id);
} catch (error) {
  console.error(lease == null && error.code === 'EEXIST' ? 'Ya hay otra publicación en curso.' : error.message);
  process.exitCode = 1;
} finally {
  if (lease != null) {
    closeSync(lease);
    rmSync(lock, { force: true });
    rmSync(temp, { force: true });
  }
}
