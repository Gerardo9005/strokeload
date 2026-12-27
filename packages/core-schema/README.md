# @strokeload/core-schema

Framework-agnostic data contract for **Strokeload**: the TypeScript types, the `manifest.json` JSON Schema and the presets shared by every Strokeload runtime and by the Python generator.

Part of the [Strokeload](https://github.com/Gerardo9005/strokeload) monorepo — a library that turns **your own SVG** into an animated loader.

## Install

```bash
npm install @strokeload/core-schema
```

## What it defines

- `StrokeLoaderOptions` — the full option surface (variant, mode, size, speed, colors, progress, cube config…)
- `StrokeManifest` — the contract the Python CLI (`strokeload` on PyPI) generates and runtimes consume
- `manifest.schema.json` — JSON Schema for validating manifests
- `presets.json` — shared animation presets

MIT © Gerardo González Ramírez (DeveloperSpace)
