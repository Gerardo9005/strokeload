import React from "react";
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { SpinLoader } from "../src/SpinLoader";
import {
  isClosedPathData,
  liquidLevel,
  parseViewBox,
} from "../src/utils/liquidGeometry";
import type { StrokeManifest } from "@strokeload/core-schema";

// Mismos stubs de entorno que la suite de la Fase 2 (jsdom no implementa
// matchMedia ni getTotalLength).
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
});

const TRIANGLE_D = "M50 5 L95 85 L5 85 Z";
const CLOSED_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
  `<path data-len="240" d="${TRIANGLE_D}" stroke="#123456" fill="none"/></svg>`;

const OPEN_LINE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
  '<path data-len="80" d="M10 50 L90 50" stroke="#123456" fill="none"/></svg>';

const TRIANGLE_MANIFEST: StrokeManifest = {
  version: "1.0.0",
  viewBox: "0 0 100 100",
  aspectRatio: 1,
  hasTextNodes: false,
  warnings: [],
  paths: [
    { id: "path-1", d: TRIANGLE_D, length: 240, hasStroke: true, hasFill: true },
  ],
  svgMarkup: CLOSED_SVG,
};

const LINE_MANIFEST: StrokeManifest = {
  version: "1.0.0",
  viewBox: "0 0 100 100",
  aspectRatio: 1,
  hasTextNodes: false,
  warnings: [],
  paths: [
    { id: "path-1", d: "M10 50 L90 50", length: 80, hasStroke: true, hasFill: false },
  ],
  svgMarkup:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    '<path d="M10 50 L90 50" stroke="#00F2FE" fill="none"/></svg>',
};

describe("utilidades de líquido (liquidGeometry)", () => {
  it("liquidLevel: progress=65 en 100x100 -> superficie 35, cuerpo 65", () => {
    const lvl = liquidLevel(parseViewBox("0 0 100 100"), 65);
    expect(lvl.surfaceY).toBe(35);
    expect(lvl.bodyHeight).toBe(65);
  });

  it("parseViewBox acepta comas y aplica el respaldo si es inválido", () => {
    expect(parseViewBox("0,0,200,50")).toEqual({
      minX: 0,
      minY: 0,
      width: 200,
      height: 50,
    });
    expect(parseViewBox("basura")).toEqual({
      minX: 0,
      minY: 0,
      width: 100,
      height: 100,
    });
  });

  it("isClosedPathData distingue trazos cerrados de abiertos", () => {
    expect(isClosedPathData(TRIANGLE_D)).toBe(true);
    expect(isClosedPathData("M10 50 L90 50")).toBe(false);
    expect(isClosedPathData(null)).toBe(false);
  });
});

describe("D6: progreso visual en trazos", () => {
  it("stroke-draw con progress=65 fija dashoffset = L x 0.35 y marca el modo", () => {
    const { container } = render(
      <SpinLoader
        variant="stroke-draw"
        manifest={LINE_MANIFEST}
        mode="progress"
        progress={65}
      />
    );
    const root = container.querySelector(".sl-root")!;
    // La clase es el gancho CSS que apaga la animación en bucle.
    expect(root.classList.contains("sl-mode-progress")).toBe(true);
    const path = container.querySelector("path")!;
    const style = (path as SVGGeometryElement).style;
    expect(style.getPropertyValue("stroke-dasharray")).toBe("80");
    // 80 x (1 - 0.65) = 28
    expect(style.getPropertyValue("stroke-dashoffset")).toBe("28");
  });

  it("stroke-reveal con progress=65 también queda fijo en el avance", () => {
    const { container } = render(
      <SpinLoader
        variant="stroke-reveal"
        manifest={LINE_MANIFEST}
        mode="progress"
        progress={65}
      />
    );
    const path = container.querySelector("path")!;
    expect(
      (path as SVGGeometryElement).style.getPropertyValue("stroke-dashoffset")
    ).toBe("28");
  });

  it("en indeterminate NO se fija dashoffset inline (manda el CSS)", () => {
    const { container } = render(
      <SpinLoader variant="stroke-draw" manifest={LINE_MANIFEST} />
    );
    const path = container.querySelector("path")!;
    expect(
      (path as SVGGeometryElement).style.getPropertyValue("stroke-dashoffset")
    ).toBe("");
    expect(
      container.querySelector(".sl-root")!.classList.contains("sl-mode-progress")
    ).toBe(false);
  });

  it("progress fuera de rango se acota también en lo visual", () => {
    const { container } = render(
      <SpinLoader
        variant="stroke-draw"
        manifest={LINE_MANIFEST}
        mode="progress"
        progress={140}
      />
    );
    const path = container.querySelector("path")!;
    // Acotado a 100 -> dashoffset = 80 x 0 = 0 (trazo completo).
    expect(
      (path as SVGGeometryElement).style.getPropertyValue("stroke-dashoffset")
    ).toBe("0");
  });
});

describe("D7: líquido con silueta", () => {
  it("crea un clipPath con la geometría y el envoltorio lo referencia (S3-bis)", () => {
    const { container } = render(
      <SpinLoader variant="liquid-fill" svgString={CLOSED_SVG} />
    );
    const clip = container.querySelector("clipPath");
    expect(clip).not.toBeNull();
    expect(clip!.getAttribute("clipPathUnits")).toBe("userSpaceOnUse");
    const clipId = clip!.getAttribute("id");
    expect(clipId).toBeTruthy();
    // La geometría del clip es la del propio SVG (el triángulo).
    const clipPathEl = clip!.querySelector("path");
    expect(clipPathEl).not.toBeNull();
    expect(clipPathEl!.getAttribute("d")).toBe(TRIANGLE_D);
    // S3-bis: el clip-path vive en el <g> EXTERIOR estático
    // (.sl-liquid-clip) y el grupo ANIMADO (.sl-liquid-group) va dentro
    // SIN clip-path: clip y transform CSS en el mismo nodo SVG es la
    // combinación bajo sospecha de que Blink/WebView no repinte el
    // nodo animado (la demo mostraba el nivel pero no el vaivén).
    const wrap = container.querySelector(".sl-liquid-clip")!;
    expect(wrap).not.toBeNull();
    expect(wrap.getAttribute("clip-path")).toBe(`url(#${clipId})`);
    const group = container.querySelector(".sl-liquid-group")!;
    expect(group).not.toBeNull();
    expect(wrap.contains(group)).toBe(true);
    expect(group.getAttribute("clip-path")).toBeNull();
    expect(group.querySelector(".sl-liquid-body")).not.toBeNull();
    // El contorno original sigue presente FUERA del clip (visible encima).
    const allPaths = Array.from(container.querySelectorAll("path"));
    const contour = allPaths.filter((p) => !clip!.contains(p));
    // El contorno original + la ola viajera (un <path> dentro del grupo).
    const contourOnly = contour.filter(
      (p) => !p.classList.contains("sl-liquid-wave")
    );
    expect(contourOnly.length).toBe(1);
    expect(contourOnly[0].getAttribute("d")).toBe(TRIANGLE_D);
    // La ola ya no es un elemento HTML: es un <path> SVG dentro del
    // grupo del líquido (rediseño según la referencia de Gerardo).
    const wave = container.querySelector(".sl-liquid-wave")!;
    expect(wave).not.toBeNull();
    expect(wave.tagName.toLowerCase()).toBe("path");
    expect(container.querySelector(".sl-liquid-group")!.contains(wave)).toBe(
      true
    );
  });

  it("la geometría del clip puede salir del manifest (paths de la Fase 1)", () => {
    const { container } = render(
      <SpinLoader variant="liquid-fill" manifest={TRIANGLE_MANIFEST} />
    );
    const clip = container.querySelector("clipPath")!;
    expect(clip).not.toBeNull();
    expect(clip.querySelector("path")!.getAttribute("d")).toBe(TRIANGLE_D);
  });

  it("en progress=65 el nivel del líquido se detiene al 65%", () => {
    const { container } = render(
      <SpinLoader
        variant="liquid-fill"
        svgString={CLOSED_SVG}
        mode="progress"
        progress={65}
      />
    );
    const body = container.querySelector(".sl-liquid-body")!;
    expect(body).not.toBeNull();
    // viewBox 0 0 100 100: superficie a 35 desde arriba, cuerpo de 65.
    expect(body.getAttribute("y")).toBe("35");
    expect(body.getAttribute("height")).toBe("65");
    // La ola viajera (rediseño) es un <path> cuya superficie media se
    // ancla EXACTAMENTE a la misma superficie: su `d` arranca en y=35.
    const wave = container.querySelector(".sl-liquid-wave")!;
    expect(wave).not.toBeNull();
    expect(wave.tagName.toLowerCase()).toBe("path");
    const m = /^M\s+([\d.-]+)\s+([\d.-]+)/.exec(wave.getAttribute("d") ?? "");
    expect(m).not.toBeNull();
    expect(Number(m![2])).toBe(35);
    // Sin bucle en progress: la clase que apaga la animación está presente.
    expect(
      container.querySelector(".sl-root")!.classList.contains("sl-mode-progress")
    ).toBe(true);
  });

  it("dos instancias generan ids de clipPath distintos y bien referenciados", () => {
    const { container } = render(
      <>
        <SpinLoader variant="liquid-fill" svgString={CLOSED_SVG} />
        <SpinLoader variant="liquid-fill" svgString={CLOSED_SVG} />
      </>
    );
    const clips = Array.from(container.querySelectorAll("clipPath"));
    expect(clips.length).toBe(2);
    const ids = clips.map((c) => c.getAttribute("id"));
    expect(ids[0]).toBeTruthy();
    expect(ids[1]).toBeTruthy();
    expect(ids[0]).not.toBe(ids[1]);
    const groups = Array.from(container.querySelectorAll(".sl-liquid-group"));
    expect(groups.length).toBe(2);
    // Cada ENVOLTORIO (S3-bis: el portador del clip-path) referencia el
    // clip de SU propio svg, y el grupo animado cuelga de él sin clip.
    const wraps = Array.from(container.querySelectorAll(".sl-liquid-clip"));
    expect(wraps.length).toBe(2);
    wraps.forEach((w, i) => {
      const svg = w.closest("svg")!;
      const ownClip = svg.querySelector("clipPath")!;
      expect(w.getAttribute("clip-path")).toBe(
        `url(#${ownClip.getAttribute("id")})`
      );
      expect(ids).toContain(ownClip.getAttribute("id"));
      const inner = w.querySelector(".sl-liquid-group")!;
      expect(inner).not.toBeNull();
      expect(inner.getAttribute("clip-path")).toBeNull();
      expect(i).toBeLessThan(2);
    });
  });
});

describe("P3: fallback sin silueta cerrada", () => {
  it("una sola línea abierta avisa por consola y cae a stroke-draw", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { container } = render(
      <SpinLoader variant="liquid-fill" svgString={OPEN_LINE_SVG} />
    );
    const root = container.querySelector(".sl-root")!;
    expect(root.classList.contains("sl-variant-stroke-draw")).toBe(true);
    expect(root.classList.contains("sl-variant-liquid-fill")).toBe(false);
    expect(root.getAttribute("data-liquid-fallback")).toBe("true");
    // No se construyó ningún líquido.
    expect(container.querySelector("clipPath")).toBeNull();
    expect(container.querySelector(".sl-liquid-clip")).toBeNull();
    expect(container.querySelector(".sl-liquid-group")).toBeNull();
    // El aviso es claro y menciona la silueta.
    const messages = warn.mock.calls.map((c) => String(c[0])).join(" ");
    expect(messages).toContain("silueta cerrada");
    expect(messages).toContain("stroke-draw");
  });

  it("una forma básica cerrada (circle) SÍ es silueta utilizable", () => {
    const circleSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
      '<circle data-len="188" cx="50" cy="50" r="30" stroke="#123456" fill="none"/></svg>';
    const { container } = render(
      <SpinLoader variant="liquid-fill" svgString={circleSvg} />
    );
    const root = container.querySelector(".sl-root")!;
    expect(root.classList.contains("sl-variant-liquid-fill")).toBe(true);
    const clip = container.querySelector("clipPath")!;
    expect(clip).not.toBeNull();
    expect(clip.querySelector("circle")).not.toBeNull();
  });
});
