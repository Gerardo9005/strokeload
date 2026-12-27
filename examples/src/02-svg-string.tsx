/**
 * Ejemplo (b): loader desde el texto crudo de un SVG (`svgString`).
 * El componente lo sanitiza por defecto antes de inyectarlo y mide cada
 * trazo en el navegador al montar.
 */
import { SpinLoader } from "@strokeload/react-spinloaders";

const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <path d="M10 50 L90 50" stroke="#00F2FE" stroke-width="6" fill="none" stroke-linecap="round"/>
</svg>`;

export function SvgStringLoader() {
  return (
    <SpinLoader
      svgString={LOGO_SVG}
      variant="stroke-reveal"
      size={64}
      speedMs={1600}
      strokeWidth={6}
      stagger={120}
      easing="ease-in-out"
      ariaLabel="Cargando"
    />
  );
}
