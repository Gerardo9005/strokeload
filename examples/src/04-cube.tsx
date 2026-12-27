/**
 * Ejemplo (d): cubo de 6 caras, primero con secuencia definida y
 * después con modo aleatorio reproducible (`seed`).
 * Las caras son markup SVG (strings) o manifests; aquí se reutiliza el
 * mismo logo en las caras para mantener el ejemplo autocontenido.
 */
import { SpinLoader } from "@strokeload/react-spinloaders";

const FACE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <path d="M10 50 L90 50" stroke="#00F2FE" stroke-width="6" fill="none" stroke-linecap="round"/>
</svg>`;

export function CubeSequenceLoader() {
  return (
    <SpinLoader
      variant="cube-faces"
      size={80}
      speedMs={1100}
      cube={{
        faces: [FACE],
        mode: "sequence",
        sequence: ["initial", "right", "up", "right", "down", "right"],
        avoidImmediateReverse: true,
      }}
      ariaLabel="Cargando cubo"
    />
  );
}

export function CubeRandomLoader() {
  return (
    <SpinLoader
      variant="cube-faces"
      size={80}
      speedMs={1100}
      cube={{ faces: [FACE], mode: "random", seed: 42, avoidImmediateReverse: true }}
      ariaLabel="Cargando cubo aleatorio"
    />
  );
}
