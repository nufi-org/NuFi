import type { VesselDragHandleId, VesselHandlePoint, VesselShapeConfig } from "./waterVesselCustomization";

export interface ActiveDragState {
  handleId: VesselDragHandleId;
  startX: number;
  startY: number;
  startShape: VesselShapeConfig;
}

export const HANDLE_HIT_SIZE = 38;
export const STATIC_PREVIEW_FILL = 0.48;

export const getThemeColor = (isDark: boolean, light: string, dark: string): string =>
  isDark ? dark : light;

export const getCapacityPersistenceColor = (
  persistCapacity: boolean,
  isDark: boolean,
): string => {
  if (persistCapacity) return "#0284c7";
  return getThemeColor(isDark, "#64748b", "#94a3b8");
};

export const getDimensionTranslationKey = (
  dimension: VesselHandlePoint["dimension"],
): string => {
  const keys: Record<VesselHandlePoint["dimension"], string> = {
    topWidthPct: "home.addWater.customize.topWidth",
    waistWidthPct: "home.addWater.customize.waistWidth",
    baseWidthPct: "home.addWater.customize.baseWidth",
    heightPct: "home.addWater.customize.height",
  };
  return keys[dimension];
};

export const getHandleA11yTranslationKey = (handleId: VesselDragHandleId): string => {
  if (handleId === "top_center")
    return "home.addWater.customize.handleTopCenterA11y";
  if (handleId === "top_left" || handleId === "top_right")
    return "home.addWater.customize.handleTopEdgeA11y";
  if (handleId === "waist_left" || handleId === "waist_right")
    return "home.addWater.customize.handleWaistEdgeA11y";
  return "home.addWater.customize.handleBaseEdgeA11y";
};

