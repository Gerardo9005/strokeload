import type {
  StrokeLoaderOptions,
  StrokeManifest,
} from "@strokeload/core-schema";

/**
 * Props del adaptador Vue: las mismas opciones agnósticas del
 * contrato (@strokeload/core-schema) que consume el adaptador React,
 * más la entrada (manifest | svgString) y className. El contenido
 * propio ya renderizado entra por el slot por defecto, equivalente a
 * los `children` de React.
 */
export interface SpinLoaderProps extends StrokeLoaderOptions {
  manifest?: StrokeManifest;
  svgString?: string;
  className?: string;
}
