# strokeload (Python)

CLI y módulo de preprocesamiento de **strokeload**: normaliza un SVG de usuario, estima las longitudes de sus trazos y genera el `manifest.json` que consume el componente React, o un fragmento HTML/CSS autocontenido para reportes.

```bash
pip install -e .
strokeload normalize logo.svg -o logo.manifest.json
strokeload report logo.svg -o loader.html --variant stroke-draw
```

La sanitización está **activa por defecto** (elimina `<script>` y otros elementos peligrosos, atributos `on*` en cualquier nivel —incluida la raíz `<svg>`—, valores `javascript:`/`vbscript:`/`data:text/html` en cualquier atributo y CSS peligroso en `style` (`url(javascript:…)`, `expression(…)`)). Para desactivarla explícitamente: `--no-sanitize`.

La documentación completa está en el `README.md` de la raíz del monorepo.
