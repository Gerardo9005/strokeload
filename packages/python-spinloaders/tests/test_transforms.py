"""Tests del horneado de transformaciones (v0.1.2, FRENTE 2b).

Un SVG externo real (logo exportado con ``<g transform="...">`` y raíz
con width/height) mostró que el manifest guardaba coordenadas crudas:
el render por manifest y el clip del liquid-fill salían desplazados.
Aquí se fija que los `d` del manifest ya viven en el espacio del
viewBox. Los valores esperados se calculan a mano en cada test.
"""
from __future__ import annotations

import math
import re
from pathlib import Path

import pytest

from spinloaders_cli.normalizer import normalize_svg
from spinloaders_cli.transforms import bake_transform, parse_transform

ROOT = Path(__file__).resolve().parents[3]
FIXTURES = ROOT / "fixtures"


def _fixture(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def _first_moveto(d: str) -> tuple[float, float]:
    m = re.search(r"M\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)", d)
    assert m, f"sin moveto en {d!r}"
    return float(m.group(1)), float(m.group(2))


def _svg(inner: str) -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">'
        f"{inner}</svg>"
    )


# ---------------------------------------------------------------------------
# El caso real: logo externo con translate+scale+translate
# ---------------------------------------------------------------------------


def test_logo_externo_primer_punto_horneado():
    manifest = normalize_svg(_fixture("logo-externo.svg"))
    # paths: rect de fondo (sin transform) + 3 paths dentro del <g>.
    assert len(manifest["paths"]) == 4
    principal = manifest["paths"][1]
    # Crudo: M 482.405121 456.020447. Neto: T(20,20) · S(1.735) · T(-230,-296).
    esperado_x = 20 + 1.735 * (482.405121 - 230)
    esperado_y = 20 + 1.735 * (456.020447 - 296)
    x, y = _first_moveto(principal["d"])
    assert x == pytest.approx(esperado_x, abs=1e-3)
    assert y == pytest.approx(esperado_y, abs=1e-3)


def test_logo_externo_todo_cae_en_el_viewbox():
    manifest = normalize_svg(_fixture("logo-externo.svg"))
    # Sin hornear, los paths crudos viven en x∈[230,560], y∈[300,560]:
    # fuera del viewBox 512 en su mayoría. Horneados, cada M cae dentro.
    for p in manifest["paths"][1:]:
        x, y = _first_moveto(p["d"])
        assert 0 <= x <= 512
        assert 0 <= y <= 512


def test_logo_externo_rect_de_fondo_sin_cambios_de_espacio():
    manifest = normalize_svg(_fixture("logo-externo.svg"))
    fondo = manifest["paths"][0]
    # El rect no cuelga del <g>: su conversión a path queda como estaba
    # (empieza en la esquina redondeada: M 112 0 ...).
    assert fondo["d"].startswith("M 112 0")


# ---------------------------------------------------------------------------
# Identidad y composición
# ---------------------------------------------------------------------------


def test_sin_transform_el_d_queda_intacto():
    d = "M10 50 L90 50"
    man = normalize_svg(_svg(f'<path d="{d}" stroke="#000"/>'))
    assert man["paths"][0]["d"] == d
    assert bake_transform(d, parse_transform("")) == d
    assert bake_transform(d, parse_transform("translate(0,0)")) == d


def test_translate_y_scale_de_grupo():
    man = normalize_svg(
        _svg('<g transform="translate(10,20) scale(2)">'
             '<path d="M5 5 L15 5" stroke="#000"/></g>')
    )
    assert man["paths"][0]["d"] == "M 20 30 L 40 30"
    # La longitud también es la del espacio horneado: 10 * 2 = 20.
    assert man["paths"][0]["length"] == 20.0


def test_transform_propio_del_elemento():
    man = normalize_svg(
        _svg('<path d="M5 5 L15 5" transform="translate(100,0)" stroke="#000"/>')
    )
    assert man["paths"][0]["d"] == "M 105 5 L 115 5"


def test_grupos_anidados_componen_en_orden():
    # Externo primero: translate(10,0); interno: scale(3). Neto: el punto
    # local se escala y LUEGO se traslada: (5,5) -> (15,15) -> (25,15).
    man = normalize_svg(
        _svg('<g transform="translate(10,0)"><g transform="scale(3)">'
             '<path d="M5 5" stroke="#000"/></g></g>')
    )
    assert man["paths"][0]["d"] == "M 25 15"


def test_forma_basica_bajo_transform():
    man = normalize_svg(
        _svg('<g transform="scale(2)">'
             '<rect x="10" y="10" width="30" height="20" fill="#000"/></g>')
    )
    # El horneado emite segmentos absolutos L (H/V se normalizan al
    # parsear): misma geometría, otra sintaxis.
    assert man["paths"][0]["d"] == "M 20 20 L 80 20 L 80 60 L 20 60 Z"


def test_matrix_y_rotate_con_centro():
    # matrix(0 -1 1 0 100 0): (x, y) -> (y + 100, -x): (10, 0) -> (100, -10).
    man = normalize_svg(
        _svg('<g transform="matrix(0 -1 1 0 100 0)">'
             '<path d="M10 0" stroke="#000"/></g>')
    )
    assert man["paths"][0]["d"] == "M 100 -10"
    # rotate(90, 50, 50): el centro queda fijo.
    man = normalize_svg(
        _svg('<g transform="rotate(90 50 50)">'
             '<path d="M50 50" stroke="#000"/></g>')
    )
    assert man["paths"][0]["d"] == "M 50 50"


# ---------------------------------------------------------------------------
# Arcos
# ---------------------------------------------------------------------------


def test_arco_bajo_escala_uniforme_sigue_siendo_arco():
    man = normalize_svg(
        _svg('<g transform="scale(2)">'
             '<path d="M0 0 A 10 10 0 0 1 20 0" stroke="#000"/></g>')
    )
    assert man["paths"][0]["d"] == "M 0 0 A 20 20 0 0 1 40 0"


def test_arco_bajo_rotacion_ajusta_rotacion_y_extremos():
    # rotate(90): (x,y) -> (-y,x). Extremo (20,0) -> (0,20); la rotación
    # del arco pasa de 0 a 90 y los radios (uniforme x1) no cambian.
    man = normalize_svg(
        _svg('<g transform="rotate(90)">'
             '<path d="M0 0 A 10 5 0 0 1 20 0" stroke="#000"/></g>')
    )
    assert man["paths"][0]["d"] == "M 0 0 A 10 5 90 0 1 0 20"


def test_arco_bajo_escala_no_uniforme_se_vuelve_cubicas():
    man = normalize_svg(
        _svg('<g transform="scale(2,1)">'
             '<path d="M0 0 A 10 10 0 0 1 20 0" stroke="#000"/></g>')
    )
    d = man["paths"][0]["d"]
    assert "A" not in d
    assert "C" in d
    # Extremo final exacto: (20,0) -> (40,0).
    nums = [float(t) for t in re.findall(r"[-+0-9.eE]+", d)]
    assert (nums[-2], nums[-1]) == (40.0, 0.0)
    # Longitud ≈ media elipse de semiejes 20 y 10 (Ramanujan ≈ 48.45).
    assert man["paths"][0]["length"] == pytest.approx(48.45, abs=2.0)


def test_arco_bajo_reflexion_no_revienta_y_conserva_extremos():
    man = normalize_svg(
        _svg('<g transform="scale(-1,1)">'
             '<path d="M0 0 A 10 10 0 0 1 20 0" stroke="#000"/></g>')
    )
    d = man["paths"][0]["d"]
    nums = [float(t) for t in re.findall(r"[-+0-9.eE]+", d)]
    assert (nums[-2], nums[-1]) == (-20.0, 0.0)
    # Media circunferencia de r=10: la longitud se conserva (≈ π·10).
    assert man["paths"][0]["length"] == pytest.approx(math.pi * 10, abs=0.6)
