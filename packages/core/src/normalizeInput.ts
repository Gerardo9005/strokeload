import type { StrokeManifest } from "@strokeload/core-schema";

/**
 * Resolución de la entrada SVG a contenido inyectable + longitudes.
 *
 * Vive en @strokeload/core (v0.2.0): es lógica pura sobre el contrato
 * (@strokeload/core-schema), sin framework y sin DOM. El tipo de entrada
 * es propio del núcleo — NO depende de las props de ningún adaptador:
 * `children` se acepta solo por compatibilidad del sitio de llamada y
 * no se usa (el markup de unos children lo renderiza el componente de
 * cada framework, no el núcleo).
 */
export interface ResolveSvgContentInput {
  manifest?: StrokeManifest | null;
  svgString?: string | null;
  children?: unknown;
}

export interface ResolvedSvgContent {
  /** Markup crudo a inyectar (la sanitización se aplica en el componente). */
  markup: string | null;
  /**
   * Longitudes por elemento animable, en orden documental (D8).
   * Solo viene del manifest; sin manifest queda vacío y el componente
   * mide cada elemento en el navegador con getTotalLength().
   * Nunca es una suma: cada entrada es la longitud de SU trazo.
   */
  lengths: number[];
}

export function resolveSvgContent(
  props: ResolveSvgContentInput
): ResolvedSvgContent {
  if (props.manifest) {
    return {
      markup: props.manifest.svgMarkup ?? null,
      lengths: props.manifest.paths.map((p) => p.length || 0),
    };
  }
  if (props.svgString) {
    return { markup: props.svgString, lengths: [] };
  }
  return { markup: null, lengths: [] };
}

export function faceToMarkup(face: string | StrokeManifest): string {
  return typeof face === "string" ? face : face.svgMarkup ?? "";
}
