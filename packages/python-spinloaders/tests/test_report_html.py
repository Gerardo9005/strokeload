"""Tests del exporter de reportes HTML (Fase 3, D7 del lado Python).

La variante liquid-fill del snippet debe usar el mismo enfoque que el
componente React: un <clipPath> con la geometría del manifest y un
nivel/ola animado DENTRO del recorte. El antiguo pulso de opacidad
(sl-pulse) debe haber desaparecido.
"""
from __future__ import annotations

from pathlib import Path

from spinloaders_cli.exporters.report_html import REPORT_CLIP_ID, build_report_snippet
from spinloaders_cli.normalizer import normalize_svg

FIXTURES = Path(__file__).resolve().parents[3] / "fixtures"

TRIANGLE_D = "M50 5 L95 85 L5 85 Z"


def _triangle_manifest() -> dict:
    return {
        "version": "1.0.0",
        "viewBox": "0 0 100 100",
        "aspectRatio": 1.0,
        "hasTextNodes": False,
        "warnings": [],
        "paths": [
            {
                "id": "path-1",
                "d": TRIANGLE_D,
                "length": 240.0,
                "hasStroke": True,
                "hasFill": True,
            }
        ],
        "svgMarkup": (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
            f'<path d="{TRIANGLE_D}" fill="#10222E" stroke="#00A599"/></svg>'
        ),
    }


def test_liquid_fill_usa_clippath_con_la_geometria_del_manifest():
    out = build_report_snippet(_triangle_manifest(), variant="liquid-fill")
    assert "<clipPath" in out
    assert 'clipPathUnits="userSpaceOnUse"' in out
    # La geometría del clip es el propio d del manifest.
    assert f'<path d="{TRIANGLE_D}"/>' in out
    # El líquido vive dentro del <svg>. S3-bis (paridad con el
    # componente React): el clip-path va en el <g> EXTERIOR estático
    # (.sl-report-liquid-clip) y el grupo ANIMADO
    # (.sl-report-liquid-group) va dentro SIN clip-path — clip y
    # transform CSS en el mismo nodo SVG es la combinación bajo
    # sospecha de que Blink/WebView no repinte el nodo animado.
    assert f'clip-path="url(#{REPORT_CLIP_ID})"' in out
    assert f'class="sl-report-liquid-clip" clip-path="url(#{REPORT_CLIP_ID})"' in out
    assert '<g class="sl-report-liquid-group">' in out
    assert 'class="sl-report-liquid-body"' in out
    # Orden: envoltorio con clip -> grupo animado -> cuerpo.
    clip_wrap_pos = out.index('class="sl-report-liquid-clip"')
    group_pos = out.index('class="sl-report-liquid-group"')
    body_pos = out.index('class="sl-report-liquid-body"')
    assert clip_wrap_pos < group_pos < body_pos
    svg_open = out.index("<svg")
    clip_pos = out.index("<clipPath")
    contour_pos = out.index(f'<path d="{TRIANGLE_D}" fill=')
    # Clip y grupo van antes de la geometría original (contorno encima).
    assert svg_open < clip_pos < contour_pos


def test_liquid_fill_sin_pulso_de_opacidad():
    out = build_report_snippet(_triangle_manifest(), variant="liquid-fill")
    assert "sl-pulse" not in out
    assert "sl-liquid-rise" in out


def test_liquid_fill_desde_fixture_silueta_cerrada():
    svg_text = (FIXTURES / "silueta-cerrada.svg").read_text(encoding="utf-8")
    manifest = normalize_svg(svg_text)
    out = build_report_snippet(manifest, variant="liquid-fill")
    assert "<clipPath" in out
    assert TRIANGLE_D in out
    assert "sl-pulse" not in out


def test_stroke_draw_no_cambia_de_comportamiento():
    out = build_report_snippet(_triangle_manifest(), variant="stroke-draw")
    # Sin recorte de líquido inyectado en el markup y con su animación
    # de siempre. (El CSS de liquid-fill sí viaja en el <style> común,
    # acotado por [data-variant="liquid-fill"]: es inofensivo aquí.)
    assert "<clipPath" not in out
    assert 'class="sl-report-liquid-group"' not in out
    assert "sl-draw" in out
    assert "stroke-dasharray" in out
    assert "sl-pulse" not in out
    # El markup original llega intacto.
    assert f'<path d="{TRIANGLE_D}" fill="#10222E" stroke="#00A599"/></svg>' in out


def test_variante_por_defecto_es_stroke_draw_sin_liquido():
    out = build_report_snippet(_triangle_manifest())
    assert 'data-variant="stroke-draw"' in out
    assert "<clipPath" not in out
