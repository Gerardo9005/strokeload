import { useMemo, useRef, useState } from "react";
import { SpinLoader } from "@strokeload/react-spinloaders";
import type { SpinMode, StrokeVariant } from "@strokeload/core-schema";
import { DebugPage } from "./DebugPage";
import FrameworksSection from "./FrameworksSection";
import logoSingleSvg from "./assets/logo-single.svg?raw";
import logoMultiSvg from "./assets/logo-multi.svg?raw";
import siluetaSvg from "./assets/silueta-cerrada.svg?raw";

const VARIANTS: Array<{ id: StrokeVariant; label: string }> = [
  { id: "stroke-draw", label: "Dibujo progresivo (stroke-draw)" },
  { id: "stroke-reveal", label: "Aparece / se oculta (stroke-reveal)" },
  { id: "liquid-fill", label: "Líquido en la silueta (liquid-fill)" },
  { id: "cube-faces", label: "Cubo de 6 caras (cube-faces)" },
  { id: "stroke-color", label: "Cambio de color (stroke-color)" },
];

const DEFAULT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <path d="M50 8 L92 92 L8 92 Z" fill="none" stroke="#00F2FE" stroke-width="4"/>
</svg>`;

// Ejemplos precargados: son los fixtures del repo (fixtures/*.svg),
// copiados a src/assets para que el visitante vea las variantes sin
// tener que conseguir un SVG. `suggestVariant` se aplica al cargarlo.
const EXAMPLES: Array<{
  id: string;
  label: string;
  fileLabel: string;
  svg: string;
  suggestVariant?: StrokeVariant;
}> = [
  { id: "logo-single", label: "Logo simple", fileLabel: "logo-single.svg", svg: logoSingleSvg },
  { id: "logo-multi", label: "Logo múltiple", fileLabel: "logo-multi.svg", svg: logoMultiSvg },
  {
    id: "silueta",
    label: "Silueta (líquido)",
    fileLabel: "silueta-cerrada.svg",
    svg: siluetaSvg,
    suggestVariant: "liquid-fill",
  },
];

const LIB_DEFAULTS = { stroke: "#00F2FE", strokeAlt: "#00A599", fill: "transparent", liquid: "#00A599", background: "transparent" };

export function App() {
  // Diagnóstico con valores computados en vivo: /#debug
  if (typeof window !== "undefined" && window.location.hash === "#debug") {
    return <DebugPage />;
  }
  const [svgString, setSvgString] = useState(DEFAULT_SVG);
  const [fileName, setFileName] = useState<string>("");
  const [variant, setVariant] = useState<StrokeVariant>("stroke-draw");
  const [mode, setMode] = useState<SpinMode>("indeterminate");
  const [progress, setProgress] = useState(65);
  const [size, setSize] = useState(140);
  const [speedMs, setSpeedMs] = useState(1800);
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [preserveColors, setPreserveColors] = useState(true);
  const [colors, setColors] = useState({ ...LIB_DEFAULTS });
  const [colorsTouched, setColorsTouched] = useState(false);
  const [copied, setCopied] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [activeExample, setActiveExample] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const readFile = (file: File) => {
    file.text().then((text) => {
      setSvgString(text);
      setFileName(file.name);
      setActiveExample(null);
    });
  };

  const loadExample = (ex: (typeof EXAMPLES)[number]) => {
    setSvgString(ex.svg);
    setFileName(`Ejemplo: ${ex.fileLabel}`);
    setActiveExample(ex.id);
    if (ex.suggestVariant) setVariant(ex.suggestVariant);
  };

  const setColor = (key: keyof typeof colors) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setColors((c) => ({ ...c, [key]: e.target.value }));
    setColorsTouched(true);
  };

  const showColors = !preserveColors || colorsTouched;
  const isCube = variant === "cube-faces";

  const code = useMemo(() => {
    const lines: string[] = [];
    lines.push(`<SpinLoader`);
    lines.push(`  svgString={MI_SVG}`);
    lines.push(`  variant="${variant}"`);
    if (mode === "progress") {
      lines.push(`  mode="progress"`);
      lines.push(`  progress={${progress}}`);
    }
    lines.push(`  size={${size}}`);
    lines.push(`  speedMs={${speedMs}}`);
    lines.push(`  strokeWidth={${strokeWidth}}`);
    if (!preserveColors) lines.push(`  preserveColors={false}`);
    if (showColors) {
      lines.push(
        `  colors={{ stroke: "${colors.stroke}", strokeAlt: "${colors.strokeAlt}", fill: "${colors.fill}", liquid: "${colors.liquid}", background: "${colors.background}" }}`
      );
    }
    if (isCube) {
      lines.push(`  cube={{ faces: [MI_SVG], mode: "sequence" }}`);
    }
    lines.push(`/>`);
    return `import { SpinLoader } from "@strokeload/react-spinloaders";\n\nconst MI_SVG = \`…el texto de tu SVG…\`;\n\n${lines.join("\n")}`;
  }, [variant, mode, progress, size, speedMs, strokeWidth, preserveColors, showColors, colors, isCube]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="page">
      <header>
        <h1>Strokeload <span>Playground</span></h1>
        <p>Arrastra tu SVG o elige un ejemplo, ajusta la animación y copia el código. Todo corre en tu navegador.</p>
      </header>

      <main className="layout">
        <section className="panel controls">
          <div
            className={`dropzone${dragOver ? " over" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) readFile(f);
            }}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
          >
            {fileName ? `SVG cargado: ${fileName}` : "Suelta aquí tu archivo .svg o haz clic para elegirlo"}
            <input
              ref={inputRef}
              type="file"
              accept=".svg,image/svg+xml"
              hidden
              onChange={(e) => { const f = e.target.files?.[0]; if (f) readFile(f); }}
            />
          </div>

          <div className="examples">
            <span className="examples-label">O prueba un ejemplo:</span>
            <div className="examples-chips">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  className={`chip${activeExample === ex.id ? " active" : ""}`}
                  onClick={() => loadExample(ex)}
                >
                  {ex.label}
                </button>
              ))}
            </div>
          </div>

          <label>
            Variante
            <select value={variant} onChange={(e) => setVariant(e.target.value as StrokeVariant)}>
              {VARIANTS.map((v) => (
                <option key={v.id} value={v.id}>{v.label}</option>
              ))}
            </select>
          </label>

          <label>
            Modo
            <select value={mode} onChange={(e) => setMode(e.target.value as SpinMode)}>
              <option value="indeterminate">Indeterminado (bucle)</option>
              <option value="progress">Progreso (0–100)</option>
            </select>
          </label>

          {mode === "progress" && (
            <label>
              Progreso: {progress}%
              <input type="range" min={0} max={100} value={progress}
                onChange={(e) => setProgress(Number(e.target.value))} />
            </label>
          )}

          <label>
            Tamaño: {size}px
            <input type="range" min={32} max={280} value={size}
              onChange={(e) => setSize(Number(e.target.value))} />
          </label>

          <label>
            Velocidad (ms por ciclo): {speedMs}
            <input type="range" min={300} max={5000} step={100} value={speedMs}
              onChange={(e) => setSpeedMs(Number(e.target.value))} />
          </label>

          <label>
            Grosor de trazo: {strokeWidth}
            <input type="range" min={1} max={14} value={strokeWidth}
              onChange={(e) => setStrokeWidth(Number(e.target.value))} />
          </label>

          <label className="check">
            <input type="checkbox" checked={preserveColors}
              onChange={(e) => setPreserveColors(e.target.checked)} />
            Respetar los colores originales del SVG (preserveColors)
          </label>

          <fieldset>
            <legend>Colores</legend>
            <label>Trazo <input type="color" value={colors.stroke} onChange={setColor("stroke")} /></label>
            <label>Trazo alt. (2.º tono) <input type="color" value={colors.strokeAlt} onChange={setColor("strokeAlt")} /></label>
            <label>Líquido <input type="color" value={colors.liquid} onChange={setColor("liquid")} /></label>
            <label>Relleno <input type="text" value={colors.fill} onChange={(e) => { setColors((c) => ({ ...c, fill: e.target.value })); setColorsTouched(true); }} /></label>
            <label>Fondo <input type="text" value={colors.background} onChange={(e) => { setColors((c) => ({ ...c, background: e.target.value })); setColorsTouched(true); }} /></label>
          </fieldset>
        </section>

        <section className="panel stage">
          <div className="stage-box">
            <SpinLoader
              svgString={svgString}
              variant={variant}
              mode={mode}
              progress={progress}
              size={size}
              speedMs={speedMs}
              strokeWidth={strokeWidth}
              preserveColors={preserveColors}
              colors={showColors ? colors : undefined}
              cube={isCube ? { faces: [svgString], mode: "sequence" } : undefined}
              ariaLabel="Vista previa del loader"
            />
          </div>
          <div className="code-head">
            <h2>Código equivalente</h2>
            <button type="button" onClick={copy}>{copied ? "Copiado" : "Copiar"}</button>
          </div>
          <pre className="code">{code}</pre>
        </section>
      </main>
      <FrameworksSection />
      <footer className="foot">Strokeload · Hecho en México — From Mexico 🇲🇽</footer>
    </div>
  );
}
