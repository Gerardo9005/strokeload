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

MIT © Gerardo González Ramírez (DeveloperSpace)
