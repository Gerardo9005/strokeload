/**
 * Ejemplo (e): modo progreso determinado (0–100).
 * En trazos, cada trazo se detiene en su porcentaje de longitud; en
 * líquido, el nivel se detiene a la altura correspondiente dentro de
 * la silueta. La semántica accesible la pone el componente:
 * role="progressbar" con aria-valuenow.
 */
import { SpinLoader } from "@strokeload/react-spinloaders";

const SILUETA = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <path d="M50 8 L92 92 L8 92 Z" fill="none" stroke="#00F2FE" stroke-width="4"/>
</svg>`;

export function ProgressStrokeLoader({ progress }: { progress: number }) {
  return (
    <SpinLoader
      svgString={SILUETA}
      variant="stroke-draw"
      mode="progress"
      progress={progress}
      size={72}
      ariaLabel="Progreso de importación"
    />
  );
}

export function ProgressLiquidLoader({ progress }: { progress: number }) {
  return (
    <SpinLoader
      svgString={SILUETA}
      variant="liquid-fill"
      mode="progress"
      progress={progress}
      size={72}
      colors={{ liquid: "#00A599" }}
      ariaLabel="Progreso de llenado"
    />
  );
}
