import type { WaterVesselSilhouette } from "./waterLoggingLogic";
import {
  buildVesselSvgGeometry,
  getDefaultVesselShape,
  type VesselShapeConfig,
} from "./waterVesselCustomization";

export function buildWaterVesselRenderModel(params: {
  silhouette: WaterVesselSilhouette;
  fillRatio: number;
  isDark: boolean;
  isHero: boolean;
  shape: VesselShapeConfig | undefined;
  isRTL: boolean;
  idSuffix: string | undefined;
}) {
  const { silhouette, fillRatio, isDark, isHero, shape, isRTL, idSuffix } = params;
  const resolvedShape = shape ?? getDefaultVesselShape(silhouette);
  const spec = buildVesselSvgGeometry(resolvedShape, isRTL);
  const clamped = Math.min(1, Math.max(0, fillRatio));
  const usableHeight = Math.max(1, spec.fillBottomY - spec.fillTopY);
  const fillHeight = usableHeight * clamped;
  const fillY = spec.fillBottomY - fillHeight;
  const safeSuffix = (idSuffix ?? silhouette).replace(/[^a-zA-Z0-9_-]/g, "_");
  const side = isHero ? "hero" : "side";
  const dir = isRTL ? "rtl" : "ltr";
  const waveCrest = Math.min(3.5, Math.max(1.2, fillHeight * 0.08));
  return {
    spec,
    clamped,
    fillHeight,
    fillY,
    clipId: `vessel-clip-${safeSuffix}-${side}-${dir}`,
    gradId: `vessel-grad-${safeSuffix}-${side}`,
    strokeColor: isHero ? (isDark ? "#7dd3fc" : "#0284c7") : "#64748b",
    bodyBg: isDark ? "#0c1e35" : "#f0f9ff",
    waveCrest,
    wavePath: `M 0 ${fillY} Q 25 ${fillY - waveCrest} 50 ${fillY} T 100 ${fillY} L 100 ${spec.fillBottomY + 4} L 0 ${spec.fillBottomY + 4} Z`,
  };
}
