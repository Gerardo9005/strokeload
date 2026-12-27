from __future__ import annotations

import re
import xml.etree.ElementTree as ET

from .metrics import extract_paths
from .sanitizer import sanitize_svg_element

SVG_NS = "http://www.w3.org/2000/svg"
ET.register_namespace("", SVG_NS)


class SvgNormalizeError(ValueError):
    """Error controlado al normalizar un SVG: el CLI lo muestra sin traceback."""


def _parse_dimension(val: str | None) -> float | None:
    if not val:
        return None
    m = re.match(r"^\s*([-+]?(?:\d*\.\d+|\d+))", val)
    return float(m.group(1)) if m else None


def _parse_view_box(raw: str) -> list[float]:
    """Acepta viewBox separado por espacios, comas o mezcla de ambos (cierra D3)."""
    parts = [p for p in re.split(r"[\s,]+", raw.strip()) if p]
    try:
        values = [float(p) for p in parts]
    except ValueError:
        raise SvgNormalizeError(
            f"viewBox inválido: '{raw}'. Se esperaban 4 números separados "
            "por espacios o comas (minX minY ancho alto)."
        ) from None
    if len(values) != 4:
        raise SvgNormalizeError(
            f"viewBox inválido: '{raw}'. Se esperaban 4 valores y llegaron "
            f"{len(values)}."
        )
    if values[2] <= 0 or values[3] <= 0:
        raise SvgNormalizeError(
            f"viewBox inválido: '{raw}'. El ancho y el alto deben ser mayores que 0."
        )
    return values


def normalize_svg(
    svg_text: str,
    *,
    sanitize: bool = True,
    include_markup: bool = True,
) -> dict:
    """Normaliza un SVG y devuelve su manifest.

    La sanitización está ACTIVA POR DEFECTO (decisión P2 del plan de
    rescate); desactivarla requiere pedirlo explícitamente con
    ``sanitize=False``.
    """
    warnings: list[str] = []
    try:
        root = ET.fromstring(svg_text)
    except ET.ParseError as exc:
        raise SvgNormalizeError(f"El archivo no es un SVG/XML válido: {exc}") from None

    root_local = root.tag.split("}", 1)[-1] if "}" in root.tag else root.tag
    if root_local != "svg":
        raise SvgNormalizeError(
            f"El elemento raíz es <{root_local}> y se esperaba <svg>."
        )

    if sanitize:
        root = sanitize_svg_element(root, warnings)

    raw_view_box = (root.attrib.get("viewBox") or "").strip()
    w = _parse_dimension(root.attrib.get("width"))
    h = _parse_dimension(root.attrib.get("height"))

    if raw_view_box:
        values = _parse_view_box(raw_view_box)
    elif w and h and w > 0 and h > 0:
        values = [0.0, 0.0, w, h]
        warnings.append(
            f"viewBox ausente; sintetizado desde width/height: '0 0 {w:g} {h:g}'."
        )
    else:
        values = [0.0, 0.0, 100.0, 100.0]
        warnings.append("viewBox y dimensiones ausentes; fallback a '0 0 100 100'.")

    view_box = " ".join(f"{v:g}" for v in values)
    aspect_ratio = round(values[2] / values[3], 4)

    root.attrib["viewBox"] = view_box
    root.attrib.pop("width", None)
    root.attrib.pop("height", None)

    has_text_nodes = any(
        (elem.tag.split("}", 1)[-1] if "}" in elem.tag else elem.tag) == "text"
        for elem in root.iter()
    )
    if has_text_nodes:
        warnings.append(
            "SVG contiene <text>; convierte a trazos para mayor consistencia."
        )

    paths = extract_paths(root, warnings)
    if not paths:
        warnings.append(
            "No se detectaron elementos <path> ni formas básicas convertibles."
        )

    manifest: dict = {
        "version": "1.0.0",
        "viewBox": view_box,
        "aspectRatio": aspect_ratio,
        "hasTextNodes": has_text_nodes,
        "warnings": warnings,
        "paths": paths,
    }
    if include_markup:
        manifest["svgMarkup"] = ET.tostring(root, encoding="unicode")
    return manifest
