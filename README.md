# PixelPulse

Revista de videojuegos con noticias redactadas automáticamente, notas manuales y un lector interno. El sitio es estático y se publica en GitHub Pages.

## Vista local

Con Python 3, ejecuta `python -m http.server 8000` en la carpeta del proyecto y abre `http://localhost:8000`. La portada lee las noticias automáticas de `reports.json` y las notas manuales de `editorial.json`. Todas tienen un enlace directo para leerlas completas en PixelPulse.

## Crear y publicar un artículo

1. Abre **Redacción** en la cabecera. Completa el título, resumen, contenido, autoría, categoría e idioma. Escribe `## ` al inicio de una línea para crear un subtítulo. Si incluyes una portada, añade su texto alternativo.
2. **Guardar borrador** conserva la nota en tu navegador. **Vista previa** muestra cómo se verá al leerla.
3. Pulsa **Exportar artículo (JSON)**. Con Node.js instalado, ejecuta `node publish.mjs "ruta/al-archivo-exportado.json"` desde el proyecto. El comando agrega la nota a `editorial.json` o actualiza el artículo con el mismo identificador.
4. Si usas una portada local, guarda también la imagen dentro de `assets/`. Sube los cambios de `editorial.json` y la portada al repositorio. Una vez que GitHub Pages despliegue la rama, el enlace de la nota estará disponible para todos.

Para corregir una nota existente, elígela en **Editar artículo publicado**, ábrela y repite la exportación. **Mostrar como nota principal** sustituye la selección anterior al ejecutar el comando de publicación.

## Alojamiento y cobertura

En **Settings → Pages → Build and deployment → Source** elige **GitHub Actions**. El flujo **Actualizar y publicar PixelPulse** se ejecuta cada hora, al subir cambios a `main` o al pulsar **Run workflow**.

Cada ejecución busca comunicados recientes de los canales oficiales de los juegos configurados en `write_reports.py`. Si encuentra un comunicado con suficiente información, un modelo ejecutado en GitHub Actions redacta y contrasta una noticia completa en español. El flujo publica hasta una noticia por ejecución, conserva la referencia original y evita repetir el mismo comunicado. Si el modelo falla o la nota no supera la comprobación, se conservan las noticias publicadas.

El modelo Qwen3-4B-Instruct se ejecuta con llama.cpp en el runner del repositorio. Las descargas se verifican con SHA-256 y se guardan en la caché de Actions. No hace falta configurar una clave de IA.

`update_news.py` actualiza la cobertura de medios de `news.json`, accesible desde el filtro **Medio**. El RSS y el sitemap incluyen los artículos de `editorial.json` y `reports.json`. Para regenerar esos índices, define la URL pública en `SITE_URL` y ejecuta `python update_news.py --editorial-only`. Prueba el generador con `python -m unittest -v test_update_news`.
