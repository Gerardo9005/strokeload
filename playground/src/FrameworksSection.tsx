import { useState } from "react";

type Framework = {
  id: string;
  label: string;
  install: string;
  note: string;
  example: string;
};

const FRAMEWORKS: Framework[] = [
  {
    id: "react",
    label: "React",
    install: "npm install @strokeload/react-spinloaders",
    note: "Para React 18 y 19. Es el adaptador que corre esta misma página.",
    example: `import { SpinLoader } from "@strokeload/react-spinloaders";
import "@strokeload/react-spinloaders/styles.css";

export function Loading() {
  return <SpinLoader svgString={mySvg} variant="stroke-draw" size={96} />;
}`,
  },
  {
    id: "vue",
    label: "Vue",
    install: "npm install @strokeload/vue",
    note: "Para Vue 3.5 o superior. Los estilos se importan solos con el componente.",
    example: `<script setup lang="ts">
import { SpinLoader } from "@strokeload/vue";
import mySvg from "./logo.svg?raw";
</script>

<template>
  <SpinLoader :svg-string="mySvg" variant="stroke-draw" :size="96" />
</template>`,
  },
  {
    id: "svelte",
    label: "Svelte",
    install: "npm install @strokeload/svelte",
    note: "Para Svelte 5. Los estilos se importan solos con el componente.",
    example: `<script lang="ts">
  import { SpinLoader } from "@strokeload/svelte";
  import mySvg from "./logo.svg?raw";
</script>

<SpinLoader svgString={mySvg} variant="stroke-draw" size={96} />`,
  },
];

export default function FrameworksSection() {
  const [active, setActive] = useState<Framework>(FRAMEWORKS[0]);
  return (
    <section className="panel frameworks">
      <h2>Disponible para React, Vue y Svelte</h2>
      <p className="frameworks-intro">
        Los tres adaptadores comparten el mismo núcleo (<code>@strokeload/core</code>) y la
        misma hoja de animación: el comportamiento es idéntico en tu framework, sin copias
        que se desincronicen. Instala el tuyo:
      </p>
      <div className="examples-chips" role="tablist" aria-label="Frameworks">
        {FRAMEWORKS.map((fw) => (
          <button
            key={fw.id}
            type="button"
            role="tab"
            aria-selected={active.id === fw.id}
            className={`chip${active.id === fw.id ? " active" : ""}`}
            onClick={() => setActive(fw)}
          >
            {fw.label}
          </button>
        ))}
      </div>
      <pre className="code frameworks-install">{active.install}</pre>
      <pre className="code">{active.example}</pre>
      <p className="frameworks-note">{active.note}</p>
    </section>
  );
}
