import type { StrokeManifest } from "@strokeload/core-schema";
import type { SpinLoaderProps } from "../types";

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
  props: Pick<SpinLoaderProps, "manifest" | "svgString" | "children">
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
