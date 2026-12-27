import React from "react";
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { SpinLoader } from "../src/SpinLoader";
import type { StrokeManifest } from "@strokeload/core-schema";

/**
 * Ronda v0.1.2 — la destapa un SVG EXTERNO real (fixtures/logo-externo.svg:
 * logo exportado con width/height 512 en la raíz, un <g transform> con
 * translate+scale y paths de PURO RELLENO), no los ejemplos precargados:
 *
 *  F1 · El <svg> inyectado no se escalaba a la caja del componente:
 *       se renderizaba a su tamaño natural y desbordaba.
 *  F2 · Las transformaciones de grupo se ignoraban en el clip del
 *       líquido (ruta DOM): la silueta quedaba en coordenadas crudas.
 *  F3 · Decisión de Gerardo: en variantes de trazo, un elemento sin
 *       trazo efectivo gana el contorno de la paleta (los fills no se
 *       tocan; los trazos propios tampoco).
 *
 * Como en las rondas anteriores: esto fija DOM/estilos/contrato CSS en
 * jsdom; la verificación VISUAL en la demo queda pendiente y no se
 * declara hecha aquí.
 */

beforeAll(() => {
  (window as any).matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  });
  (window as any).SVGElement.prototype.getTotalLength = function (
    this: Element
  ) {
    return Number(this.getAttribute("data-len") ?? 100);
  };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  // El mock de getCTM es solo de un bloque: no debe filtrarse.
  delete (window as any).SVGElement.prototype.getCTM;
});

// --- Utilidades de lectura de archivos del paquete (mismo patrón que
// la suite de regresiones: rutas desde el cwd de vitest) ---------------
function readPkgFile(rel: string): string {
  const candidates = [
    path.resolve(process.cwd(), rel),
    path.resolve(process.cwd(), "packages/react-spinloaders", rel),
  ];
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error(`archivo del paquete no encontrado: ${rel}`);
  return readFileSync(found, "utf8");
}

// Desde la v0.3.0 las hojas viven en @strokeload/core (fuente única);
// el cssOf las lee de ahí (el strokeload.css del paquete React es solo
// un shim que re-exporta la hoja del núcleo).
const cssOf = (name: string) => {
  const candidates = [
    path.resolve(process.cwd(), "../core/src/animations", name),
    path.resolve(process.cwd(), "packages/core/src/animations", name),
    path.resolve(process.cwd(), "src/animations", name),
  ];
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error(`CSS no encontrado: ${name}`);
  return readFileSync(found, "utf8");
};

function ruleBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`${escaped}\\s*\\{`).exec(css);
  if (!m) return "";
  const open = css.indexOf("{", m.index);
  const close = css.indexOf("}", open);
  return css.slice(open + 1, close);
}

const LOGO_EXTERNO = readPkgFile("tests/fixtures/logo-externo.svg");

// ---------------------------------------------------------------------------
describe("F1: el <svg> inyectado llena la caja traiga o no width/height", () => {
  it("contrato CSS: .sl-svg svg es block y 100%x100%", () => {
    const block = ruleBlock(cssOf("strokeload.css"), ".sl-svg svg");
    expect(block).toContain("display: block");
    expect(block).toContain("width: 100%");
    expect(block).toContain("height: 100%");
  });

  it("contrato CSS: la etapa del líquido cubre el <svg> directo (children)", () => {
    const block = ruleBlock(cssOf("liquid-fill.css"), ".sl-liquid-stage > svg");
    expect(block).toContain("display: block");
    expect(block).toContain("width: 100%");
    expect(block).toContain("height: 100%");
  });

  it("los atributos del SVG del usuario NO se tocan (normalización por CSS)", () => {
    const { container } = render(
      <SpinLoader variant="stroke-draw" svgString={LOGO_EXTERNO} />
    );
    const svg = container.querySelector(".sl-svg svg")!;
    expect(svg.getAttribute("width")).toBe("512");
    expect(svg.getAttribute("height")).toBe("512");
    expect(svg.getAttribute("viewBox")).toBe("0 0 512 512");
  });
});

// ---------------------------------------------------------------------------
// Matriz falsa con la aritmética de DOMMatrix que usa el componente.
function fakeMatrix(a: number, b: number, c: number, d: number, e: number, f: number) {
  return {
    a, b, c, d, e, f,
    inverse() {
      const det = a * d - b * c;
      return fakeMatrix(
        d / det, -b / det, -c / det, a / det,
        (c * f - d * e) / det, (b * e - a * f) / det
      );
    },
    multiply(o: any) {
      return fakeMatrix(
        a * o.a + c * o.b, b * o.a + d * o.b,
        a * o.c + c * o.d, b * o.c + d * o.d,
        a * o.e + c * o.f + e, b * o.e + d * o.f + f
      );
    },
  };
}

const TRANSFORMED_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
  '<g transform="translate(10 20) scale(2)">' +
  '<path data-len="40" d="M0 0 H10 V10 H0 Z" fill="#10222E"/>' +
  "</g></svg>";

describe("F2: el clip del líquido aplica la transformada acumulada (ruta DOM)", () => {
  it("con getCTM disponible, el clon del clip lleva la matriz relativa", () => {
    // El <g> es translate(10,20) scale(2): su CTM neta es esa matriz;
    // la del <svg> raíz, la identidad (el viewBox se cancela).
    (window as any).SVGElement.prototype.getCTM = function (this: Element) {
      if (this.tagName.toLowerCase() === "svg") {
        return fakeMatrix(1, 0, 0, 1, 0, 0);
      }
      return fakeMatrix(2, 0, 0, 2, 10, 20);
    };
    const { container } = render(
      <SpinLoader variant="liquid-fill" svgString={TRANSFORMED_SVG} />
    );
    const clip = container.querySelector("clipPath")!;
    const clipPathEl = clip.querySelector("path")!;
    expect(clipPathEl.getAttribute("transform")).toBe("matrix(2 0 0 2 10 20)");
    // La geometría local del clon no se reescribe: solo gana el transform.
    expect(clipPathEl.getAttribute("d")).toBe("M0 0 H10 V10 H0 Z");
    // Y el líquido se construyó (hay silueta cerrada utilizable).
    expect(container.querySelector(".sl-liquid-group")).not.toBeNull();
  });

  it("sin getCTM (jsdom pelado) el clon queda como antes: sin transform añadido", () => {
    const { container } = render(
      <SpinLoader variant="liquid-fill" svgString={TRANSFORMED_SVG} />
    );
    const clipPathEl = container.querySelector("clipPath path")!;
    expect(clipPathEl.getAttribute("transform")).toBeNull();
    expect(container.querySelector(".sl-liquid-group")).not.toBeNull();
  });

  it("ruta manifest: los `d` ya vienen horneados y el clip NO lleva matriz extra", () => {
    // El manifest equivalente al fixture: el path ya vive en el espacio
    // del viewBox (horneado por Python: (0,0)->(20,40) con scale 2 y
    // translate(10,20)... aquí se usa un cuadrado ya transformado).
    const manifest: StrokeManifest = {
      version: "1.0.0",
      viewBox: "0 0 100 100",
      aspectRatio: 1,
      hasTextNodes: false,
      warnings: [],
      paths: [
        {
          id: "path-1",
          d: "M10 20 L30 20 L30 40 L10 40 Z",
          length: 80,
          hasStroke: false,
          hasFill: true,
        },
      ],
      svgMarkup: TRANSFORMED_SVG,
    };
    const { container } = render(
      <SpinLoader variant="liquid-fill" manifest={manifest} />
    );
    const clipPathEl = container.querySelector("clipPath path")!;
    expect(clipPathEl.getAttribute("d")).toBe("M10 20 L30 20 L30 40 L10 40 Z");
    expect(clipPathEl.getAttribute("transform")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
const FILL_ONLY_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
  '<path data-len="100" d="M10 10 H90 V90 H10 Z" fill="#EFF0F1"/>' +
  '<path data-len="50" d="M20 20 H40" stroke="#123456" fill="none"/>' +
  "</svg>";

describe("F3: contorno de la paleta para elementos sin trazo (decisión de Gerardo)", () => {
  it("el path de puro relleno gana stroke de paleta; el que trae trazo queda intacto", () => {
    const { container } = render(
      <SpinLoader variant="stroke-draw" svgString={FILL_ONLY_SVG} />
    );
    const [relleno, conTrazo] = Array.from(container.querySelectorAll("path"));
    const rellenoEl = relleno as unknown as SVGGeometryElement;
    expect(rellenoEl.style.getPropertyValue("stroke")).toBe("var(--sl-stroke)");
    expect(rellenoEl.getAttribute("data-sl-palette-stroke")).toBe("true");
    expect(rellenoEl.style.getPropertyValue("stroke-width")).toBe(
      "var(--sl-stroke-width, 1)"
    );
    // El relleno NO se toca: ni el atributo ni un fill inline.
    expect(relleno.getAttribute("fill")).toBe("#EFF0F1");
    expect(rellenoEl.style.getPropertyValue("fill")).toBe("");
    // El path con trazo propio: ni inline ni marca.
    const conTrazoEl = conTrazo as unknown as SVGGeometryElement;
    expect(conTrazoEl.style.getPropertyValue("stroke")).toBe("");
    expect(conTrazo.getAttribute("stroke")).toBe("#123456");
    expect(conTrazo.getAttribute("data-sl-palette-stroke")).toBeNull();
  });

  it("aplica igual en stroke-reveal y stroke-color", () => {
    for (const variant of ["stroke-reveal", "stroke-color"] as const) {
      const { container, unmount } = render(
        <SpinLoader variant={variant} svgString={FILL_ONLY_SVG} />
      );
      const relleno = container.querySelector(
        "path"
      ) as unknown as SVGGeometryElement;
      expect(relleno.style.getPropertyValue("stroke")).toBe("var(--sl-stroke)");
      unmount();
    }
  });

  it("el trazo heredado de un <g> cuenta como trazo propio (no se pisa)", () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
      '<g stroke="#00FF00"><path data-len="30" d="M10 10 H40" fill="none"/></g></svg>';
    const { container } = render(
      <SpinLoader variant="stroke-draw" svgString={svg} />
    );
    const p = container.querySelector("path") as unknown as SVGGeometryElement;
    expect(p.style.getPropertyValue("stroke")).toBe("");
    expect(p.getAttribute("data-sl-palette-stroke")).toBeNull();
  });

  it("el trazo en estilo inline también cuenta como propio", () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
      '<path data-len="30" d="M10 10 H40" style="stroke:#00FF00" fill="none"/></svg>';
    const { container } = render(
      <SpinLoader variant="stroke-draw" svgString={svg} />
    );
    const p = container.querySelector("path") as unknown as SVGGeometryElement;
    expect(p.getAttribute("data-sl-palette-stroke")).toBeNull();
    expect(p.style.getPropertyValue("stroke")).toContain("#00FF00");
  });

  it("liquid-fill NO usa la marca de paleta: tiene su propio contorno estático (data-sl-liquid-outline)", () => {
    // Rediseño según la referencia de Gerardo: liquid-fill no es
    // variante de trazo (sin marca data-sl-palette-stroke ni dash),
    // pero su capa superior SÍ da contorno estático al recipiente con
    // el mecanismo propio data-sl-liquid-outline.
    const { container } = render(
      <SpinLoader variant="liquid-fill" svgString={FILL_ONLY_SVG} />
    );
    // El path ORIGINAL (no el clon del clipPath, que vive en <defs>).
    const p = Array.from(container.querySelectorAll(".sl-svg path")).find(
      (el) => !el.closest("defs") && !el.closest("[data-sl-liquid]")
    ) as unknown as SVGGeometryElement;
    expect(p).toBeDefined();
    expect(p.getAttribute("data-sl-palette-stroke")).toBeNull();
    expect(p.getAttribute("data-sl-liquid-outline")).toBe("true");
    expect(p.style.getPropertyValue("stroke")).toBe("var(--sl-stroke)");
  });

  it("humo con el logo externo: toda su geometría (rect + 3 paths) gana contorno", () => {
    const { container } = render(
      <SpinLoader variant="stroke-draw" svgString={LOGO_EXTERNO} />
    );
    const els = Array.from(
      container.querySelectorAll(".sl-svg path, .sl-svg rect")
    );
    expect(els.length).toBe(4);
    for (const el of els) {
      expect(el.getAttribute("data-sl-palette-stroke")).toBe("true");
      expect(
        (el as unknown as SVGGeometryElement).style.getPropertyValue("stroke")
      ).toBe("var(--sl-stroke)");
      // Y cada fill original sigue en su sitio.
      expect(el.getAttribute("fill")).not.toBeNull();
    }
  });
});
