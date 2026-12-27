/**
 * Sanitización del markup SVG antes de cualquier inyección HTML (D9, P2).
 *
 * Replica la misma lista que el sanitizador Python de la Fase 1
 * (packages/python-spinloaders/src/spinloaders_cli/sanitizer.py):
 * - Etiquetas peligrosas fuera: script, foreignObject, iframe, object, embed.
 * - Atributos de evento (`on*`) fuera en cualquier nivel, incluida la raíz <svg>.
 * - Valores con esquema peligroso fuera: javascript:, vbscript:, data:text/html
 *   (compactando espacios/control, para que "java\tscript:" también caiga).
 * - Atributos `style` con url(javascript:…)/url(vbscript:…) o expression( fuera.
 *
 * Vive en @strokeload/core (v0.2.0) y NO asume un DOM global: la lógica
 * de limpieza (qué se quita y qué se conserva) es pura y opera sobre la
 * interfaz estructural `SvgElementLike`; el parseo y la serialización —
 * lo único que necesita un DOM de verdad — entran por un adaptador
 * inyectado (`SvgDomAdapter`). Sin adaptador explícito se usa el del
 * navegador si el entorno lo tiene (DOMParser/XMLSerializer se
 * DETECTAN, no se asumen); si no hay ninguno (SSR), devuelve `null`:
 * el llamador NO debe inyectar el markup sin sanitizar; lo omite y
 * avisa por consola.
 */

/** Atributo visto estructuralmente: solo nombre y valor. */
export interface SvgAttributeLike {
  name: string;
  value: string;
}

/**
 * Elemento visto estructuralmente: lo mínimo que la limpieza necesita.
 * Un `Element` del DOM real lo cumple sin adaptadores extra.
 */
export interface SvgElementLike {
  tagName: string;
  localName?: string;
  attributes: ArrayLike<SvgAttributeLike>;
  children: ArrayLike<SvgElementLike>;
  remove(): void;
  removeAttribute(name: string): void;
}

/**
 * Frontera con el DOM real: parsear el markup a un árbol y serializar
 * el árbol limpio. `parse` devuelve null si el markup no se pudo
 * interpretar como SVG (incluido el caso <parsererror>).
 */
export interface SvgDomAdapter {
  parse(markup: string): SvgElementLike | null;
  serialize(root: SvgElementLike): string;
}

const DANGEROUS_TAGS = new Set([
  "script",
  "foreignobject",
  "iframe",
  "object",
  "embed",
]);

const EVENT_ATTR_RE = /^on[a-z]+$/i;
const DANGEROUS_SCHEME_RE = /^(?:javascript|vbscript|data\s*:\s*text\/html)/i;
const DANGEROUS_STYLE_RE =
  /url\s*\(\s*['"]?\s*(?:javascript|vbscript)\s*:|expression\s*\(/i;

function localNameOf(name: string): string {
  // "xlink:href" -> "href"; "{ns}onload" -> "onload"
  const parts = name.split(/[:}]/);
  return parts[parts.length - 1] ?? name;
}

function isDangerousValue(value: string): boolean {
  // Compacta espacios y caracteres de control: "java\tscript:" también cae.
  const compact = value.replace(/[\s\x00-\x20]+/g, "");
  return DANGEROUS_SCHEME_RE.test(compact);
}

function cleanAttributes(el: SvgElementLike): void {
  for (const attr of Array.from(el.attributes)) {
    const local = localNameOf(attr.name);
    const drop =
      EVENT_ATTR_RE.test(local) ||
      isDangerousValue(attr.value) ||
      (local.toLowerCase() === "style" && DANGEROUS_STYLE_RE.test(attr.value));
    if (drop) el.removeAttribute(attr.name);
  }
}

function sanitizeElement(el: SvgElementLike): void {
  // Incluye el propio elemento: la raíz <svg> también se limpia (como en Python).
  cleanAttributes(el);
  for (const child of Array.from(el.children)) {
    const local = (child.localName || child.tagName).toLowerCase();
    if (DANGEROUS_TAGS.has(local)) {
      child.remove();
      continue;
    }
    sanitizeElement(child);
  }
}

/**
 * Adaptador respaldado por el DOM del navegador (DOMParser +
 * XMLSerializer). Devuelve null si el entorno no los tiene (SSR):
 * detectar, no asumir.
 */
export function createBrowserSvgDomAdapter(): SvgDomAdapter | null {
  if (
    typeof DOMParser === "undefined" ||
    typeof XMLSerializer === "undefined"
  ) {
    return null;
  }
  return {
    parse(markup: string): SvgElementLike | null {
      const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
      const root = doc.documentElement;
      if (!root || root.querySelector("parsererror")) return null;
      return root as unknown as SvgElementLike;
    },
    serialize(root: SvgElementLike): string {
      return new XMLSerializer().serializeToString(root as unknown as Node);
    },
  };
}

/**
 * Sanitiza con un adaptador dado: parsea, limpia el árbol y serializa.
 * Devuelve null si el markup no se pudo interpretar como SVG.
 */
export function sanitizeSvgWithDom(
  markup: string,
  dom: SvgDomAdapter
): string | null {
  const root = dom.parse(markup);
  if (!root) {
    console.warn(
      "[strokeload] sanitizeSvgMarkup: markup SVG no válido; se omite la inyección."
    );
    return null;
  }
  sanitizeElement(root);
  return dom.serialize(root);
}

/**
 * Devuelve el markup sanitizado, o `null` si no hay adaptador DOM
 * disponible (SSR) o el markup no se pudo interpretar como SVG.
 * El adaptador puede inyectarse (segundo argumento); sin él se usa el
 * del navegador cuando el entorno lo provee.
 */
export function sanitizeSvgMarkup(
  markup: string,
  dom?: SvgDomAdapter
): string | null {
  const adapter = dom ?? createBrowserSvgDomAdapter();
  if (!adapter) {
    // SSR: sin DOM no se puede sanitizar; no inyectar a ciegas.
    console.warn(
      "[strokeload] sanitizeSvgMarkup: DOMParser no disponible (SSR); " +
        "el markup no se inyectará sin sanitizar."
    );
    return null;
  }
  return sanitizeSvgWithDom(markup, adapter);
}
