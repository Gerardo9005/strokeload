# @strokeload/react-spinloaders

React component that turns **your own SVG** into an animated loader.

Part of the [Strokeload](https://github.com/Gerardo9005/strokeload) monorepo. Full documentation, examples and playground live in the main repository.

## Install

```bash
npm install @strokeload/react-spinloaders
```

## Quick start

```tsx
import { SpinLoader } from "@strokeload/react-spinloaders";
import "@strokeload/react-spinloaders/styles.css";

export function Loading() {
  return <SpinLoader svgString={mySvg} variant="stroke-draw" size={96} />;
}
```

Variants: `stroke-draw`, `stroke-reveal`, `liquid-fill` (clipped to your SVG's silhouette), `cube-faces` (6 faces) and `stroke-color`. Modes: indeterminate and real progress (0–100). SVG sanitization is on by default.

## Notes

- **Fill-only SVGs:** in the stroke variants (`stroke-draw`, `stroke-reveal`, `stroke-color`), any geometry element whose effective stroke is none — no `stroke` attribute, no inline `stroke` style, no inherited value — automatically receives the palette outline (`stroke: var(--sl-stroke)`, with `--sl-stroke-width` as its width when that variable is set) so the animation stays visible. Elements that define their own stroke are left untouched, and fills are never modified; this rule applies regardless of `preserveColors`.
- **Exported logos:** `width`/`height` attributes on your `<svg>` are fine — the loader sizes the injected SVG to its box with CSS — and `transform` attributes on wrapper `<g>` elements are honored: the Python generator bakes ancestor transforms into the manifest paths, and the React liquid-fill clip applies each element's accumulated transform.

MIT © Gerardo González Ramírez (DeveloperSpace)
