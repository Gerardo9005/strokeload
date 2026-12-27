from __future__ import annotations

import html
import re

# Id fijo del clipPath dentro del snippet: el fragmento es autocontenido
# y se asume una sola instancia por documento (a diferencia del
# componente React, que genera un id único por instancia con useId).
REPORT_CLIP_ID = "sl-report-liquid-clip"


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


def _liquid_injection(manifest: dict) -> str:
    """Defs con el clipPath de la silueta + grupo del líquido recortado.

    Mismo enfoque que el componente React (D7, Fase 3): la geometría del
    clip sale de los `d` de manifest.paths (las formas básicas ya vienen
    convertidas a path desde la Fase 1) y el nivel/ola animado vive
    DENTRO del recorte, insertado antes de la geometría original para
    que el contorno se siga reconociendo encima del líquido.
    """
    min_x, min_y, w, h = _parse_viewbox(manifest)
    clip_paths = "".join(
        f'<path d="{html.escape(str(p.get("d", "")), quote=True)}"/>'
        for p in manifest.get("paths", [])
        if p.get("d")
    )
    surface_wave_cy = min_y + h * 0.04
    # S3-bis (paridad con el componente React): el clip-path va en un
    # <g> EXTERIOR estático y la animación en el <g> INTERIOR. Clip y
    # transform CSS en el mismo nodo SVG es la combinación bajo sospecha
    # de que Blink/WebView deje de repintar el nodo animado.
    return (
        f'<defs><clipPath id="{REPORT_CLIP_ID}" clipPathUnits="userSpaceOnUse">'
        f"{clip_paths}</clipPath></defs>"
        f'<g class="sl-report-liquid-clip" clip-path="url(#{REPORT_CLIP_ID})">'
        f'<g class="sl-report-liquid-group">'
        f'<rect class="sl-report-liquid-body" x="{_fmt(min_x)}" y="{_fmt(min_y)}" '
        f'width="{_fmt(w)}" height="{_fmt(h)}"/>'
        f'<ellipse class="sl-report-liquid-wave" cx="{_fmt(min_x + w / 2)}" '
        f'cy="{_fmt(surface_wave_cy)}" rx="{_fmt(w * 0.65)}" '
        f'ry="{_fmt(max(1.0, h * 0.09))}"/>'
        f"</g></g>"
    )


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
        # D7 (Fase 3): el líquido se recorta con la silueta del propio SVG
        # (clipPath desde manifest.paths) y el grupo animado sube dentro
        # del recorte. Desaparece el antiguo pulso de opacidad (sl-pulse),
        # que pintaba un cuadrado sin relación con la forma del SVG.
        markup = _inject_into_svg(markup, _liquid_injection(manifest))

    return f"""<!-- strokeload report snippet ({variant}) -->
<div class="sl-report-loader" style="--sl-size:{size_px}px;--sl-speed:{speed_ms}ms;--sl-stroke:{stroke_color};--sl-liquid:{liquid_color};--sl-dash:{total_len};">
  <style>
    .sl-report-loader {{ width: var(--sl-size); height: var(--sl-size); display: inline-flex; align-items: center; justify-content: center; }}
    .sl-report-loader svg {{ display: block; width: 100%; height: 100%; }}
    .sl-report-loader[data-variant="stroke-draw"] path {{ stroke: var(--sl-stroke); stroke-dasharray: var(--sl-dash); stroke-dashoffset: var(--sl-dash); animation: sl-draw var(--sl-speed) ease-in-out infinite alternate; }}
    .sl-report-loader[data-variant="liquid-fill"] .sl-report-liquid-group {{ transform-box: fill-box; animation: sl-liquid-rise var(--sl-speed) ease-in-out infinite alternate; }}
    .sl-report-loader[data-variant="liquid-fill"] .sl-report-liquid-body,
    .sl-report-loader[data-variant="liquid-fill"] .sl-report-liquid-wave {{ fill: var(--sl-liquid); }}
    @keyframes sl-draw {{ to {{ stroke-dashoffset: 0; }} }}
    @keyframes sl-liquid-rise {{ from {{ transform: translateY(102%); }} to {{ transform: translateY(0%); }} }}
    @media (prefers-reduced-motion: reduce) {{ .sl-report-loader * {{ animation: none !important; }} }}
  </style>
  <div data-variant="{variant}">{markup}</div>
</div>
"""
