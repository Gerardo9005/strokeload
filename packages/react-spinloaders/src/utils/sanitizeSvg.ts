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
 * Se hace con DOMParser en el cliente, sin dependencias nuevas.
 * En SSR (sin DOMParser disponible) devuelve `null`: el llamador NO debe
 * inyectar el markup sin sanitizar; lo omite y avisa por consola.
 */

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

function cleanAttributes(el: Element): void {
  for (const attr of Array.from(el.attributes)) {
    const local = localNameOf(attr.name);
    const drop =
      EVENT_ATTR_RE.test(local) ||
      isDangerousValue(attr.value) ||
      (local.toLowerCase() === "style" && DANGEROUS_STYLE_RE.test(attr.value));
    if (drop) el.removeAttribute(attr.name);
  }
}

function sanitizeElement(el: Element): void {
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
 * Devuelve el markup sanitizado, o `null` si no hay DOM disponible (SSR)
 * o el markup no se pudo interpretar como SVG.
 */
export function sanitizeSvgMarkup(markup: string): string | null {
  if (typeof DOMParser === "undefined") {
    // SSR: sin DOM no se puede sanitizar; no inyectar a ciegas.
    console.warn(
      "[strokeload] sanitizeSvgMarkup: DOMParser no disponible (SSR); " +
        "el markup no se inyectará sin sanitizar."
    );
    return null;
  }
  const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.querySelector("parsererror")) {
    console.warn(
      "[strokeload] sanitizeSvgMarkup: markup SVG no válido; se omite la inyección."
    );
    return null;
  }
  sanitizeElement(root);
  return new XMLSerializer().serializeToString(root);
}
