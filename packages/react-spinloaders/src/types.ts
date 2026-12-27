import type { ReactNode } from "react";
import type {
  StrokeLoaderOptions,
  StrokeManifest,
} from "@strokeload/core-schema";

export interface SpinLoaderProps extends StrokeLoaderOptions {
  manifest?: StrokeManifest;
  svgString?: string;
  children?: ReactNode;
  className?: string;
}
