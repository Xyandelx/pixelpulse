# PixelPulse

Revista de videojuegos con notas originales, ediciones automáticas, un lector interno y una redacción que funciona en el navegador. El sitio es estático y se puede alojar en GitHub Pages.

## Vista local

Con Python 3, ejecuta `python -m http.server 8000` en la carpeta del proyecto y abre `http://localhost:8000`. La portada lee las notas propias de `editorial.json` y la cobertura de medios de `news.json`. Los artículos propios tienen enlaces directos como `?nota=como-elegir-tu-proximo-videojuego`.

## Crear y publicar un artículo

1. Abre **Redacción** en la cabecera. Completa el título, resumen, contenido, autoría, categoría e idioma. Escribe `## ` al inicio de una línea para crear un subtítulo. Si incluyes una portada, añade su texto alternativo.
2. **Guardar borrador** conserva la nota en tu navegador. **Vista previa** muestra cómo se verá al leerla.
3. Pulsa **Exportar artículo (JSON)**. Con Node.js instalado, ejecuta `node publish.mjs "ruta/al-archivo-exportado.json"` desde el proyecto. El comando agrega la nota a `editorial.json` o actualiza el artículo con el mismo identificador.
4. Si usas una portada local, guarda también la imagen dentro de `assets/`. Sube los cambios de `editorial.json` y la portada al repositorio. Una vez que GitHub Pages despliegue la rama, el enlace de la nota estará disponible para todos.

Para corregir una nota existente, elígela en **Editar artículo publicado**, ábrela y repite la exportación. **Mostrar como nota principal** sustituye la selección anterior al ejecutar el comando de publicación.

## Alojamiento y cobertura

En **Settings → Pages → Build and deployment → Source** elige **GitHub Actions**. El flujo **Actualizar y publicar PixelPulse** se ejecuta cada hora, al subir cambios a `main` o al pulsar **Run workflow**. Las tarjetas de cobertura muestran en PixelPulse el resumen disponible y el medio de origen.

Cada ejecución reúne hasta cinco titulares de medios distintos publicados en las últimas 24 horas. Con ellos arma una edición en español y otra en inglés si existen fuentes recientes para cada idioma. Las ediciones del día se mantienen en el mismo enlace, usan la fecha de Bogotá y atribuyen cada extracto a su medio. Si faltan titulares recientes, se conservan las ediciones publicadas.

`update_news.py` actualiza `news.json` y `editions.json`. El RSS y el sitemap incluyen las notas de `editorial.json` y las ediciones de `editions.json`. Para regenerar esos índices sin consultar los medios, define la URL pública en `SITE_URL` y ejecuta `python update_news.py --editorial-only`. Las pruebas del generador se ejecutan con `python -m unittest -v test_update_news`.
