import { useEffect, useMemo, useRef, useState } from "react";
import { SpinLoader } from "@strokeload/react-spinloaders";
import siluetaSvg from "./assets/silueta-cerrada.svg?raw";
import logoMultiSvg from "./assets/logo-multi.svg?raw";
import logoSingleSvg from "./assets/logo-single.svg?raw";
import logoExternoSvg from "./assets/logo-externo.svg?raw";
import apaisadoSvg from "./assets/apaisado.svg?raw";

// Página de diagnóstico (#debug): monta casos fijos y vuelca a texto, cada
// 400 ms, los valores COMPUTADOS reales (transform, dashoffset, stroke) de
// los nodos animados. Los casos viven en un componente SIN estado propio y
// el lector en otro: el intervalo del lector no re-renderiza los casos
// (un objeto `cube` nuevo por render reiniciaría el intervalo del cubo).
function Cases() {
  const cubeConfig = useMemo(
    () => ({ faces: [logoMultiSvg], mode: "sequence" as const }),
    []
  );
  const box: React.CSSProperties = {
    display: "inline-block",
    margin: 12,
    padding: 12,
    border: "1px solid #1e3a4c",
    verticalAlign: "top",
  };
  return (
    <div>
      <div id="case-a" style={box}>
        <p>A · liquid-fill · silueta</p>
        <SpinLoader svgString={siluetaSvg} variant="liquid-fill" size={200} speedMs={1800} />
      </div>
      <div id="case-b" style={box}>
        <p>B · cube-faces · logo múltiple</p>
        <SpinLoader
          svgString={logoMultiSvg}
          variant="cube-faces"
          size={200}
          speedMs={1800}
          cube={cubeConfig}
        />
      </div>
      <div id="case-c" style={box}>
        <p>C · stroke-draw · logo externo</p>
        <SpinLoader svgString={logoExternoSvg} variant="stroke-draw" size={200} speedMs={1800} strokeWidth={4} />
      </div>
      <div id="case-d" style={box}>
        <p>D · stroke-draw · logo simple (control)</p>
        <SpinLoader svgString={logoSingleSvg} variant="stroke-draw" size={200} speedMs={1800} />
      </div>
      <div id="case-e" style={box}>
        <p>E · stroke-color · logo externo · tonos propios (rojo → azul)</p>
        <SpinLoader
          svgString={logoExternoSvg}
          variant="stroke-color"
          size={200}
          speedMs={1800}
          strokeWidth={4}
          colors={{ stroke: "#FF3355", strokeAlt: "#2266FF" }}
        />
      </div>
      <div id="case-f" style={box}>
        <p>F · liquid-fill · logo externo (con placa)</p>
        <SpinLoader svgString={logoExternoSvg} variant="liquid-fill" size={200} speedMs={1800} />
      </div>
      <div id="case-g" style={box}>
        <p>G · liquid-fill · apaisado sin placa (400×100)</p>
        <SpinLoader svgString={apaisadoSvg} variant="liquid-fill" size={200} speedMs={1800} />
      </div>
    </div>
  );
}

function Readout() {
  const [lines, setLines] = useState<string[]>([]);
  const startRef = useRef<number>(Date.now());

  useEffect(() => {
    const id = window.setInterval(() => {
      const t = ((Date.now() - startRef.current) / 1000).toFixed(1);
      const q = (caseId: string, sel: string) =>
        document.querySelector(`#${caseId} ${sel}`);
      const cs = (el: Element | null) =>
        el ? window.getComputedStyle(el as HTMLElement) : null;
      const parts: string[] = [`[t=${t}s]`];

      const gA = q("case-a", ".sl-liquid-group");
      const bodyA = q("case-a", ".sl-liquid-body");
      const csA = cs(gA);
      parts.push(
        `A anim=${csA?.animationName ?? "?"} transform=${csA?.transform ?? "?"} bodyY=${bodyA ? Math.round(bodyA.getBoundingClientRect().top) : "?"}`
      );

      const cubeB = q("case-b", ".sl-cube") as HTMLElement | null;
      parts.push(`B styleTransform=${cubeB?.style.transform ?? "?"}`);

      const rectC = q("case-c", "rect");
      const pathC = q("case-c", "path");
      const csRectC = cs(rectC);
      const csPathC = cs(pathC);
      parts.push(
        `C rect dashoffset=${csRectC?.strokeDashoffset ?? "?"} | path1 dashoffset=${csPathC?.strokeDashoffset ?? "?"} palette=${pathC?.getAttribute("data-sl-palette-stroke") ?? "no"}`
      );

      const pathD = q("case-d", "path");
      parts.push(`D dashoffset=${cs(pathD)?.strokeDashoffset ?? "?"}`);

      const pathE = q("case-e", "path");
      const rectE = q("case-e", "rect");
      parts.push(
        `E path1 stroke=${cs(pathE)?.stroke ?? "?"} | rect stroke=${cs(rectE)?.stroke ?? "?"}`
      );

      // F: el primer path ORIGINAL del logo (ni el clon del clip ni la
      // ola): fill/stroke computados, transform del grupo y nº de hijos
      // del clipPath (la placa NO debe estar entre ellos).
      const origF = Array.from(
        document.querySelectorAll("#case-f .sl-svg path")
      ).find(
        (p) => !p.closest("defs") && !p.closest("[data-sl-liquid]")
      ) as Element | undefined;
      const groupF = q("case-f", ".sl-liquid-group");
      const clipF = q("case-f", "clipPath");
      parts.push(
        `F path1 fill=${cs(origF ?? null)?.fill ?? "?"} stroke=${cs(origF ?? null)?.stroke ?? "?"} groupTransform=${cs(groupF)?.transform ?? "?"} clipHijos=${clipF ? clipF.childElementCount : "?"}`
      );

      const groupG = q("case-g", ".sl-liquid-group");
      const clipG = q("case-g", "clipPath");
      parts.push(
        `G groupTransform=${cs(groupG)?.transform ?? "?"} clipHijos=${clipG ? clipG.childElementCount : "?"}`
      );

      setLines((prev) => [...prev.slice(-14), parts.join(" · ")]);
    }, 400);
    return () => window.clearInterval(id);
  }, []);

  return (
    <pre id="readout" style={{ whiteSpace: "pre-wrap", fontSize: 12, lineHeight: 1.7 }}>
      {lines.join("\n")}
    </pre>
  );
}

export function DebugPage() {
  return (
    <div style={{ fontFamily: "monospace", padding: 16 }}>
      <h1>Strokeload — diagnóstico</h1>
      <Cases />
      <Readout />
    </div>
  );
}
