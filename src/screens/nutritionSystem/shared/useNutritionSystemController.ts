import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type { NutritionSystemMode } from "@/src/types/nutritionSystem";
import {
  resolveNutritionFocusDestination,
  type NutritionSystemTab,
  type ResolvedNutritionFocus,
} from "@/src/utils/navigation/focusTarget";
import { safeFiniteNumber } from "./adapters";
import { createRevisionGuard } from "./revisionGuard";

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
}) {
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

export function useNutritionSystemController() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{
    focusIntent?: string | string[];
    focusTab?: string | string[];
    focusSection?: string | string[];
    focusDay?: string | string[];
    focusExpand?: string | string[];
    focusTs?: string | string[];
  }>();

  const [tabOverride, setTabOverride] = useState<{
    sig: string | null;
    tab: SystemTab;
  } | null>(null);
  const [contentReady, setContentReady] = useState(false);
  const tierGuardRef = useRef(createRevisionGuard());
  const tabGuardRef = useRef(createRevisionGuard());

  const hydrate = useNutritionSystemStore((s) => s.hydrate);
  const flushPersistence = useNutritionSystemStore((s) => s.flushPersistence);
  const systemTier = useNutritionSystemStore((s) => s.state.systemTier);
  const setSystemTier = useNutritionSystemStore((s) => s.setSystemTier);

  const standardBmrKcal = useNutritionSystemStore((s) => s.plan.standard.bmrKcal);
  const standardTdeeKcal = useNutritionSystemStore(
    (s) => s.plan.standard.tdeeKcal,
  );
  const standardTargetKcal = useNutritionSystemStore(
    (s) => s.plan.standard.targetCalories,
  );
  const recommendedBmrKcal = useNutritionSystemStore(
    (s) => s.plan.recommended.combinedBmrKcal,
  );
  const recommendedTdeeKcal = useNutritionSystemStore(
    (s) => s.plan.recommended.tdeeKcal,
  );
  const recommendedTargetKcal = useNutritionSystemStore(
    (s) => s.plan.recommended.targetCalories,
  );
  const combinedBmrKcal = useNutritionSystemStore(
    (s) => s.plan.energy.combinedBmrKcal,
  );
  const weeklyAverageTdeeKcal = useNutritionSystemStore(
    (s) => s.plan.energy.weeklyAverageTdeeKcal,
  );
  const weeklyAverageTargetKcal = useNutritionSystemStore(
    (s) => s.plan.macros.weeklyAverageTargetKcal,
  );

  useEffect(() => {
    const mountTierGuard = tierGuardRef.current;
    const mountTabGuard = tabGuardRef.current;
    hydrate();
    const rafId = requestAnimationFrame(() => {
      setContentReady(true);
    });
    return () => {
      mountTierGuard.invalidate();
      mountTabGuard.invalidate();
      cancelAnimationFrame(rafId);
      flushPersistence();
    };
  }, [hydrate, flushPersistence]);

  const resolvedFocus = useMemo(
    () =>
      resolveNutritionFocusDestination(
        {
          focusIntent: params.focusIntent,
          focusTab: params.focusTab,
          focusSection: params.focusSection,
          focusDay: params.focusDay,
          focusExpand: params.focusExpand,
          focusTs: params.focusTs,
        },
        systemTier,
      ),
    [
      params.focusIntent,
      params.focusTab,
      params.focusSection,
      params.focusDay,
      params.focusExpand,
      params.focusTs,
      systemTier,
    ],
  );

  const focusSignature = useMemo(() => {
    const hasTarget = Boolean(
      resolvedFocus.tab ||
        resolvedFocus.section ||
        resolvedFocus.day ||
        resolvedFocus.expand,
    );
    if (!hasTarget) return null;
    return (
      resolvedFocus.nonce ??
      `${resolvedFocus.tab ?? ""}:${resolvedFocus.section ?? ""}:${resolvedFocus.day ?? ""}:${resolvedFocus.expand ?? ""}`
    );
  }, [resolvedFocus]);

  const activeTab: SystemTab =
    tabOverride && tabOverride.sig === focusSignature
      ? tabOverride.tab
      : (resolvedFocus.tab ?? "physiology");

  const activeFocus: ResolvedNutritionFocus | null = useMemo(
    () =>
      contentReady && focusSignature
        ? { ...resolvedFocus, nonce: focusSignature }
        : null,
    [contentReady, focusSignature, resolvedFocus],
  );

  const handleSelectTier = useCallback(
    (tier: NutritionSystemMode) => {
      if (tier === systemTier) return;
      const token = tierGuardRef.current.next();
      Keyboard.dismiss();
      if (tierGuardRef.current.isLatest(token)) {
        setSystemTier(tier);
      }
    },
    [systemTier, setSystemTier],
  );

  const handleSelectTab = useCallback(
    (tab: SystemTab) => {
      if (tab === activeTab) return;
      const token = tabGuardRef.current.next();
      Keyboard.dismiss();
      if (tabGuardRef.current.isLatest(token)) {
        setTabOverride({ sig: focusSignature, tab });
      }
    },
    [activeTab, focusSignature],
  );

  const summaryItems = useMemo<SummaryStripItem[]>(() => {
    const isStandard = systemTier === "standard";
    const isRecommended = systemTier === "recommended";
    const kcalUnit = t("nutritionSystem.summaryStrip.kcalUnit");
    const metrics = resolveSummaryMetrics({
      tier: systemTier,
      standardBmr: standardBmrKcal,
      standardTdee: standardTdeeKcal,
      standardTarget: standardTargetKcal,
      recommendedBmr: recommendedBmrKcal,
      recommendedTdee: recommendedTdeeKcal,
      recommendedTarget: recommendedTargetKcal,
      combinedBmr: combinedBmrKcal,
      weeklyTdee: weeklyAverageTdeeKcal,
      weeklyTarget: weeklyAverageTargetKcal,
    });
    return [
      {
        id: "bmr",
        label: isStandard
          ? t("nutritionSystem.summaryStrip.standardBmr")
          : t("nutritionSystem.summaryStrip.combinedBmr"),
        valueText: `${metrics.bmr} ${kcalUnit}`,
      },
      {
        id: "tdee",
        label: isStandard
          ? t("nutritionSystem.summaryStrip.standardTdee")
          : isRecommended
            ? t("nutritionSystem.summaryStrip.recommendedTdee")
            : t("nutritionSystem.summaryStrip.weeklyTdee"),
        valueText: `${metrics.tdee} ${kcalUnit}`,
      },
      {
        id: "target",
        label: t("nutritionSystem.summaryStrip.dailyTarget"),
        valueText: `${metrics.target} ${kcalUnit}`,
        accent: true,
      },
    ];
  }, [
    systemTier,
    t,
    standardBmrKcal,
    standardTdeeKcal,
    standardTargetKcal,
    recommendedBmrKcal,
    recommendedTdeeKcal,
    recommendedTargetKcal,
    combinedBmrKcal,
    weeklyAverageTdeeKcal,
    weeklyAverageTargetKcal,
  ]);

  const subtitle = useMemo(() => {
    if (systemTier === "standard") {
      return t("nutritionSystem.tiers.standardSubtitle");
    }
    if (systemTier === "recommended") {
      return t("nutritionSystem.tiers.recommendedSubtitle");
    }
    return t("nutritionSystem.subtitle");
  }, [systemTier, t]);

  return {
    systemTier,
    activeTab,
    activeFocus,
    contentReady,
    subtitle,
    summaryItems,
    handleSelectTier,
    handleSelectTab,
  };
}
