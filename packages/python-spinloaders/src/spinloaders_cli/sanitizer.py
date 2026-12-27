from __future__ import annotations

import re
import xml.etree.ElementTree as ET

DANGEROUS_TAGS = {"script", "foreignObject", "iframe", "object", "embed"}
EVENT_ATTR_RE = re.compile(r"^on[a-z]+$", re.IGNORECASE)
# Esquemas peligrosos en valores de atributos (href, xlink:href, etc.).
DANGEROUS_SCHEME_RE = re.compile(
    r"^(?:javascript|vbscript|data\s*:\s*text/html)", re.IGNORECASE
)
# CSS peligroso dentro de atributos style: url(javascript:...), url(vbscript:...)
# o el viejo expression() de IE.
DANGEROUS_STYLE_RE = re.compile(
    r"url\s*\(\s*['\"]?\s*(?:javascript|vbscript)\s*:|expression\s*\(",
    re.IGNORECASE,
)


def _local_name(tag: str) -> str:
    return tag.split("}", 1)[-1] if "}" in tag else tag


def _is_dangerous_value(value: str) -> bool:
    # Compacta espacios y caracteres de control: "java\tscript:" también cae.
    compact = re.sub(r"[\s\x00-\x20]+", "", value)
    return bool(DANGEROUS_SCHEME_RE.match(compact))


def _clean_attributes(elem: ET.Element, warnings: list[str]) -> None:
    local = _local_name(elem.tag)
    for attr, value in list(elem.attrib.items()):
        attr_local = _local_name(attr)
        reason: str | None = None
        if EVENT_ATTR_RE.match(attr_local):
            reason = "atributo de evento"
        elif isinstance(value, str) and _is_dangerous_value(value):
            reason = "valor con esquema peligroso"
        elif (
            attr_local.lower() == "style"
            and isinstance(value, str)
            and DANGEROUS_STYLE_RE.search(value)
        ):
            reason = "style con CSS peligroso"
        if reason:
            del elem.attrib[attr]
            warnings.append(
                f"Sanitización: se eliminó atributo '{attr}' en <{local}> ({reason})."
            )


def _sanitize_element(elem: ET.Element, warnings: list[str]) -> None:
    # Incluye el propio elemento: la raíz <svg> también se limpia (cierra D4).
    _clean_attributes(elem, warnings)
    for child in list(elem):
        local = _local_name(child.tag)
        if local in DANGEROUS_TAGS:
            elem.remove(child)
            warnings.append(f"Sanitización: se eliminó <{local}>.")
            continue
        _sanitize_element(child, warnings)


def sanitize_svg_element(root: ET.Element, warnings: list[str]) -> ET.Element:
    """Sanitiza el árbol completo, incluida la raíz <svg> y todos sus niveles."""
    _sanitize_element(root, warnings)
    return root
