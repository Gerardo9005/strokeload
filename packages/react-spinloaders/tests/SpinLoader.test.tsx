import React from "react";
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { render, cleanup, act } from "@testing-library/react";
import { SpinLoader } from "../src/SpinLoader";
import type { StrokeManifest } from "@strokeload/core-schema";

// jsdom no implementa getTotalLength ni expone SVGGeometryElement:
// el mock se monta sobre SVGElement.prototype (del que heredan todas las
// formas en jsdom) y lee la longitud del atributo data-len.
beforeAll(() => {
  // jsdom tampoco trae matchMedia: stub mínimo (sin reduced-motion).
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
  vi.useRealTimers();
});

const SIMPLE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
  '<path data-len="42" d="M10 50 L90 50" stroke="#123456" fill="none"/></svg>';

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

const CLOSED_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
  '<path data-len="240" d="M50 5 L95 85 L5 85 Z" stroke="#123456" fill="none"/></svg>';

describe("render por variante", () => {
  it.each([
    "stroke-draw",
    "stroke-reveal",
    "stroke-color",
    "liquid-fill",
    "cube-faces",
  ] as const)("renderiza %s sin errores", (variant) => {
    // Fase 3 (P3): liquid-fill exige silueta cerrada; con la línea
    // abierta de SIMPLE_SVG caería a stroke-draw (ver tests de Fase 3).
    const svg = variant === "liquid-fill" ? CLOSED_SVG : SIMPLE_SVG;
    const { container } = render(
      <SpinLoader variant={variant} svgString={svg} />
    );
    expect(container.querySelector(".sl-root")).not.toBeNull();
    expect(
      container.querySelector(`.sl-variant-${variant}`)
    ).not.toBeNull();
  });
});

describe("D8: dash por path", () => {
  it("cada elemento recibe SU longitud del manifest, no la suma", () => {
    const { container } = render(
      <SpinLoader variant="stroke-draw" manifest={MULTI_MANIFEST} />
    );
    const els = container.querySelectorAll("path, circle");
    expect(els.length).toBe(3);
    const dashes = Array.from(els).map((el) =>
      (el as SVGGeometryElement).style.getPropertyValue("--sl-dash")
    );
    expect(dashes).toEqual(["80", "120.5", "200"]);
    // Ningún elemento recibe la suma total (400.5)
    expect(dashes).not.toContain("400.5");
    expect(new Set(dashes).size).toBe(3);
  });

  it("sin manifest, mide con getTotalLength() tras montar", () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
      '<path data-len="55" d="M0 0 H55"/>' +
      '<path data-len="77" d="M0 10 H77"/></svg>';
    const { container } = render(
      <SpinLoader variant="stroke-draw" svgString={svg} />
    );
    const els = container.querySelectorAll("path");
    expect(
      (els[0] as SVGGeometryElement).style.getPropertyValue("--sl-dash")
    ).toBe("55");
    expect(
      (els[1] as SVGGeometryElement).style.getPropertyValue("--sl-dash")
    ).toBe("77");
  });

  it("stagger aplica animation-delay por índice de trazo", () => {
    const { container } = render(
      <SpinLoader variant="stroke-draw" manifest={MULTI_MANIFEST} stagger={150} />
    );
    const els = container.querySelectorAll("path, circle");
    expect(
      (els[0] as SVGGeometryElement).style.getPropertyValue("animation-delay")
    ).toBe("0ms");
    expect(
      (els[1] as SVGGeometryElement).style.getPropertyValue("animation-delay")
    ).toBe("150ms");
    expect(
      (els[2] as SVGGeometryElement).style.getPropertyValue("animation-delay")
    ).toBe("300ms");
  });
});

describe("accesibilidad", () => {
  it("mode=progress usa role=progressbar con aria-valuenow/min/max", () => {
    const { container } = render(
      <SpinLoader
        variant="stroke-reveal"
        manifest={MULTI_MANIFEST}
        mode="progress"
        progress={65}
        ariaLabel="Progreso de importación"
      />
    );
    const root = container.querySelector(".sl-root")!;
    expect(root.getAttribute("role")).toBe("progressbar");
    expect(root.getAttribute("aria-valuenow")).toBe("65");
    expect(root.getAttribute("aria-valuemin")).toBe("0");
    expect(root.getAttribute("aria-valuemax")).toBe("100");
    expect(root.getAttribute("aria-label")).toBe("Progreso de importación");
  });

  it("indeterminate mantiene role=status y acota el progreso", () => {
    const { container } = render(
      <SpinLoader variant="stroke-draw" svgString={SIMPLE_SVG} />
    );
    const root = container.querySelector(".sl-root")!;
    expect(root.getAttribute("role")).toBe("status");
    expect(root.getAttribute("aria-valuenow")).toBeNull();
  });

  it("progress fuera de rango se acota a 0..100", () => {
    const { container } = render(
      <SpinLoader
        variant="stroke-draw"
        svgString={SIMPLE_SVG}
        mode="progress"
        progress={140}
      />
    );
    expect(
      container.querySelector(".sl-root")!.getAttribute("aria-valuenow")
    ).toBe("100");
  });
});

describe("D9/P2: sanitización en React", () => {
  const DIRTY =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" onload="alert(1)">' +
    "<script>alert(2)</script>" +
    '<foreignObject><body>hola</body></foreignObject>' +
    '<a href="javascript:alert(3)"><path data-len="10" d="M0 0 H10" onclick="alert(4)"/></a>' +
    '<circle data-len="20" cx="50" cy="50" r="10" style="fill: url(javascript:alert(5))"/></svg>';

  it("el markup sucio sale limpio del DOM renderizado (por defecto)", () => {
    const { container } = render(
      <SpinLoader variant="stroke-draw" svgString={DIRTY} />
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("foreignObject")).toBeNull();
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("onload")).toBeNull();
    const path = container.querySelector("path")!;
    expect(path.getAttribute("onclick")).toBeNull();
    const anchor = container.querySelector("a")!;
    expect(anchor.getAttribute("href")).toBeNull();
    const circle = container.querySelector("circle")!;
    expect(circle.getAttribute("style") ?? "").not.toContain("javascript:");
  });

  it("sanitize={false} es el opt-out explícito: el markup entra tal cual", () => {
    const { container } = render(
      <SpinLoader variant="stroke-draw" svgString={DIRTY} sanitize={false} />
    );
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("onload")).toBe("alert(1)");
  });

  it("las caras del cubo también se sanitizan", () => {
    const { container } = render(
      <SpinLoader
        variant="cube-faces"
        cube={{ faces: [DIRTY] }}
        svgString={SIMPLE_SVG}
      />
    );
    expect(container.querySelector("script")).toBeNull();
    container.querySelectorAll("svg").forEach((svg) => {
      expect(svg.getAttribute("onload")).toBeNull();
    });
  });
});

describe("P1: preserveColors", () => {
  it("por defecto respeta el color original y no fuerza la paleta", () => {
    const { container } = render(
      <SpinLoader variant="stroke-draw" svgString={SIMPLE_SVG} />
    );
    const root = container.querySelector(".sl-root")!;
    expect(root.classList.contains("sl-force-colors")).toBe(false);
    const path = container.querySelector("path")!;
    expect(path.getAttribute("stroke")).toBe("#123456");
    expect(
      (path as SVGGeometryElement).style.getPropertyValue("stroke")
    ).toBe("");
  });

  it("un color explícito sí sobrescribe, aun con preserveColors", () => {
    const { container } = render(
      <SpinLoader
        variant="stroke-draw"
        svgString={SIMPLE_SVG}
        colors={{ stroke: "#FF0000" }}
      />
    );
    const path = container.querySelector("path")!;
    expect(
      (path as SVGGeometryElement).style.getPropertyValue("stroke")
    ).toBe("#FF0000");
  });

  it("preserveColors={false} activa .sl-force-colors en la raíz", () => {
    const { container } = render(
      <SpinLoader
        variant="stroke-draw"
        svgString={SIMPLE_SVG}
        preserveColors={false}
      />
    );
    expect(
      container.querySelector(".sl-root")!.classList.contains("sl-force-colors")
    ).toBe(true);
  });

  it("strokeWidth se aplica por elemento", () => {
    const { container } = render(
      <SpinLoader variant="stroke-draw" svgString={SIMPLE_SVG} strokeWidth={7} />
    );
    const path = container.querySelector("path")!;
    expect(
      (path as SVGGeometryElement).style.getPropertyValue("stroke-width")
    ).toBe("7");
  });
});

describe("D10: cubo en StrictMode", () => {
  it("tras N intervalos la rotación equivale a N pasos, no 2N", () => {
    vi.useFakeTimers();
    const { container } = render(
      <React.StrictMode>
        <SpinLoader
          variant="cube-faces"
          svgString={SIMPLE_SVG}
          speedMs={1000}
        />
      </React.StrictMode>
    );
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    // Secuencia por defecto: paso1=right (y+90), paso2=up (x+90), paso3=right (y+90)
    const cube = container.querySelector(".sl-cube") as HTMLElement;
    expect(cube.style.transform).toBe("rotateX(90deg) rotateY(180deg)");
  });
});
