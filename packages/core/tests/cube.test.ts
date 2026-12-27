import { describe, it, expect } from "vitest";
import { createSeededRng } from "../src/cube/prng";
import { DEFAULT_CUBE_SEQUENCE, nextCubeStep } from "../src/cube/sequence";
import type { CubeConfig } from "@strokeload/core-schema";

describe("createSeededRng", () => {
  it("misma seed → misma secuencia; valores en [0, 1)", () => {
    const a = createSeededRng(42);
    const b = createSeededRng(42);
    const seqA = Array.from({ length: 8 }, () => a());
    const seqB = Array.from({ length: 8 }, () => b());
    expect(seqA).toEqual(seqB);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
  it("seeds distintas → secuencias distintas", () => {
    const a = createSeededRng(1);
    const b = createSeededRng(2);
    expect([a(), a(), a()]).not.toEqual([b(), b(), b()]);
  });
});

describe("nextCubeStep — modo sequence", () => {
  it("sigue DEFAULT_CUBE_SEQUENCE y envuelve", () => {
    let rot = { x: 0, y: 0 };
    const dirs = [];
    for (let i = 0; i < DEFAULT_CUBE_SEQUENCE.length; i++) {
      const step = nextCubeStep(undefined, i, rot, null);
      dirs.push(step.direction);
      rot = step.rotation;
    }
    expect(dirs).toEqual([...DEFAULT_CUBE_SEQUENCE]);
    const wrapped = nextCubeStep(undefined, DEFAULT_CUBE_SEQUENCE.length, rot, null);
    expect(wrapped.direction).toBe(DEFAULT_CUBE_SEQUENCE[0]);
  });
  it("cada dirección mueve su eje 90°", () => {
    const cfg = (sequence: CubeConfig["sequence"]): CubeConfig => ({
      faces: [],
      sequence,
    });
    const base = { x: 0, y: 0 };
    expect(nextCubeStep(cfg(["right"]), 0, base, null).rotation).toEqual({ x: 0, y: 90 });
    expect(nextCubeStep(cfg(["left"]), 0, base, null).rotation).toEqual({ x: 0, y: -90 });
    expect(nextCubeStep(cfg(["up"]), 0, base, null).rotation).toEqual({ x: 90, y: 0 });
    expect(nextCubeStep(cfg(["down"]), 0, base, null).rotation).toEqual({ x: -90, y: 0 });
    expect(nextCubeStep(cfg(["initial"]), 0, base, null).rotation).toEqual({ x: 0, y: 0 });
  });
  it("una sequence personalizada de un paso se repite", () => {
    const cfg: CubeConfig = { faces: [], sequence: ["left"] };
    const s1 = nextCubeStep(cfg, 0, { x: 0, y: 0 }, null);
    const s2 = nextCubeStep(cfg, 1, s1.rotation, s1.direction);
    expect(s2.direction).toBe("left");
    expect(s2.rotation.y).toBe(-180);
  });
});

describe("nextCubeStep — modo random con seed", () => {
  const cfg: CubeConfig = { faces: [], mode: "random", seed: 42 };
  it("es reproducible: mismos argumentos → mismo paso", () => {
    const a = nextCubeStep(cfg, 3, { x: 0, y: 0 }, "up");
    const b = nextCubeStep(cfg, 3, { x: 0, y: 0 }, "up");
    expect(a).toEqual(b);
  });
  it("evita el reverso inmediato por defecto", () => {
    for (let i = 0; i < 60; i++) {
      const step = nextCubeStep(cfg, i, { x: 0, y: 0 }, "right");
      expect(step.direction).not.toBe("left");
    }
    for (let i = 0; i < 60; i++) {
      const step = nextCubeStep(cfg, i, { x: 0, y: 0 }, "up");
      expect(step.direction).not.toBe("down");
    }
  });
  it("con avoidImmediateReverse=false el reverso es posible", () => {
    const libre: CubeConfig = {
      faces: [],
      mode: "random",
      seed: 7,
      avoidImmediateReverse: false,
    };
    const dirs = new Set(
      Array.from({ length: 60 }, (_, i) =>
        nextCubeStep(libre, i, { x: 0, y: 0 }, "right").direction
      )
    );
    expect(dirs.has("left")).toBe(true);
  });
});
