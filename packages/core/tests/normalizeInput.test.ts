import { describe, it, expect } from "vitest";
import { faceToMarkup, resolveSvgContent } from "../src/normalizeInput";
import type { StrokeManifest } from "@strokeload/core-schema";

function manifest(partial: Partial<StrokeManifest> = {}): StrokeManifest {
  return {
    version: "1.0.0",
    viewBox: "0 0 100 100",
    aspectRatio: 1,
    hasTextNodes: false,
    warnings: [],
    paths: [
      { id: "p0", d: "M0 0 L10 10", length: 14.14, hasStroke: true, hasFill: false },
      { id: "p1", d: "M0 0 Z", length: 0, hasStroke: false, hasFill: true },
    ],
    svgMarkup: '<svg viewBox="0 0 100 100"></svg>',
    ...partial,
  };
}

describe("resolveSvgContent", () => {
  it("manifest: markup del manifest y longitudes POR path (nunca una suma)", () => {
    const out = resolveSvgContent({ manifest: manifest() });
    expect(out.markup).toBe('<svg viewBox="0 0 100 100"></svg>');
    expect(out.lengths).toEqual([14.14, 0]);
  });
  it("manifest sin svgMarkup: markup null, longitudes presentes", () => {
    const out = resolveSvgContent({ manifest: manifest({ svgMarkup: undefined }) });
    expect(out.markup).toBeNull();
    expect(out.lengths).toEqual([14.14, 0]);
  });
  it("svgString: markup tal cual, sin longitudes (se miden en el navegador)", () => {
    const out = resolveSvgContent({ svgString: "<svg></svg>" });
    expect(out).toEqual({ markup: "<svg></svg>", lengths: [] });
  });
  it("el manifest manda sobre svgString; sin nada, null y []", () => {
    expect(resolveSvgContent({ manifest: manifest(), svgString: "<svg/>" }).markup)
      .toBe('<svg viewBox="0 0 100 100"></svg>');
    expect(resolveSvgContent({})).toEqual({ markup: null, lengths: [] });
    expect(resolveSvgContent({ children: "lo que sea" })).toEqual({
      markup: null,
      lengths: [],
    });
  });
});

describe("faceToMarkup", () => {
  it("string pasa tal cual; manifest aporta su svgMarkup", () => {
    expect(faceToMarkup("<svg/>")).toBe("<svg/>");
    expect(faceToMarkup(manifest())).toBe('<svg viewBox="0 0 100 100"></svg>');
    expect(faceToMarkup(manifest({ svgMarkup: undefined }))).toBe("");
  });
});
