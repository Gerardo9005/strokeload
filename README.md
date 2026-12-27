# Strokeload

Librería **open-source (MIT)**, local-first y modular para convertir **el SVG propio del usuario** en un spinloader animado. Trae un runtime **React/TypeScript** (`@strokeload/react-spinloaders`), un **generador en Python** (CLI `strokeload`) que normaliza el SVG y produce un `manifest.json`, y un contrato de datos único y agnóstico de framework (`@strokeload/core-schema`) que ambos comparten.

No es una colección de spinners prefabricados: el loader es **tu** logo, **tu** icono, con cinco variantes de animación y modo de progreso determinado (0–100). Sin canvas; la animación es CSS/SVG.

[![npm @strokeload/react-spinloaders](https://img.shields.io/npm/v/@strokeload/react-spinloaders)](https://www.npmjs.com/package/@strokeload/react-spinloaders)
[![npm @strokeload/core-schema](https://img.shields.io/npm/v/@strokeload/core-schema)](https://www.npmjs.com/package/@strokeload/core-schema)
[![PyPI strokeload](https://img.shields.io/pypi/v/strokeload)](https://pypi.org/project/strokeload/)
[![GitHub release](https://img.shields.io/github/v/release/Gerardo9005/strokeload)](https://github.com/Gerardo9005/strokeload/releases)
[![License: MIT](https://img.shields.io/github/license/Gerardo9005/strokeload)](LICENSE)

**▶ Demo en vivo: [gerardo9005.github.io/strokeload](https://gerardo9005.github.io/strokeload/)** — el playground publicado: elige un ejemplo o arrastra tu propio SVG y copia el código.

## Características

- **Tres entradas en React:** un `manifest` generado por el CLI de Python, el texto crudo de un SVG (`svgString`) o un componente SVG propio como `children`.
- **Cinco variantes:** `stroke-draw` (el trazo se dibuja poco a poco), `stroke-reveal` (el trazo aparece y se oculta de forma progresiva), `liquid-fill` (líquido que sube **recortado con la silueta del propio SVG** vía `clipPath`), `cube-faces` (cubo 3D de 6 caras con secuencia definida o aleatoria reproducible con `seed`) y `stroke-color` (interpolación del color del trazo).
- **Dash por trazo:** cada elemento se anima con **su** longitud — la del manifest o la medida en el navegador con `getTotalLength()` al montar — nunca con una suma global.
- **Modo progreso real:** con `mode="progress"`, cada trazo se detiene en su porcentaje de longitud y el líquido en su altura; el contenedor expone `role="progressbar"` con `aria-valuenow`. En modo indeterminado, `role="status"`.
- **Formas básicas animables:** el generador convierte `<circle>`, `<ellipse>`, `<rect>`, `<line>`, `<polyline>` y `<polygon>` a su path equivalente en el manifest.
- **Sanitización activa por defecto** en Python y en React: elimina `<script>`, `<foreignObject>`, `<iframe>`, `<object>` y `<embed>`, atributos `on*` en cualquier nivel (incluida la raíz `<svg>`), valores `javascript:`/`vbscript:`/`data:text/html` y CSS peligroso en `style`. Desactivarla exige un opt-out explícito (`--no-sanitize` / `sanitize={false}`).
- **Colores originales respetados por defecto** (`preserveColors`): la paleta de la librería solo sobrescribe lo que el usuario pasa explícitamente, o todo si se usa `preserveColors={false}`.
- **Accesibilidad y movimiento reducido:** `aria-label` configurable y respeto a `prefers-reduced-motion` (prop `respectReducedMotion`, activa por defecto).

## Instalación y requisitos

Requisitos: **Node.js 18+** para el runtime React; **Python 3.10+** para el CLI.

### En un proyecto React (npm)

```bash
npm install @strokeload/react-spinloaders
```

(Con pnpm: `pnpm add @strokeload/react-spinloaders`. El contrato `@strokeload/core-schema` llega como dependencia del paquete.)

El componente importa sus estilos automáticamente al importarlo; si tu bundler lo requiere, los estilos también se exponen como subruta explícita:

```ts
import { SpinLoader } from "@strokeload/react-spinloaders";
import "@strokeload/react-spinloaders/styles.css";
```

### CLI de Python (PyPI)

```bash
pip install strokeload
strokeload --help
```

### Desarrollo desde el código

Para trabajar sobre el monorepo (runtime, ejemplos y playground) necesitas **pnpm**; para el CLI en modo editable, Python 3.10+:

```bash
git clone https://github.com/Gerardo9005/strokeload.git
cd strokeload
pnpm install
pnpm -r build

cd packages/python-spinloaders
pip install -e .
```

## Uso en React

Los cinco ejemplos siguientes son **los archivos reales** de la carpeta `examples/` (paquete `@strokeload/examples`): compilan con `tsc` como parte del `pnpm -r build` del monorepo.

### (a) Desde un manifest generado por Python

```tsx
/**
 * Ejemplo (a): loader desde un manifest generado por el CLI de Python.
 *
 * El manifest se generó con el propio CLI del proyecto:
 *   strokeload normalize fixtures/logo-single.svg -o examples/logo-single.manifest.json
 * y vive junto a estos ejemplos como `../logo-single.manifest.json`.
 */
import { SpinLoader } from "@strokeload/react-spinloaders";
import type { StrokeManifest } from "@strokeload/core-schema";
import manifestJson from "../logo-single.manifest.json";

// El JSON importado no trae los tipos literales del esquema; se valida
// contra el contrato al castearlo a StrokeManifest.
const manifest = manifestJson as unknown as StrokeManifest;

export function ManifestLoader() {
  return (
    <SpinLoader
      manifest={manifest}
      variant="stroke-draw"
      size={72}
      speedMs={1800}
      ariaLabel="Cargando módulo"
    />
  );
}
```

### (b) Desde el texto de un SVG

```tsx
/**
 * Ejemplo (b): loader desde el texto crudo de un SVG (`svgString`).
 * El componente lo sanitiza por defecto antes de inyectarlo y mide cada
 * trazo en el navegador al montar.
 */
import { SpinLoader } from "@strokeload/react-spinloaders";

const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <path d="M10 50 L90 50" stroke="#00F2FE" stroke-width="6" fill="none" stroke-linecap="round"/>
</svg>`;

export function SvgStringLoader() {
  return (
    <SpinLoader
      svgString={LOGO_SVG}
      variant="stroke-reveal"
      size={64}
      speedMs={1600}
      strokeWidth={6}
      stagger={120}
      easing="ease-in-out"
      ariaLabel="Cargando"
    />
  );
}
```

### (c) Con un componente SVG propio como children

```tsx
/**
 * Ejemplo (c): loader con un componente SVG propio como `children`.
 * Los children son elementos React del propio usuario (no markup crudo):
 * no pasan por el sanitizador, pero sí reciben dash por trazo, stagger
 * y strokeWidth como el resto de entradas.
 */
import { SpinLoader } from "@strokeload/react-spinloaders";

function BrandMark() {
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">
      <circle cx="50" cy="50" r="38" fill="none" stroke="#00A599" strokeWidth="5" />
      <path d="M30 55 L45 70 L72 38" fill="none" stroke="#00F2FE" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

export function ChildrenLoader() {
  return (
    <SpinLoader variant="stroke-draw" size={80} speedMs={2000} ariaLabel="Cargando marca">
      <BrandMark />
    </SpinLoader>
  );
}
```

### (d) Cubo de 6 caras: secuencia definida y aleatorio reproducible

```tsx
/**
 * Ejemplo (d): cubo de 6 caras, primero con secuencia definida y
 * después con modo aleatorio reproducible (`seed`).
 * Las caras son markup SVG (strings) o manifests; aquí se reutiliza el
 * mismo logo en las caras para mantener el ejemplo autocontenido.
 */
import { SpinLoader } from "@strokeload/react-spinloaders";

const FACE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <path d="M10 50 L90 50" stroke="#00F2FE" stroke-width="6" fill="none" stroke-linecap="round"/>
</svg>`;

export function CubeSequenceLoader() {
  return (
    <SpinLoader
      variant="cube-faces"
      size={80}
      speedMs={1100}
      cube={{
        faces: [FACE],
        mode: "sequence",
        sequence: ["initial", "right", "up", "right", "down", "right"],
        avoidImmediateReverse: true,
      }}
      ariaLabel="Cargando cubo"
    />
  );
}

export function CubeRandomLoader() {
  return (
    <SpinLoader
      variant="cube-faces"
      size={80}
      speedMs={1100}
      cube={{ faces: [FACE], mode: "random", seed: 42, avoidImmediateReverse: true }}
      ariaLabel="Cargando cubo aleatorio"
    />
  );
}
```

### (e) Modo progreso (trazo y líquido)

```tsx
/**
 * Ejemplo (e): modo progreso determinado (0–100).
 * En trazos, cada trazo se detiene en su porcentaje de longitud; en
 * líquido, el nivel se detiene a la altura correspondiente dentro de
 * la silueta. La semántica accesible la pone el componente:
 * role="progressbar" con aria-valuenow.
 */
import { SpinLoader } from "@strokeload/react-spinloaders";

const SILUETA = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <path d="M50 8 L92 92 L8 92 Z" fill="none" stroke="#00F2FE" stroke-width="4"/>
</svg>`;

export function ProgressStrokeLoader({ progress }: { progress: number }) {
  return (
    <SpinLoader
      svgString={SILUETA}
      variant="stroke-draw"
      mode="progress"
      progress={progress}
      size={72}
      ariaLabel="Progreso de importación"
    />
  );
}

export function ProgressLiquidLoader({ progress }: { progress: number }) {
  return (
    <SpinLoader
      svgString={SILUETA}
      variant="liquid-fill"
      mode="progress"
      progress={progress}
      size={72}
      colors={{ liquid: "#00A599" }}
      ariaLabel="Progreso de llenado"
    />
  );
}
```

## API de props (`SpinLoaderProps`)

| Prop | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `manifest` | `StrokeManifest` | — | Manifest generado por `strokeload normalize`. |
| `svgString` | `string` | — | Texto crudo del SVG. Se sanitiza por defecto antes de inyectarse. |
| `children` | `ReactNode` | — | Componente/JSX SVG propio. No pasa por el sanitizador (es markup React del usuario); sí recibe dash, `stagger` y `strokeWidth`. |
| `variant` | `"stroke-draw" \| "stroke-reveal" \| "liquid-fill" \| "cube-faces" \| "stroke-color"` | *(requerida)* | Variante de animación. |
| `mode` | `"indeterminate" \| "progress"` | `"indeterminate"` | Bucle continuo o progreso determinado. |
| `progress` | `number` | `0` | Porcentaje 0–100 cuando `mode="progress"` (se acota a ese rango). |
| `size` | `number \| string` | `64` | Tamaño en px o unidad CSS (`"3rem"`). |
| `speedMs` | `number` | `1800` | Duración base del ciclo en ms (en el cubo, intervalo entre pasos). |
| `colors` | `StrokeColors` | — | `fill`, `stroke`, `strokeAlt`, `liquid`, `background`. Con `preserveColors` activo solo sobrescribe lo pasado explícitamente. |
| `strokeWidth` | `number` | — | Grosor del trazo aplicado a cada elemento animable (unidades SVG). |
| `stagger` | `number` | `0` | Retraso entre trazos en ms: el trazo *i* arranca con `animation-delay = i × stagger`. |
| `easing` | `string` | el de cada variante | Función de temporización CSS de las animaciones de trazo. |
| `preserveColors` | `boolean` | `true` | Respeta los colores originales del SVG. Con `false` se impone la paleta completa. |
| `sanitize` | `boolean` | `true` | Sanitiza el markup inyectado (manifest, `svgString` y caras del cubo). |
| `cube` | `CubeConfig` | — | `faces` (markup SVG o manifests), `sequence`, `mode` (`"sequence" \| "random"`), `seed`, `avoidImmediateReverse`. |
| `respectReducedMotion` | `boolean` | `true` | Pausa las animaciones si el sistema pide movimiento reducido. |
| `ariaLabel` | `string` | `"Cargando"` | Etiqueta accesible del contenedor. |
| `className` | `string` | `""` | Clases adicionales del contenedor raíz. |

Nota sobre `stroke-color`: en esa variante el trazo anima entre `stroke` y `strokeAlt` por definición, aunque `preserveColors` esté activo; el relleno sí se respeta.

## CLI de Python

```bash
# Normalizar un SVG y generar su manifest.json
strokeload normalize logo.svg -o logo.manifest.json

# Sin el markup embebido (solo métricas y viewBox)
strokeload normalize logo.svg -o logo.manifest.json --no-markup

# Fragmento HTML/CSS autocontenido para reportes o vistas sin React
strokeload report logo.svg -o loader.html --variant stroke-draw --size 64 --speed-ms 1800
```

Flags de ambos subcomandos:

- `-o, --output <ruta>`: destino del archivo generado.
- `--no-sanitize`: desactiva la sanitización, que está **activa por defecto**. Solo tiene sentido con SVG de confianza.
- `--sanitize`: flag de compatibilidad sin efecto (la sanitización ya es el comportamiento por defecto).
- Solo en `normalize`: `--no-markup` omite `svgMarkup` del manifest.
- Solo en `report`: `--variant` (por defecto `stroke-draw`), `--size` (64) y `--speed-ms` (1800).

Si el archivo no existe o el SVG no es XML válido, el CLI imprime un error legible en stderr y sale con código 2, sin traceback.

## Contrato de datos: manifest v1

Validado contra `packages/core-schema/manifest.schema.json`:

| Campo | Tipo | Descripción |
|---|---|---|
| `version` | `"1.0.0"` | Versión del esquema del manifest. |
| `viewBox` | `string` | Caja de vista normalizada con espacios (`"minX minY ancho alto"`); se acepta entrada con comas. |
| `aspectRatio` | `number` | Relación ancho/alto calculada del viewBox. |
| `hasTextNodes` | `boolean` | El SVG original contenía elementos `<text>`. |
| `warnings` | `string[]` | Avisos de sanitización, viewBox sintetizado, trazos sin `stroke`, etc. |
| `paths` | `StrokeManifestPath[]` | Cada trazo (o forma básica convertida) con `id`, `d`, `length`, `hasStroke`, `hasFill`. |
| `svgMarkup` | `string` (opcional) | Markup SVG normalizado; el markup conserva las formas originales (`<circle>`, `<rect>`…): la conversión a `d` vive en `paths`. |

Hay tres presets en `packages/core-schema/presets.json`: `default-draw`, `liquid-brand` y `cube-patrol`.

## Estructura del repositorio

```text
strokeload/
├── LICENSE
├── README.md
├── package.json                  # Raíz del monorepo (pnpm workspaces)
├── pnpm-workspace.yaml           # packages/*, examples y playground
├── fixtures/                     # SVG de prueba (simple, multit trazo, silueta, formas, texto, XSS)
├── examples/                     # @strokeload/examples: los .tsx de este README, verificados con tsc
│   ├── logo-single.manifest.json # Generado con el CLI desde fixtures/logo-single.svg
│   └── src/                      # 01-manifest, 02-svg-string, 03-children, 04-cube, 05-progress
├── playground/                   # @strokeload/playground: app Vite + React para probar en vivo
└── packages/
    ├── core-schema/              # @strokeload/core-schema: tipos TS, manifest.schema.json, presets
    ├── react-spinloaders/        # @strokeload/react-spinloaders: el componente <SpinLoader />
    │   └── src/
    │       ├── SpinLoader.tsx
    │       ├── animations/       # CSS por variante + strokeload.css que los importa
    │       ├── cube/             # Secuencia y PRNG con seed
    │       └── utils/            # normalizeInput, sanitizeSvg, liquidGeometry
    └── python-spinloaders/       # Paquete Python «strokeload» (CLI y librería)
        └── src/spinloaders_cli/  # cli, normalizer, metrics, sanitizer, exporters
```

## Playground

**En vivo: [gerardo9005.github.io/strokeload](https://gerardo9005.github.io/strokeload/)** (se publica solo desde `main` con GitHub Actions; ver `.github/workflows/pages.yml`).

En local:

```bash
pnpm --filter @strokeload/playground dev
```

Trae tres ejemplos precargados (logo simple, logo múltiple y silueta para `liquid-fill`), o arrastra o selecciona tu propio `.svg`. Elige variante y modo, ajusta tamaño, velocidad, grosor de trazo, colores y `preserveColors`, mueve el slider de progreso en modo `progress`, y copia el código JSX equivalente. Sirve también como verificación visual de la librería.

## Configuración y variables de diseño

El componente expone variables CSS (se fijan desde las props, pero pueden sobreescribirse desde tu CSS):

| Variable | Por defecto | Origen |
|---|---|---|
| `--sl-size` | `64px` | Prop `size` |
| `--sl-speed` | `1800ms` | Prop `speedMs` |
| `--sl-stroke` | `#00F2FE` | `colors.stroke` (solo se emite si se fuerza la paleta o se pasa el color) |
| `--sl-stroke-alt` | `#00A599` | `colors.strokeAlt` |
| `--sl-fill` | `transparent` | `colors.fill` |
| `--sl-liquid` | `#00A599` | `colors.liquid` |
| `--sl-bg` | `transparent` | `colors.background` |
| `--sl-dash` | — | Longitud propia de cada elemento (la fija el componente por elemento) |
| `--sl-easing` | el de cada variante | Prop `easing` |
| `--sl-stroke-width` | — | Prop `strokeWidth` |

Paleta por defecto de la librería: trazo `#00F2FE`, trazo alternativo y líquido `#00A599`, sobre la línea visual oscura de DeveloperSpace (`#070E13` / `#10222E` de fondo en la documentación y el playground).

## Limitaciones honestas

- **SSR sin `DOMParser`:** el sanitizador necesita DOM. Si el componente se renderiza en un entorno sin `DOMParser`, **no inyecta** el markup (avisa por consola) antes que inyectarlo sin sanitizar.
- **Longitudes: estimación vs medición.** En Python, `estimate_path_length()` muestrea curvas Bézier y arcos (error < 2 % en los fixtures de prueba), pero no es un motor de layout. En el navegador, el runtime mide de verdad con `getTotalLength()`. Si hay manifest, mandan las longitudes del manifest.
- **`liquid-fill` necesita silueta cerrable:** al menos un path cerrado con `Z` o una forma cerrada (`circle`, `ellipse`, `rect`, `polygon`). Si no la hay, el componente avisa por consola y cae a `stroke-draw`.
- **`<text>` no se convierte a trazos:** se advierte en el manifest (`hasTextNodes` y warning); para animar texto como trazo hay que vectorizarlo antes.
- **El snippet `report` asume una instancia por documento:** su `clipPath` usa un id fijo, a diferencia del componente React, que genera un id único por instancia.
- **Fuera de v0.1.0:** adaptadores Vue/Svelte (se valoran tras esta versión; el núcleo `core-schema` ya es agnóstico de framework), animaciones simultáneas combinadas y conversión automática de texto a trazos.

## Estado de publicación

**v0.1.0 publicada el 2026-12-27** en los tres frentes: [GitHub](https://github.com/Gerardo9005/strokeload/releases/tag/v0.1.0) (repo + release), npm ([`@strokeload/react-spinloaders`](https://www.npmjs.com/package/@strokeload/react-spinloaders) y [`@strokeload/core-schema`](https://www.npmjs.com/package/@strokeload/core-schema)) y [PyPI](https://pypi.org/project/strokeload/) (`strokeload`). El playground se publica en [GitHub Pages](https://gerardo9005.github.io/strokeload/) en cada push a `main`.

## Contribución

1. Haz tus cambios sobre el paquete que corresponda (`core-schema`, `react-spinloaders`, `python-spinloaders`, `examples` o `playground`).
2. Si tocas el contrato del manifest, actualiza en conjunto el JSON Schema, los tipos TS y los tests de ambas suites.
3. Verifica antes de proponer: `pnpm install && pnpm -r build`, la suite Vitest del paquete React y `pytest` en `packages/python-spinloaders`. Ningún cambio se acepta con afirmaciones que el código no respalde.

## Licencia y contacto

Licencia **MIT** — ver [LICENSE](LICENSE).

Autor: **Gerardo González Ramírez** · DeveloperSpace.
