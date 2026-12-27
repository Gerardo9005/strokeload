import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { render, cleanup } from "@testing-library/svelte";
import { tick } from "svelte";
import SpinLoader from "../src/SpinLoader.svelte";
import type { StrokeManifest } from "@strokeload/core-schema";

// jsdom no implementa getTotalLength ni trae matchMedia: mismos
// dobles que la suite de React (la longitud sale del atributo
// data-len; sin reduced-motion).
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
  vi.useRealTimers();
});

// Los $effect de Svelte 5 se vacían en microtareas tras el montaje y
// tras cada cambio de estado: dos ticks encadenan también el fallback.
async function flush() {
  await tick();
  await tick();
}

function readFixture(rel: string): string {
  const candidates = [
    path.resolve(process.cwd(), rel),
    path.resolve(process.cwd(), "packages/svelte", rel),
  ];
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error(`fixture no encontrado: ${rel}`);
  return readFileSync(found, "utf8");
}

const LOGO_EXTERNO = readFixture("tests/fixtures/logo-externo.svg");

const SIMPLE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
  '<path data-len="42" d="M10 50 L90 50" stroke="#123456" fill="none"/></svg>';

const CLOSED_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
  '<path data-len="240" d="M50 5 L95 85 L5 85 Z" stroke="#123456" fill="none"/></svg>';

const MULTI_MANIFEST: StrokeManifest = {
  version: "1.0.0",
  viewBox: "0 0 100 100",
  aspectRatio: 1,
  hasTextNodes: false,
  warnings: [],
  paths: [
    { id: "path-1", d: "M10 10 H90", length: 80, hasStroke: true, hasFill: false },
    { id: "path-2", d: "M10 30 H70", length: 120.5, hasStroke: true, hasFill: false },
    { id: "circle-1", d: "M50 10 A40 40 0 1 1 49.9 10", length: 200, hasStroke: true, hasFill: false },
  ],
  svgMarkup:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    '<path d="M10 10 H90" stroke="#111111" fill="none"/>' +
    '<path d="M10 30 H70" stroke="#222222" fill="none"/>' +
    '<circle cx="50" cy="50" r="32" stroke="#333333" fill="none"/></svg>',
};

/** Paths ORIGINALES del svg renderizado (ni clones del clip ni la ola). */
function originals(container: HTMLElement, sel = "path, circle, rect, polygon") {
  return Array.from(container.querySelectorAll(`.sl-svg ${sel}`)).filter(
    (el) => !el.closest("defs") && !el.closest("[data-sl-liquid]")
  ) as unknown as SVGGeometryElement[];
}

function clipChildren(container: HTMLElement) {
  const clip = container.querySelector("clipPath");
  return clip ? Array.from(clip.children) : [];
}

describe("render por variante", () => {
  it.each([
    "stroke-draw",
    "stroke-reveal",
    "stroke-color",
    "liquid-fill",
    "cube-faces",
  ] as const)("renderiza %s con su clase de variante y el svg inyectado", async (variant) => {
    const svg = variant === "liquid-fill" ? CLOSED_SVG : SIMPLE_SVG;
    const { container } = render(SpinLoader, {
      props: { variant, svgString: svg },
    });
    await flush();
    const root = container.querySelector(".sl-root")!;
    expect(root).not.toBeNull();
    expect(root.classList.contains(`sl-variant-${variant}`)).toBe(true);
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("dash por elemento: cada trazo recibe SU longitud medida", async () => {
    const { container } = render(SpinLoader, {
      props: { variant: "stroke-draw", svgString: SIMPLE_SVG },
    });
    await flush();
    const el = container.querySelector("path") as unknown as SVGGeometryElement;
    expect(el.style.getPropertyValue("--sl-dash")).toBe("42");
    expect(el.style.getPropertyValue("stroke-dasharray")).toBe("42");
  });

  it("dash por elemento: con manifest manda la longitud del manifest por índice", async () => {
    const { container } = render(SpinLoader, {
      props: { variant: "stroke-draw", manifest: MULTI_MANIFEST },
    });
    await flush();
    const els = container.querySelectorAll("path, circle");
    expect(els.length).toBe(3);
    const dashes = Array.from(els).map((el) =>
      (el as unknown as SVGGeometryElement).style.getPropertyValue("--sl-dash")
    );
    expect(dashes).toEqual(["80", "120.5", "200"]);
  });
});

describe("colors: variables CSS desde props", () => {
  it("stroke y strokeAlt llegan como --sl-stroke / --sl-stroke-alt", async () => {
    const { container } = render(SpinLoader, {
      props: {
        variant: "stroke-color",
        svgString: SIMPLE_SVG,
        colors: { stroke: "#FF3355", strokeAlt: "#2266FF" },
      },
    });
    await flush();
    const root = container.querySelector(".sl-root") as HTMLElement;
    expect(root.style.getPropertyValue("--sl-stroke")).toBe("#FF3355");
    expect(root.style.getPropertyValue("--sl-stroke-alt")).toBe("#2266FF");
  });

  it("modo progress: role=progressbar con aria-valuenow y dashoffset fijo", async () => {
    const { container } = render(SpinLoader, {
      props: {
        variant: "stroke-draw",
        svgString: SIMPLE_SVG,
        mode: "progress",
        progress: 25,
      },
    });
    await flush();
    const root = container.querySelector(".sl-root")!;
    expect(root.getAttribute("role")).toBe("progressbar");
    expect(root.getAttribute("aria-valuenow")).toBe("25");
    const el = container.querySelector("path") as unknown as SVGGeometryElement;
    // dashoffset = 42 × (1 − 25/100) = 31.5
    expect(el.style.getPropertyValue("stroke-dashoffset")).toBe("31.5");
  });
});

describe("liquid-fill con el logo externo (placa + figuras)", () => {
  it("el clip lleva solo las 3 figuras; la placa queda intacta y las figuras con contorno", async () => {
    const { container } = render(SpinLoader, {
      props: { variant: "liquid-fill", svgString: LOGO_EXTERNO },
    });
    await flush();
    const clones = clipChildren(container);
    expect(clones.length).toBe(3);
    expect(clones.every((c) => c.tagName.toLowerCase() === "path")).toBe(true);
    const rect = originals(container, "rect")[0];
    expect(rect.getAttribute("fill")).toBe("#070E13");
    expect(rect.style.getPropertyValue("fill")).toBe("");
    expect(rect.getAttribute("data-sl-liquid-outline")).toBeNull();
    const paths = originals(container, "path");
    expect(paths.length).toBe(3);
    for (const p of paths) {
      expect(p.style.getPropertyValue("fill")).toBe("none");
      expect(p.getAttribute("data-sl-liquid-outline")).toBe("true");
      expect(p.style.getPropertyValue("stroke")).toBe("var(--sl-stroke)");
    }
    expect(container.querySelector(".sl-liquid-group")).not.toBeNull();
    expect(container.querySelector(".sl-liquid-wave")).not.toBeNull();
  });
});

describe("P3: fallback con solo trazos abiertos", () => {
  it("sin silueta cerrada cae a stroke-draw con aviso", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
      '<path data-len="80" d="M10 50 L90 50" stroke="#00F2FE" fill="none"/>' +
      '<line data-len="60" x1="10" y1="20" x2="90" y2="20" stroke="#00F2FE"/></svg>';
    const { container } = render(SpinLoader, {
      props: { variant: "liquid-fill", svgString: svg },
    });
    await flush();
    const root = container.querySelector(".sl-root")!;
    expect(root.getAttribute("data-liquid-fallback")).toBe("true");
    expect(root.classList.contains("sl-variant-stroke-draw")).toBe(true);
    expect(container.querySelector("clipPath")).toBeNull();
    expect(warn).toHaveBeenCalled();
  });
});

describe("cubo: avance por intervalo", () => {
  it("tras 3 intervalos la rotación equivale a 3 pasos de la secuencia", async () => {
    vi.useFakeTimers();
    const { container } = render(SpinLoader, {
      props: { variant: "cube-faces", svgString: SIMPLE_SVG, speedMs: 1000 },
    });
    await flush();
    vi.advanceTimersByTime(3000);
    await flush();
    // Secuencia por defecto: paso1=right (y+90), paso2=up (x+90), paso3=right (y+90)
    const cube = container.querySelector(".sl-cube") as HTMLElement;
    expect(cube.style.transform).toBe("rotateX(90deg) rotateY(180deg)");
  });
});

describe("sanitización activa por defecto", () => {
  const DIRTY =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" onload="alert(1)">' +
    "<script>alert(2)</script>" +
    '<a href="javascript:alert(3)"><path data-len="10" d="M0 0 H10" onclick="alert(4)"/></a>' +
    '<circle data-len="20" cx="50" cy="50" r="10" style="fill: url(javascript:alert(5))"/></svg>';

  it("fuera script, on* y valores javascript: sin opt-out", async () => {
    const { container } = render(SpinLoader, {
      props: { variant: "stroke-draw", svgString: DIRTY },
    });
    await flush();
    expect(container.querySelector("script")).toBeNull();
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("onload")).toBeNull();
    const path = container.querySelector("path")!;
    expect(path.getAttribute("onclick")).toBeNull();
    const circle = container.querySelector("circle")!;
    expect(circle.getAttribute("style") ?? "").not.toContain("javascript:");
  });

  it("sanitize={false} es el opt-out explícito: el markup entra tal cual", async () => {
    const { container } = render(SpinLoader, {
      props: { variant: "stroke-draw", svgString: DIRTY, sanitize: false },
    });
    await flush();
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("onload")).toBe("alert(1)");
  });
});
