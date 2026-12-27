import React from "react";
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { SpinLoader } from "../src/SpinLoader";
import { pathDataBounds } from "../src/utils/liquidGeometry";

/**
 * Batería de GENERALIDAD del rediseño liquid-fill (referencia de
 * Gerardo): la solución debe ser estándar para cualquier SVG, no un
 * parche para el logo de ejemplo. Cada caso fija la regla general:
 *
 *  1. Sin placa: figuras cerradas sueltas -> todas al clip, todas con
 *     contorno superior si no traen stroke.
 *  2. Placa como ÚNICA figura cerrada -> sigue siendo la silueta.
 *  3. Rect parcial (~50%) -> figura normal, entra al clip.
 *  4. Solo trazos abiertos -> fallback P3 intacto.
 *  5. viewBox apaisado 400×100 y vertical 100×400 -> la ola se genera
 *     desde ese viewBox y el nivel progress es exacto.
 *  6. Stroke propio se conserva; el fill url(#gradiente) se neutraliza
 *     como cualquier fill (el inline fill:none lo sobrescribe).
 *  7. Grupo con transform sin placa -> el clip sigue alineado (CTM).
 *  + El logo externo real: su rect es placa (fuera del clip, fill
 *    intacto) y sus 3 paths se llenan con contorno.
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
  delete (window as any).SVGElement.prototype.getCTM;
});

function readPkgFile(rel: string): string {
  const candidates = [
    path.resolve(process.cwd(), rel),
    path.resolve(process.cwd(), "packages/react-spinloaders", rel),
  ];
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error(`archivo del paquete no encontrado: ${rel}`);
  return readFileSync(found, "utf8");
}

const LOGO_EXTERNO = readPkgFile("tests/fixtures/logo-externo.svg");

/** Paths ORIGINALES del svg renderizado (ni clones del clip ni la ola). */
function originals(container: HTMLElement, sel = "path, circle, rect, polygon") {
  return Array.from(container.querySelectorAll(`.sl-svg ${sel}`)).filter(
    (el) => !el.closest("defs") && !el.closest("[data-sl-liquid]")
  ) as SVGGeometryElement[];
}

function clipChildren(container: HTMLElement) {
  const clip = container.querySelector("clipPath");
  return clip ? Array.from(clip.children) : [];
}

const style = (el: SVGGeometryElement, prop: string) =>
  el.style.getPropertyValue(prop);

// ---------------------------------------------------------------------------
describe("1 · Sin placa: figuras cerradas sueltas mezcladas", () => {
  const SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    '<path data-len="240" d="M50 5 L95 85 L5 85 Z" fill="#10222E"/>' +
    '<circle data-len="94" cx="30" cy="30" r="15" fill="#00A599" stroke="#123456"/>' +
    '<rect data-len="120" x="55" y="55" width="30" height="30" fill="#EFF0F1"/>' +
    '<polygon data-len="60" points="10,60 25,90 40,60" fill="#00F2FE"/>' +
    "</svg>";

  it("todas entran al clip y todas ganan contorno si no traen stroke", () => {
    const { container } = render(
      <SpinLoader variant="liquid-fill" svgString={SVG} />
    );
    expect(
      container.querySelector(".sl-root")!.classList.contains(
        "sl-variant-liquid-fill"
      )
    ).toBe(true);
    // Clip: las 4 figuras (path, circle, rect, polygon).
    expect(clipChildren(container).length).toBe(4);
    const els = originals(container);
    expect(els.length).toBe(4);
    for (const el of els) {
      // El relleno de todas se neutraliza (el relleno ES el líquido).
      expect(style(el, "fill")).toBe("none");
    }
    const byTag = (t: string) =>
      els.find((e) => e.tagName.toLowerCase() === t)!;
    // Sin stroke propio -> contorno de paleta marcado.
    for (const t of ["path", "rect", "polygon"]) {
      expect(byTag(t).getAttribute("data-sl-liquid-outline")).toBe("true");
      expect(style(byTag(t), "stroke")).toBe("var(--sl-stroke)");
    }
    // El circle trae stroke propio: se conserva y NO lleva la marca.
    const circle = byTag("circle");
    expect(circle.getAttribute("stroke")).toBe("#123456");
    expect(circle.getAttribute("data-sl-liquid-outline")).toBeNull();
    expect(style(circle, "stroke")).toBe("");
  });
});

// ---------------------------------------------------------------------------
describe("2 · Placa como ÚNICA figura cerrada: sigue siendo la silueta", () => {
  const SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    '<rect data-len="400" width="100" height="100" fill="#070E13"/></svg>';

  it("el rect entra al clip y se trata como recipiente (sin regresión)", () => {
    const { container } = render(
      <SpinLoader variant="liquid-fill" svgString={SVG} />
    );
    expect(clipChildren(container).length).toBe(1);
    expect(clipChildren(container)[0].tagName.toLowerCase()).toBe("rect");
    const rect = originals(container, "rect")[0];
    // Es la silueta: su fill se neutraliza (el líquido lo llena) y gana
    // el contorno estático como cualquier recipiente sin stroke.
    expect(style(rect, "fill")).toBe("none");
    expect(rect.getAttribute("data-sl-liquid-outline")).toBe("true");
    expect(container.querySelector(".sl-liquid-group")).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
describe("3 · Rect parcial (~50%): figura normal, no placa", () => {
  const SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    '<rect data-len="300" x="0" y="0" width="50" height="100" fill="#10222E"/>' +
    '<path data-len="120" d="M60 20 L90 20 L75 60 Z" fill="#00A599"/></svg>';

  it("el rect entra al clip y recibe el tratamiento de figura", () => {
    const { container } = render(
      <SpinLoader variant="liquid-fill" svgString={SVG} />
    );
    expect(clipChildren(container).length).toBe(2);
    const rect = originals(container, "rect")[0];
    expect(style(rect, "fill")).toBe("none");
    expect(rect.getAttribute("data-sl-liquid-outline")).toBe("true");
  });
});

// ---------------------------------------------------------------------------
describe("4 · Solo trazos abiertos: fallback P3 intacto", () => {
  it("sin geometría cerrada no hay líquido ni contorno de líquido", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
      '<path data-len="80" d="M10 50 L90 50" stroke="#00F2FE" fill="none"/>' +
      '<line data-len="60" x1="10" y1="20" x2="90" y2="20" stroke="#00F2FE"/></svg>';
    const { container } = render(
      <SpinLoader variant="liquid-fill" svgString={svg} />
    );
    const root = container.querySelector(".sl-root")!;
    expect(root.getAttribute("data-liquid-fallback")).toBe("true");
    expect(container.querySelector("clipPath")).toBeNull();
    expect(container.querySelector("[data-sl-liquid-outline]")).toBeNull();
    expect(warn).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
describe("5 · viewBox extremos: la ola nace del viewBox y el nivel es exacto", () => {
  const WIDE =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100">' +
    '<path data-len="940" d="M10 10 H390 V90 H10 Z" fill="#10222E"/></svg>';
  const TALL =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 400">' +
    '<path data-len="940" d="M10 10 H90 V390 H10 Z" fill="#10222E"/></svg>';

  it("apaisado 400×100: ola de >=800 de ancho y shift = -(400/4) = -100", () => {
    const { container } = render(
      <SpinLoader variant="liquid-fill" svgString={WIDE} />
    );
    const wave = container.querySelector(".sl-liquid-wave")!;
    const b = pathDataBounds(wave.getAttribute("d"))!;
    expect(b.maxX - b.minX).toBeGreaterThanOrEqual(800);
    expect(
      (wave as unknown as SVGGeometryElement).style.getPropertyValue(
        "--sl-wave-shift"
      )
    ).toBe("-100px");
  });

  it("apaisado 400×100 en progress=65: cuerpo y=35 h=65 (nivel exacto)", () => {
    const { container } = render(
      <SpinLoader
        variant="liquid-fill"
        svgString={WIDE}
        mode="progress"
        progress={65}
      />
    );
    const body = container.querySelector(".sl-liquid-body")!;
    expect(body.getAttribute("y")).toBe("35");
    expect(body.getAttribute("height")).toBe("65");
    const wave = container.querySelector(".sl-liquid-wave")!;
    const m = /^M\s+([\d.-]+)\s+([\d.-]+)/.exec(wave.getAttribute("d") ?? "");
    expect(Number(m![2])).toBe(35);
  });

  it("vertical 100×400 en progress=65: cuerpo y=140 h=260 y shift = -25", () => {
    const { container } = render(
      <SpinLoader
        variant="liquid-fill"
        svgString={TALL}
        mode="progress"
        progress={65}
      />
    );
    const body = container.querySelector(".sl-liquid-body")!;
    expect(body.getAttribute("y")).toBe("140");
    expect(body.getAttribute("height")).toBe("260");
    const wave = container.querySelector(".sl-liquid-wave")!;
    expect(
      (wave as unknown as SVGGeometryElement).style.getPropertyValue(
        "--sl-wave-shift"
      )
    ).toBe("-25px");
    const b = pathDataBounds(wave.getAttribute("d"))!;
    expect(b.maxX - b.minX).toBeGreaterThanOrEqual(200);
  });
});

// ---------------------------------------------------------------------------
describe("6 · Stroke propio y fill con gradiente", () => {
  const SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    "<defs>" +
    '<linearGradient id="grad1" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#00F2FE"/>' +
    '<stop offset="1" stop-color="#00A599"/>' +
    "</linearGradient></defs>" +
    '<path data-len="240" d="M50 5 L95 85 L5 85 Z" fill="url(#grad1)"/>' +
    '<circle data-len="126" cx="50" cy="55" r="20" fill="#10222E" stroke="#FF0000" stroke-width="2"/>' +
    "</svg>";

  it("el stroke propio se conserva; el gradiente se neutraliza como cualquier fill", () => {
    const { container } = render(
      <SpinLoader variant="liquid-fill" svgString={SVG} />
    );
    const els = originals(container);
    const gradPath = els.find(
      (e) => e.tagName.toLowerCase() === "path"
    )!;
    const circle = els.find((e) => e.tagName.toLowerCase() === "circle")!;
    // El atributo fill="url(#grad1)" sigue en el markup, pero el estilo
    // inline fill:none lo sobrescribe: en liquid-fill el gradiente se
    // neutraliza igual que un fill sólido (el relleno ES el líquido).
    expect(gradPath.getAttribute("fill")).toBe("url(#grad1)");
    expect(style(gradPath, "fill")).toBe("none");
    expect(gradPath.getAttribute("data-sl-liquid-outline")).toBe("true");
    // Stroke propio intacto, sin marca ni stroke inline.
    expect(circle.getAttribute("stroke")).toBe("#FF0000");
    expect(circle.getAttribute("stroke-width")).toBe("2");
    expect(circle.getAttribute("data-sl-liquid-outline")).toBeNull();
    expect(style(circle, "stroke")).toBe("");
    expect(style(circle, "fill")).toBe("none");
  });
});

// ---------------------------------------------------------------------------
// Matriz falsa con la aritmética de DOMMatrix (mismo patrón que v012).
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

describe("7 · Grupo con transform sin placa: el clip sigue alineado", () => {
  const SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    '<g transform="translate(10 20) scale(2)">' +
    '<path data-len="40" d="M0 0 H10 V10 H0 Z" fill="#10222E"/>' +
    '<path data-len="40" d="M15 0 H25 V10 H15 Z" fill="#00A599"/>' +
    "</g></svg>";

  it("los clones del clip llevan la matriz acumulada y los originales ganan contorno", () => {
    (window as any).SVGElement.prototype.getCTM = function (this: Element) {
      if (this.tagName.toLowerCase() === "svg") {
        return fakeMatrix(1, 0, 0, 1, 0, 0);
      }
      return fakeMatrix(2, 0, 0, 2, 10, 20);
    };
    const { container } = render(
      <SpinLoader variant="liquid-fill" svgString={SVG} />
    );
    const clones = clipChildren(container);
    expect(clones.length).toBe(2);
    for (const c of clones) {
      expect(c.getAttribute("transform")).toBe("matrix(2 0 0 2 10 20)");
    }
    const els = originals(container, "path");
    expect(els.length).toBe(2);
    for (const el of els) {
      expect(style(el, "fill")).toBe("none");
      expect(el.getAttribute("data-sl-liquid-outline")).toBe("true");
    }
  });
});

// ---------------------------------------------------------------------------
describe("Logo externo real: la placa es fondo y las figuras se llenan", () => {
  it("el rect queda fuera del clip con su fill intacto; los 3 paths, dentro y con contorno", () => {
    const { container } = render(
      <SpinLoader variant="liquid-fill" svgString={LOGO_EXTERNO} />
    );
    // Clip: SOLO los 3 paths del logo (la placa de 512×512 queda fuera).
    const clones = clipChildren(container);
    expect(clones.length).toBe(3);
    expect(clones.every((c) => c.tagName.toLowerCase() === "path")).toBe(true);
    // La placa: fill intacto (ni atributo tocado ni inline), sin contorno.
    const rect = originals(container, "rect")[0];
    expect(rect.getAttribute("fill")).toBe("#070E13");
    expect(style(rect, "fill")).toBe("");
    expect(rect.getAttribute("data-sl-liquid-outline")).toBeNull();
    // Las figuras: relleno neutralizado y contorno estático de paleta.
    const paths = originals(container, "path");
    expect(paths.length).toBe(3);
    for (const p of paths) {
      expect(style(p, "fill")).toBe("none");
      expect(p.getAttribute("data-sl-liquid-outline")).toBe("true");
      expect(style(p, "stroke")).toBe("var(--sl-stroke)");
    }
  });

  it("al cambiar de variante el contorno del líquido desaparece", () => {
    const { container, rerender } = render(
      <SpinLoader variant="liquid-fill" svgString={LOGO_EXTERNO} />
    );
    expect(
      container.querySelectorAll("[data-sl-liquid-outline]").length
    ).toBe(3);
    rerender(<SpinLoader variant="stroke-draw" svgString={LOGO_EXTERNO} />);
    expect(
      container.querySelectorAll("[data-sl-liquid-outline]").length
    ).toBe(0);
    expect(container.querySelector(".sl-liquid-group")).toBeNull();
  });
});
