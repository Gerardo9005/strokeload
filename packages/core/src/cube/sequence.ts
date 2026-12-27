import type { CubeConfig, CubeDirection } from "@strokeload/core-schema";
import { createSeededRng } from "./prng";

export const DEFAULT_CUBE_SEQUENCE: CubeDirection[] = [
  "initial",
  "right",
  "up",
  "right",
  "down",
  "right",
];

const OPPOSITE: Record<CubeDirection, CubeDirection | null> = {
  initial: null,
  right: "left",
  left: "right",
  up: "down",
  down: "up",
};

export function nextCubeStep(
  config: CubeConfig | undefined,
  stepIndex: number,
  currentRotation: { x: number; y: number },
  lastDirection: CubeDirection | null
): {
  direction: CubeDirection;
  rotation: { x: number; y: number };
} {
  const mode = config?.mode ?? "sequence";
  let direction: CubeDirection;

  if (mode === "random") {
    const rng =
      typeof config?.seed === "number"
        ? createSeededRng(config.seed + stepIndex)
        : Math.random;
    const pool: CubeDirection[] = ["right", "left", "up", "down"];
    const avoid = config?.avoidImmediateReverse ?? true;
    const forbidden = avoid && lastDirection ? OPPOSITE[lastDirection] : null;
    const candidates = pool.filter((d) => d !== forbidden);
    direction = candidates[Math.floor(rng() * candidates.length)] ?? "right";
  } else {
    const seq =
      config?.sequence && config.sequence.length > 0
        ? config.sequence
        : DEFAULT_CUBE_SEQUENCE;
    direction = seq[stepIndex % seq.length] ?? "initial";
  }

  const delta = 90;
  const nextRot = { ...currentRotation };
  if (direction === "right") nextRot.y += delta;
  if (direction === "left") nextRot.y -= delta;
  if (direction === "up") nextRot.x += delta;
  if (direction === "down") nextRot.x -= delta;

  return { direction, rotation: nextRot };
}
