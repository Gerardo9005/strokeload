"""Tests de la Fase 1 del rescate de Strokeload (hallazgos D3, D4, D5, D11).

Cada test nombra el hallazgo que cierra. Las referencias de longitud se
calculan de forma independiente (analíticas o muestreo fino propio del test).
"""
from __future__ import annotations

import json
import math
import re
from pathlib import Path

import pytest

from spinloaders_cli import cli
from spinloaders_cli.metrics import estimate_path_length
from spinloaders_cli.normalizer import SvgNormalizeError, normalize_svg

ROOT = Path(__file__).resolve().parents[3]
FIXTURES = ROOT / "fixtures"
SCHEMA_PATH = ROOT / "packages" / "core-schema" / "manifest.schema.json"


def _fixture(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def _ref_cubic_length(p0, p1, p2, p3, samples: int = 20000) -> float:
    """Referencia independiente: muestreo fino de la Bézier cúbica."""
    total = 0.0
    prev = p0
    for i in range(1, samples + 1):
        t = i / samples
        mt = 1 - t
        pt = (
            mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0],
            mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1],
        )
        total += math.hypot(pt[0] - prev[0], pt[1] - prev[1])
        prev = pt
    return total


# ---------------------------------------------------------------------------
# Regresión básica
# ---------------------------------------------------------------------------


def test_regresion_path_recto_da_80():
    assert estimate_path_length("M10 50 L90 50") == 80.0
    manifest = normalize_svg(_fixture("logo-single.svg"))
    assert manifest["paths"][0]["length"] == 80.0


def test_logo_multi_ids_y_longitudes():
    manifest = normalize_svg(_fixture("logo-multi.svg"))
    assert [p["id"] for p in manifest["paths"]] == ["ola", "base", "punto"]
    assert all(p["length"] > 0 for p in manifest["paths"])
    # "M60 12 v10 M55 17 h10": dos segmentos de 10 = 20 exactos.
    assert manifest["paths"][2]["length"] == 20.0


def test_silueta_cerrada_perimetro():
    manifest = normalize_svg(_fixture("silueta-cerrada.svg"))
    lado = math.hypot(45, 80)
    esperado = lado + 90 + lado
    assert manifest["paths"][0]["length"] == pytest.approx(esperado, abs=0.5)


# ---------------------------------------------------------------------------
# D3 — viewBox con comas y errores controlados
# ---------------------------------------------------------------------------


def test_d3_viewbox_con_comas_no_se_cae():
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0,0,100,100">'
        '<path d="M10 50 L90 50" stroke="#000"/></svg>'
    )
    manifest = normalize_svg(svg)
    assert manifest["viewBox"] == "0 0 100 100"
    assert manifest["aspectRatio"] == 1.0


def test_d3_viewbox_mixto_comas_y_espacios():
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0, 0 200,100">'
        '<path d="M0 0 L10 0" stroke="#000"/></svg>'
    )
    manifest = normalize_svg(svg)
    assert manifest["viewBox"] == "0 0 200 100"
    assert manifest["aspectRatio"] == 2.0


def test_d3_svg_invalido_error_controlado():
    with pytest.raises(SvgNormalizeError):
        normalize_svg("<svg><path d='M0 0'")
    with pytest.raises(SvgNormalizeError):
        normalize_svg('<svg viewBox="0 0 cien 100"><path d="M0 0 L1 1"/></svg>')
    with pytest.raises(SvgNormalizeError):
        normalize_svg("<html><body/></html>")


def test_d3_cli_error_sin_traceback(tmp_path, capsys):
    malo = tmp_path / "malo.svg"
    malo.write_text("<svg><path", encoding="utf-8")
    code = cli.main(["normalize", str(malo), "-o", str(tmp_path / "m.json")])
    err = capsys.readouterr().err
    assert code != 0
    assert "Error:" in err
    assert "Traceback" not in err


def test_cli_archivo_inexistente_sin_traceback(tmp_path, capsys):
    code = cli.main(["normalize", str(tmp_path / "no-existe.svg")])
    err = capsys.readouterr().err
    assert code != 0
    assert "Error:" in err
    assert "Traceback" not in err


# ---------------------------------------------------------------------------
# D4 + P2 — sanitización total y activa por defecto
# ---------------------------------------------------------------------------


def test_d4_fixture_sucio_sale_limpio():
    manifest = normalize_svg(_fixture("dirty-xss.svg"))
    markup = manifest["svgMarkup"]
    low = markup.lower()
    assert "<script" not in low
    assert "foreignobject" not in low
    assert "javascript:" not in low
    # Ningún atributo on* en ningún nivel, incluida la raíz <svg>.
    assert not re.search(r"\son[a-z]+\s*=", low)
    assert "alert(" not in low


def test_p2_sanitizacion_activa_por_defecto():
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" '
        'onload="alert(1)"><path d="M0 0 L10 0" stroke="#000"/></svg>'
    )
    # Sin pasar sanitize: debe venir limpio igual.
    manifest = normalize_svg(svg)
    assert "onload" not in manifest["svgMarkup"]


def test_p2_opt_out_explicito_conserva():
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" '
        'onload="alert(1)"><path d="M0 0 L10 0" stroke="#000"/></svg>'
    )
    manifest = normalize_svg(svg, sanitize=False)
    assert "onload" in manifest["svgMarkup"]


def test_d4_style_con_url_javascript_se_elimina():
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">'
        '<path d="M0 0 L10 0" stroke="#000" '
        'style="stroke: url(javascript:alert(1))"/></svg>'
    )
    manifest = normalize_svg(svg)
    assert "javascript:" not in manifest["svgMarkup"].lower()
    assert "style=" not in manifest["svgMarkup"]


def test_d4_enlace_javascript_se_elimina():
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">'
        '<a href="javascript:alert(1)"><path d="M0 0 L10 0" stroke="#000"/></a></svg>'
    )
    manifest = normalize_svg(svg)
    assert "javascript:" not in manifest["svgMarkup"].lower()
    assert "href" not in manifest["svgMarkup"]


# ---------------------------------------------------------------------------
# D5 — formas básicas convertidas a paths
# ---------------------------------------------------------------------------


def test_d5_shapes_only_produce_paths_animables():
    manifest = normalize_svg(_fixture("shapes-only.svg"))
    assert len(manifest["paths"]) == 6  # circle, rect, line, polygon, polyline, ellipse
    assert all(p["length"] > 0 for p in manifest["paths"])
    assert all(p["d"] for p in manifest["paths"])


def test_d5_circulo_solo_no_queda_vacio():
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
        '<circle cx="50" cy="50" r="40" stroke="#000" fill="none"/></svg>'
    )
    manifest = normalize_svg(svg)
    assert len(manifest["paths"]) == 1
    esperado = 2 * math.pi * 40
    assert manifest["paths"][0]["length"] == pytest.approx(esperado, rel=0.02)


def test_d5_rect_redondeado_perimetro():
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">'
        '<rect x="22" y="74" width="76" height="30" rx="6" stroke="#000"/></svg>'
    )
    manifest = normalize_svg(svg)
    # Perímetro: recto 2(w+h) - 8r de esquinas + circunferencia de radio r.
    esperado = 2 * (76 + 30) - 8 * 6 + 2 * math.pi * 6
    assert manifest["paths"][0]["length"] == pytest.approx(esperado, rel=0.02)


def test_d5_rect_perimetro_exacto():
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
        '<rect x="10" y="10" width="30" height="20" stroke="#000"/></svg>'
    )
    manifest = normalize_svg(svg)
    assert manifest["paths"][0]["length"] == pytest.approx(100.0, abs=0.01)


# ---------------------------------------------------------------------------
# D11 — longitudes con aridad real y muestreo
# ---------------------------------------------------------------------------


def test_d11_cubica_dentro_del_2_porciento():
    d = "M 0 0 C 0 100 100 100 100 0"
    referencia = _ref_cubic_length((0, 0), (0, 100), (100, 100), (100, 0))
    assert estimate_path_length(d) == pytest.approx(referencia, rel=0.02)


def test_d11_arco_circulo_completo():
    d = "M 10 50 A 40 40 0 1 0 90 50 A 40 40 0 1 0 10 50"
    esperado = 2 * math.pi * 40
    assert estimate_path_length(d) == pytest.approx(esperado, rel=0.02)


def test_d11_aridad_no_desalinea_lo_que_sigue():
    # Tras una C (6 parámetros) viene una L: la L debe medirse exacta.
    d = "M 0 0 C 0 50 50 50 50 0 L 100 0"
    referencia = _ref_cubic_length((0, 0), (0, 50), (50, 50), (50, 0)) + 50.0
    assert estimate_path_length(d) == pytest.approx(referencia, rel=0.02)


def test_d11_repeticion_implicita_y_relativos():
    # M con grupos implícitos = líneas: 10 + 10.
    assert estimate_path_length("M0 0 10 0 10 10") == pytest.approx(20.0)
    # Relativos con cierre: 20 + 20 + diagonal de regreso (la función redondea a 2 decimales).
    esperado = 20 + 20 + math.hypot(20, 20)
    assert estimate_path_length("m10 10 l20 0 l0 20 z") == pytest.approx(esperado, abs=0.01)


def test_d11_cadenas_sqt_no_se_caen():
    for d in (
        "M0 0 Q 25 50 50 0 T 100 0",
        "M0 0 C 10 50 40 50 50 0 S 90 -50 100 0",
        "M5 5 h20 v20 h-20 z",
    ):
        assert estimate_path_length(d) > 0


# ---------------------------------------------------------------------------
# Contrato manifest v1 y fixtures con <text>
# ---------------------------------------------------------------------------


def _validar_manifest(manifest: dict) -> None:
    try:
        import jsonschema
    except ImportError:
        # Validación manual mínima de campos requeridos y llaves exactas.
        assert set(manifest) <= {
            "version", "viewBox", "aspectRatio", "hasTextNodes",
            "warnings", "paths", "svgMarkup",
        }
        for campo in ("version", "viewBox", "aspectRatio", "hasTextNodes", "warnings", "paths"):
            assert campo in manifest
        for p in manifest["paths"]:
            assert set(p) == {"id", "d", "length", "hasStroke", "hasFill"}
        return
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    jsonschema.validate(manifest, schema)


@pytest.mark.parametrize(
    "nombre",
    [
        "logo-single.svg",
        "logo-multi.svg",
        "silueta-cerrada.svg",
        "shapes-only.svg",
        "dirty-text.svg",
        "dirty-xss.svg",
    ],
)
def test_manifest_valida_contra_schema(nombre):
    _validar_manifest(normalize_svg(_fixture(nombre)))


def test_text_nodes_detectados_con_aviso():
    manifest = normalize_svg(_fixture("dirty-text.svg"))
    assert manifest["hasTextNodes"] is True
    assert any("<text>" in w for w in manifest["warnings"])
