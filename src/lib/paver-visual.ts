export type ProductVisualSpec = {
  id: string;
  priceBookItemId: string;
  supplierName: string | null;
  productName: string;
  moduleWidthMm: number;
  moduleHeightMm: number;
  thicknessMm: number | null;
  shape: "square" | "rectangle" | "large_format" | "cobble" | "other";
  mainColours: string[];
  borderColours: string[];
  patterns: string[];
  borderCapable: boolean;
  referenceSourceUrl: string | null;
  referenceNotes: string | null;
};

export type BorderPosition = "Outer edge" | "1 course inset" | "2 courses inset" | "Custom inset";

export function visualModuleRatio(spec: Pick<ProductVisualSpec, "moduleWidthMm" | "moduleHeightMm">): number {
  return spec.moduleWidthMm / spec.moduleHeightMm;
}

export function visualInsetCourses(position: string): number {
  if (position === "1 course inset") return 1;
  if (position === "2 courses inset") return 2;
  return 0;
}

export function visualBorderBandPx(args: {
  canvasWidth: number;
  canvasHeight: number;
  polygonWidth: number;
  polygonHeight: number;
  courses: number;
}): number {
  const shortSide = Math.max(1, Math.min(args.polygonWidth || args.canvasWidth, args.polygonHeight || args.canvasHeight));
  const courses = Math.max(1, Math.min(4, Math.trunc(args.courses || 1)));
  return Math.round(Math.max(6, Math.min(80, shortSide * 0.035 * courses)));
}

export function productShapeInstruction(spec: Pick<ProductVisualSpec, "shape" | "moduleWidthMm" | "moduleHeightMm">): string {
  const ratio = visualModuleRatio(spec);
  if (spec.shape === "square" || Math.abs(ratio - 1) < 0.05) {
    return `square 1:1 paving modules based on ${spec.moduleWidthMm} x ${spec.moduleHeightMm} mm`;
  }
  return `${ratio.toFixed(2)}:1 paving-module proportions based on ${spec.moduleWidthMm} x ${spec.moduleHeightMm} mm`;
}
