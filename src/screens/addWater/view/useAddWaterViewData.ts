import { useMemo } from "react";
import type { TFunction } from "i18next";
import {
  formatVolumeLabel,
  getMaxPresetCapacityMl,
  getScaleTicks,
  type AutoSwapInfo,
  type WaterDisplayUnit,
  type WaterVesselPreset,
} from "../waterLoggingLogic";
import type { HeroSelectionSource } from "../waterVesselCustomization";
import {
  resolveAutoSwapReasonText,
  resolvePreviousVesselLabel,
  resolveStartBadgeConfig,
  resolveVesselLabel,
} from "./helpers";

export function useAddWaterViewData({
  t,
  isRTL,
  vessels,
  heroVessel,
  heroSelectionSource,
  unit,
  volumeMl,
  fillRatio,
  autoSwap,
  cooldownRemainingMs,
}: {
  t: TFunction;
  isRTL: boolean;
  vessels: WaterVesselPreset[];
  heroVessel: WaterVesselPreset;
  heroSelectionSource: HeroSelectionSource;
  unit: WaterDisplayUnit;
  volumeMl: number;
  fillRatio: number;
  autoSwap: AutoSwapInfo | null;
  cooldownRemainingMs: number;
}) {
  const unitLabel = t(`home.addWater.units.${unit}`);
  const heroLabel = resolveVesselLabel(t, heroVessel);
  const scaleTicks = useMemo(
    () => getScaleTicks(heroVessel.capacityMl, unit, unitLabel, isRTL),
    [heroVessel.capacityMl, isRTL, unit, unitLabel],
  );
  const maxPresetMl = useMemo(() => getMaxPresetCapacityMl(vessels), [vessels]);
  const cooldownSecondsDisplay = (cooldownRemainingMs / 1000).toFixed(1);
  const autoSwapReasonText = useMemo(
    () => resolveAutoSwapReasonText(t, autoSwap),
    [autoSwap, t],
  );
  const previousVesselLabel = useMemo(
    () => resolvePreviousVesselLabel(t, vessels, autoSwap),
    [autoSwap, t, vessels],
  );
  const formattedCurrentAmount = formatVolumeLabel(
    volumeMl,
    unit,
    unitLabel,
    isRTL,
  );
  const fillPercent = Math.round(fillRatio * 100);
  const startBadgeConfig = useMemo(
    () => resolveStartBadgeConfig(t, heroSelectionSource, heroLabel),
    [heroLabel, heroSelectionSource, t],
  );
  return {
    unitLabel,
    heroLabel,
    scaleTicks,
    maxPresetMl,
    cooldownSecondsDisplay,
    autoSwapReasonText,
    previousVesselLabel,
    formattedCurrentAmount,
    fillPercent,
    startBadgeConfig,
  };
}
