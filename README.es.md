# ModXigen

*[English](README.md)*

ModXigen convierte cualquier proyecto que ya use [Doxygen](https://www.doxygen.nl) en un sitio web de documentación
moderno. Lee los mismos comentarios y el mismo `Doxyfile`; no hay que cambiar nada. El resultado es una carpeta de
archivos estáticos que puedes publicar donde quieras.

- Página de inicio, árbol de archivos, referencia de la API y guías, con el código fuente enlazado a su documentación.
- Búsqueda, temas claro y oscuro, y diagramas dibujados al construir el sitio. Sin servidor, sin CDN y sin rastreo.
- Interfaz en español o en inglés, según `OUTPUT_LANGUAGE` en tu `Doxyfile`.

El análisis lo sigue haciendo Doxygen. ModXigen lo ejecuta sin modificarlo, lee su salida XML y sustituye las páginas.

## Empezar

Necesitas Docker. No hay una imagen publicada: se construye una vez.

```sh
git clone --branch main https://github.com/DanielChicoUGR/Modxigen.git
docker build -t modxigen Modxigen
```

Después, desde la raíz de un proyecto con un `Doxyfile`:

```sh
mkdir -p dist
docker run --rm -v "$PWD:/src:ro" -v "$PWD/dist:/dist" modxigen
```

El sitio queda en `dist/`. Hay que servirlo por HTTP, por ejemplo con `python3 -m http.server -d dist`.

El proyecto se monta en solo lectura. Los archivos de `dist/` son tuyos, no de root. ModXigen solo sustituye archivos que
haya escrito él: si en `dist/` hay otros que estorban, se detiene y dice cuáles.

## En tu construcción

Fija la versión con un commit de ModXigen, por ejemplo en un `Makefile`:

```make
MODXIGEN_COMMIT := <commit>

third_party/modxigen:
	git clone --branch main https://github.com/DanielChicoUGR/Modxigen.git $@
	git -C $@ checkout $(MODXIGEN_COMMIT)

.PHONY: docs
docs: third_party/modxigen
	docker build -q -t modxigen third_party/modxigen
	mkdir -p dist
	docker run --rm -v "$(CURDIR):/src:ro" -v "$(CURDIR)/dist:/dist" modxigen
```

Para cambiar de versión, cambia el commit y borra la carpeta. Añade `third_party/modxigen` a tu `.gitignore`. Si tu
`Doxyfile` tiene `INPUT = .`, añade `third_party` a `EXCLUDE`; si no, también se documentará ModXigen.

También puede ser un submódulo de git (`git submodule add -b main …`), pero solo de un repositorio que use SHA-256 como
este, creado con `git init --object-format=sha256`. En uno SHA-1, que es lo habitual, git se niega a añadirlo.

## En integración continua

GitHub Pages, con *Settings → Pages → Source* en *GitHub Actions*:

```yaml
name: Documentation
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  docs:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deploy.outputs.page_url }}
    steps:
      - uses: actions/checkout@v7
      - run: |
          git clone --branch main https://github.com/DanielChicoUGR/Modxigen.git /tmp/modxigen
          git -C /tmp/modxigen checkout <commit>
          docker build -t modxigen /tmp/modxigen
      - run: |
          mkdir -p dist
          docker run --rm -v "$PWD:/src:ro" -v "$PWD/dist:/dist" modxigen \
            --site "https://${{ github.repository_owner }}.github.io" \
            --base "/${{ github.event.repository.name }}/"
      - uses: actions/upload-pages-artifact@v5
        with:
          path: dist
      - id: deploy
        uses: actions/deploy-pages@v5
```

## Opciones

| Opción | Significado |
|---|---|
| `--doxyfile <archivo>` | Doxyfile que se usa. Por defecto, `Doxyfile` en la carpeta actual |
| `--out <carpeta>` | Dónde se escribe el sitio. Por defecto, `/dist` |
| `--base <ruta>` | Ruta desde la que se sirve el sitio, como `/mi-proyecto/` |
| `--site <url>` | Dirección desde la que se sirve, como `https://docs.example.com` |
| `--allow-warnings` | Publica aunque el Doxyfile active `WARN_AS_ERROR` y haya avisos |

Los avisos de Doxygen se muestran siempre. Si tu `Doxyfile` activa `WARN_AS_ERROR`, ModXigen falla con ellos y no publica.

Lo que Doxygen no puede expresar va en un `modxigen.json` opcional, junto al `Doxyfile`:

```json
{
  "site": "https://docs.example.com",
  "base": "/mi-proyecto/",
  "repository": "https://github.com/yo/mi-proyecto",
  "accent": "#0a7f5a",
  "links": [{ "label": "Blog", "href": "https://example.com/blog" }]
}
```

Todas las claves son opcionales. Los detalles están en [docs/usage.md](docs/usage.md) (en inglés): rutas, variables de
entorno, usuarios y errores.

## Límites

- No se usa el aspecto de Doxygen: los ajustes `HTML_*`, las cabeceras y hojas de estilo propias y `LAYOUT_FILE` no
  tienen efecto.
- Las direcciones de las páginas no son las del HTML de Doxygen, así que los enlaces antiguos dejan de servir.
- Doxygen se ejecuta dentro del contenedor. Solo ve la carpeta montada, y los programas de `INPUT_FILTER` o
  `FILE_VERSION_FILTER` tienen que existir en la imagen.
- Un `Doxyfile.in` con `@VARIABLES@` tiene que pasar antes por tu sistema de construcción.
- Se dibujan los diagramas de Graphviz. Los de PlantUML, Mermaid y Mscgen se muestran como código.
- La imagen solo se ha probado en x86-64.

## Desarrollo

[docs/architecture.md](docs/architecture.md) explica las partes. Con [Bun](https://bun.sh), Doxygen y Graphviz instalados:

```sh
bun install
bun test
bun bin/modxigen.ts --doxyfile tests/fixture/Doxyfile --out dist
bun run check:site dist   # enlaces rotos, ids repetidos y cosas así
```

Sin ellos, construye la imagen y prueba tus cambios sobre un proyecto montando el código encima:
`-v "$PWD/src:/app/src:ro"`.

## Licencia

[MIT](LICENSE). La imagen contiene además Doxygen, que es GPL-2.0 y se ejecuta como programa aparte y sin modificar, y
otros paquetes de Alpine Linux y npm con sus propias licencias.
