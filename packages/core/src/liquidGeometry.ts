/**
 * Geometría del líquido con silueta (D7, Fase 3) y criterio de fallback (P3).
 *
 * Vive en @strokeload/core (v0.2.0): es lógica agnóstica de framework.
 * Lo puro (parseo de viewBox, bounds desde datos de path, ola, nivel,
 * criterio de silueta) no toca ningún DOM. Lo que necesita medición del
 * navegador (getCTM, getBBox, atributos) NO usa tipos ni globales del
 * DOM: recibe elementos que cumplen interfaces estructurales mínimas
 * (`GeometryElementLike`, `StrokeInspectableElement`) que el adaptador
 * de cada framework satisface con sus elementos reales — la medición
 * la hace el navegador del llamador, el núcleo solo calcula con ella.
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

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Matriz 2D afín vista estructuralmente (un DOMMatrix la cumple). */
export interface MatrixLike {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
  inverse(): MatrixLike;
  multiply(other: MatrixLike): MatrixLike;
}

interface Matrix2D {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

/**
 * Elemento medible visto estructuralmente: etiqueta, atributos y — si
 * el entorno los provee — getCTM/getBBox. Un SVGElement/SVGGraphicsElement
 * real lo cumple; en entornos sin layout (jsdom, SSR) getCTM/getBBox
 * pueden faltar o devolver null y las funciones degradan con gracia.
 */
export interface GeometryElementLike {
  tagName: string;
  getAttribute(name: string): string | null;
  getCTM?: (() => MatrixLike | null) | undefined;
  getBBox?:
    | (() => { x: number; y: number; width: number; height: number })
    | undefined;
}

/**
 * Matriz acumulada CRUDA de un elemento respecto a la raíz del <svg>
 * (CTM(svg)⁻¹ · CTM(elemento)), o null si getCTM no está disponible
 * (jsdom, SSR) o la matriz no es finita. A diferencia de
 * accumulatedTransform, la identidad NO se descarta: quien la usa para
 * calcular bounds la necesita tal cual.
 */
function relativeMatrix(
  el: GeometryElementLike,
  svg: GeometryElementLike
): Matrix2D | null {
  try {
    const elCtm = el.getCTM?.() ?? null;
    const svgCtm = svg.getCTM?.() ?? null;
    if (!elCtm || !svgCtm) return null;
    const rel = svgCtm.inverse().multiply(elCtm);
    const { a, b, c, d, e, f } = rel;
    if (![a, b, c, d, e, f].every((n) => Number.isFinite(n))) return null;
    return { a, b, c, d, e, f };
  } catch {
    return null;
  }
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
  el: GeometryElementLike,
  svg: GeometryElementLike
): string | null {
  const rel = relativeMatrix(el, svg);
  if (!rel) return null;
  {
    const { a, b, c, d, e, f } = rel;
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
  }
}

/**
 * Bounds de un `d` de path: extremos y puntos de control de todos los
 * segmentos (absolutos y relativos). Es una cota CONSERVADORA (los
 * puntos de control de las curvas pueden salirse de la curva real),
 * exacta para los paths que salen de convertir rects y polígonos
 * (solo esquinas). Sirve para detectar la PLACA DE FONDO en la ruta de
 * manifest, donde la geometría ya viene horneada en los `d`.
 * Devuelve null si el `d` no aporta ningún punto.
 */
export function pathDataBounds(d: string | null | undefined): Bounds | null {
  if (!d) return null;
  const tokens = d.match(/[MLHVCSQTAZmlhvcsqtaz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g);
  if (!tokens) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let cmd = "";
  let i = 0;
  const isCmd = (t: string) => /^[A-Za-z]$/.test(t);
  const num = () => (i < tokens.length && !isCmd(tokens[i]) ? Number(tokens[i++]) : NaN);
  const add = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };
  while (i < tokens.length) {
    if (isCmd(tokens[i])) {
      cmd = tokens[i++];
      if (cmd === "Z" || cmd === "z") {
        cx = sx;
        cy = sy;
        cmd = "";
      }
      continue;
    }
    if (!cmd) break;
    const rel = cmd === cmd.toLowerCase();
    const up = cmd.toUpperCase();
    const ox = rel ? cx : 0;
    const oy = rel ? cy : 0;
    switch (up) {
      case "M": {
        const x = num() + ox;
        const y = num() + oy;
        cx = x;
        cy = y;
        sx = x;
        sy = y;
        add(x, y);
        cmd = rel ? "l" : "L"; // pares extra de M son L implícitos
        break;
      }
      case "L": {
        cx = num() + ox;
        cy = num() + oy;
        add(cx, cy);
        break;
      }
      case "H": {
        cx = num() + ox;
        add(cx, cy);
        break;
      }
      case "V": {
        cy = num() + oy;
        add(cx, cy);
        break;
      }
      case "C": {
        add(num() + ox, num() + oy);
        add(num() + ox, num() + oy);
        cx = num() + ox;
        cy = num() + oy;
        add(cx, cy);
        break;
      }
      case "S":
      case "Q": {
        add(num() + ox, num() + oy);
        cx = num() + ox;
        cy = num() + oy;
        add(cx, cy);
        break;
      }
      case "T": {
        cx = num() + ox;
        cy = num() + oy;
        add(cx, cy);
        break;
      }
      case "A": {
        num();
        num();
        num();
        num();
        num(); // rx ry rot large-arc sweep: no son coordenadas
        cx = num() + ox;
        cy = num() + oy;
        add(cx, cy);
        break;
      }
      default:
        i = tokens.length;
    }
  }
  if (minX === Infinity) return null;
  return { minX, minY, maxX, maxY };
}

/** ¿Los bounds cubren al menos `ratio` del ÁREA del viewBox (intersección)? */
export function boundsCoverViewBox(
  b: Bounds,
  vb: ViewBox,
  ratio = 0.98
): boolean {
  const iw = Math.max(
    0,
    Math.min(b.maxX, vb.minX + vb.width) - Math.max(b.minX, vb.minX)
  );
  const ih = Math.max(
    0,
    Math.min(b.maxY, vb.minY + vb.height) - Math.max(b.minY, vb.minY)
  );
  return (iw * ih) / (vb.width * vb.height) >= ratio;
}

/**
 * Bounds de un elemento expresados en el espacio del viewBox.
 *
 * Vía principal: getBBox() local + la matriz acumulada respecto a la
 * raíz (las 4 esquinas transformadas; con rotaciones es la envolvente
 * axis-aligned de la caja transformada, suficiente para el test de
 * cobertura de la placa). Degradación razonable si getBBox/getCTM no
 * están (jsdom): bounds desde los ATRIBUTOS de las formas básicas
 * (rect/circle/ellipse/polygon) en su espacio local, sin transformadas
 * de ancestros; para <path> sin getBBox no hay degradación (null).
 */
export function elementBoundsInViewBoxSpace(
  el: GeometryElementLike,
  svg: GeometryElementLike
): Bounds | null {
  try {
    const gb = el.getBBox?.() as
      | { x: number; y: number; width: number; height: number }
      | undefined;
    if (gb && Number.isFinite(gb.x + gb.y + gb.width + gb.height)) {
      const m = relativeMatrix(el, svg);
      const corners: Array<[number, number]> = [
        [gb.x, gb.y],
        [gb.x + gb.width, gb.y],
        [gb.x, gb.y + gb.height],
        [gb.x + gb.width, gb.y + gb.height],
      ].map(([x, y]) =>
        m
          ? [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]
          : [x, y]
      ) as Array<[number, number]>;
      const xs = corners.map((c) => c[0]);
      const ys = corners.map((c) => c[1]);
      return {
        minX: Math.min(...xs),
        minY: Math.min(...ys),
        maxX: Math.max(...xs),
        maxY: Math.max(...ys),
      };
    }
  } catch {
    // sigue la degradación por atributos
  }
  const tag = el.tagName.toLowerCase();
  const num = (name: string, def = 0): number => {
    const v = parseFloat(el.getAttribute(name) ?? "");
    return Number.isFinite(v) ? v : def;
  };
  if (tag === "rect") {
    const w = num("width", NaN);
    const h = num("height", NaN);
    if (!(w > 0) || !(h > 0)) return null;
    const x = num("x");
    const y = num("y");
    return { minX: x, minY: y, maxX: x + w, maxY: y + h };
  }
  if (tag === "circle") {
    const r = num("r", NaN);
    if (!(r > 0)) return null;
    const cx = num("cx");
    const cy = num("cy");
    return { minX: cx - r, minY: cy - r, maxX: cx + r, maxY: cy + r };
  }
  if (tag === "ellipse") {
    const rx = num("rx", NaN);
    const ry = num("ry", NaN);
    if (!(rx > 0) || !(ry > 0)) return null;
    const cx = num("cx");
    const cy = num("cy");
    return { minX: cx - rx, minY: cy - ry, maxX: cx + rx, maxY: cy + ry };
  }
  if (tag === "polygon" || tag === "polyline") {
    const pts = (el.getAttribute("points") ?? "")
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number)
      .filter((n) => Number.isFinite(n));
    if (pts.length < 2) return null;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let k = 0; k + 1 < pts.length; k += 2) {
      xs.push(pts[k]);
      ys.push(pts[k + 1]);
    }
    if (!xs.length) return null;
    return {
      minX: Math.min(...xs),
      minY: Math.min(...ys),
      maxX: Math.max(...xs),
      maxY: Math.max(...ys),
    };
  }
  return null;
}

export interface WaveGeometry {
  /** `d` del path de la ola (superficie ondulada + cierre hasta el fondo). */
  d: string;
  /** Periodo de la onda (= ancho del viewBox / 4): distancia del viaje en X. */
  period: number;
  /** Amplitud de las crestas (~2.5% del alto del viewBox). */
  amplitude: number;
}

/**
 * Ola VIAJERA (referencia de Gerardo, rediseño liquid-fill): un path
 * cuya superficie es una onda periódica Q + T… que cubre
 * 2× el ancho del viewBox + 1 periodo y se extiende hasta el fondo.
 * El patrón (cresta + valle) se repite cada `period`, así que animar
 * translateX de 0 a −period es un bucle SIN COSTURA. La superficie
 * media del path queda exactamente en `surfaceY` (las crestas suben
 * `amplitude` y los valles bajan lo mismo).
 */
export function wavePathData(vb: ViewBox, surfaceY: number): WaveGeometry {
  const period = vb.width / 4;
  const step = period / 2;
  const amplitude = Math.max(0.5, vb.height * 0.025);
  const x0 = vb.minX;
  const bottom = vb.minY + vb.height;
  // Q cubre el primer medio periodo; le siguen 17 T de medio periodo:
  // 18 medios periodos = 2×ancho + 1 periodo exactos.
  const steps = 18;
  const xEnd = x0 + steps * step;
  const n = (v: number) => String(Math.round(v * 10000) / 10000);
  let d =
    `M ${n(x0)} ${n(surfaceY)} ` +
    `Q ${n(x0 + step / 2)} ${n(surfaceY - amplitude)} ${n(x0 + step)} ${n(surfaceY)}`;
  for (let s = 2; s <= steps; s++) {
    d += ` T ${n(x0 + s * step)} ${n(surfaceY)}`;
  }
  d += ` L ${n(xEnd)} ${n(bottom)} L ${n(x0)} ${n(bottom)} Z`;
  return { d, period, amplitude };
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

/**
 * Elemento inspeccionable en busca de trazo, visto estructuralmente:
 * atributos, estilo inline y cadena de padres. Un elemento SVG del DOM
 * real lo cumple; el núcleo no necesita el DOM para razonar sobre él.
 */
export interface StrokeInspectableElement {
  tagName: string;
  getAttribute(name: string): string | null;
  style?: { getPropertyValue(name: string): string } | null;
  parentElement: StrokeInspectableElement | null;
}

/**
 * ¿El trazo EFECTIVO del elemento es distinto de «ninguno»?
 *
 * Se comprueban las tres fuentes que enumera la decisión de producto:
 * el atributo `stroke` propio, el `stroke` del estilo inline y el
 * heredado de un ancestro (<g>, <svg>). Un `stroke="none"` explícito
 * cuenta como «sin trazo»: el trazo efectivo ES ninguno. No se mira el
 * estilo computado a propósito: en stroke-color los @keyframes ya
 * pintan un stroke animado y la decisión debe ser determinista —
 * atributo, inline o herencia; un stroke fijado solo desde un bloque
 * <style> interno del SVG no se detecta (caso límite asumido).
 */
export function hasEffectiveStroke(el: StrokeInspectableElement): boolean {
  const own = (v: string | null | undefined): boolean =>
    v != null && v.trim() !== "" && v.trim().toLowerCase() !== "none";
  if (own(el.style?.getPropertyValue("stroke"))) return true;
  if (own(el.getAttribute("stroke"))) return true;
  let node: StrokeInspectableElement | null = el.parentElement;
  while (node) {
    if (own(node.getAttribute?.("stroke"))) return true;
    if (node.tagName.toLowerCase() === "svg") break;
    node = node.parentElement;
  }
  return false;
}
