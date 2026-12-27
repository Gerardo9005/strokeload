import { useEffect, useRef, useState } from "react";
import { SpinLoader } from "@strokeload/react-spinloaders";
import siluetaSvg from "./assets/silueta-cerrada.svg?raw";
import logoMultiSvg from "./assets/logo-multi.svg?raw";
import logoSingleSvg from "./assets/logo-single.svg?raw";
import logoExternoSvg from "./assets/logo-externo.svg?raw";

// Página de diagnóstico (#debug): monta casos fijos y vuelca a texto, cada
// 400 ms, los valores COMPUTADOS reales (transform, dashoffset, stroke) de
// los nodos animados. Sirve para verificar animaciones con datos y no con
// capturas: lo que el navegador calcula es lo que se lee aquí.
export function DebugPage() {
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

      // A: líquido + silueta
      const gA = q("case-a", ".sl-liquid-group");
      const bodyA = q("case-a", ".sl-liquid-body");
      const csA = cs(gA);
      parts.push(
        `A group=${gA ? "sí" : "NO"} anim=${csA?.animationName ?? "?"} transform=${csA?.transform ?? "?"} bodyY=${bodyA ? Math.round(bodyA.getBoundingClientRect().top) : "?"}`
      );

      // B: cubo + logo múltiple
      const cubeB = q("case-b", ".sl-cube") as HTMLElement | null;
      parts.push(
        `B cube=${cubeB ? "sí" : "NO"} styleTransform=${cubeB?.style.transform ?? "?"}`
      );

      // C: draw + logo externo (rect y primer path)
      const rectC = q("case-c", "rect");
      const pathC = q("case-c", "path");
      const csRectC = cs(rectC);
      const csPathC = cs(pathC);
      parts.push(
        `C rect: stroke=${csRectC?.stroke ?? "?"} dashoffset=${csRectC?.strokeDashoffset ?? "?"} | path1: stroke=${csPathC?.stroke ?? "?"} dasharray=${csPathC?.strokeDasharray ?? "?"} dashoffset=${csPathC?.strokeDashoffset ?? "?"} palette=${pathC?.getAttribute("data-sl-palette-stroke") ?? "no"}`
      );

      // D: draw + logo simple (control)
      const pathD = q("case-d", "path");
      const csD = cs(pathD);
      parts.push(`D dashoffset=${csD?.strokeDashoffset ?? "?"}`);

      setLines((prev) => [...prev.slice(-14), parts.join(" · ")]);
    }, 400);
    return () => window.clearInterval(id);
  }, []);

  const box: React.CSSProperties = {
    display: "inline-block",
    margin: 12,
    padding: 12,
    border: "1px solid #1e3a4c",
    verticalAlign: "top",
  };

  return (
    <div style={{ fontFamily: "monospace", padding: 16 }}>
      <h1>Strokeload — diagnóstico</h1>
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
          cube={{ faces: [logoMultiSvg], mode: "sequence" }}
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
      <pre id="readout" style={{ whiteSpace: "pre-wrap", fontSize: 12, lineHeight: 1.7 }}>
        {lines.join("\n")}
      </pre>
    </div>
  );
}
