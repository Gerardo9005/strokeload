export type StrokeVariant =
  | "stroke-reveal"
  | "stroke-draw"
  | "liquid-fill"
  | "cube-faces"
  | "stroke-color";

export type CubeDirection = "initial" | "right" | "left" | "up" | "down";
export type SpinMode = "indeterminate" | "progress";

export interface StrokeColors {
  fill?: string;
  stroke?: string;
  strokeAlt?: string;
  liquid?: string;
  background?: string;
}

export interface StrokeManifestPath {
  id: string;
  d: string;
  length: number;
  hasStroke: boolean;
  hasFill: boolean;
}

export interface StrokeManifest {
  version: "1.0.0";
  viewBox: string;
  aspectRatio: number;
  hasTextNodes: boolean;
  warnings: string[];
  paths: StrokeManifestPath[];
  svgMarkup?: string;
}

export interface CubeConfig {
  faces: Array<string | StrokeManifest>;
  sequence?: CubeDirection[];
  mode?: "sequence" | "random";
  seed?: number;
  avoidImmediateReverse?: boolean;
}

/**
 * Opciones del loader agnósticas de framework (las consumen React hoy
 * y los futuros adaptadores Vue/Svelte sin reescribir el núcleo).
 * Lo específico de cada framework (children, className, nodos) vive
 * en el paquete de ese framework, no aquí.
 */
export interface StrokeLoaderOptions {
  variant: StrokeVariant;
  mode?: SpinMode;
  progress?: number;
  size?: number | string;
  speedMs?: number;
  colors?: StrokeColors;
  cube?: CubeConfig;
  respectReducedMotion?: boolean;
  ariaLabel?: string;
  /** Grosor del trazo aplicado a cada elemento animable (unidades SVG). */
  strokeWidth?: number;
  /**
   * Retraso entre trazos consecutivos, en milisegundos (mismo criterio
   * que `speedMs`): el trazo i arranca con `animation-delay = i * stagger`.
   */
  stagger?: number;
  /** Función de temporización CSS de las animaciones de trazo (p. ej. "ease-in-out", "cubic-bezier(...)"). */
  easing?: string;
  /**
   * P1: por defecto `true` — se respetan los colores originales del SVG y
   * `colors` solo sobrescribe las propiedades pasadas explícitamente.
   * Con `false` se impone la paleta completa de la librería.
   */
  preserveColors?: boolean;
  /**
   * P2: sanitización del markup inyectado, activa por defecto (`true`).
   * Solo se desactiva con un `false` explícito.
   */
  sanitize?: boolean;
}
