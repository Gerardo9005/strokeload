import type { Snippet } from "svelte";
import type {
  StrokeLoaderOptions,
  StrokeManifest,
} from "@strokeload/core-schema";

/**
 * Props del adaptador Svelte: las mismas opciones agnósticas del
 * contrato (@strokeload/core-schema) que consume el adaptador React,
 * más la entrada (manifest | svgString) y className. El contenido
 * propio ya renderizado entra por el snippet `children`, equivalente
 * a los `children` de React y al slot por defecto de Vue.
 */
export interface SpinLoaderProps extends StrokeLoaderOptions {
  manifest?: StrokeManifest;
  svgString?: string;
  className?: string;
  children?: Snippet;
}
