from __future__ import annotations

import argparse
import sys
from pathlib import Path

from .exporters.manifest import write_manifest
from .exporters.report_html import build_report_snippet
from .normalizer import SvgNormalizeError, normalize_svg


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="strokeload", description="CLI de strokeload")
    sub = parser.add_subparsers(dest="command", required=True)

    norm = sub.add_parser("normalize", help="Normaliza un SVG y genera manifest.json")
    norm.add_argument("input_svg", type=Path)
    norm.add_argument("-o", "--output", type=Path, default=Path("manifest.json"))
    norm.add_argument(
        "--sanitize",
        action="store_true",
        help="Compatibilidad: la sanitización ya está activa por defecto (P2).",
    )
    norm.add_argument(
        "--no-sanitize",
        action="store_true",
        help="Desactiva la sanitización (explícito; no recomendado con SVG de terceros).",
    )
    norm.add_argument("--no-markup", action="store_true")

    rep = sub.add_parser("report", help="Exporta un fragmento HTML/CSS autocontenido")
    rep.add_argument("input_svg", type=Path)
    rep.add_argument("-o", "--output", type=Path, default=Path("loader-report.html"))
    rep.add_argument("--variant", default="stroke-draw")
    rep.add_argument("--size", type=int, default=64)
    rep.add_argument("--speed-ms", type=int, default=1800)
    rep.add_argument(
        "--sanitize",
        action="store_true",
        help="Compatibilidad: la sanitización ya está activa por defecto (P2).",
    )
    rep.add_argument(
        "--no-sanitize",
        action="store_true",
        help="Desactiva la sanitización (explícito; no recomendado con SVG de terceros).",
    )

    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)

    try:
        svg_text = args.input_svg.read_text(encoding="utf-8")
    except OSError as exc:
        print(f"Error: no se pudo leer '{args.input_svg}': {exc.strerror or exc}",
              file=sys.stderr)
        return 2
    except UnicodeDecodeError:
        print(f"Error: '{args.input_svg}' no es un archivo de texto UTF-8 válido.",
              file=sys.stderr)
        return 2

    try:
        manifest = normalize_svg(
            svg_text,
            sanitize=not args.no_sanitize,
            include_markup=True,
        )
    except SvgNormalizeError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2

    for w in manifest["warnings"]:
        print(f"[warn] {w}", file=sys.stderr)

    try:
        if args.command == "normalize":
            if args.no_markup:
                manifest.pop("svgMarkup", None)
            write_manifest(manifest, args.output)
            return 0

        if args.command == "report":
            html = build_report_snippet(
                manifest,
                variant=args.variant,
                size_px=args.size,
                speed_ms=args.speed_ms,
            )
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(html, encoding="utf-8")
            return 0
    except OSError as exc:
        print(f"Error: no se pudo escribir la salida: {exc}", file=sys.stderr)
        return 2

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
