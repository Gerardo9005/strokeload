/**
 * @strokeload/core — núcleo lógico agnóstico de framework de Strokeload.
 *
 * Contiene lo que todos los adaptadores (React, Vue y Svelte)
 * comparten: resolución de la entrada SVG, sanitización, geometría
 * del líquido y la máquina de estados del cubo — y, desde la v0.3.0,
 * también las hojas CSS de animación (./styles.css). El contrato
 * de datos vive en @strokeload/core-schema; aquí vive el comportamiento.
 * Nada de este paquete asume un framework ni un DOM global: lo que
 * necesita DOM entra por adaptador inyectado o por interfaces
 * estructurales que los elementos reales del llamador cumplen.
 */
export {
  faceToMarkup,
  resolveSvgContent,
} from "./normalizeInput";
export type {
  ResolvedSvgContent,
  ResolveSvgContentInput,
} from "./normalizeInput";
export {
  createBrowserSvgDomAdapter,
  sanitizeSvgMarkup,
  sanitizeSvgWithDom,
} from "./sanitizeSvg";
export type {
  SvgAttributeLike,
  SvgDomAdapter,
  SvgElementLike,
} from "./sanitizeSvg";
export {
  CLOSED_SHAPE_TAGS,
  DEFAULT_VIEWBOX,
  accumulatedTransform,
  boundsCoverViewBox,
  elementBoundsInViewBoxSpace,
  hasEffectiveStroke,
  isClosedGeometryElement,
  isClosedPathData,
  liquidLevel,
  parseViewBox,
  pathDataBounds,
  wavePathData,
} from "./liquidGeometry";
export type {
  Bounds,
  GeometryElementLike,
  LiquidLevel,
  MatrixLike,
  StrokeInspectableElement,
  ViewBox,
  WaveGeometry,
} from "./liquidGeometry";
export { createSeededRng } from "./cube/prng";
export { DEFAULT_CUBE_SEQUENCE, nextCubeStep } from "./cube/sequence";
