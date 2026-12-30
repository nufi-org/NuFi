import type { NutritionSystemMode } from "@/src/types/nutritionSystem";
import type { TranslateFn } from "@/src/utils/localizeMealFood";
import type {
  NutritionFocusRouteParams,
  NutritionSystemTab,
  ResolvedNutritionFocus,
} from "@/src/utils/navigation/focusTarget";
import { safeFiniteNumber } from "./adapters";

export type SystemTab = NutritionSystemTab;

export const NUTRITION_SYSTEM_TABS: readonly SystemTab[] = [
  "physiology",
  "schedule",
  "macros",
  "calibration",
];

export interface SummaryStripItem {
  id: "bmr" | "tdee" | "target";
  label: string;
  valueText: string;
  accent?: boolean;
}

export interface SummaryMetrics {
  bmr: number;
  tdee: number;
  target: number;
}

export interface TabOverride {
  sig: string | null;
  tab: SystemTab;
}

export interface FocusTierLatch {
  routeKey: string;
  tier: NutritionSystemMode;
}

export interface FocusTierResolution {
  tier: NutritionSystemMode;
  nextLatch: FocusTierLatch | null;
}

function normalizeFocusRouteParam(
  value: string | string[] | undefined,
): string {
  if (Array.isArray(value)) return value.join(",");
  return value ?? "";
}

export function buildFocusRouteKey(params: NutritionFocusRouteParams): string {
  return [
    params.focusIntent,
    params.focusTab,
    params.focusSection,
    params.focusDay,
    params.focusExpand,
    params.focusTs,
  ]
    .map(normalizeFocusRouteParam)
    .join("::");
}

export function resolveLatchedFocusTier(params: {
  routeKey: string;
  contentReady: boolean;
  systemTier: NutritionSystemMode;
  latch: FocusTierLatch | null;
}): FocusTierResolution {
  if (!params.contentReady) {
    return { tier: params.systemTier, nextLatch: params.latch };
  }
  if (params.latch?.routeKey === params.routeKey) {
    return { tier: params.latch.tier, nextLatch: params.latch };
  }
  return {
    tier: params.systemTier,
    nextLatch: { routeKey: params.routeKey, tier: params.systemTier },
  };
}

export function shouldCommitFocusTierLatch(params: {
  contentReady: boolean;
  nextLatch: FocusTierLatch | null;
  currentLatch: FocusTierLatch | null;
}): boolean {
  if (!params.contentReady) return false;
  if (params.nextLatch === null) return false;
  return params.nextLatch !== params.currentLatch;
}

export function resolveSummaryMetrics(params: {
  tier: NutritionSystemMode;
  standardBmr: number;
  standardTdee: number;
  standardTarget: number;
  recommendedBmr: number;
  recommendedTdee: number;
  recommendedTarget: number;
  combinedBmr: number;
  weeklyTdee: number;
  weeklyTarget: number;
}): SummaryMetrics {
  if (params.tier === "standard") {
    return {
      bmr: safeFiniteNumber(params.standardBmr),
      tdee: safeFiniteNumber(params.standardTdee),
      target: safeFiniteNumber(params.standardTarget),
    };
  }
  if (params.tier === "recommended") {
    return {
      bmr: safeFiniteNumber(params.recommendedBmr),
      tdee: safeFiniteNumber(params.recommendedTdee),
      target: safeFiniteNumber(params.recommendedTarget),
    };
  }
  return {
    bmr: safeFiniteNumber(params.combinedBmr),
    tdee: safeFiniteNumber(params.weeklyTdee),
    target: safeFiniteNumber(params.weeklyTarget),
  };
}

function hasFocusTarget(focus: ResolvedNutritionFocus): boolean {
  if (focus.tab) return true;
  if (focus.section) return true;
  if (focus.day) return true;
  return Boolean(focus.expand);
}

export function resolveFocusSignature(
  focus: ResolvedNutritionFocus,
): string | null {
  if (!hasFocusTarget(focus)) return null;
  if (focus.nonce) return focus.nonce;
  return `${focus.tab ?? ""}:${focus.section ?? ""}:${focus.day ?? ""}:${focus.expand ?? ""}`;
}

export function resolveActiveTab(params: {
  tabOverride: TabOverride | null;
  focusSignature: string | null;
  resolvedFocusTab?: SystemTab;
}): SystemTab {
  const override = params.tabOverride;
  if (override) {
    if (override.sig === params.focusSignature) {
      return override.tab;
    }
  }
  return params.resolvedFocusTab ?? "physiology";
}

export function resolveActiveFocus(params: {
  contentReady: boolean;
  focusSignature: string | null;
  resolvedFocus: ResolvedNutritionFocus;
}): ResolvedNutritionFocus | null {
  if (!params.contentReady) return null;
  if (!params.focusSignature) return null;
  return { ...params.resolvedFocus, nonce: params.focusSignature };
}

function resolveBmrLabel(t: TranslateFn, isStandard: boolean): string {
  if (isStandard) {
    return t("nutritionSystem.summaryStrip.standardBmr");
  }
  return t("nutritionSystem.summaryStrip.combinedBmr");
}

function resolveTdeeLabel(
  t: TranslateFn,
  isStandard: boolean,
  isRecommended: boolean,
): string {
  if (isStandard) {
    return t("nutritionSystem.summaryStrip.standardTdee");
  }
  if (isRecommended) {
    return t("nutritionSystem.summaryStrip.recommendedTdee");
  }
  return t("nutritionSystem.summaryStrip.weeklyTdee");
}

export function buildSummaryStripItems(params: {
  tier: NutritionSystemMode;
  metrics: SummaryMetrics;
  t: TranslateFn;
}): SummaryStripItem[] {
  const isStandard = params.tier === "standard";
  const isRecommended = params.tier === "recommended";
  const kcalUnit = params.t("nutritionSystem.summaryStrip.kcalUnit");
  return [
    {
      id: "bmr",
      label: resolveBmrLabel(params.t, isStandard),
      valueText: `${params.metrics.bmr} ${kcalUnit}`,
    },
    {
      id: "tdee",
      label: resolveTdeeLabel(params.t, isStandard, isRecommended),
      valueText: `${params.metrics.tdee} ${kcalUnit}`,
    },
    {
      id: "target",
      label: params.t("nutritionSystem.summaryStrip.dailyTarget"),
      valueText: `${params.metrics.target} ${kcalUnit}`,
      accent: true,
    },
  ];
}

export function resolveSummarySubtitle(
  tier: NutritionSystemMode,
  t: TranslateFn,
): string {
  if (tier === "standard") {
    return t("nutritionSystem.tiers.standardSubtitle");
  }
  if (tier === "recommended") {
    return t("nutritionSystem.tiers.recommendedSubtitle");
  }
  return t("nutritionSystem.subtitle");
}
