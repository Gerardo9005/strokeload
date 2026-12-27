import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import type { CubeDirection } from "@strokeload/core-schema";
import type { SpinLoaderProps } from "./types";
import { faceToMarkup, resolveSvgContent } from "./utils/normalizeInput";
import { sanitizeSvgMarkup } from "./utils/sanitizeSvg";
import {
  accumulatedTransform,
  boundsCoverViewBox,
  elementBoundsInViewBoxSpace,
  isClosedGeometryElement,
  isClosedPathData,
  liquidLevel,
  parseViewBox,
  pathDataBounds,
  wavePathData,
} from "./utils/liquidGeometry";
import { DEFAULT_CUBE_SEQUENCE, nextCubeStep } from "./cube/sequence";
import "./animations/strokeload.css";

const FACE_CLASSES = [
  "sl-cube-face--front",
  "sl-cube-face--right",
  "sl-cube-face--back",
  "sl-cube-face--left",
  "sl-cube-face--top",
  "sl-cube-face--bottom",
] as const;

/** Elementos SVG medibles con SVGGeometryElement.getTotalLength(). */
const GEOMETRY_SELECTOR =
  "path, circle, rect, line, polyline, polygon, ellipse";

interface CubeState {
  stepIdx: number;
  rotation: { x: number; y: number };
  lastDir: CubeDirection | null;
}

/** Variantes cuyo efecto visual ES el trazo (FRENTE 3). */
const STROKE_VARIANTS: ReadonlySet<string> = new Set([
  "stroke-draw",
  "stroke-reveal",
  "stroke-color",
]);

/**
 * ¿El trazo EFECTIVO del elemento es distinto de «ninguno»?
 *
 * Se comprueban las tres fuentes que enumera la decisión de producto:
 * el atributo `stroke` propio, el `stroke` del estilo inline y el
 * heredado de un ancestro (<g>, <svg>). Un `stroke="none"` explícito
 * cuenta como «sin trazo»: el trazo efectivo ES ninguno. No se mira el
 * estilo computado a propósito: en stroke-color los @keyframes ya
 * pintan un stroke animado y la decisión debe ser determinista —
 * atributo, inline o herencia; un stroke fijado solo desde un bloque
 * <style> interno del SVG no se detecta (caso límite asumido).
 */
function hasEffectiveStroke(el: SVGGeometryElement): boolean {
  const own = (v: string | null | undefined): boolean =>
    v != null && v.trim() !== "" && v.trim().toLowerCase() !== "none";
  if (own(el.style?.getPropertyValue("stroke"))) return true;
  if (own(el.getAttribute("stroke"))) return true;
  let node: Element | null = el.parentElement;
  while (node) {
    if (own(node.getAttribute?.("stroke"))) return true;
    if (node.tagName.toLowerCase() === "svg") break;
    node = node.parentElement;
  }
  return false;
}

const INITIAL_CUBE_STATE: CubeState = {
  stepIdx: 0,
  rotation: { x: 0, y: 0 },
  lastDir: null,
};

export const SpinLoader: React.FC<SpinLoaderProps> = ({
  manifest,
  svgString,
  children,
  variant,
  mode = "indeterminate",
  progress = 0,
  size = 64,
  speedMs = 1800,
  colors,
  cube,
  respectReducedMotion = true,
  ariaLabel = "Cargando",
  className = "",
  strokeWidth,
  stagger = 0,
  easing,
  preserveColors = true,
  sanitize = true,
}) => {
  const [prefersReduced, setPrefersReduced] = useState(false);
  // D10: un solo estado para el cubo; el avance se calcula en UN updater puro
  // (sin setState dentro de otro updater), inmune a la doble invocación
  // de StrictMode: mismo estado previo -> mismo estado siguiente.
  const [cubeState, setCubeState] = useState<CubeState>(INITIAL_CUBE_STATE);
  // P3 (Fase 3): liquid-fill sin silueta cerrada utilizable cae a
  // stroke-draw. El efecto del líquido pone esto en true (con aviso).
  const [liquidFallback, setLiquidFallback] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  // D7: id de clipPath único por instancia (useId trae ":"; se limpian)
  // para que dos loaders en la misma página no colisionen.
  const clipId = `sl-liquid-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const clampedProgress = Math.max(0, Math.min(100, progress));
  const isProgress = mode === "progress";
  const effectiveVariant =
    variant === "liquid-fill" && liquidFallback ? "stroke-draw" : variant;

  useEffect(() => {
    if (!respectReducedMotion || typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPrefersReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [respectReducedMotion]);

  useEffect(() => {
    if (variant !== "cube-faces" || prefersReduced) return;
    const interval = window.setInterval(() => {
      setCubeState((prev) => {
        const step = nextCubeStep(
          cube,
          prev.stepIdx + 1,
          prev.rotation,
          prev.lastDir
        );
        return {
          stepIdx: prev.stepIdx + 1,
          rotation: step.rotation,
          lastDir: step.direction,
        };
      });
    }, speedMs);
    return () => window.clearInterval(interval);
  }, [variant, cube, speedMs, prefersReduced]);

  const { markup: rawMarkup, lengths } = useMemo(
    () => resolveSvgContent({ manifest, svgString, children }),
    [manifest, svgString, children]
  );

  // D9/P2: nada llega a dangerouslySetInnerHTML sin pasar por el sanitizador,
  // salvo opt-out explícito con sanitize={false}. En SSR el sanitizador
  // devuelve null y el markup no se inyecta.
  const markup = useMemo(() => {
    if (rawMarkup == null) return null;
    if (!sanitize) return rawMarkup;
    return sanitizeSvgMarkup(rawMarkup);
  }, [rawMarkup, sanitize]);

  const cubeFaces = useMemo(() => {
    const seq = cube?.sequence?.length ? cube.sequence : DEFAULT_CUBE_SEQUENCE;
    const rawFaces = cube?.faces?.length ? cube.faces : markup ? [markup] : [];
    return FACE_CLASSES.map((cls, i) => {
      const raw = faceToMarkup(rawFaces[i % Math.max(1, rawFaces.length)] ?? "");
      return {
        cls,
        html: sanitize ? sanitizeSvgMarkup(raw) ?? "" : raw,
        dir: seq[i % seq.length],
      };
    });
  }, [cube, markup, sanitize]);

  // D8: dash POR elemento. Tras montar, cada elemento geométrico recibe SU
  // longitud: la del manifest por orden documental (paths[] del manifest
  // sigue el mismo orden que el markup, formas convertidas incluidas) o,
  // sin manifest, la medida real del navegador con getTotalLength().
  // En el primer render (y en SSR) aún no hay dash aplicado; se asigna aquí.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    // Se excluye la maquinaria del líquido (defs/clipPath/grupo marcados
    // con data-sl-liquid): no es geometría del usuario y no recibe dash.
    const els = Array.from(
      root.querySelectorAll<SVGGeometryElement>(GEOMETRY_SELECTOR)
    ).filter((el) => !el.closest("[data-sl-liquid]"));
    els.forEach((el, i) => {
      let len: number | undefined;
      if (variant !== "cube-faces" && lengths[i] != null && lengths[i] > 0) {
        len = lengths[i];
      } else {
        try {
          len = el.getTotalLength();
        } catch {
          console.warn(
            `[strokeload] No se pudo medir <${el.tagName.toLowerCase()}> ` +
              "(getTotalLength no soportado); ese elemento no recibirá dash."
          );
        }
      }
      if (typeof len === "number" && len > 0) {
        el.style.setProperty("--sl-dash", String(len));
        el.style.setProperty("stroke-dasharray", String(len));
        // Los @keyframes de trazo (sl-draw / sl-reveal) leen
        // var(--sl-dash), pero la animación CSS nace en el primer
        // pintado, ANTES de que este efecto asigne la longitud real:
        // en ese momento --sl-dash aún no existe y el ciclo puede
        // quedar creado con el valor de respaldo (240) en lugar de la
        // longitud del trazo — en un trazo de 80 el ciclo de dibujo
        // se deforma hasta no percibirse, mientras que en uno de ~272
        // el error casi no se nota. Se reinicia la animación con el
        // valor ya puesto: animation:none + reflow forzado la destruye
        // y al retirar el inline se recrea con el --sl-dash correcto.
        if (
          !isProgress &&
          (effectiveVariant === "stroke-draw" ||
            effectiveVariant === "stroke-reveal")
        ) {
          el.style.animation = "none";
          void root.offsetHeight; // reflow: aplica el animation:none
          el.style.animation = "";
        }
      }
      // D6 (Fase 3): en mode="progress", stroke-draw/stroke-reveal quedan
      // FIJOS en el avance: dashoffset = longitud × (1 − progress/100),
      // sin bucle (la clase .sl-mode-progress apaga la animación en CSS).
      // Fuera de ese caso se retira el offset inline y manda el CSS.
      if (
        isProgress &&
        (effectiveVariant === "stroke-draw" ||
          effectiveVariant === "stroke-reveal") &&
        typeof len === "number" &&
        len > 0
      ) {
        el.style.setProperty(
          "stroke-dashoffset",
          String(len * (1 - clampedProgress / 100))
        );
      } else {
        el.style.removeProperty("stroke-dashoffset");
      }
      // FRENTE 3 (v0.1.2, decisión de Gerardo): en las variantes de
      // trazo, todo elemento cuyo trazo efectivo sea NINGUNO recibe el
      // contorno de la paleta — un logo de puro relleno (el patrón de
      // exportación habitual) no trae stroke y la animación del dash
      // era invisible sobre él. Los elementos con trazo propio NO se
      // tocan, y los RELLENOS tampoco: esto no es preserveColors=false,
      // el logo conserva sus fills y solo gana el contorno que le
      // falta. La marca data-sl-palette-stroke permite retirar el
      // contorno si la variante cambia a una que no es de trazo.
      if (STROKE_VARIANTS.has(effectiveVariant)) {
        if (!hasEffectiveStroke(el)) {
          el.style.setProperty("stroke", "var(--sl-stroke)");
          el.setAttribute("data-sl-palette-stroke", "true");
          if (
            !el.getAttribute("stroke-width") &&
            !el.style.getPropertyValue("stroke-width")
          ) {
            el.style.setProperty(
              "stroke-width",
              "var(--sl-stroke-width, 1)"
            );
          }
        }
      } else if (el.getAttribute("data-sl-palette-stroke")) {
        el.style.removeProperty("stroke");
        el.style.removeProperty("stroke-width");
        el.removeAttribute("data-sl-palette-stroke");
      }
      // El contorno estático de liquid-fill (data-sl-liquid-outline) se
      // retira si la variante cambia a otra: es exclusivo de esa capa.
      if (
        variant !== "liquid-fill" &&
        el.getAttribute("data-sl-liquid-outline")
      ) {
        el.style.removeProperty("stroke");
        el.style.removeProperty("stroke-width");
        el.removeAttribute("data-sl-liquid-outline");
      }
      if (stagger) {
        el.style.setProperty("animation-delay", `${i * stagger}ms`);
      }
      if (strokeWidth != null) {
        el.style.setProperty("stroke-width", String(strokeWidth));
      }
      // P1: con preserveColors, `colors` solo sobrescribe lo pasado
      // explícitamente (el estilo inline gana al atributo de presentación).
      if (preserveColors) {
        if (colors?.stroke) el.style.setProperty("stroke", colors.stroke);
        if (colors?.fill) el.style.setProperty("fill", colors.fill);
      }
    });
  }, [
    markup,
    children,
    variant,
    effectiveVariant,
    lengths,
    stagger,
    strokeWidth,
    preserveColors,
    colors,
    isProgress,
    clampedProgress,
    liquidFallback,
  ]);

  // Si la entrada cambia, el fallback P3 se reevalúa desde cero.
  useEffect(() => {
    setLiquidFallback(false);
  }, [markup, children, manifest]);

  // D7 (Fase 3) + rediseño según la referencia de Gerardo (tres capas):
  // líquido recortado con la SILUETA del propio SVG. Tras montar, dentro
  // del <svg> renderizado se apilan:
  //   (1) el líquido: <defs><clipPath id=único>silueta</clipPath></defs>
  //       y <g class="sl-liquid-clip" clip-path="url(#único)"> (estático)
  //         <g class="sl-liquid-group">cuerpo + OLA VIAJERA</g> (vaivén Y)
  //       </g>, insertado ANTES de la geometría original;
  //   (2) la geometría original encima, como CONTORNO ESTÁTICO: su fill
  //       se neutraliza y, si no trae trazo propio, gana el de la paleta
  //       (marca data-sl-liquid-outline) — el borde nunca se mueve ni
  //       lo recorta el oleaje, como en la referencia.
  // S3-bis se mantiene: el clip vive en un <g> EXTERIOR estático y la
  // animación en el <g> INTERIOR (clip-path y transform CSS en el MISMO
  // nodo SVG es la combinación bajo sospecha de que Blink/WebView deje
  // de repintar el nodo animado).
  // PLACA DE FONDO (backdrop): un rect (o su path horneado) que cubre
  // >=98% del área del viewBox NO es la silueta cuando existe OTRA
  // geometría cerrada utilizable: es el fondo del logo (el patrón de
  // exportación trae la placa y encima las figuras). Queda FUERA del
  // clip, su fill NO se neutraliza y no recibe contorno. Si es la ÚNICA
  // geometría cerrada, sigue siendo la silueta (sin cambio).
  // Criterio de silueta utilizable y fallback: ver utils/liquidGeometry.ts
  // (P3: sin silueta cerrada -> aviso por consola y caída a stroke-draw).
  useEffect(() => {
    if (variant !== "liquid-fill" || liquidFallback) return;
    const root = rootRef.current;
    if (!root) return;
    const svg = root.querySelector("svg");
    if (!svg) return; // sin markup renderizado (p. ej. SSR): nada que recortar

    const SVGNS = "http://www.w3.org/2000/svg";

    // Idempotencia: una pasada anterior (re-render, StrictMode) se retira
    // — la maquinaria [data-sl-liquid] y los contornos que se hubieran
    // aplicado sobre la geometría original.
    svg.querySelectorAll("[data-sl-liquid]").forEach((n) => n.remove());
    svg
      .querySelectorAll<SVGGeometryElement>("[data-sl-liquid-outline]")
      .forEach((el) => {
        el.style.removeProperty("stroke");
        el.style.removeProperty("stroke-width");
        el.removeAttribute("data-sl-liquid-outline");
      });

    // La geometría ORIGINAL (antes de insertar nada) sirve para el clip,
    // para detectar la placa y para la capa de contorno.
    const geoEls = Array.from(
      svg.querySelectorAll<SVGGeometryElement>(GEOMETRY_SELECTOR)
    );
    const vb = parseViewBox(manifest?.viewBox ?? svg.getAttribute("viewBox"));

    // --- Placa de fondo y geometría para el clip --------------------------
    let clipChildren: SVGElement[] = [];
    let backdropEl: SVGGeometryElement | null = null;
    const manifestClosed = (manifest?.paths ?? []).some((p) =>
      isClosedPathData(p.d)
    );
    if (manifest?.paths?.length && manifestClosed) {
      // Ruta manifest: los `d` ya vienen horneados en el espacio del
      // viewBox; la placa se detecta por los bounds de cada `d`.
      let bIdx = -1;
      manifest.paths.forEach((p, i) => {
        if (bIdx >= 0) return;
        const b = pathDataBounds(p.d);
        if (b && boundsCoverViewBox(b, vb)) bIdx = i;
      });
      const otherClosed = manifest.paths.some(
        (p, i) => i !== bIdx && isClosedPathData(p.d)
      );
      if (bIdx >= 0 && !otherClosed) bIdx = -1; // placa única = silueta
      if (bIdx >= 0) {
        // El elemento DOM equivalente (mismo orden documental que los
        // paths del manifest) queda exento de neutralización/contorno.
        backdropEl = geoEls[bIdx] ?? null;
      }
      clipChildren = manifest.paths
        .filter((_, i) => i !== bIdx)
        .map((p) => {
          const el = document.createElementNS(SVGNS, "path");
          el.setAttribute("d", p.d);
          return el;
        });
    } else {
      const domClosed = geoEls.some((el) =>
        isClosedGeometryElement(el.tagName, el.getAttribute("d"))
      );
      if (domClosed) {
        // Placa: primer elemento cerrado que cubre >=98% del viewBox
        // existiendo OTRA geometría cerrada utilizable.
        for (const el of geoEls) {
          if (!isClosedGeometryElement(el.tagName, el.getAttribute("d"))) {
            continue;
          }
          const b = elementBoundsInViewBoxSpace(el, svg);
          if (!b || !boundsCoverViewBox(b, vb)) continue;
          const otherClosed = geoEls.some(
            (o) =>
              o !== el &&
              isClosedGeometryElement(o.tagName, o.getAttribute("d"))
          );
          if (otherClosed) {
            backdropEl = el;
            break;
          }
        }
        clipChildren = geoEls
          .filter((el) => el !== backdropEl)
          .map((el) => {
            const clone = el.cloneNode(false) as SVGElement;
            clone.removeAttribute("id");
            clone.removeAttribute("style");
            clone.removeAttribute("class");
            // v0.1.2: si el elemento vive bajo un <g transform="..."> (o
            // trae transform propio), el clon necesita la transformada
            // ACUMULADA respecto a la raíz del <svg>; sin ella el clip
            // queda en coordenadas crudas y el líquido sale desplazado.
            // La ruta de manifest NO pasa por aquí: sus `d` ya vienen
            // horneados desde Python y no llevan matriz extra.
            const m = accumulatedTransform(el, svg);
            if (m) clone.setAttribute("transform", m);
            return clone;
          });
      }
    }

    if (!clipChildren.length) {
      // P3: sin silueta cerrada utilizable no hay recipiente que llenar.
      console.warn(
        "[strokeload] liquid-fill: el SVG no tiene una silueta cerrada " +
          "utilizable (se necesita un path cerrado con Z o una forma " +
          "cerrada: circle, ellipse, rect o polygon); se usa stroke-draw " +
          "en su lugar."
      );
      setLiquidFallback(true);
      return;
    }

    // --- clipPath ----------------------------------------------------------
    const defs = document.createElementNS(SVGNS, "defs");
    defs.setAttribute("data-sl-liquid", "defs");
    const clipPath = document.createElementNS(SVGNS, "clipPath");
    clipPath.setAttribute("id", clipId);
    clipPath.setAttribute("clipPathUnits", "userSpaceOnUse");
    clipChildren.forEach((c) => clipPath.appendChild(c));
    defs.appendChild(clipPath);
    svg.insertBefore(defs, svg.firstChild);

    // --- Cuerpo y ola del líquido -------------------------------------------
    // En progress el nivel es exacto (liquidLevel); en indeterminate el
    // nivel base es 55% y la animación CSS lo hace subir y bajar en bucle
    // DENTRO del recorte. En progress no hay bucle de nivel (.sl-mode-progress).
    const { surfaceY, bodyHeight } = isProgress
      ? liquidLevel(vb, clampedProgress)
      : { surfaceY: vb.minY + vb.height * 0.45, bodyHeight: vb.height * 0.55 };

    // Envoltorio estático CON el clip; el grupo animado va dentro SIN
    // clip-path (S3-bis, ver la nota de la cabecera del efecto).
    const clipWrap = document.createElementNS(SVGNS, "g");
    clipWrap.setAttribute("data-sl-liquid", "clip");
    clipWrap.setAttribute("class", "sl-liquid-clip");
    clipWrap.setAttribute("clip-path", `url(#${clipId})`);

    const group = document.createElementNS(SVGNS, "g");
    group.setAttribute("data-sl-liquid", "group");
    group.setAttribute("class", "sl-liquid-group");
    clipWrap.appendChild(group);

    const body = document.createElementNS(SVGNS, "rect");
    body.setAttribute("class", "sl-liquid-body");
    body.setAttribute("x", String(vb.minX));
    body.setAttribute("y", String(surfaceY));
    body.setAttribute("width", String(vb.width));
    body.setAttribute("height", String(bodyHeight));
    body.setAttribute("style", "fill: var(--sl-liquid)");
    group.appendChild(body);

    // Ola VIAJERA (referencia de Gerardo): sustituye a la elipse que
    // rotaba. Es un path ondulado periódico (periodo = ancho/4) que
    // cubre 2× el ancho + 1 periodo y baja hasta el fondo; su animación
    // CSS lo desplaza en X de 0 a −periodo (var --sl-wave-shift) en
    // bucle lineal: oleaje continuo sin costura. La superficie media
    // queda anclada a surfaceY — en progress el nivel sigue EXACTO y
    // la ola puede seguir viajando (el viaje en X no altera el nivel).
    const waveGeo = wavePathData(vb, surfaceY);
    const wave = document.createElementNS(SVGNS, "path");
    wave.setAttribute("class", "sl-liquid-wave");
    wave.setAttribute("d", waveGeo.d);
    wave.setAttribute(
      "style",
      `fill: var(--sl-liquid-wave, var(--sl-liquid)); ` +
        `--sl-wave-shift: ${-waveGeo.period}px`
    );
    group.appendChild(wave);

    // Después de <defs> y antes de la geometría original: contorno encima.
    svg.insertBefore(clipWrap, defs.nextSibling);

    // --- Capa superior: el contorno del recipiente (referencia) ------------
    // La geometría original se pinta ENCIMA del líquido. Su relleno se
    // neutraliza (un fill opaco taparía el líquido: en liquid-fill el
    // relleno de la silueta ES el líquido) y el contorno queda ESTÁTICO:
    // el trazo propio si lo trae; si no trae, el de la paleta, marcado
    // con data-sl-liquid-outline para poder retirarlo. La PLACA de
    // fondo no se toca: conserva su fill y no recibe contorno.
    geoEls.forEach((el) => {
      if (el === backdropEl) return;
      el.style.setProperty("fill", "none");
      if (!hasEffectiveStroke(el)) {
        el.style.setProperty("stroke", "var(--sl-stroke)");
        if (
          !el.getAttribute("stroke-width") &&
          !el.style.getPropertyValue("stroke-width")
        ) {
          el.style.setProperty(
            "stroke-width",
            "var(--sl-stroke-width, 1)"
          );
        }
        el.setAttribute("data-sl-liquid-outline", "true");
      }
    });
  }, [
    variant,
    liquidFallback,
    markup,
    children,
    manifest,
    clipId,
    isProgress,
    clampedProgress,
  ]);

  // P1: la paleta por defecto solo se impone con preserveColors={false};
  // en caso contrario las variables solo existen si el usuario las pasó.
  const styleVars: Record<string, string> = {
    "--sl-size": typeof size === "number" ? `${size}px` : size,
    "--sl-speed": `${speedMs}ms`,
  };
  if (!preserveColors) {
    styleVars["--sl-stroke"] = colors?.stroke ?? "#00F2FE";
    styleVars["--sl-stroke-alt"] = colors?.strokeAlt ?? "#00A599";
    styleVars["--sl-fill"] = colors?.fill ?? "transparent";
    styleVars["--sl-liquid"] = colors?.liquid ?? "#00A599";
    styleVars["--sl-bg"] = colors?.background ?? "transparent";
  } else {
    if (colors?.stroke) styleVars["--sl-stroke"] = colors.stroke;
    if (colors?.strokeAlt) styleVars["--sl-stroke-alt"] = colors.strokeAlt;
    if (colors?.fill) styleVars["--sl-fill"] = colors.fill;
    if (colors?.liquid) styleVars["--sl-liquid"] = colors.liquid;
    if (colors?.background) styleVars["--sl-bg"] = colors.background;
  }
  if (easing) styleVars["--sl-easing"] = easing;
  if (strokeWidth != null) {
    styleVars["--sl-stroke-width"] = String(strokeWidth);
  }

  const { rotation } = cubeState;

  return (
    <span
      ref={rootRef}
      role={isProgress ? "progressbar" : "status"}
      aria-label={ariaLabel}
      aria-valuenow={isProgress ? clampedProgress : undefined}
      aria-valuemin={isProgress ? 0 : undefined}
      aria-valuemax={isProgress ? 100 : undefined}
      data-mode={mode}
      data-progress={isProgress ? clampedProgress : undefined}
      data-liquid-fallback={liquidFallback ? "true" : undefined}
      style={styleVars as React.CSSProperties}
      className={`sl-root sl-variant-${effectiveVariant} ${
        isProgress ? "sl-mode-progress" : ""
      } ${preserveColors ? "" : "sl-force-colors"} ${
        prefersReduced ? "sl-reduced" : ""
      } ${className}`.trim()}
    >
      {variant === "cube-faces" ? (
        <span className="sl-cube-scene">
          <span
            className="sl-cube"
            style={{
              transform: `rotateX(${rotation.x}deg) rotateY(${rotation.y}deg)`,
            }}
          >
            {cubeFaces.map((face) => (
              <span
                key={face.cls}
                className={`sl-cube-face ${face.cls}`}
                dangerouslySetInnerHTML={{ __html: face.html }}
              />
            ))}
          </span>
        </span>
      ) : variant === "liquid-fill" && !liquidFallback ? (
        // El líquido ya no es un <div> cuadrado: el efecto D7 inserta el
        // clipPath y el grupo del líquido DENTRO de este <svg>.
        <span className="sl-liquid-stage">
          {children ??
            (markup ? (
              <span
                className="sl-svg"
                dangerouslySetInnerHTML={{ __html: markup }}
              />
            ) : null)}
        </span>
      ) : children ? (
        children
      ) : markup ? (
        <span
          className="sl-svg"
          dangerouslySetInnerHTML={{ __html: markup }}
        />
      ) : null}
    </span>
  );
};
