<script module lang="ts">
  // Contador de instancia para el id del clipPath del líquido: único
  // por loader montado, para que dos loaders en la misma página no
  // colisionen (equivalente al useId de React/Vue).
  let uidCounter = 0;
</script>

<script lang="ts">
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
  import "@strokeload/core/styles.css";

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

  let {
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
  }: SpinLoaderProps = $props();

  let prefersReduced = $state(false);
  // Un solo estado para el cubo; el avance se calcula con el updater
  // puro de @strokeload/core (nextCubeStep): mismo estado previo ->
  // mismo estado siguiente.
  let cubeState = $state<CubeState>({
    stepIdx: 0,
    rotation: { x: 0, y: 0 },
    lastDir: null,
  });
  // P3 (Fase 3): liquid-fill sin silueta cerrada utilizable cae a
  // stroke-draw. La pasada del líquido pone esto en true (con aviso).
  let liquidFallback = $state(false);
  let rootEl: HTMLElement | undefined = $state(undefined);
  const clipId = `sl-liquid-s${++uidCounter}`;

  const clampedProgress = $derived(Math.max(0, Math.min(100, progress)));
  const isProgress = $derived(mode === "progress");
  const effectiveVariant = $derived(
    variant === "liquid-fill" && liquidFallback ? "stroke-draw" : variant
  );

  $effect(() => {
    if (!respectReducedMotion || typeof window === "undefined") {
      prefersReduced = false;
      return;
    }
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      prefersReduced = mq.matches;
    };
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  });

  $effect(() => {
    if (variant !== "cube-faces" || prefersReduced) return;
    const interval = window.setInterval(() => {
      const prev = cubeState;
      const step = nextCubeStep(
        cube,
        prev.stepIdx + 1,
        prev.rotation,
        prev.lastDir
      );
      cubeState = {
        stepIdx: prev.stepIdx + 1,
        rotation: step.rotation,
        lastDir: step.direction,
      };
    }, speedMs);
    return () => window.clearInterval(interval);
  });

  const resolved = $derived(
    resolveSvgContent({ manifest, svgString })
  );
  const lengths = $derived(resolved.lengths);

  // Nada llega a {@html} sin pasar por el sanitizador, salvo opt-out
  // explícito con sanitize={false}. En SSR el sanitizador devuelve
  // null y el markup no se inyecta.
  const markup = $derived.by<string | null>(() => {
    const rawMarkup = resolved.markup;
    if (rawMarkup == null) return null;
    if (!sanitize) return rawMarkup;
    return sanitizeSvgMarkup(rawMarkup);
  });

  const cubeFaces = $derived.by(() => {
    const seq = cube?.sequence?.length ? cube.sequence : DEFAULT_CUBE_SEQUENCE;
    const rawFaces = cube?.faces?.length ? cube.faces : markup ? [markup] : [];
    return FACE_CLASSES.map((cls, i) => {
      const raw = faceToMarkup(rawFaces[i % Math.max(1, rawFaces.length)] ?? "");
      return {
        cls,
        html: sanitize ? (sanitizeSvgMarkup(raw) ?? "") : raw,
        dir: seq[i % seq.length],
      };
    });
  });

  // Dash POR elemento. Tras montar, cada elemento geométrico recibe
  // SU longitud: la del manifest por orden documental o, sin manifest,
  // la medida real del navegador con getTotalLength().
  function applyDashPass() {
    const root = rootEl;
    if (!root) return;
    // Se excluye la maquinaria del líquido (defs/clipPath/grupo
    // marcados con data-sl-liquid): no es geometría del usuario.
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
        // Los @keyframes de trazo leen var(--sl-dash), pero la
        // animación CSS nace en el primer pintado, ANTES de asignar
        // la longitud real: se reinicia la animación con el valor ya
        // puesto (animation:none + reflow forzado).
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
      // En mode="progress", stroke-draw/stroke-reveal quedan FIJOS en
      // el avance: dashoffset = longitud × (1 − progress/100), sin
      // bucle. Fuera de ese caso se retira el offset inline.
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
      // En las variantes de trazo, todo elemento cuyo trazo efectivo
      // sea NINGUNO recibe el contorno de la paleta (decisión de
      // Gerardo, v0.1.2). Los trazos propios y los RELLENOS no se
      // tocan. La marca data-sl-palette-stroke permite retirarlo.
      if (STROKE_VARIANTS.has(effectiveVariant)) {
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
      // El contorno estático de liquid-fill se retira si la variante
      // cambia a otra: es exclusivo de esa capa.
      if (variant !== "liquid-fill" && el.getAttribute("data-sl-liquid-outline")) {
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
      // Con preserveColors, `colors` solo sobrescribe lo pasado
      // explícitamente.
      if (preserveColors) {
        if (colors?.stroke) el.style.setProperty("stroke", colors.stroke);
        if (colors?.fill) el.style.setProperty("fill", colors.fill);
      }
    });
  }

  // Líquido recortado con la SILUETA del propio SVG, en tres capas:
  //   (1) el líquido: <defs><clipPath id=único>silueta</clipPath></defs>
  //       y <g class="sl-liquid-clip" clip-path="url(#único)">
  //         <g class="sl-liquid-group">cuerpo + OLA VIAJERA</g>
  //       </g>, insertado ANTES de la geometría original;
  //   (2) la geometría original encima, como CONTORNO ESTÁTICO.
  // El clip vive en un <g> EXTERIOR estático y la animación en el <g>
  // INTERIOR (clip y transform en el mismo nodo es la combinación
  // bajo sospecha de que Blink/WebView deje de repintar el nodo).
  // PLACA DE FONDO: un rect (o su path horneado) que cubre >=98% del
  // área del viewBox NO es la silueta cuando existe OTRA geometría
  // cerrada utilizable. Si es la ÚNICA cerrada, sigue siendo la
  // silueta. Criterio y fallback: liquidGeometry en @strokeload/core
  // (P3: sin silueta cerrada -> aviso y caída a stroke-draw).
  function applyLiquidPass() {
    if (variant !== "liquid-fill" || liquidFallback) return;
    const root = rootEl;
    if (!root) return;
    const svg = root.querySelector("svg");
    if (!svg) return; // sin markup renderizado (p. ej. SSR)

    const SVGNS = "http://www.w3.org/2000/svg";

    // Idempotencia: una pasada anterior se retira.
    svg.querySelectorAll("[data-sl-liquid]").forEach((n) => n.remove());
    svg
      .querySelectorAll<SVGGeometryElement>("[data-sl-liquid-outline]")
      .forEach((el) => {
        el.style.removeProperty("stroke");
        el.style.removeProperty("stroke-width");
        el.removeAttribute("data-sl-liquid-outline");
      });

    // La geometría ORIGINAL (antes de insertar nada) sirve para el
    // clip, para detectar la placa y para la capa de contorno.
    const geoEls = Array.from(
      svg.querySelectorAll<SVGGeometryElement>(GEOMETRY_SELECTOR)
    );
    const vb = parseViewBox(manifest?.viewBox ?? svg.getAttribute("viewBox"));

    // --- Placa de fondo y geometría para el clip ----------------------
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
            // Si el elemento vive bajo un <g transform="...">, el clon
            // necesita la transformada ACUMULADA respecto a la raíz
            // del <svg>; sin ella el clip queda en coordenadas crudas.
            // La ruta de manifest NO pasa por aquí.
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
      liquidFallback = true;
      return;
    }

    // --- clipPath -------------------------------------------------------
    const defs = document.createElementNS(SVGNS, "defs");
    defs.setAttribute("data-sl-liquid", "defs");
    const clipPath = document.createElementNS(SVGNS, "clipPath");
    clipPath.setAttribute("id", clipId);
    clipPath.setAttribute("clipPathUnits", "userSpaceOnUse");
    clipChildren.forEach((c) => clipPath.appendChild(c));
    defs.appendChild(clipPath);
    svg.insertBefore(defs, svg.firstChild);

    // --- Cuerpo y ola del líquido ---------------------------------------
    // En progress el nivel es exacto (liquidLevel); en indeterminate
    // el nivel base es 55% y la animación CSS lo hace subir y bajar.
    const { surfaceY, bodyHeight } = isProgress
      ? liquidLevel(vb, clampedProgress)
      : { surfaceY: vb.minY + vb.height * 0.45, bodyHeight: vb.height * 0.55 };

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

    // Ola VIAJERA: path ondulado periódico (periodo = ancho/4) que
    // cubre 2× el ancho + 1 periodo y baja hasta el fondo; la
    // animación CSS lo desplaza en X de 0 a −periodo en bucle lineal.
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

    // Después de <defs> y antes de la geometría original.
    svg.insertBefore(clipWrap, defs.nextSibling);

    // --- Capa superior: el contorno del recipiente ----------------------
    // La geometría original se pinta ENCIMA del líquido: su relleno se
    // neutraliza y el contorno queda ESTÁTICO (el propio si lo trae;
    // si no, el de la paleta, marcado). La PLACA no se toca.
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

  // Si la entrada cambia, el fallback P3 se reevalúa desde cero.
  $effect(() => {
    void markup;
    void children;
    void manifest;
    liquidFallback = false;
  });

  // Las lecturas `void` fijan las dependencias equivalentes a las de
  // los efectos de React: el markup no se lee dentro de las pasadas,
  // pero el DOM sobre el que operan nace de él.
  $effect(() => {
    void markup;
    void children;
    void variant;
    void effectiveVariant;
    void lengths;
    void stagger;
    void strokeWidth;
    void preserveColors;
    void colors;
    void isProgress;
    void clampedProgress;
    void liquidFallback;
    applyDashPass();
  });

  $effect(() => {
    void variant;
    void liquidFallback;
    void markup;
    void children;
    void manifest;
    void isProgress;
    void clampedProgress;
    applyLiquidPass();
  });

  // La paleta por defecto solo se impone con preserveColors={false};
  // en caso contrario las variables solo existen si el usuario las
  // pasó. En Svelte el atributo style es una cadena: se serializa el
  // mismo mapa de variables que React/Vue pasan como objeto.
  const styleVars = $derived.by(() => {
    const vars: Record<string, string> = {
      "--sl-size": typeof size === "number" ? `${size}px` : size,
      "--sl-speed": `${speedMs}ms`,
    };
    if (!preserveColors) {
      vars["--sl-stroke"] = colors?.stroke ?? "#00F2FE";
      vars["--sl-stroke-alt"] = colors?.strokeAlt ?? "#00A599";
      vars["--sl-fill"] = colors?.fill ?? "transparent";
      vars["--sl-liquid"] = colors?.liquid ?? "#00A599";
      vars["--sl-bg"] = colors?.background ?? "transparent";
    } else {
      if (colors?.stroke) vars["--sl-stroke"] = colors.stroke;
      if (colors?.strokeAlt) vars["--sl-stroke-alt"] = colors.strokeAlt;
      if (colors?.fill) vars["--sl-fill"] = colors.fill;
      if (colors?.liquid) vars["--sl-liquid"] = colors.liquid;
      if (colors?.background) vars["--sl-bg"] = colors.background;
    }
    if (easing) vars["--sl-easing"] = easing;
    if (strokeWidth != null) {
      vars["--sl-stroke-width"] = String(strokeWidth);
    }
    return Object.entries(vars)
      .map(([k, v]) => `${k}: ${v}`)
      .join("; ");
  });

  const rootClass = $derived(
    `sl-root sl-variant-${effectiveVariant} ${
      isProgress ? "sl-mode-progress" : ""
    } ${preserveColors ? "" : "sl-force-colors"} ${
      prefersReduced ? "sl-reduced" : ""
    } ${className}`.trim()
  );

  const rotation = $derived(cubeState.rotation);
</script>

<span
  bind:this={rootEl}
  role={isProgress ? "progressbar" : "status"}
  aria-label={ariaLabel}
  aria-valuenow={isProgress ? clampedProgress : undefined}
  aria-valuemin={isProgress ? 0 : undefined}
  aria-valuemax={isProgress ? 100 : undefined}
  data-mode={mode}
  data-progress={isProgress ? clampedProgress : undefined}
  data-liquid-fallback={liquidFallback ? "true" : undefined}
  style={styleVars}
  class={rootClass}
>
  {#if variant === "cube-faces"}
    <span class="sl-cube-scene">
      <span
        class="sl-cube"
        style="transform: rotateX({rotation.x}deg) rotateY({rotation.y}deg)"
      >
        {#each cubeFaces as face (face.cls)}
          <span class="sl-cube-face {face.cls}">{@html face.html}</span>
        {/each}
      </span>
    </span>
  {:else if variant === "liquid-fill" && !liquidFallback}
    <span class="sl-liquid-stage">
      {#if children}
        {@render children()}
      {:else if markup}
        <span class="sl-svg">{@html markup}</span>
      {/if}
    </span>
  {:else if children}
    {@render children()}
  {:else if markup}
    <span class="sl-svg">{@html markup}</span>
  {/if}
</span>
