import React from "react";
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { SpinLoader } from "../src/SpinLoader";

/**
 * Regresiones de la depuración visual de la v0.1.0 (2026-12-27).
 *
 * La demo pública reveló tres defectos que las suites de las Fases 2/3
 * no podían ver: probaban matemáticas y estructura, no el resultado
 * renderizado. Cada bloque fija el comportamiento corregido en lo que
 * jsdom SÍ puede comprobar (DOM, estilos inline y el contrato del CSS
 * servido); la confirmación visual final en un navegador real queda
 * como verificación manual pendiente y así se declara.
 *
 * Segunda ronda (S3-bis / S4-bis): con la primera corrección puesta en
 * la demo, los ojos volvieron a mandar — el líquido se VEÍA pero su
 * superficie no se movía, y el cubo renderizaba una cara plana sin
 * volumen ni rotación perceptible. Estos bloques fijan la nueva
 * estructura (clip fuera del nodo animado; caras con superficie) en lo
 * comprobable por jsdom/CSS; la verificación VISUAL en la demo sigue
 * pendiente de revisión humana y NO se declara hecha aquí.
 */

// Mismos stubs de entorno que las suites anteriores.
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

// OJO: resolver el CSS con import.meta.url no es fiable bajo
// vite-node (resolvía al propio archivo de test y los contains()
// pasaban en falso contra los literales del test). Se busca el CSS
// real del paquete desde el cwd donde corre vitest.
const cssOf = (name: string) => {
  // Desde la v0.3.0 las hojas viven en @strokeload/core (fuente única
  // para los tres adaptadores); se resuelven primero ahí y solo como
  // respaldo en el propio paquete.
  const candidates = [
    path.resolve(process.cwd(), "../core/src/animations", name),
    path.resolve(process.cwd(), "packages/core/src/animations", name),
    path.resolve(process.cwd(), "src/animations", name),
    path.resolve(
      process.cwd(),
      "packages/react-spinloaders/src/animations",
      name
    ),
  ];
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error(`CSS del paquete no encontrado: ${name}`);
  const css = readFileSync(found, "utf8");
  // Guardia anti-falso-positivo: el CSS real nunca contiene código TS.
  if (css.includes("import React")) {
    throw new Error(`cssOf leyó un archivo equivocado para ${name}`);
  }
  return css;
};

/**
 * Extrae el bloque de declaraciones de una REGLA del CSS. Busca el
 * selector seguido de "{" (posición de regla), porque los comentarios
 * del propio CSS también nombran los selectores y un indexOf simple
 * extraería el bloque equivocado.
 */
function ruleBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`${escaped}\\s*\\{`).exec(css);
  if (!m) return "";
  const open = css.indexOf("{", m.index);
  const close = css.indexOf("}", open);
  return css.slice(open + 1, close);
}

// El fixture real de «Logo simple» (fixtures/logo-single.svg): una sola
// línea horizontal de longitud 80.
const LINE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
  '<path data-len="80" d="M10 50 L90 50" stroke="#00F2FE" stroke-width="6" fill="none" stroke-linecap="round"/></svg>';

// El fixture real de «Silueta» (fixtures/silueta-cerrada.svg): triángulo
// cerrado con relleno OPACO #10222E — a diferencia del CLOSED_SVG de la
// Fase 3, que usaba fill="none" y por eso nunca destapó la oclusión.
const OPAQUE_SILHOUETTE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
  '<path data-len="240" d="M50 5 L95 85 L5 85 Z" fill="#10222E" stroke="#00A599" stroke-width="3"/></svg>';

describe("S2: stroke-draw reinicia la animación tras medir el trazo", () => {
  it("la línea de 80 recibe su --sl-dash real y la animación NO queda apagada inline", () => {
    const { container } = render(
      <SpinLoader variant="stroke-draw" svgString={LINE_SVG} />
    );
    const path = container.querySelector("path") as unknown as SVGGeometryElement;
    expect(path.style.getPropertyValue("--sl-dash")).toBe("80");
    expect(path.style.getPropertyValue("stroke-dasharray")).toBe("80");
    // El reinicio (animation:none -> reflow -> retirar el inline) debe
    // dejar el shorthand inline LIMPIO: si quedara "none", el loader
    // quedaría congelado para siempre en los navegadores reales.
    expect(path.style.getPropertyValue("animation")).toBe("");
    // En indeterminate no hay dashoffset inline: manda el CSS.
    expect(path.style.getPropertyValue("stroke-dashoffset")).toBe("");
  });

  it("stroke-reveal también deja la animación en manos del CSS tras medir", () => {
    const { container } = render(
      <SpinLoader variant="stroke-reveal" svgString={LINE_SVG} />
    );
    const path = container.querySelector("path") as unknown as SVGGeometryElement;
    expect(path.style.getPropertyValue("--sl-dash")).toBe("80");
    expect(path.style.getPropertyValue("animation")).toBe("");
  });

  it("el contrato CSS del ciclo sigue siendo dashoffset var(--sl-dash) -> 0", () => {
    const css = cssOf("stroke-draw.css");
    expect(css).toContain("@keyframes sl-draw");
    expect(css).toContain("stroke-dashoffset: var(--sl-dash, 240)");
    expect(css).toContain("stroke-dashoffset: 0");
  });
});

describe("S3: liquid-fill con silueta de relleno opaco", () => {
  it("el líquido existe Y el fill opaco del contorno se neutraliza (el trazo queda)", () => {
    const { container } = render(
      <SpinLoader variant="liquid-fill" svgString={OPAQUE_SILHOUETTE_SVG} />
    );
    const root = container.querySelector(".sl-root")!;
    // No hay fallback: la silueta cerrada es utilizable.
    expect(root.classList.contains("sl-variant-liquid-fill")).toBe(true);
    expect(root.getAttribute("data-liquid-fallback")).toBeNull();
    // El líquido se construyó dentro del recorte.
    const group = container.querySelector(".sl-liquid-group");
    expect(group).not.toBeNull();
    expect(container.querySelector(".sl-liquid-body")).not.toBeNull();
    // El contorno original (fuera del clipPath) ya no tapa el líquido:
    // su fill inline es "none" y su stroke se conserva intacto.
    const clip = container.querySelector("clipPath")!;
    // Fuera del clip quedan el contorno original y la ola viajera
    // (un <path> dentro del grupo del líquido, rediseño).
    const contour = Array.from(container.querySelectorAll("path")).filter(
      (p) => !clip.contains(p) && !p.classList.contains("sl-liquid-wave")
    );
    expect(contour.length).toBe(1);
    expect(
      (contour[0] as SVGGeometryElement).style.getPropertyValue("fill")
    ).toBe("none");
    expect(contour[0].getAttribute("stroke")).toBe("#00A599");
  });

  it("el contrato CSS del vaivén indeterminado sigue cableado", () => {
    const css = cssOf("liquid-fill.css");
    expect(css).toContain("@keyframes sl-liquid-bob");
    const group = ruleBlock(css, ".sl-liquid-group");
    expect(group).toContain("animation:");
    expect(group).toContain("sl-liquid-bob");
    expect(group).toContain("transform-box: fill-box");
    // Y en progress el bucle sigue apagado (nivel exacto, Fase 3).
    expect(css).toContain(".sl-mode-progress .sl-liquid-group");
  });
});

describe("S3-bis: el clip ya no vive en el nodo animado y el vaivén se percibe", () => {
  it("el clip-path va en el <g> exterior (.sl-liquid-clip) y el grupo animado cuelga de él sin clip", () => {
    const { container } = render(
      <SpinLoader variant="liquid-fill" svgString={OPAQUE_SILHOUETTE_SVG} />
    );
    const clip = container.querySelector("clipPath")!;
    const clipId = clip.getAttribute("id");
    const wrap = container.querySelector(".sl-liquid-clip")!;
    expect(wrap).not.toBeNull();
    expect(wrap.tagName.toLowerCase()).toBe("g");
    expect(wrap.getAttribute("clip-path")).toBe(`url(#${clipId})`);
    // El grupo animado es hijo DIRECTO del envoltorio y no lleva clip:
    // esa es la separación que persigue la corrección.
    const group = container.querySelector(".sl-liquid-group")!;
    expect(group.parentElement).toBe(wrap);
    expect(group.getAttribute("clip-path")).toBeNull();
    // Idempotencia: exactamente un envoltorio y un grupo por instancia.
    expect(container.querySelectorAll(".sl-liquid-clip").length).toBe(1);
    expect(container.querySelectorAll(".sl-liquid-group").length).toBe(1);
    // Cuerpo y ola siguen dentro del grupo animado.
    expect(group.querySelector(".sl-liquid-body")).not.toBeNull();
    expect(group.querySelector(".sl-liquid-wave")).not.toBeNull();
  });

  it("la ola es un path viajero: cubre >=2× el ancho, shift de un periodo y fill con --sl-liquid-wave", () => {
    const { container } = render(
      <SpinLoader variant="liquid-fill" svgString={OPAQUE_SILHOUETTE_SVG} />
    );
    const wave = container.querySelector(".sl-liquid-wave")!;
    expect(wave.tagName.toLowerCase()).toBe("path");
    // viewBox 0 0 100 100: la ola cubre 2×100 + periodo(25) = 225.
    const d = wave.getAttribute("d")!;
    const nums = Array.from(d.matchAll(/-?\d*\.?\d+/g)).map((m) =>
      Number(m[0])
    );
    expect(Math.max(...nums)).toBeGreaterThanOrEqual(200);
    // El viaje en X es exactamente un periodo: 100/4 = 25.
    expect(
      (wave as SVGGeometryElement).style.getPropertyValue("--sl-wave-shift")
    ).toBe("-25px");
    expect(
      (wave as SVGGeometryElement).style.getPropertyValue("fill")
    ).toContain("--sl-liquid-wave");
    // La elipse que rotaba desapareció del todo.
    expect(container.querySelector(".sl-liquid-wave-el")).toBeNull();
    expect(container.querySelector("ellipse")).toBeNull();
  });

  it("el vaivén CSS amplía su amplitud (18% / -30%) y la variable de la ola tiene default", () => {
    const css = cssOf("liquid-fill.css");
    expect(css).toContain("translateY(18%)");
    expect(css).toContain("translateY(-30%)");
    // Ola viajera: keyframes de translateX con la distancia por variable
    // y la rotación de la elipse fuera del CSS.
    expect(css).toContain("@keyframes sl-liquid-wave-x");
    expect(css).toContain("translateX(var(--sl-wave-shift");
    expect(css).not.toContain("sl-liquid-spin");
    expect(css).not.toContain(".sl-liquid-wave-el");
    // En progress solo se apaga el vaivén Y del grupo; la ola no se
    // apaga (su viaje en X no altera el nivel exacto).
    expect(css).not.toMatch(/\.sl-mode-progress[^{]*\.sl-liquid-wave/);
    // El default aclarado de --sl-liquid-wave vive en la base común y
    // se deriva de --sl-liquid con color-mix.
    const base = cssOf("strokeload.css");
    expect(base).toContain("--sl-liquid-wave:");
    expect(base).toContain("color-mix");
  });

  it("en progress la estructura es la misma y el nivel sigue exacto (ancla 65%)", () => {
    const { container } = render(
      <SpinLoader
        variant="liquid-fill"
        svgString={OPAQUE_SILHOUETTE_SVG}
        mode="progress"
        progress={65}
      />
    );
    const wrap = container.querySelector(".sl-liquid-clip")!;
    const group = container.querySelector(".sl-liquid-group")!;
    expect(group.parentElement).toBe(wrap);
    expect(group.getAttribute("clip-path")).toBeNull();
    const body = container.querySelector(".sl-liquid-body")!;
    expect(body.getAttribute("y")).toBe("35");
    expect(body.getAttribute("height")).toBe("65");
  });
});

describe("S4: cube-faces con un solo svgString (patrón del playground)", () => {
  it("las 6 caras se inyectan, cada una con su <svg> y el trazo dentro", () => {
    const { container } = render(
      <SpinLoader
        variant="cube-faces"
        svgString={LINE_SVG}
        cube={{ faces: [LINE_SVG], mode: "sequence" }}
      />
    );
    const faces = container.querySelectorAll(".sl-cube-face");
    expect(faces.length).toBe(6);
    faces.forEach((face) => {
      const svg = face.querySelector("svg");
      expect(svg).not.toBeNull();
      expect(svg!.querySelector("path")).not.toBeNull();
    });
    // Las seis posiciones del cubo están presentes.
    for (const pos of ["front", "right", "back", "left", "top", "bottom"]) {
      expect(container.querySelector(`.sl-cube-face--${pos}`)).not.toBeNull();
    }
  });

  it("sin prop cube, la cara sale del svgString (respaldo del componente)", () => {
    const { container } = render(
      <SpinLoader variant="cube-faces" svgString={LINE_SVG} />
    );
    const faces = container.querySelectorAll(".sl-cube-face");
    expect(faces.length).toBe(6);
    expect(faces[0].querySelector("svg path")).not.toBeNull();
  });

  it("el contrato CSS da caja de bloque a escena y cubo, y tamaño al SVG de cada cara", () => {
    const css = cssOf("cube-faces.css");
    // Sin display:block, un <span> ignora width/height y no es
    // transformable: el cubo colapsaba a tamaño cero (vista vacía).
    expect(ruleBlock(css, ".sl-cube-scene")).toContain("display: block");
    expect(ruleBlock(css, ".sl-cube")).toContain("display: block");
    expect(ruleBlock(css, ".sl-cube")).toContain(
      "transform-style: preserve-3d"
    );
    const faceSvg = ruleBlock(css, ".sl-cube-face svg");
    expect(faceSvg).toContain("width: 100%");
    expect(faceSvg).toContain("height: 100%");
  });

  it("S4-bis: cada cara tiene superficie (fondo por posición y contorno) derivada de --sl-stroke", () => {
    const css = cssOf("cube-faces.css");
    // Contorno común de 1px a baja opacidad sobre la clase base.
    const face = ruleBlock(css, ".sl-cube-face");
    expect(face).toContain("border:");
    expect(face).toContain("color-mix");
    expect(face).toContain("var(--sl-stroke");
    // Fondo con tinte DISTINTO por posición: ese sombreado fijo es la
    // señal visual de la orientación (antes las 6 caras eran la misma
    // imagen transparente y el cubo se leía como un logo plano).
    const tints = new Set<string>();
    for (const pos of ["front", "right", "back", "left", "top", "bottom"]) {
      const block = ruleBlock(css, `.sl-cube-face--${pos}`);
      expect(block).toContain("background:");
      expect(block).toContain("color-mix");
      expect(block).toContain("var(--sl-stroke");
      // El transform de posición de cada cara se conserva intacto.
      expect(block).toContain("translateZ");
      const m = /background:[^;]*?(\d+(?:\.\d+)?)%\s*,\s*transparent/.exec(block);
      expect(m).not.toBeNull();
      tints.add(m![1]);
    }
    // No todas las caras comparten el mismo tinte.
    expect(tints.size).toBeGreaterThan(1);
  });
});
