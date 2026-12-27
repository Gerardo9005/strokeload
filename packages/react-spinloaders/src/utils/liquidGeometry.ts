/**
 * Geometría del líquido con silueta (D7, Fase 3) y criterio de fallback (P3).
 *
 * CRITERIO DE «SILUETA UTILIZABLE» (P3):
 * Un SVG tiene silueta utilizable para `liquid-fill` si contiene AL MENOS
 * un elemento geométrico cerrado, es decir:
 *   - un `<path>` cuyo `d` incluye un comando de cierre `Z`/`z`, o
 *   - una forma básica cerrada: `<circle>`, `<ellipse>`, `<rect>` o
 *     `<polygon>`.
 * NO cuentan como silueta: `<line>`, `<polyline>` ni paths abiertos
 * (sin `Z`): son trazos sin interior, no hay «recipiente» que llenar.
 * Sin silueta utilizable, el componente avisa por consola y cae a
 * `stroke-draw` en vez de mostrar el antiguo cuadrado con una ola.
 *
 * Nota sobre el manifest (Fase 1): las formas básicas convertidas ya
 * llegan como `d` — circle/ellipse/rect/polygon se convierten a paths
 * cerrados con `Z`, y line/polyline a paths abiertos — así que el mismo
 * criterio (buscar `Z` en los `d` del manifest) sirve para ambas fuentes.
 */

export interface ViewBox {
  minX: number;
  minY: number;
  width: number;
  height: number;
}

export const DEFAULT_VIEWBOX: ViewBox = {
  minX: 0,
  minY: 0,
  width: 100,
  height: 100,
};

/** Etiquetas de formas básicas cerradas (tienen interior llenable). */
export const CLOSED_SHAPE_TAGS = new Set([
  "circle",
  "ellipse",
  "rect",
  "polygon",
]);

/**
 * ¿El `d` de un path cierra su contorno? En datos de path, `Z`/`z` solo
 * puede ser el comando closepath (los números no contienen letras `z`).
 */
export function isClosedPathData(d: string | null | undefined): boolean {
  return !!d && /[zZ]/.test(d);
}

/** ¿Este elemento (por etiqueta y `d`) forma parte de una silueta cerrada? */
export function isClosedGeometryElement(
  tagName: string,
  d: string | null | undefined
): boolean {
  const tag = tagName.toLowerCase();
  if (CLOSED_SHAPE_TAGS.has(tag)) return true;
  if (tag === "path") return isClosedPathData(d);
  return false;
}

/** Parsea un viewBox ("minX minY w h", con espacios o comas) con respaldo. */
export function parseViewBox(
  value: string | null | undefined
): ViewBox {
  if (value) {
    const nums = value
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (
      nums.length === 4 &&
      nums.every((n) => Number.isFinite(n)) &&
      nums[2] > 0 &&
      nums[3] > 0
    ) {
      return { minX: nums[0], minY: nums[1], width: nums[2], height: nums[3] };
    }
  }
  return { ...DEFAULT_VIEWBOX };
}

/**
 * Transformada acumulada de un elemento respecto a la raíz del <svg>,
 * como atributo `transform="matrix(...)"` listo para un clon.
 *
 * Los logos exportados envuelven su geometría en
 * `<g transform="translate(...) scale(...)">`: clonar el elemento SIN
 * esa transformada deja el clipPath en las coordenadas crudas y el
 * líquido aparece desplazado (v0.1.2). La matriz relativa sale de los
 * CTM del navegador: rel = CTM(svg)⁻¹ · CTM(elemento) — el viewBox se
 * cancela y queda el paso de coordenadas locales del elemento a
 * coordenadas de usuario del <svg> raíz, que es el espacio en el que
 * vive el clipPath (clipPathUnits="userSpaceOnUse").
 *
 * Devuelve null si la matriz es la identidad (nada que aplicar) o si
 * getCTM no está disponible (jsdom, SSR): en ese caso el clon conserva
 * su `transform` propio copiado y el comportamiento anterior.
 */
export function accumulatedTransform(
  el: SVGElement,
  svg: SVGSVGElement
): string | null {
  try {
    const elCtm = (
      el as unknown as SVGGraphicsElement
    ).getCTM?.() as DOMMatrix | null | undefined;
    const svgCtm = (
      svg as unknown as SVGGraphicsElement
    ).getCTM?.() as DOMMatrix | null | undefined;
    if (!elCtm || !svgCtm) return null;
    const rel = svgCtm.inverse().multiply(elCtm);
    const { a, b, c, d, e, f } = rel;
    if (![a, b, c, d, e, f].every((n) => Number.isFinite(n))) return null;
    const EPS = 1e-9;
    if (
      Math.abs(a - 1) < EPS &&
      Math.abs(b) < EPS &&
      Math.abs(c) < EPS &&
      Math.abs(d - 1) < EPS &&
      Math.abs(e) < EPS &&
      Math.abs(f) < EPS
    ) {
      return null;
    }
    const fmt = (n: number) => String(Math.round(n * 1e6) / 1e6);
    return `matrix(${fmt(a)} ${fmt(b)} ${fmt(c)} ${fmt(d)} ${fmt(e)} ${fmt(f)})`;
  } catch {
    return null;
  }
}

export interface LiquidLevel {
  /** Y (en unidades del viewBox) de la superficie del líquido. */
  surfaceY: number;
  /** Altura del cuerpo del líquido desde la superficie hasta el fondo. */
  bodyHeight: number;
}

/**
 * Nivel del líquido para un progreso dado: la superficie queda a
 * `(100 - progress)%` de la altura contada desde arriba, y el cuerpo
 * ocupa el `progress%` inferior del viewBox.
 * progress=65, viewBox 0 0 100 100 -> surfaceY=35, bodyHeight=65.
 */
export function liquidLevel(vb: ViewBox, progress: number): LiquidLevel {
  const p = Math.max(0, Math.min(100, progress));
  const bodyHeight = (vb.height * p) / 100;
  return { surfaceY: vb.minY + vb.height - bodyHeight, bodyHeight };
}
