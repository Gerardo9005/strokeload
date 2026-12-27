import { describe, it, expect, vi } from "vitest";
import {
  sanitizeSvgMarkup,
  sanitizeSvgWithDom,
  type SvgDomAdapter,
  type SvgElementLike,
} from "../src/sanitizeSvg";

/**
 * Sanitización en el núcleo: la lógica de limpieza se prueba SIN DOM,
 * con un árbol falso que cumple SvgElementLike y un adaptador falso.
 * El adaptador de navegador (DOMParser real) lo ejercita la suite del
 * paquete React en jsdom, como antes de la extracción.
 */
class FakeEl implements SvgElementLike {
  tagName: string;
  localName: string;
  children: FakeEl[] = [];
  private attrs = new Map<string, string>();
  private parent: FakeEl | null = null;

  constructor(
    tag: string,
    attrs: Record<string, string> = {},
    children: FakeEl[] = []
  ) {
    this.tagName = tag.toUpperCase();
    this.localName = tag.toLowerCase();
    for (const [k, v] of Object.entries(attrs)) this.attrs.set(k, v);
    for (const c of children) {
      c.parent = this;
      this.children.push(c);
    }
  }

  get attributes() {
    return [...this.attrs.entries()].map(([name, value]) => ({ name, value }));
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attrs.delete(name);
  }

  remove(): void {
    if (this.parent) {
      this.parent.children = this.parent.children.filter((c) => c !== this);
      this.parent = null;
    }
  }
}

function serializeFake(el: FakeEl): string {
  const attrs = el.attributes
    .map((a) => ` ${a.name}="${a.value}"`)
    .join("");
  const kids = el.children.map(serializeFake).join("");
  return `<${el.localName}${attrs}>${kids}</${el.localName}>`;
}

function fakeAdapter(root: FakeEl | null): SvgDomAdapter {
  return {
    parse: () => root,
    serialize: (r) => serializeFake(r as FakeEl),
  };
}

describe("sanitizeSvgWithDom (árbol falso, sin DOM)", () => {
  it("elimina etiquetas peligrosas a cualquier profundidad", () => {
    const root = new FakeEl("svg", {}, [
      new FakeEl("g", {}, [
        new FakeEl("script", {}, []),
        new FakeEl("path", { d: "M0 0 L10 10" }),
      ]),
      new FakeEl("foreignObject", {}, [new FakeEl("path", { d: "M1 1" })]),
      new FakeEl("iframe", {}, []),
    ]);
    const out = sanitizeSvgWithDom("<svg/>", fakeAdapter(root));
    expect(out).not.toContain("script");
    expect(out).not.toContain("foreignObject");
    expect(out).not.toContain("iframe");
    expect(out).toContain('d="M0 0 L10 10"');
    // El path dentro de foreignObject cae con su padre.
    expect(out).not.toContain('d="M1 1"');
  });

  it("elimina atributos on* en cualquier nivel, incluida la raíz", () => {
    const root = new FakeEl("svg", { onload: "alert(1)", viewBox: "0 0 10 10" }, [
      new FakeEl("path", { d: "M0 0", onclick: "x()" }),
    ]);
    const out = sanitizeSvgWithDom("<svg/>", fakeAdapter(root)) ?? "";
    expect(out).not.toContain("onload");
    expect(out).not.toContain("onclick");
    expect(out).toContain('viewBox="0 0 10 10"');
  });

  it("elimina valores con esquemas peligrosos, también ofuscados", () => {
    const root = new FakeEl("svg", {}, [
      new FakeEl("a", { href: "javascript:alert(1)" }),
      new FakeEl("a", { href: "java\tscript:alert(1)" }),
      new FakeEl("a", { href: "data:text/html;base64,AAAA" }),
      new FakeEl("a", { href: "https://example.com/ok" }),
    ]);
    const out = sanitizeSvgWithDom("<svg/>", fakeAdapter(root)) ?? "";
    expect(out).not.toContain("javascript:");
    expect(out).not.toContain("data:text/html");
    expect(out).toContain("https://example.com/ok");
  });

  it("elimina style con url(javascript:…) o expression(, conserva el resto", () => {
    const root = new FakeEl("svg", {}, [
      new FakeEl("path", { d: "M0 0", style: "fill:url(javascript:alert(1))" }),
      new FakeEl("path", { d: "M1 1", style: "width: expression(alert(1))" }),
      new FakeEl("path", { d: "M2 2", style: "fill: #00A599" }),
    ]);
    const out = sanitizeSvgWithDom("<svg/>", fakeAdapter(root)) ?? "";
    expect(out).not.toContain("expression");
    expect(out).not.toContain("url(javascript:");
    expect(out).toContain("fill: #00A599");
  });

  it("un árbol seguro pasa intacto", () => {
    const root = new FakeEl("svg", { viewBox: "0 0 100 100" }, [
      new FakeEl("path", { d: "M10 10 L90 90 Z", fill: "#EFF0F1" }),
      new FakeEl("circle", { cx: "50", cy: "50", r: "20" }),
    ]);
    const before = serializeFake(root);
    const out = sanitizeSvgWithDom("<svg/>", fakeAdapter(root));
    expect(out).toBe(before);
  });

  it("parse sin raíz (markup inválido) devuelve null y avisa", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(sanitizeSvgWithDom("<no-es-svg", fakeAdapter(null))).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("sanitizeSvgMarkup sin DOM (entorno Node de esta suite)", () => {
  it("sin adaptador inyectado ni DOM global devuelve null y avisa", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(sanitizeSvgMarkup("<svg/>")).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("con adaptador inyectado trabaja sin DOM global", () => {
    const root = new FakeEl("svg", { onload: "x()" }, []);
    const out = sanitizeSvgMarkup("<svg/>", fakeAdapter(root));
    expect(out).toBe("<svg></svg>");
  });
});
