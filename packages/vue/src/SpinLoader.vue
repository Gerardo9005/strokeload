<script setup lang="ts">
import {
  computed,
  onMounted,
  ref,
  useId,
  useSlots,
  watch,
  watchEffect,
} from "vue";
import type { CubeDirection } from "@strokeload/core-schema";
import type { SpinLoaderProps } from "./types";
import {
  DEFAULT_CUBE_SEQUENCE,
  accumulatedTransform,
  boundsCoverViewBox,
  elementBoundsInViewBoxSpace,
  faceToMarkup,
  hasEffectiveStroke,
  isClosedGeometryElement,
  isClosedPathData,
  liquidLevel,
  nextCubeStep,
  parseViewBox,
  pathDataBounds,
  resolveSvgContent,
  sanitizeSvgMarkup,
  wavePathData,
} from "@strokeload/core";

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

const INITIAL_CUBE_STATE: CubeState = {
  stepIdx: 0,
  rotation: { x: 0, y: 0 },
  lastDir: null,
};

const props = withDefaults(defineProps<SpinLoaderProps>(), {
  mode: "indeterminate",
  progress: 0,
  size: 64,
  speedMs: 1800,
  respectReducedMotion: true,
  ariaLabel: "Cargando",
  className: "",
  stagger: 0,
  preserveColors: true,
  sanitize: true,
});

const slots = useSlots();
const hasSlot = computed(() => typeof slots.default === "function");

const prefersReduced = ref(false);
// Un solo estado para el cubo; el avance se calcula con el updater puro
// de @strokeload/core (nextCubeStep): mismo estado previo -> mismo
// estado siguiente, sin efectos secundarios dentro del avance.
const cubeState = ref<CubeState>({ ...INITIAL_CUBE_STATE });
// P3 (Fase 3): liquid-fill sin silueta cerrada utilizable cae a
// stroke-draw. La pasada del líquido pone esto en true (con aviso).
const liquidFallback = ref(false);
const rootRef = ref<HTMLElement | null>(null);
// Id de clipPath único por instancia (useId trae ":"; se limpian)
// para que dos loaders en la misma página no colisionen.
const clipId = `sl-liquid-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

const clampedProgress = computed(() =>
  Math.max(0, Math.min(100, props.progress))
);
const isProgress = computed(() => props.mode === "progress");
const effectiveVariant = computed(() =>
  props.variant === "liquid-fill" && liquidFallback.value
    ? "stroke-draw"
    : props.variant
);

watchEffect((onCleanup) => {
  if (!props.respectReducedMotion || typeof window === "undefined") {
    prefersReduced.value = false;
    return;
  }
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  const update = () => {
    prefersReduced.value = mq.matches;
  };
  update();
  mq.addEventListener("change", update);
  onCleanup(() => mq.removeEventListener("change", update));
});

watchEffect((onCleanup) => {
  if (props.variant !== "cube-faces" || prefersReduced.value) return;
  const interval = window.setInterval(() => {
    const prev = cubeState.value;
    const step = nextCubeStep(
      props.cube,
      prev.stepIdx + 1,
      prev.rotation,
      prev.lastDir
    );
    cubeState.value = {
      stepIdx: prev.stepIdx + 1,
      rotation: step.rotation,
      lastDir: step.direction,
    };
  }, props.speedMs);
  onCleanup(() => window.clearInterval(interval));
});

const resolved = computed(() =>
  resolveSvgContent({ manifest: props.manifest, svgString: props.svgString })
);
const lengths = computed(() => resolved.value.lengths);

// Nada llega a v-html sin pasar por el sanitizador, salvo opt-out
// explícito con sanitize={false}. En SSR el sanitizador devuelve null
// y el markup no se inyecta.
const markup = computed<string | null>(() => {
  const rawMarkup = resolved.value.markup;
  if (rawMarkup == null) return null;
  if (!props.sanitize) return rawMarkup;
  return sanitizeSvgMarkup(rawMarkup);
});

const cubeFaces = computed(() => {
  const seq = props.cube?.sequence?.length
    ? props.cube.sequence
    : DEFAULT_CUBE_SEQUENCE;
  const rawFaces = props.cube?.faces?.length
    ? props.cube.faces
    : markup.value
      ? [markup.value]
      : [];
  return FACE_CLASSES.map((cls, i) => {
    const raw = faceToMarkup(rawFaces[i % Math.max(1, rawFaces.length)] ?? "");
    return {
      cls,
      html: props.sanitize ? (sanitizeSvgMarkup(raw) ?? "") : raw,
      dir: seq[i % seq.length],
    };
  });
});

// Dash POR elemento. Tras montar, cada elemento geométrico recibe SU
// longitud: la del manifest por orden documental o, sin manifest, la
// medida real del navegador con getTotalLength().
function applyDashPass() {
  const root = rootRef.value;
  if (!root) return;
  // Se excluye la maquinaria del líquido (defs/clipPath/grupo marcados
  // con data-sl-liquid): no es geometría del usuario y no recibe dash.
  const els = Array.from(
    root.querySelectorAll<SVGGeometryElement>(GEOMETRY_SELECTOR)
  ).filter((el) => !el.closest("[data-sl-liquid]"));
  els.forEach((el, i) => {
    let len: number | undefined;
    if (
      props.variant !== "cube-faces" &&
      lengths.value[i] != null &&
      lengths.value[i] > 0
    ) {
      len = lengths.value[i];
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
      // Los @keyframes de trazo leen var(--sl-dash), pero la animación
      // CSS nace en el primer pintado, ANTES de asignar la longitud
      // real: se reinicia la animación con el valor ya puesto
      // (animation:none + reflow forzado) para que se recree con el
      // --sl-dash correcto.
      if (
        !isProgress.value &&
        (effectiveVariant.value === "stroke-draw" ||
          effectiveVariant.value === "stroke-reveal")
      ) {
        el.style.animation = "none";
        void root.offsetHeight; // reflow: aplica el animation:none
        el.style.animation = "";
      }
    }
    // En mode="progress", stroke-draw/stroke-reveal quedan FIJOS en el
    // avance: dashoffset = longitud × (1 − progress/100), sin bucle.
    // Fuera de ese caso se retira el offset inline y manda el CSS.
    if (
      isProgress.value &&
      (effectiveVariant.value === "stroke-draw" ||
        effectiveVariant.value === "stroke-reveal") &&
      typeof len === "number" &&
      len > 0
    ) {
      el.style.setProperty(
        "stroke-dashoffset",
        String(len * (1 - clampedProgress.value / 100))
      );
    } else {
      el.style.removeProperty("stroke-dashoffset");
    }
    // En las variantes de trazo, todo elemento cuyo trazo efectivo sea
    // NINGUNO recibe el contorno de la paleta (decisión de Gerardo,
    // v0.1.2). Los elementos con trazo propio NO se tocan, y los
    // RELLENOS tampoco. La marca data-sl-palette-stroke permite retirar
    // el contorno si la variante cambia a una que no es de trazo.
    if (STROKE_VARIANTS.has(effectiveVariant.value)) {
      if (!hasEffectiveStroke(el)) {
        el.style.setProperty("stroke", "var(--sl-stroke)");
        el.setAttribute("data-sl-palette-stroke", "true");
        if (
          !el.getAttribute("stroke-width") &&
          !el.style.getPropertyValue("stroke-width")
        ) {
          el.style.setProperty("stroke-width", "var(--sl-stroke-width, 1)");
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
      props.variant !== "liquid-fill" &&
      el.getAttribute("data-sl-liquid-outline")
    ) {
      el.style.removeProperty("stroke");
      el.style.removeProperty("stroke-width");
      el.removeAttribute("data-sl-liquid-outline");
    }
    if (props.stagger) {
      el.style.setProperty("animation-delay", `${i * props.stagger}ms`);
    }
    if (props.strokeWidth != null) {
      el.style.setProperty("stroke-width", String(props.strokeWidth));
    }
    // Con preserveColors, `colors` solo sobrescribe lo pasado
    // explícitamente (el estilo inline gana al atributo de presentación).
    if (props.preserveColors) {
      if (props.colors?.stroke) el.style.setProperty("stroke", props.colors.stroke);
      if (props.colors?.fill) el.style.setProperty("fill", props.colors.fill);
    }
  });
}

// Líquido recortado con la SILUETA del propio SVG, en tres capas:
//   (1) el líquido: <defs><clipPath id=único>silueta</clipPath></defs>
//       y <g class="sl-liquid-clip" clip-path="url(#único)"> (estático)
//         <g class="sl-liquid-group">cuerpo + OLA VIAJERA</g> (vaivén Y)
//       </g>, insertado ANTES de la geometría original;
//   (2) la geometría original encima, como CONTORNO ESTÁTICO.
// El clip vive en un <g> EXTERIOR estático y la animación en el <g>
// INTERIOR (clip-path y transform CSS en el MISMO nodo SVG es la
// combinación bajo sospecha de que Blink/WebView deje de repintar).
// PLACA DE FONDO: un rect (o su path horneado) que cubre >=98% del
// área del viewBox NO es la silueta cuando existe OTRA geometría
// cerrada utilizable: queda FUERA del clip, su fill NO se neutraliza
// y no recibe contorno. Si es la ÚNICA geometría cerrada, sigue
// siendo la silueta. Criterio y fallback: ver liquidGeometry en
// @strokeload/core (P3: sin silueta cerrada -> aviso y caída a
// stroke-draw).
function applyLiquidPass() {
  if (props.variant !== "liquid-fill" || liquidFallback.value) return;
  const root = rootRef.value;
  if (!root) return;
  const svg = root.querySelector("svg");
  if (!svg) return; // sin markup renderizado (p. ej. SSR): nada que recortar

  const SVGNS = "http://www.w3.org/2000/svg";

  // Idempotencia: una pasada anterior se retira — la maquinaria
  // [data-sl-liquid] y los contornos aplicados sobre la geometría.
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
  const vb = parseViewBox(
    props.manifest?.viewBox ?? svg.getAttribute("viewBox")
  );

  // --- Placa de fondo y geometría para el clip ------------------------
  let clipChildren: SVGElement[] = [];
  let backdropEl: SVGGeometryElement | null = null;
  const manifestClosed = (props.manifest?.paths ?? []).some((p) =>
    isClosedPathData(p.d)
  );
  if (props.manifest?.paths?.length && manifestClosed) {
    // Ruta manifest: los `d` ya vienen horneados en el espacio del
    // viewBox; la placa se detecta por los bounds de cada `d`.
    let bIdx = -1;
    props.manifest.paths.forEach((p, i) => {
      if (bIdx >= 0) return;
      const b = pathDataBounds(p.d);
      if (b && boundsCoverViewBox(b, vb)) bIdx = i;
    });
    const otherClosed = props.manifest.paths.some(
      (p, i) => i !== bIdx && isClosedPathData(p.d)
    );
    if (bIdx >= 0 && !otherClosed) bIdx = -1; // placa única = silueta
    if (bIdx >= 0) {
      // El elemento DOM equivalente (mismo orden documental que los
      // paths del manifest) queda exento de neutralización/contorno.
      backdropEl = geoEls[bIdx] ?? null;
    }
    clipChildren = props.manifest.paths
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
          // Si el elemento vive bajo un <g transform="..."> (o trae
          // transform propio), el clon necesita la transformada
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
    liquidFallback.value = true;
    return;
  }

  // --- clipPath --------------------------------------------------------
  const defs = document.createElementNS(SVGNS, "defs");
  defs.setAttribute("data-sl-liquid", "defs");
  const clipPath = document.createElementNS(SVGNS, "clipPath");
  clipPath.setAttribute("id", clipId);
  clipPath.setAttribute("clipPathUnits", "userSpaceOnUse");
  clipChildren.forEach((c) => clipPath.appendChild(c));
  defs.appendChild(clipPath);
  svg.insertBefore(defs, svg.firstChild);

  // --- Cuerpo y ola del líquido ----------------------------------------
  // En progress el nivel es exacto (liquidLevel); en indeterminate el
  // nivel base es 55% y la animación CSS lo hace subir y bajar en bucle
  // DENTRO del recorte. En progress no hay bucle de nivel.
  const { surfaceY, bodyHeight } = isProgress.value
    ? liquidLevel(vb, clampedProgress.value)
    : { surfaceY: vb.minY + vb.height * 0.45, bodyHeight: vb.height * 0.55 };

  // Envoltorio estático CON el clip; el grupo animado va dentro SIN
  // clip-path (el clip y la animación no comparten nodo).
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

  // Ola VIAJERA: path ondulado periódico (periodo = ancho/4) que cubre
  // 2× el ancho + 1 periodo y baja hasta el fondo; su animación CSS lo
  // desplaza en X de 0 a −periodo (var --sl-wave-shift) en bucle
  // lineal: oleaje continuo sin costura. La superficie media queda
  // anclada a surfaceY — en progress el nivel sigue EXACTO.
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

  // --- Capa superior: el contorno del recipiente -----------------------
  // La geometría original se pinta ENCIMA del líquido. Su relleno se
  // neutraliza (un fill opaco taparía el líquido) y el contorno queda
  // ESTÁTICO: el trazo propio si lo trae; si no trae, el de la paleta,
  // marcado con data-sl-liquid-outline. La PLACA de fondo no se toca.
  geoEls.forEach((el) => {
    if (el === backdropEl) return;
    el.style.setProperty("fill", "none");
    if (!hasEffectiveStroke(el)) {
      el.style.setProperty("stroke", "var(--sl-stroke)");
      if (
        !el.getAttribute("stroke-width") &&
        !el.style.getPropertyValue("stroke-width")
      ) {
        el.style.setProperty("stroke-width", "var(--sl-stroke-width, 1)");
      }
      el.setAttribute("data-sl-liquid-outline", "true");
    }
  });
}

function runPasses() {
  applyDashPass();
  applyLiquidPass();
}

onMounted(runPasses);

// Las pasadas se repiten tras cada actualización del DOM cuando cambia
// cualquiera de sus insumos (equivalente a las deps de los efectos de
// React). flush:"post" garantiza que el markup ya está en el árbol.
watch(
  () => [
    markup.value,
    hasSlot.value,
    props.variant,
    effectiveVariant.value,
    lengths.value,
    props.stagger,
    props.strokeWidth,
    props.preserveColors,
    props.colors,
    isProgress.value,
    clampedProgress.value,
    liquidFallback.value,
    props.manifest,
  ],
  runPasses,
  { flush: "post" }
);

// Si la entrada cambia, el fallback P3 se reevalúa desde cero.
watch(
  () => [markup.value, hasSlot.value, props.manifest],
  () => {
    liquidFallback.value = false;
  }
);

// La paleta por defecto solo se impone con preserveColors={false}; en
// caso contrario las variables solo existen si el usuario las pasó.
const styleVars = computed<Record<string, string>>(() => {
  const vars: Record<string, string> = {
    "--sl-size": typeof props.size === "number" ? `${props.size}px` : props.size,
    "--sl-speed": `${props.speedMs}ms`,
  };
  if (!props.preserveColors) {
    vars["--sl-stroke"] = props.colors?.stroke ?? "#00F2FE";
    vars["--sl-stroke-alt"] = props.colors?.strokeAlt ?? "#00A599";
    vars["--sl-fill"] = props.colors?.fill ?? "transparent";
    vars["--sl-liquid"] = props.colors?.liquid ?? "#00A599";
    vars["--sl-bg"] = props.colors?.background ?? "transparent";
  } else {
    if (props.colors?.stroke) vars["--sl-stroke"] = props.colors.stroke;
    if (props.colors?.strokeAlt) vars["--sl-stroke-alt"] = props.colors.strokeAlt;
    if (props.colors?.fill) vars["--sl-fill"] = props.colors.fill;
    if (props.colors?.liquid) vars["--sl-liquid"] = props.colors.liquid;
    if (props.colors?.background) vars["--sl-bg"] = props.colors.background;
  }
  if (props.easing) vars["--sl-easing"] = props.easing;
  if (props.strokeWidth != null) {
    vars["--sl-stroke-width"] = String(props.strokeWidth);
  }
  return vars;
});

const rootClass = computed(
  () =>
    `sl-root sl-variant-${effectiveVariant.value} ${
      isProgress.value ? "sl-mode-progress" : ""
    } ${props.preserveColors ? "" : "sl-force-colors"} ${
      prefersReduced.value ? "sl-reduced" : ""
    } ${props.className}`.trim()
);

const rotation = computed(() => cubeState.value.rotation);
</script>

<template>
  <span
    ref="rootRef"
    :role="isProgress ? 'progressbar' : 'status'"
    :aria-label="ariaLabel"
    :aria-valuenow="isProgress ? clampedProgress : undefined"
    :aria-valuemin="isProgress ? 0 : undefined"
    :aria-valuemax="isProgress ? 100 : undefined"
    :data-mode="mode"
    :data-progress="isProgress ? clampedProgress : undefined"
    :data-liquid-fallback="liquidFallback ? 'true' : undefined"
    :style="styleVars"
    :class="rootClass"
  >
    <span v-if="variant === 'cube-faces'" class="sl-cube-scene">
      <span
        class="sl-cube"
        :style="{
          transform: `rotateX(${rotation.x}deg) rotateY(${rotation.y}deg)`,
        }"
      >
        <span
          v-for="face in cubeFaces"
          :key="face.cls"
          :class="`sl-cube-face ${face.cls}`"
          v-html="face.html"
        />
      </span>
    </span>
    <span
      v-else-if="variant === 'liquid-fill' && !liquidFallback"
      class="sl-liquid-stage"
    >
      <slot v-if="hasSlot" />
      <span v-else-if="markup" class="sl-svg" v-html="markup" />
    </span>
    <template v-else>
      <slot v-if="hasSlot" />
      <span v-else-if="markup" class="sl-svg" v-html="markup" />
    </template>
  </span>
</template>
