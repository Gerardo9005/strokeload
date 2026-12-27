export { SpinLoader } from "./SpinLoader";
// La lógica agnóstica vive en @strokeload/core desde la v0.2.0; estos
// re-exports mantienen intacta la API pública del paquete React.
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
