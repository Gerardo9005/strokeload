import { describe, it, expect } from "vitest";
import {
  accumulatedTransform,
  boundsCoverViewBox,
  elementBoundsInViewBoxSpace,
  hasEffectiveStroke,
  isClosedGeometryElement,
  isClosedPathData,
  liquidLevel,
  parseViewBox,
  pathDataBounds,
  wavePathData,
  type GeometryElementLike,
  type MatrixLike,
  type StrokeInspectableElement,
  type ViewBox,
} from "../src/liquidGeometry";

const VB: ViewBox = { minX: 0, minY: 0, width: 100, height: 100 };

describe("parseViewBox", () => {
  it("espacios y comas", () => {
    expect(parseViewBox("0 0 100 100")).toEqual(VB);
    expect(parseViewBox("10, 20, 400, 100")).toEqual({
      minX: 10,
      minY: 20,
      width: 400,
      height: 100,
    });
  });
  it("inválido o ausente cae al default 0 0 100 100", () => {
    expect(parseViewBox(null)).toEqual(VB);
    expect(parseViewBox("basura")).toEqual(VB);
    expect(parseViewBox("0 0 -5 100")).toEqual(VB);
    expect(parseViewBox("0 0 100")).toEqual(VB);
  });
});

describe("criterio de silueta (P3)", () => {
  it("isClosedPathData detecta Z/z y solo eso", () => {
    expect(isClosedPathData("M0 0 L10 10 Z")).toBe(true);
    expect(isClosedPathData("m0 0 l10 10 z")).toBe(true);
    expect(isClosedPathData("M0 0 L10 10")).toBe(false);
    expect(isClosedPathData("")).toBe(false);
    expect(isClosedPathData(null)).toBe(false);
  });
  it("isClosedGeometryElement: formas básicas sí, trazos no", () => {
    expect(isClosedGeometryElement("circle", null)).toBe(true);
    expect(isClosedGeometryElement("RECT", null)).toBe(true);
    expect(isClosedGeometryElement("path", "M0 0 Z")).toBe(true);
    expect(isClosedGeometryElement("path", "M0 0 L5 5")).toBe(false);
    expect(isClosedGeometryElement("line", null)).toBe(false);
    expect(isClosedGeometryElement("polyline", null)).toBe(false);
  });
});

describe("pathDataBounds", () => {
  it("rect como path: exacto", () => {
    expect(pathDataBounds("M10 10 H90 V90 H10 Z")).toEqual({
      minX: 10,
      minY: 10,
      maxX: 90,
      maxY: 90,
    });
  });
  it("comandos relativos", () => {
    expect(pathDataBounds("m10 10 l80 0 l0 80 l-80 0 z")).toEqual({
      minX: 10,
      minY: 10,
      maxX: 90,
      maxY: 90,
    });
  });
  it("curvas: cota conservadora con puntos de control", () => {
    expect(pathDataBounds("M0 0 C 0 50, 50 50, 50 0")).toEqual({
      minX: 0,
      minY: 0,
      maxX: 50,
      maxY: 50,
    });
  });
  it("arcos: solo cuenta el extremo final", () => {
    expect(pathDataBounds("M0 0 A 25 25 0 0 1 50 0")).toEqual({
      minX: 0,
      minY: 0,
      maxX: 50,
      maxY: 0,
    });
  });
  it("sin puntos devuelve null", () => {
    expect(pathDataBounds(null)).toBeNull();
    expect(pathDataBounds("")).toBeNull();
    expect(pathDataBounds("Z")).toBeNull();
  });
});

describe("boundsCoverViewBox (regla de la placa, ≥98% del área)", () => {
  it("cobertura total o excedente cubre", () => {
    expect(boundsCoverViewBox({ minX: 0, minY: 0, maxX: 100, maxY: 100 }, VB)).toBe(true);
    expect(boundsCoverViewBox({ minX: -10, minY: -10, maxX: 110, maxY: 110 }, VB)).toBe(true);
  });
  it("un rect al 50% no es placa", () => {
    expect(boundsCoverViewBox({ minX: 0, minY: 0, maxX: 50, maxY: 100 }, VB)).toBe(false);
  });
  it("respeta el ratio pedido", () => {
    const b = { minX: 0, minY: 0, maxX: 60, maxY: 100 };
    expect(boundsCoverViewBox(b, VB, 0.5)).toBe(true);
    expect(boundsCoverViewBox(b, VB, 0.98)).toBe(false);
  });
});

describe("wavePathData (ola viajera)", () => {
  it("periodo = ancho/4 y cobertura = 2×ancho + 1 periodo", () => {
    const vb: ViewBox = { minX: 0, minY: 0, width: 400, height: 100 };
    const w = wavePathData(vb, 35);
    expect(w.period).toBe(100);
    expect(w.amplitude).toBeCloseTo(2.5);
    expect(w.d.startsWith("M 0 35")).toBe(true);
    // xEnd = 18 medios periodos × 50 = 900; baja hasta el fondo (100).
    expect(w.d).toContain("L 900 100 L 0 100 Z");
    expect((w.d.match(/ T /g) ?? []).length).toBe(17);
  });
  it("amplitud mínima 0.5 en viewBox diminutos", () => {
    const w = wavePathData({ minX: 0, minY: 0, width: 40, height: 10 }, 5);
    expect(w.amplitude).toBe(0.5);
  });
});

describe("liquidLevel (nivel exacto en progress)", () => {
  it("ancla conocida: 65 en 100×100 → superficie 35, cuerpo 65", () => {
    expect(liquidLevel(VB, 65)).toEqual({ surfaceY: 35, bodyHeight: 65 });
  });
  it("extremos y clamp", () => {
    expect(liquidLevel(VB, 0)).toEqual({ surfaceY: 100, bodyHeight: 0 });
    expect(liquidLevel(VB, 100)).toEqual({ surfaceY: 0, bodyHeight: 100 });
    expect(liquidLevel(VB, 250)).toEqual({ surfaceY: 0, bodyHeight: 100 });
    expect(liquidLevel(VB, -10)).toEqual({ surfaceY: 100, bodyHeight: 0 });
  });
  it("viewBox con origen desplazado", () => {
    expect(
      liquidLevel({ minX: 10, minY: 20, width: 200, height: 100 }, 50)
    ).toEqual({ surfaceY: 70, bodyHeight: 50 });
  });
});

// --- Dobles estructurales para lo que en el navegador mide el DOM ---

function strokeEl(
  attrs: Record<string, string>,
  parent: StrokeInspectableElement | null = null,
  styleStroke = "",
  tag = "path"
): StrokeInspectableElement {
  return {
    tagName: tag,
    getAttribute: (n) => attrs[n] ?? null,
    style: { getPropertyValue: (p) => (p === "stroke" ? styleStroke : "") },
    parentElement: parent,
  };
}

describe("hasEffectiveStroke", () => {
  it("atributo propio o estilo inline cuentan", () => {
    expect(hasEffectiveStroke(strokeEl({ stroke: "#EFF0F1" }))).toBe(true);
    expect(hasEffectiveStroke(strokeEl({}, null, "#00F2FE"))).toBe(true);
  });
  it('stroke="none" explícito (o vacío) es «sin trazo»', () => {
    expect(hasEffectiveStroke(strokeEl({ stroke: "none" }))).toBe(false);
    expect(hasEffectiveStroke(strokeEl({ stroke: "  " }))).toBe(false);
    expect(hasEffectiveStroke(strokeEl({}, null, "NONE"))).toBe(false);
    expect(hasEffectiveStroke(strokeEl({}))).toBe(false);
  });
  it("se hereda de un ancestro <g> o del propio <svg>", () => {
    const g = strokeEl({ stroke: "#123456" }, null, "", "g");
    expect(hasEffectiveStroke(strokeEl({}, g))).toBe(true);
    const svg = strokeEl({ stroke: "#123456" }, null, "", "svg");
    const g2 = strokeEl({}, svg, "", "g");
    expect(hasEffectiveStroke(strokeEl({}, g2))).toBe(true);
  });
  it("la búsqueda se detiene en el <svg>: lo de fuera no cuenta", () => {
    const fuera = strokeEl({ stroke: "#123456" }, null, "", "div");
    const svg = strokeEl({}, fuera, "", "svg");
    expect(hasEffectiveStroke(strokeEl({}, svg))).toBe(false);
  });
});

function mat(
  a = 1,
  b = 0,
  c = 0,
  d = 1,
  e = 0,
  f = 0
): MatrixLike {
  return {
    a,
    b,
    c,
    d,
    e,
    f,
    inverse() {
      const det = a * d - b * c;
      return mat(
        d / det,
        -b / det,
        -c / det,
        a / det,
        (c * f - d * e) / det,
        (b * e - a * f) / det
      );
    },
    multiply(o: MatrixLike) {
      return mat(
        a * o.a + c * o.b,
        b * o.a + d * o.b,
        a * o.c + c * o.d,
        b * o.c + d * o.d,
        a * o.e + c * o.f + e,
        b * o.e + d * o.f + f
      );
    },
  };
}

function geoEl(
  tag: string,
  attrs: Record<string, string> = {},
  extra: Partial<GeometryElementLike> = {}
): GeometryElementLike {
  return {
    tagName: tag,
    getAttribute: (n) => attrs[n] ?? null,
    ...extra,
  };
}

describe("elementBoundsInViewBoxSpace (degradación por atributos)", () => {
  const svg = geoEl("svg");
  it("rect, circle y polygon desde atributos, sin getBBox", () => {
    expect(
      elementBoundsInViewBoxSpace(
        geoEl("rect", { x: "0", y: "0", width: "512", height: "512" }),
        svg
      )
    ).toEqual({ minX: 0, minY: 0, maxX: 512, maxY: 512 });
    expect(
      elementBoundsInViewBoxSpace(geoEl("circle", { cx: "50", cy: "50", r: "20" }), svg)
    ).toEqual({ minX: 30, minY: 30, maxX: 70, maxY: 70 });
    expect(
      elementBoundsInViewBoxSpace(
        geoEl("polygon", { points: "0,0 100,0 50,80" }),
        svg
      )
    ).toEqual({ minX: 0, minY: 0, maxX: 100, maxY: 80 });
  });
  it("path sin getBBox no tiene degradación: null", () => {
    expect(elementBoundsInViewBoxSpace(geoEl("path", { d: "M0 0 Z" }), svg)).toBeNull();
  });
  it("con getBBox y sin CTM, los bounds son los del bbox", () => {
    const el = geoEl("path", { d: "M0 0 Z" }, {
      getBBox: () => ({ x: 5, y: 6, width: 10, height: 20 }),
    });
    expect(elementBoundsInViewBoxSpace(el, svg)).toEqual({
      minX: 5,
      minY: 6,
      maxX: 15,
      maxY: 26,
    });
  });
});

describe("accumulatedTransform (matriz vía CTM inyectado)", () => {
  it("identidad o sin getCTM → null", () => {
    const svg = geoEl("svg", {}, { getCTM: () => mat() });
    const el = geoEl("path", {}, { getCTM: () => mat() });
    expect(accumulatedTransform(el, svg)).toBeNull();
    expect(accumulatedTransform(geoEl("path"), svg)).toBeNull();
  });
  it("translate+scale del ancestro se compone en la matriz del clon", () => {
    const svg = geoEl("svg", {}, { getCTM: () => mat() });
    const el = geoEl("path", {}, { getCTM: () => mat(2, 0, 0, 2, 10, 20) });
    expect(accumulatedTransform(el, svg)).toBe("matrix(2 0 0 2 10 20)");
  });
});
