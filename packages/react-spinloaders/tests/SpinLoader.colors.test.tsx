import React from "react";
import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { SpinLoader } from "../src/SpinLoader";

/**
 * stroke-color — los dos tonos entre los que interpola la variante los
 * define el usuario con colors.stroke (tono 1) y colors.strokeAlt (tono 2);
 * llegan a la raíz como --sl-stroke / --sl-stroke-alt, que son las dos
 * paradas de los keyframes sl-stroke-color. Sin colors, mandan los
 * defaults de la paleta (#00F2FE → #00A599).
 */

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M10 50 L90 50" stroke="#111111" stroke-width="6" fill="none"/></svg>`;

beforeAll(() => {
  (window as any).matchMedia = (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  });
});

afterEach(() => cleanup());

describe("stroke-color: dos tonos definibles por el usuario", () => {
  it("colors.stroke y colors.strokeAlt llegan como --sl-stroke / --sl-stroke-alt", () => {
    const { container } = render(
      <SpinLoader
        svgString={SVG}
        variant="stroke-color"
        colors={{ stroke: "#FF3355", strokeAlt: "#2266FF" }}
      />
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.style.getPropertyValue("--sl-stroke")).toBe("#FF3355");
    expect(root.style.getPropertyValue("--sl-stroke-alt")).toBe("#2266FF");
  });

  it("sin colors, no hay override en línea: mandan los defaults de la hoja de estilos", () => {
    // Los defaults de la paleta (#00F2FE → #00A599) viven en
    // animations/strokeload.css como --sl-stroke / --sl-stroke-alt sobre la
    // raíz; sin colors explícitos el componente no pone nada en línea.
    const { container } = render(<SpinLoader svgString={SVG} variant="stroke-color" />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.style.getPropertyValue("--sl-stroke")).toBe("");
    expect(root.style.getPropertyValue("--sl-stroke-alt")).toBe("");
  });

  it("con preserveColors, strokeAlt explícito manda aunque stroke no se pase", () => {
    const { container } = render(
      <SpinLoader svgString={SVG} variant="stroke-color" colors={{ strokeAlt: "#FFCC00" }} />
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.style.getPropertyValue("--sl-stroke-alt")).toBe("#FFCC00");
  });
});
