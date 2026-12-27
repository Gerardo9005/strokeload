/**
 * Ejemplo (a): loader desde un manifest generado por el CLI de Python.
 *
 * El manifest se generó con el propio CLI del proyecto:
 *   strokeload normalize fixtures/logo-single.svg -o examples/logo-single.manifest.json
 * y vive junto a estos ejemplos como `../logo-single.manifest.json`.
 */
import { SpinLoader } from "@strokeload/react-spinloaders";
import type { StrokeManifest } from "@strokeload/core-schema";
import manifestJson from "../logo-single.manifest.json";

// El JSON importado no trae los tipos literales del esquema; se valida
// contra el contrato al castearlo a StrokeManifest.
const manifest = manifestJson as unknown as StrokeManifest;

export function ManifestLoader() {
  return (
    <SpinLoader
      manifest={manifest}
      variant="stroke-draw"
      size={72}
      speedMs={1800}
      ariaLabel="Cargando módulo"
    />
  );
}
