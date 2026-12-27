from __future__ import annotations

import html
import re

# Id fijo del clipPath dentro del snippet: el fragmento es autocontenido
# y se asume una sola instancia por documento (a diferencia del
# componente React, que genera un id único por instancia con useId).
REPORT_CLIP_ID = "sl-report-liquid-clip"

_GEOMETRY_TAGS = ("path", "circle", "ellipse", "rect", "line", "polyline", "polygon")


def _parse_viewbox(manifest: dict) -> tuple[float, float, float, float]:
    """(minX, minY, ancho, alto) desde manifest['viewBox'], con respaldo."""
    raw = str(manifest.get("viewBox") or "")
    nums = [p for p in re.split(r"[\s,]+", raw.strip()) if p]
    try:
        vals = [float(p) for p in nums]
    except ValueError:
        vals = []
    if len(vals) == 4 and vals[2] > 0 and vals[3] > 0:
        return vals[0], vals[1], vals[2], vals[3]
    return 0.0, 0.0, 100.0, 100.0


def _fmt(n: float) -> str:
    return f"{n:g}"


_TOKEN_RE = re.compile(r"[MLHVCSQTAZmlhvcsqtaz]|-?\d*\.?\d+(?:e[-+]?\d+)?")


def _path_bounds(d: str) -> tuple[float, float, float, float] | None:
    """Bounds conservadores de un `d` (extremos y puntos de control).

    Espejo de pathDataBounds en el componente React: exactos para los
    paths que salen de convertir rects/polígonos (solo esquinas), que
    es lo que importa para detectar la placa de fondo.
    """
    tokens = _TOKEN_RE.findall(d or "")
    if not tokens:
        return None
    xs: list[float] = []
    ys: list[float] = []

    def add(x: float, y: float) -> None:
        xs.append(x)
        ys.append(y)

    cx = cy = sx = sy = 0.0
    cmd = ""
    i = 0

    def is_cmd(t: str) -> bool:
        return t.isalpha()

    def num() -> float:
        nonlocal i
        if i < len(tokens) and not is_cmd(tokens[i]):
            v = float(tokens[i])
            i += 1
            return v
        return float("nan")

    while i < len(tokens):
        if is_cmd(tokens[i]):
            cmd = tokens[i]
            i += 1
            if cmd in ("Z", "z"):
                cx, cy = sx, sy
                cmd = ""
            continue
        if not cmd:
            break
        rel = cmd.islower()
        up = cmd.upper()
        ox = cx if rel else 0.0
        oy = cy if rel else 0.0
        if up == "M":
            cx, cy = num() + ox, num() + oy
            sx, sy = cx, cy
            add(cx, cy)
            cmd = "l" if rel else "L"
        elif up == "L":
            cx, cy = num() + ox, num() + oy
            add(cx, cy)
        elif up == "H":
            cx = num() + ox
            add(cx, cy)
        elif up == "V":
            cy = num() + oy
            add(cx, cy)
        elif up == "C":
            add(num() + ox, num() + oy)
            add(num() + ox, num() + oy)
            cx, cy = num() + ox, num() + oy
            add(cx, cy)
        elif up in ("S", "Q"):
            add(num() + ox, num() + oy)
            cx, cy = num() + ox, num() + oy
            add(cx, cy)
        elif up == "T":
            cx, cy = num() + ox, num() + oy
            add(cx, cy)
        elif up == "A":
            for _ in range(5):  # rx ry rot large-arc sweep: no son coordenadas
                num()
            cx, cy = num() + ox, num() + oy
            add(cx, cy)
        else:
            break
    if not xs:
        return None
    return min(xs), min(ys), max(xs), max(ys)


def _is_closed(d: str) -> bool:
    return bool(re.search(r"[zZ]", d or ""))


def _covers_viewbox(
    bounds: tuple[float, float, float, float],
    vb: tuple[float, float, float, float],
    ratio: float = 0.98,
) -> bool:
    """¿Los bounds cubren >= ratio del ÁREA del viewBox (intersección)?"""
    min_x, min_y, w, h = vb
    iw = max(0.0, min(bounds[2], min_x + w) - max(bounds[0], min_x))
    ih = max(0.0, min(bounds[3], min_y + h) - max(bounds[1], min_y))
    return (iw * ih) / (w * h) >= ratio


def _backdrop_index(manifest: dict, vb: tuple[float, float, float, float]) -> int:
    """Índice del path PLACA DE FONDO, o -1 si no hay.

    Misma regla que el componente React: un path que cubre >=98% del
    área del viewBox es fondo (no silueta) SOLO cuando existe OTRO path
    cerrado utilizable; si es el único cerrado, sigue siendo la
    silueta (comportamiento histórico).
    """
    paths = manifest.get("paths", [])
    candidate = -1
    for i, p in enumerate(paths):
        b = _path_bounds(str(p.get("d", "")))
        if b and _covers_viewbox(b, vb):
            candidate = i
            break
    if candidate < 0:
        return -1
    other_closed = any(
        i != candidate and _is_closed(str(p.get("d", "")))
        for i, p in enumerate(paths)
    )
    return candidate if other_closed else -1


def _wave_d(
    min_x: float, min_y: float, w: float, h: float, surface_y: float
) -> tuple[str, float]:
    """Ola viajera (espejo de wavePathData en React): Q + T periódicos.

    Periodo = w/4; el patrón (cresta+valle) se repite cada periodo, así
    que translateX de 0 a −periodo es un bucle sin costura. Cubre
    2× el ancho + 1 periodo y baja hasta el fondo del viewBox.
    """
    period = w / 4
    step = period / 2
    amp = max(0.5, h * 0.025)
    x0 = min_x
    bottom = min_y + h
    steps = 18  # 18 medios periodos = 2×ancho + 1 periodo exactos
    x_end = x0 + steps * step
    parts = [
        f"M {_fmt(x0)} {_fmt(surface_y)} "
        f"Q {_fmt(x0 + step / 2)} {_fmt(surface_y - amp)} {_fmt(x0 + step)} {_fmt(surface_y)}"
    ]
    for s in range(2, steps + 1):
        parts.append(f"T {_fmt(x0 + s * step)} {_fmt(surface_y)}")
    parts.append(f"L {_fmt(x_end)} {_fmt(bottom)} L {_fmt(x0)} {_fmt(bottom)} Z")
    return " ".join(parts), period


def _mark_backdrop(markup: str, idx: int) -> str:
    """Añade data-sl-backdrop="true" al elemento geométrico `idx`.

    La correspondencia es por orden documental: manifest.paths sigue el
    mismo orden que la geometría del svgMarkup (es el mismo supuesto
    que usa el componente React). Si el conteo no cuadra, el markup se
    devuelve intacto (degradación: el CSS de contorno trataría la placa
    como una figura más).
    """
    if idx < 0:
        return markup
    tag_re = re.compile(
        r"<(" + "|".join(_GEOMETRY_TAGS) + r")\b[^>]*?(/?)>",
        flags=re.IGNORECASE,
    )
    matches = list(tag_re.finditer(markup))
    if idx >= len(matches):
        return markup
    m = matches[idx]
    insert_at = m.end() - (2 if m.group(2) == "/" else 1)
    return markup[:insert_at] + ' data-sl-backdrop="true"' + markup[insert_at:]


def _liquid_injection(manifest: dict) -> tuple[str, int]:
    """Defs con el clipPath de la silueta + grupo del líquido recortado.

    Mismo enfoque que el componente React (D7 + rediseño según la
    referencia de Gerardo): la geometría del clip sale de los `d` de
    manifest.paths (las formas básicas ya vienen convertidas a path
    desde la Fase 1) EXCLUYENDO la placa de fondo, y el líquido (cuerpo
    + ola viajera) vive DENTRO del recorte, insertado antes de la
    geometría original para que el contorno se siga reconociendo
    encima. Devuelve (inyección, índice de la placa o -1).
    """
    vb = _parse_viewbox(manifest)
    min_x, min_y, w, h = vb
    backdrop = _backdrop_index(manifest, vb)
    clip_paths = "".join(
        f'<path d="{html.escape(str(p.get("d", "")), quote=True)}"/>'
        for i, p in enumerate(manifest.get("paths", []))
        if p.get("d") and i != backdrop
    )
    wave_d, period = _wave_d(min_x, min_y, w, h, surface_y=min_y)
    # S3-bis (paridad con el componente React): el clip-path va en un
    # <g> EXTERIOR estático y la animación en el <g> INTERIOR. Clip y
    # transform CSS en el mismo nodo SVG es la combinación bajo sospecha
    # de que Blink/WebView deje de repintar el nodo animado.
    injection = (
        f'<defs><clipPath id="{REPORT_CLIP_ID}" clipPathUnits="userSpaceOnUse">'
        f"{clip_paths}</clipPath></defs>"
        f'<g class="sl-report-liquid-clip" clip-path="url(#{REPORT_CLIP_ID})">'
        f'<g class="sl-report-liquid-group">'
        f'<rect class="sl-report-liquid-body" x="{_fmt(min_x)}" y="{_fmt(min_y)}" '
        f'width="{_fmt(w)}" height="{_fmt(h)}"/>'
        f'<path class="sl-report-liquid-wave" d="{wave_d}" '
        f'style="--sl-report-wave-shift:{_fmt(-period)}px"/>'
        f"</g></g>"
    )
    return injection, backdrop


def _inject_into_svg(markup: str, injection: str) -> str:
    """Inserta el bloque del líquido tras la apertura del primer <svg>."""
    m = re.search(r"<svg\b[^>]*>", markup, flags=re.IGNORECASE)
    if not m:
        return markup
    return markup[: m.end()] + injection + markup[m.end():]


def build_report_snippet(
    manifest: dict,
    *,
    variant: str = "stroke-draw",
    size_px: int = 64,
    speed_ms: int = 1800,
    stroke_color: str = "#00F2FE",
    liquid_color: str = "#00A599",
) -> str:
    markup = manifest.get("svgMarkup") or ""
    total_len = sum(p.get("length", 0.0) for p in manifest.get("paths", [])) or 240.0

    if variant == "liquid-fill":
        # D7 (Fase 3) + rediseño según la referencia de Gerardo: el
        # líquido se recorta con la silueta del propio SVG (clipPath
        # desde manifest.paths, sin la placa de fondo) y dentro viaja
        # una ola periódica; la geometría original queda encima como
        # contorno estático (CSS de abajo). Desaparece el antiguo pulso
        # de opacidad (sl-pulse), que pintaba un cuadrado sin relación
        # con la forma del SVG.
        injection, backdrop = _liquid_injection(manifest)
        if backdrop >= 0:
            markup = _mark_backdrop(markup, backdrop)
        markup = _inject_into_svg(markup, injection)

    return f"""<!-- strokeload report snippet ({variant}) -->
<div class="sl-report-loader" style="--sl-size:{size_px}px;--sl-speed:{speed_ms}ms;--sl-stroke:{stroke_color};--sl-liquid:{liquid_color};--sl-dash:{total_len};">
  <style>
    .sl-report-loader {{ width: var(--sl-size); height: var(--sl-size); display: inline-flex; align-items: center; justify-content: center; }}
    .sl-report-loader svg {{ display: block; width: 100%; height: 100%; }}
    .sl-report-loader[data-variant="stroke-draw"] path {{ stroke: var(--sl-stroke); stroke-dasharray: var(--sl-dash); stroke-dashoffset: var(--sl-dash); animation: sl-draw var(--sl-speed) ease-in-out infinite alternate; }}
    .sl-report-loader[data-variant="liquid-fill"] .sl-report-liquid-group {{ transform-box: fill-box; animation: sl-liquid-rise var(--sl-speed) ease-in-out infinite alternate; }}
    .sl-report-loader[data-variant="liquid-fill"] .sl-report-liquid-body,
    .sl-report-loader[data-variant="liquid-fill"] .sl-report-liquid-wave {{ fill: var(--sl-liquid); }}
    .sl-report-loader[data-variant="liquid-fill"] .sl-report-liquid-wave {{ animation: sl-report-wave-x var(--sl-speed) linear infinite; }}
    .sl-report-loader[data-variant="liquid-fill"] svg :is(path, circle, rect, line, polyline, polygon, ellipse):not([data-sl-backdrop]):not(.sl-report-liquid-body):not(.sl-report-liquid-wave) {{ fill: none; }}
    .sl-report-loader[data-variant="liquid-fill"] svg :is(path, circle, rect, line, polyline, polygon, ellipse):not([data-sl-backdrop]):not(.sl-report-liquid-body):not(.sl-report-liquid-wave):not([stroke]) {{ stroke: var(--sl-stroke); stroke-width: 1; }}
    .sl-report-loader[data-variant="liquid-fill"] svg :is(path, circle, rect, line, polyline, polygon, ellipse)[stroke="none"]:not([data-sl-backdrop]):not(.sl-report-liquid-body):not(.sl-report-liquid-wave) {{ stroke: var(--sl-stroke); stroke-width: 1; }}
    @keyframes sl-draw {{ to {{ stroke-dashoffset: 0; }} }}
    @keyframes sl-liquid-rise {{ from {{ transform: translateY(102%); }} to {{ transform: translateY(0%); }} }}
    @keyframes sl-report-wave-x {{ from {{ transform: translateX(0); }} to {{ transform: translateX(var(--sl-report-wave-shift, 0px)); }} }}
    @media (prefers-reduced-motion: reduce) {{ .sl-report-loader * {{ animation: none !important; }} }}
  </style>
  <div data-variant="{variant}">{markup}</div>
</div>
"""
