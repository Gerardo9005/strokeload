import "@strokeload/core/styles.css";

export { default as SpinLoader } from "./SpinLoader.svelte";
// La lógica agnóstica vive en @strokeload/core desde la v0.2.0; estos
// re-exports mantienen la misma superficie pública que los demás
// adaptadores.
export {
  DEFAULT_CUBE_SEQUENCE,
  createSeededRng,
  isClosedGeometryElement,
  isClosedPathData,
  liquidLevel,
  nextCubeStep,
  parseViewBox,
  sanitizeSvgMarkup,
} from "@strokeload/core";
export type { LiquidLevel, ViewBox } from "@strokeload/core";
export type { SpinLoaderProps } from "./types";
export type {
  StrokeVariant,
  StrokeManifest,
  StrokeColors,
  StrokeLoaderOptions,
  SpinMode,
  CubeConfig,
  CubeDirection,
} from "@strokeload/core-schema";
