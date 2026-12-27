# strokeload (Python)

CLI and preprocessing module for **strokeload**: it normalizes a user's SVG, estimates the lengths of its strokes and generates the `manifest.json` consumed by the React component, or a self-contained HTML/CSS fragment for reports.

```bash
pip install strokeload
strokeload normalize logo.svg -o logo.manifest.json
strokeload report logo.svg -o loader.html --variant stroke-draw
```

Sanitization is **on by default**: it removes `<script>` and other dangerous elements, `on*` attributes at any level (including the `<svg>` root), `javascript:`/`vbscript:`/`data:text/html` values in any attribute, and dangerous CSS in `style` (`url(javascript:…)`, `expression(…)`). To turn it off explicitly: `--no-sanitize`.

Full documentation lives in the monorepo root `README.md`.

MIT © Gerardo González Ramírez (DeveloperSpace)
