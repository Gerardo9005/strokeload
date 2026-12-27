"""Horneado de transformaciones afines en datos de path (v0.1.2).

Los logos exportados (Illustrator/Figma) envuelven su geometría en
``<g transform="translate(...) scale(...) ...">``. Antes de esta ronda el
manifest guardaba las coordenadas CRUDAS de cada path: el render por
manifest y el clip del liquid-fill salían desplazados respecto al SVG
original, porque nadie aplicaba la transformada del grupo.

Aquí la transformada acumulada de los ancestros (y la propia del
elemento) se HORNEA en el atributo ``d``: los datos resultantes ya viven
en el espacio del viewBox y ninguna ruta posterior necesita saber que
hubo un ``transform``.

Matriz afín SVG como tupla ``(a, b, c, d, e, f)``::

    x' = a*x + c*y + e
    y' = b*x + d*y + f

Arcos (A): bajo una transformada de SEMEJANZA (escala uniforme con
rotación/traslación, sin reflexión) el arco sigue siendo arco — se
ajustan radios, rotación y extremos —. Bajo escala NO uniforme (o
reflexión) el arco se convierte en Béziers cúbicas ANTES de transformar,
con la parametrización al centro de SVG F.6.5 (la misma matemática que
``metrics._arc_length`` usa para medir).
"""
from __future__ import annotations

import math
import re

from .metrics import ARITY, TOKEN_RE, _fmt

Matrix = tuple[float, float, float, float, float, float]

IDENTITY: Matrix = (1.0, 0.0, 0.0, 1.0, 0.0, 0.0)

_EPS = 1e-9


def mat_mul(m1: Matrix, m2: Matrix) -> Matrix:
    """Composición m1 · m2: a un punto se le aplica primero m2 y luego m1."""
    a1, b1, c1, d1, e1, f1 = m1
    a2, b2, c2, d2, e2, f2 = m2
    return (
        a1 * a2 + c1 * b2,
        b1 * a2 + d1 * b2,
        a1 * c2 + c1 * d2,
        b1 * c2 + d1 * d2,
        a1 * e2 + c1 * f2 + e1,
        b1 * e2 + d1 * f2 + f1,
    )


def mat_apply(m: Matrix, x: float, y: float) -> tuple[float, float]:
    return (m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5])


def mat_is_identity(m: Matrix, eps: float = _EPS) -> bool:
    return all(abs(v - ref) <= eps for v, ref in zip(m, IDENTITY))


# ---------------------------------------------------------------------------
# Parseo del atributo `transform`
# ---------------------------------------------------------------------------

_TRANSFORM_RE = re.compile(r"([A-Za-z]+)\s*\(([^)]*)\)")
_NUM_RE = re.compile(r"[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?")


def _single_transform(name: str, nums: list[float]) -> Matrix:
    if name == "translate" and nums:
        tx = nums[0]
        ty = nums[1] if len(nums) > 1 else 0.0
        return (1.0, 0.0, 0.0, 1.0, tx, ty)
    if name == "scale" and nums:
        sx = nums[0]
        sy = nums[1] if len(nums) > 1 else sx
        return (sx, 0.0, 0.0, sy, 0.0, 0.0)
    if name == "rotate" and nums:
        ang = math.radians(nums[0])
        cos_a, sin_a = math.cos(ang), math.sin(ang)
        rot: Matrix = (cos_a, sin_a, -sin_a, cos_a, 0.0, 0.0)
        if len(nums) >= 3:
            cx, cy = nums[1], nums[2]
            return mat_mul(
                mat_mul((1.0, 0.0, 0.0, 1.0, cx, cy), rot),
                (1.0, 0.0, 0.0, 1.0, -cx, -cy),
            )
        return rot
    if name == "matrix" and len(nums) >= 6:
        return (nums[0], nums[1], nums[2], nums[3], nums[4], nums[5])
    if name == "skewx" and nums:
        return (1.0, 0.0, math.tan(math.radians(nums[0])), 1.0, 0.0, 0.0)
    if name == "skewy" and nums:
        return (1.0, math.tan(math.radians(nums[0])), 0.0, 1.0, 0.0, 0.0)
    return IDENTITY


def parse_transform(text: str | None) -> Matrix:
    """Matriz neta de un atributo `transform` (lista separada por espacios).

    La composición sigue la semántica SVG: ``transform="A B C"`` equivale
    a la matriz A · B · C (C se aplica primero a las coordenadas locales).
    """
    result = IDENTITY
    for name, args_raw in _TRANSFORM_RE.findall(text or ""):
        nums = [float(t) for t in _NUM_RE.findall(args_raw)]
        result = mat_mul(result, _single_transform(name.lower(), nums))
    return result


# ---------------------------------------------------------------------------
# Parseo de un `d` a segmentos absolutos
# ---------------------------------------------------------------------------
# Segmentos: ("M", p) | ("L", p) | ("C", p1, p2, p) | ("Q", p1, p)
#            | ("A", rx, ry, rot, large, sweep, p) | ("Z",)


def _parse_segments(d: str) -> list[tuple]:
    tokens = TOKEN_RE.findall(d or "")
    segments: list[tuple] = []
    x = y = 0.0
    start_x = start_y = 0.0
    prev_cubic: tuple[float, float] | None = None
    prev_quad: tuple[float, float] | None = None
    cmd: str | None = None
    i, n = 0, len(tokens)

    def is_command(tok: str) -> bool:
        return len(tok) == 1 and tok.isalpha()

    while i < n:
        if is_command(tokens[i]):
            cmd = tokens[i]
            i += 1
            if cmd.upper() == "Z":
                segments.append(("Z",))
                x, y = start_x, start_y
                prev_cubic = prev_quad = None
                cmd = None
            continue
        if cmd is None:
            i += 1
            continue
        upper = cmd.upper()
        rel = cmd.islower()
        arity = ARITY[upper]
        if i + arity > n or any(is_command(t) for t in tokens[i : i + arity]):
            break
        vals = [float(t) for t in tokens[i : i + arity]]
        i += arity

        def abs_pt(vx: float, vy: float) -> tuple[float, float]:
            return (x + vx, y + vy) if rel else (vx, vy)

        if upper == "M":
            p = abs_pt(vals[0], vals[1])
            segments.append(("M", p))
            x, y = p
            start_x, start_y = p
            prev_cubic = prev_quad = None
            cmd = "l" if rel else "L"
        elif upper == "L":
            p = abs_pt(vals[0], vals[1])
            segments.append(("L", p))
            x, y = p
            prev_cubic = prev_quad = None
        elif upper == "H":
            nx = x + vals[0] if rel else vals[0]
            p = (nx, y)
            segments.append(("L", p))
            x, y = p
            prev_cubic = prev_quad = None
        elif upper == "V":
            ny = y + vals[0] if rel else vals[0]
            p = (x, ny)
            segments.append(("L", p))
            x, y = p
            prev_cubic = prev_quad = None
        elif upper == "C":
            p1, p2, p3 = abs_pt(vals[0], vals[1]), abs_pt(vals[2], vals[3]), abs_pt(vals[4], vals[5])
            segments.append(("C", p1, p2, p3))
            prev_cubic, prev_quad = p2, None
            x, y = p3
        elif upper == "S":
            p1 = (
                (2 * x - prev_cubic[0], 2 * y - prev_cubic[1])
                if prev_cubic
                else (x, y)
            )
            p2, p3 = abs_pt(vals[0], vals[1]), abs_pt(vals[2], vals[3])
            segments.append(("C", p1, p2, p3))
            prev_cubic, prev_quad = p2, None
            x, y = p3
        elif upper == "Q":
            p1, p2 = abs_pt(vals[0], vals[1]), abs_pt(vals[2], vals[3])
            segments.append(("Q", p1, p2))
            prev_quad, prev_cubic = p1, None
            x, y = p2
        elif upper == "T":
            p1 = (
                (2 * x - prev_quad[0], 2 * y - prev_quad[1])
                if prev_quad
                else (x, y)
            )
            p2 = abs_pt(vals[0], vals[1])
            segments.append(("Q", p1, p2))
            prev_quad, prev_cubic = p1, None
            x, y = p2
        elif upper == "A":
            p = abs_pt(vals[5], vals[6])
            segments.append(
                ("A", vals[0], vals[1], vals[2], bool(vals[3]), bool(vals[4]), p)
            )
            prev_cubic = prev_quad = None
            x, y = p
    return segments


# ---------------------------------------------------------------------------
# Arco -> cúbicas (parametrización al centro, SVG F.6.5)
# ---------------------------------------------------------------------------


def _arc_to_cubics(
    p0: tuple[float, float],
    rx: float,
    ry: float,
    rotation_deg: float,
    large_arc: bool,
    sweep: bool,
    p1: tuple[float, float],
) -> list[tuple]:
    rx, ry = abs(rx), abs(ry)
    if rx == 0 or ry == 0 or p0 == p1:
        return [("L", p1)]

    phi = math.radians(rotation_deg % 360.0)
    cos_phi, sin_phi = math.cos(phi), math.sin(phi)

    dx, dy = (p0[0] - p1[0]) / 2.0, (p0[1] - p1[1]) / 2.0
    x1p = cos_phi * dx + sin_phi * dy
    y1p = -sin_phi * dx + cos_phi * dy

    lam = (x1p**2) / (rx**2) + (y1p**2) / (ry**2)
    if lam > 1:
        scale = math.sqrt(lam)
        rx *= scale
        ry *= scale

    num = rx**2 * ry**2 - rx**2 * y1p**2 - ry**2 * x1p**2
    den = rx**2 * y1p**2 + ry**2 * x1p**2
    co = math.sqrt(max(0.0, num / den)) if den else 0.0
    if large_arc == sweep:
        co = -co
    cxp = co * rx * y1p / ry
    cyp = -co * ry * x1p / rx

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

    def point(theta: float) -> tuple[float, float]:
        return (
            cx + rx * math.cos(theta) * cos_phi - ry * math.sin(theta) * sin_phi,
            cy + rx * math.cos(theta) * sin_phi + ry * math.sin(theta) * cos_phi,
        )

    def deriv(theta: float) -> tuple[float, float]:
        return (
            -rx * math.sin(theta) * cos_phi - ry * math.cos(theta) * sin_phi,
            -rx * math.sin(theta) * sin_phi + ry * math.cos(theta) * cos_phi,
        )

    # Tramos de como mucho 90°: la aproximación cúbica estándar.
    steps = max(1, math.ceil(abs(d_theta) / (math.pi / 2)))
    step = d_theta / steps
    cubics: list[tuple] = []
    for k in range(steps):
        t1 = theta1 + step * k
        t2 = t1 + step
        alpha = (4.0 / 3.0) * math.tan(step / 4.0)
        pa, pb = point(t1), point(t2)
        da, db = deriv(t1), deriv(t2)
        c1 = (pa[0] + alpha * da[0], pa[1] + alpha * da[1])
        c2 = (pb[0] - alpha * db[0], pb[1] - alpha * db[1])
        # El último tramo cierra EXACTAMENTE en el extremo pedido.
        cubics.append(("C", c1, c2, p1 if k == steps - 1 else pb))
    return cubics


# ---------------------------------------------------------------------------
# Horneado
# ---------------------------------------------------------------------------


def _similarity(m: Matrix) -> tuple[float, float] | None:
    """(escala, ángulo°) si la parte lineal es semejanza sin reflexión."""
    a, b, c, d, _, _ = m
    det = a * d - b * c
    if det <= 0:
        return None
    s1 = a * a + b * b
    s2 = c * c + d * d
    dot = a * c + b * d
    ref = max(s1, s2)
    if ref == 0 or abs(s1 - s2) > 1e-7 * ref or abs(dot) > 1e-7 * ref:
        return None
    return (math.sqrt(s1), math.degrees(math.atan2(b, a)))


def bake_transform(d: str, m: Matrix) -> str:
    """Devuelve `d` con la matriz afín aplicada a toda su geometría.

    Con la identidad devuelve el `d` intacto (los manifests de SVG sin
    transformaciones no cambian ni un byte).
    """
    if mat_is_identity(m):
        return d
    segments = _parse_segments(d)
    sim = _similarity(m)
    out: list[str] = []
    current = (0.0, 0.0)
    for seg in segments:
        kind = seg[0]
        if kind == "Z":
            out.append("Z")
        elif kind in ("M", "L"):
            p = mat_apply(m, seg[1][0], seg[1][1])
            out.append(f"{kind} {_fmt(p[0])} {_fmt(p[1])}")
            current = seg[1]
        elif kind == "C":
            pts = [mat_apply(m, p[0], p[1]) for p in seg[1:]]
            out.append(
                "C " + " ".join(f"{_fmt(px)} {_fmt(py)}" for px, py in pts)
            )
            current = seg[3]
        elif kind == "Q":
            pts = [mat_apply(m, p[0], p[1]) for p in seg[1:]]
            out.append(
                "Q " + " ".join(f"{_fmt(px)} {_fmt(py)}" for px, py in pts)
            )
            current = seg[2]
        elif kind == "A":
            _, rx, ry, rot, large, sweep, p = seg
            end = mat_apply(m, p[0], p[1])
            if sim is not None:
                scale, theta = sim
                out.append(
                    f"A {_fmt(rx * scale)} {_fmt(ry * scale)} "
                    f"{_fmt(rot + theta)} {1 if large else 0} {1 if sweep else 0} "
                    f"{_fmt(end[0])} {_fmt(end[1])}"
                )
            else:
                for cubic in _arc_to_cubics(current, rx, ry, rot, large, sweep, p):
                    pts = [mat_apply(m, q[0], q[1]) for q in cubic[1:]]
                    out.append(
                        "C " + " ".join(f"{_fmt(px)} {_fmt(py)}" for px, py in pts)
                    )
            current = p
    return " ".join(out)
