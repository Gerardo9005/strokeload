from __future__ import annotations

import math
import re
import xml.etree.ElementTree as ET

# Tokenizador SVG: letras de comando o números (con exponente opcional).
TOKEN_RE = re.compile(
    r"[MLHVCSQTAZmlhvcsqtaz]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?"
)

# Número de tramos para muestrear cada curva/arco al estimar su longitud.
SAMPLES = 32

# Aridad real de cada comando (parámetros por grupo). Z no consume parámetros.
ARITY = {"M": 2, "L": 2, "H": 1, "V": 1, "C": 6, "S": 4, "Q": 4, "T": 2, "A": 7, "Z": 0}


def _dist(p: tuple[float, float], q: tuple[float, float]) -> float:
    return math.hypot(q[0] - p[0], q[1] - p[1])


def _cubic_length(
    p0: tuple[float, float],
    p1: tuple[float, float],
    p2: tuple[float, float],
    p3: tuple[float, float],
    samples: int = SAMPLES,
) -> float:
    """Longitud de una Bézier cúbica por muestreo poligonal."""
    total = 0.0
    prev = p0
    for i in range(1, samples + 1):
        t = i / samples
        mt = 1.0 - t
        pt = (
            mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0],
            mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1],
        )
        total += _dist(prev, pt)
        prev = pt
    return total


def _quad_length(
    p0: tuple[float, float],
    p1: tuple[float, float],
    p2: tuple[float, float],
    samples: int = SAMPLES,
) -> float:
    """Longitud de una Bézier cuadrática por muestreo poligonal."""
    total = 0.0
    prev = p0
    for i in range(1, samples + 1):
        t = i / samples
        mt = 1.0 - t
        pt = (
            mt**2 * p0[0] + 2 * mt * t * p1[0] + t**2 * p2[0],
            mt**2 * p0[1] + 2 * mt * t * p1[1] + t**2 * p2[1],
        )
        total += _dist(prev, pt)
        prev = pt
    return total


def _arc_length(
    p0: tuple[float, float],
    rx: float,
    ry: float,
    rotation_deg: float,
    large_arc: bool,
    sweep: bool,
    p1: tuple[float, float],
    samples: int = SAMPLES,
) -> float:
    """Longitud de un arco elíptico (A) por parametrización al centro (SVG F.6.5)
    y muestreo poligonal sobre la elipse resultante."""
    rx, ry = abs(rx), abs(ry)
    if rx == 0 or ry == 0 or p0 == p1:
        return _dist(p0, p1)

    phi = math.radians(rotation_deg % 360.0)
    cos_phi, sin_phi = math.cos(phi), math.sin(phi)

    # Paso 1: coordenadas en el sistema rotado centrado en el punto medio.
    dx, dy = (p0[0] - p1[0]) / 2.0, (p0[1] - p1[1]) / 2.0
    x1p = cos_phi * dx + sin_phi * dy
    y1p = -sin_phi * dx + cos_phi * dy

    # Paso 2: corregir radios si son demasiado pequeños para unir ambos puntos.
    lam = (x1p**2) / (rx**2) + (y1p**2) / (ry**2)
    if lam > 1:
        scale = math.sqrt(lam)
        rx *= scale
        ry *= scale

    # Paso 3: centro en el sistema rotado.
    num = rx**2 * ry**2 - rx**2 * y1p**2 - ry**2 * x1p**2
    den = rx**2 * y1p**2 + ry**2 * x1p**2
    co = math.sqrt(max(0.0, num / den)) if den else 0.0
    if large_arc == sweep:
        co = -co
    cxp = co * rx * y1p / ry
    cyp = -co * ry * x1p / rx

    # Paso 4: centro en coordenadas originales y ángulos inicial / barrido.
    cx = cos_phi * cxp - sin_phi * cyp + (p0[0] + p1[0]) / 2.0
    cy = sin_phi * cxp + cos_phi * cyp + (p0[1] + p1[1]) / 2.0

    def _angle(ux: float, uy: float, vx: float, vy: float) -> float:
        dot = ux * vx + uy * vy
        norm = math.hypot(ux, uy) * math.hypot(vx, vy)
        ang = math.acos(max(-1.0, min(1.0, dot / norm))) if norm else 0.0
        return -ang if (ux * vy - uy * vx) < 0 else ang

    theta1 = _angle(1.0, 0.0, (x1p - cxp) / rx, (y1p - cyp) / ry)
    d_theta = _angle(
        (x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry
    )
    if not sweep and d_theta > 0:
        d_theta -= 2 * math.pi
    elif sweep and d_theta < 0:
        d_theta += 2 * math.pi

    total = 0.0
    prev = p0
    for i in range(1, samples + 1):
        theta = theta1 + d_theta * (i / samples)
        pt = (
            cx + rx * math.cos(theta) * cos_phi - ry * math.sin(theta) * sin_phi,
            cy + rx * math.cos(theta) * sin_phi + ry * math.sin(theta) * cos_phi,
        )
        total += _dist(prev, pt)
        prev = pt
    return total


def estimate_path_length(d: str) -> float:
    """Longitud estimada de un atributo `d` de SVG.

    Parser con la aridad real por comando (M/L=2, H/V=1, C=6, S=4, Q=4, T=2,
    A=7, Z=0), soporte de comandos relativos, repetición implícita de grupos
    y reflexión de puntos de control en S/T. Las curvas se muestrean y los
    arcos se parametrizan; las líneas son exactas.
    """
    tokens = TOKEN_RE.findall(d or "")
    if not tokens:
        return 0.0

    total = 0.0
    x = y = 0.0  # punto actual
    start_x = start_y = 0.0  # inicio del subpath (para Z)
    prev_cubic_ctrl: tuple[float, float] | None = None
    prev_quad_ctrl: tuple[float, float] | None = None
    cmd: str | None = None
    i = 0
    n = len(tokens)

    def is_command(tok: str) -> bool:
        return len(tok) == 1 and tok.isalpha()

    while i < n:
        if is_command(tokens[i]):
            cmd = tokens[i]
            i += 1
            if cmd.upper() == "Z":
                total += math.hypot(start_x - x, start_y - y)
                x, y = start_x, start_y
                prev_cubic_ctrl = prev_quad_ctrl = None
                cmd = None
            continue
        if cmd is None:
            # Número sin comando activo: dato mal formado; se ignora.
            i += 1
            continue

        upper = cmd.upper()
        rel = cmd.islower()
        arity = ARITY[upper]
        if i + arity > n or any(is_command(t) for t in tokens[i : i + arity]):
            break  # grupo incompleto al final del atributo
        vals = [float(t) for t in tokens[i : i + arity]]
        i += arity

        def abs_pt(vx: float, vy: float) -> tuple[float, float]:
            return (x + vx, y + vy) if rel else (vx, vy)

        if upper == "M":
            nx, ny = abs_pt(vals[0], vals[1])
            x, y = nx, ny
            start_x, start_y = nx, ny
            prev_cubic_ctrl = prev_quad_ctrl = None
            # Los grupos siguientes de un M/m implícito son L/l.
            cmd = "l" if rel else "L"
        elif upper == "L":
            nx, ny = abs_pt(vals[0], vals[1])
            total += math.hypot(nx - x, ny - y)
            x, y = nx, ny
            prev_cubic_ctrl = prev_quad_ctrl = None
        elif upper == "H":
            nx = x + vals[0] if rel else vals[0]
            total += abs(nx - x)
            x = nx
            prev_cubic_ctrl = prev_quad_ctrl = None
        elif upper == "V":
            ny = y + vals[0] if rel else vals[0]
            total += abs(ny - y)
            y = ny
            prev_cubic_ctrl = prev_quad_ctrl = None
        elif upper == "C":
            p1 = abs_pt(vals[0], vals[1])
            p2 = abs_pt(vals[2], vals[3])
            p3 = abs_pt(vals[4], vals[5])
            total += _cubic_length((x, y), p1, p2, p3)
            prev_cubic_ctrl = p2
            prev_quad_ctrl = None
            x, y = p3
        elif upper == "S":
            p1 = (
                (2 * x - prev_cubic_ctrl[0], 2 * y - prev_cubic_ctrl[1])
                if prev_cubic_ctrl
                else (x, y)
            )
            p2 = abs_pt(vals[0], vals[1])
            p3 = abs_pt(vals[2], vals[3])
            total += _cubic_length((x, y), p1, p2, p3)
            prev_cubic_ctrl = p2
            prev_quad_ctrl = None
            x, y = p3
        elif upper == "Q":
            p1 = abs_pt(vals[0], vals[1])
            p2 = abs_pt(vals[2], vals[3])
            total += _quad_length((x, y), p1, p2)
            prev_quad_ctrl = p1
            prev_cubic_ctrl = None
            x, y = p2
        elif upper == "T":
            p1 = (
                (2 * x - prev_quad_ctrl[0], 2 * y - prev_quad_ctrl[1])
                if prev_quad_ctrl
                else (x, y)
            )
            p2 = abs_pt(vals[0], vals[1])
            total += _quad_length((x, y), p1, p2)
            prev_quad_ctrl = p1
            prev_cubic_ctrl = None
            x, y = p2
        elif upper == "A":
            rx, ry, rot, large, sweep = vals[0], vals[1], vals[2], vals[3], vals[4]
            p1 = abs_pt(vals[5], vals[6])
            total += _arc_length((x, y), rx, ry, rot, bool(large), bool(sweep), p1)
            prev_cubic_ctrl = prev_quad_ctrl = None
            x, y = p1

    return round(total, 2)


# ---------------------------------------------------------------------------
# Conversión de formas básicas a paths equivalentes (cierra D5)
# ---------------------------------------------------------------------------


def _fmt(v: float) -> str:
    s = f"{v:.4f}".rstrip("0").rstrip(".")
    return s if s not in ("", "-0") else "0"


def _attr_float(elem: ET.Element, name: str, default: float = 0.0) -> float:
    raw = elem.attrib.get(name)
    if raw is None:
        return default
    m = re.match(r"^\s*([-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?)", raw)
    return float(m.group(1)) if m else default


def _points_to_d(elem: ET.Element, close: bool) -> str | None:
    raw = (elem.attrib.get("points") or "").strip()
    if not raw:
        return None
    nums = [float(t) for t in TOKEN_RE.findall(raw) if not t.isalpha()]
    pairs = list(zip(nums[0::2], nums[1::2]))
    if not pairs:
        return None
    d = f"M {_fmt(pairs[0][0])} {_fmt(pairs[0][1])}"
    for px, py in pairs[1:]:
        d += f" L {_fmt(px)} {_fmt(py)}"
    if close:
        d += " Z"
    return d


def _ellipse_d(cx: float, cy: float, rx: float, ry: float) -> str:
    # Dos arcos absolutos de media vuelta: (cx-rx, cy) -> (cx+rx, cy) -> inicio.
    return (
        f"M {_fmt(cx - rx)} {_fmt(cy)} "
        f"A {_fmt(rx)} {_fmt(ry)} 0 1 0 {_fmt(cx + rx)} {_fmt(cy)} "
        f"A {_fmt(rx)} {_fmt(ry)} 0 1 0 {_fmt(cx - rx)} {_fmt(cy)} Z"
    )


def _rect_d(elem: ET.Element) -> str | None:
    w = _attr_float(elem, "width")
    h = _attr_float(elem, "height")
    if w <= 0 or h <= 0:
        return None
    x = _attr_float(elem, "x")
    y = _attr_float(elem, "y")
    rx = _attr_float(elem, "rx", _attr_float(elem, "ry"))
    ry = _attr_float(elem, "ry", _attr_float(elem, "rx"))
    rx = min(rx, w / 2)
    ry = min(ry, h / 2)
    if rx <= 0 or ry <= 0:
        return f"M {_fmt(x)} {_fmt(y)} H {_fmt(x + w)} V {_fmt(y + h)} H {_fmt(x)} Z"
    # Las esquinas usan arco relativo 'a' (los extremos van como deltas).
    return (
        f"M {_fmt(x + rx)} {_fmt(y)} H {_fmt(x + w - rx)} "
        f"a {_fmt(rx)} {_fmt(ry)} 0 0 1 {_fmt(rx)} {_fmt(ry)} "
        f"V {_fmt(y + h - ry)} "
        f"a {_fmt(rx)} {_fmt(ry)} 0 0 1 {_fmt(-rx)} {_fmt(ry)} "
        f"H {_fmt(x + rx)} "
        f"a {_fmt(rx)} {_fmt(ry)} 0 0 1 {_fmt(-rx)} {_fmt(-ry)} "
        f"V {_fmt(y + ry)} "
        f"a {_fmt(rx)} {_fmt(ry)} 0 0 1 {_fmt(rx)} {_fmt(-ry)} Z"
    )


def shape_to_d(elem: ET.Element, local: str) -> str | None:
    """Devuelve el `d` equivalente de una forma básica, o None si no aplica."""
    if local == "line":
        return (
            f"M {_fmt(_attr_float(elem, 'x1'))} {_fmt(_attr_float(elem, 'y1'))} "
            f"L {_fmt(_attr_float(elem, 'x2'))} {_fmt(_attr_float(elem, 'y2'))}"
        )
    if local == "polyline":
        return _points_to_d(elem, close=False)
    if local == "polygon":
        return _points_to_d(elem, close=True)
    if local == "circle":
        r = _attr_float(elem, "r")
        if r <= 0:
            return None
        return _ellipse_d(_attr_float(elem, "cx"), _attr_float(elem, "cy"), r, r)
    if local == "ellipse":
        rx = _attr_float(elem, "rx")
        ry = _attr_float(elem, "ry")
        if rx <= 0 or ry <= 0:
            return None
        return _ellipse_d(_attr_float(elem, "cx"), _attr_float(elem, "cy"), rx, ry)
    if local == "rect":
        return _rect_d(elem)
    return None


SHAPE_TAGS = {"circle", "ellipse", "rect", "line", "polyline", "polygon"}


def extract_paths(root: ET.Element, warnings: list[str]) -> list[dict]:
    """Extrae los <path> y convierte las formas básicas a paths equivalentes.

    Cada entrada respeta el esquema manifest v1: id, d, length, hasStroke,
    hasFill. Las formas convertidas usan como id el id propio del elemento
    o uno generado con el nombre de la forma (p. ej. ``circle-2``).

    HORNEADO DE TRANSFORMACIONES (v0.1.2): la transformada acumulada de
    los ancestros (``<g transform="...">``) y la propia del elemento se
    aplica a los datos del path, de modo que el `d` del manifest ya vive
    en el espacio del viewBox. Sin esto, un logo exportado con grupos
    transformados (patrón estándar de Illustrator/Figma) producía un
    manifest desplazado respecto a su propio svgMarkup.
    """
    # Import perezoso: transforms importa constantes de este módulo.
    from .transforms import IDENTITY, bake_transform, mat_is_identity, mat_mul, parse_transform

    # Mapa de padres: ElementTree no enlaza hijos con sus padres.
    parents: dict[ET.Element, ET.Element] = {}
    for elem in root.iter():
        for child in elem:
            parents[child] = elem

    def accumulated(elem: ET.Element):
        chain: list[ET.Element] = []
        node: ET.Element | None = elem
        while node is not None and node is not root:
            chain.append(node)
            node = parents.get(node)
        m = IDENTITY
        for node in reversed(chain):  # del ancestro más externo al elemento
            raw = node.attrib.get("transform")
            if raw:
                m = mat_mul(m, parse_transform(raw))
        return m

    paths: list[dict] = []
    idx = 0
    for elem in root.iter():
        local = elem.tag.split("}", 1)[-1] if "}" in elem.tag else elem.tag
        if local == "path":
            d = (elem.attrib.get("d") or "").strip()
            if not d:
                continue
            default_id = f"path-{idx + 1}"
        elif local in SHAPE_TAGS:
            d = shape_to_d(elem, local) or ""
            if not d:
                continue
            default_id = f"{local}-{idx + 1}"
        else:
            continue
        idx += 1
        m = accumulated(elem)
        if not mat_is_identity(m):
            d = bake_transform(d, m)
        stroke = elem.attrib.get("stroke", "none")
        fill = elem.attrib.get("fill", "")
        has_stroke = bool(stroke and stroke.lower() != "none")
        has_fill = fill.lower() != "none" if fill else True
        length = estimate_path_length(d)
        if not has_stroke:
            warnings.append(
                f"Elemento #{idx} ({local}) sin trazo explícito: "
                "stroke-draw puede requerir stroke en SpinLoader."
            )
        paths.append(
            {
                "id": elem.attrib.get("id") or default_id,
                "d": d,
                "length": length,
                "hasStroke": has_stroke,
                "hasFill": has_fill,
            }
        )
    return paths
