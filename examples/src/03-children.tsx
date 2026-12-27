/**
 * Ejemplo (c): loader con un componente SVG propio como `children`.
 * Los children son elementos React del propio usuario (no markup crudo):
 * no pasan por el sanitizador, pero sí reciben dash por trazo, stagger
 * y strokeWidth como el resto de entradas.
 */
import { SpinLoader } from "@strokeload/react-spinloaders";

function BrandMark() {
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">
      <circle cx="50" cy="50" r="38" fill="none" stroke="#00A599" strokeWidth="5" />
      <path d="M30 55 L45 70 L72 38" fill="none" stroke="#00F2FE" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

export function ChildrenLoader() {
  return (
    <SpinLoader variant="stroke-draw" size={80} speedMs={2000} ariaLabel="Cargando marca">
      <BrandMark />
    </SpinLoader>
  );
}
