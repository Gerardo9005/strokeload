# @strokeload/core

Framework-agnostic logic core for **Strokeload**: the shared behavior behind every framework adapter, with no framework and no global DOM assumed.

Part of the [Strokeload](https://github.com/Gerardo9005/strokeload) monorepo. The data contract lives in `@strokeload/core-schema`; this package is the behavior that consumes it.

## What it contains

- **Input resolution** (`resolveSvgContent`, `faceToMarkup`): turns a manifest or a raw SVG string into injectable markup plus per-element stroke lengths.
- **Sanitization** (`sanitizeSvgMarkup`): the same dangerous-tag / event-attribute / dangerous-scheme rules as the Python CLI. Parsing and serialization need a real DOM, so they enter through an injectable `SvgDomAdapter`; without one, the browser adapter is used when the environment provides `DOMParser`/`XMLSerializer` (detected, never assumed) and SSR yields `null` instead of injecting unsanitized markup.
- **Liquid geometry**: viewBox parsing, the closable-silhouette criterion (P3), path-data bounds, backdrop-plate detection (≥98% of the viewBox), the traveling-wave path, exact progress levels, accumulated transforms and effective-stroke detection. Browser measurement (`getCTM`, `getBBox`) is received through structural interfaces that real SVG elements satisfy — the core calculates, the caller's browser measures.
- **Cube state machine** (`nextCubeStep`, `DEFAULT_CUBE_SEQUENCE`, `createSeededRng`): sequence mode and seeded-random mode with immediate-reverse avoidance, as a pure step function.
- **Shared styles** (`@strokeload/core/styles.css`): the CSS animation sheets for every variant live here since v0.3.0 — one source that all adapters import, so the loaders look and move identically in every framework.

## Who consumes it

`@strokeload/react-spinloaders`, `@strokeload/vue` and `@strokeload/svelte` — every framework renders the same loaders from the same logic and the same stylesheets.

You normally don't install this package directly — it arrives as a dependency of the adapter you use.

MIT © Gerardo González Ramírez (DeveloperSpace)
