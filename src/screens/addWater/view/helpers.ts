import type { TFunction } from "i18next";
import {
  getVesselById,
  type AutoSwapInfo,
  type WaterVesselPreset,
} from "../waterLoggingLogic";
import type { HeroSelectionSource } from "../waterVesselCustomization";

export interface StartBadgeConfig {
  testID: string;
  icon: "pin" | "trending-up-outline" | "time-outline";
  text: string;
  a11y: string;
}

export const resolveVesselLabel = (
  t: TFunction,
  vessel: WaterVesselPreset,
): string => {
  if (vessel.isCustom && vessel.customName) return vessel.customName;
  if (vessel.isCustom) {
    return t("home.addWater.customize.defaultCustomName", {
      template: t(vessel.labelKey),
    });
  }
  return t(vessel.labelKey);
};

export const resolveAutoSwapReasonText = (
  t: TFunction,
  autoSwap: AutoSwapInfo | null,
): string => {
  if (!autoSwap) return "";
  if (autoSwap.reason === "drag_up") return t("home.addWater.autoSwap.dragUp");
  if (autoSwap.reason === "drag_down") {
    return t("home.addWater.autoSwap.dragDown");
  }
  return t("home.addWater.autoSwap.manual");
};

export const resolvePreviousVesselLabel = (
  t: TFunction,
  vessels: WaterVesselPreset[],
  autoSwap: AutoSwapInfo | null,
): string => {
  if (!autoSwap) return "";
  const prev = getVesselById(vessels, autoSwap.fromVesselId);
  if (prev.isCustom && prev.customName) return prev.customName;
  return t(prev.labelKey);
};

export const resolveStartBadgeConfig = (
  t: TFunction,
  source: HeroSelectionSource,
  heroLabel: string,
): StartBadgeConfig | null => {
  if (source === "pinned") {
    return {
      testID: "add-water-pinned-badge",
      icon: "pin",
      text: t("home.addWater.labels.pinnedBadge"),
      a11y: t("home.addWater.labels.pinnedStartA11y", { vessel: heroLabel }),
    };
  }
  if (source === "frequent") {
    return {
      testID: "add-water-frequent-badge",
      icon: "trending-up-outline",
      text: t("home.addWater.labels.frequentStartBadge"),
      a11y: t("home.addWater.labels.frequentStartA11y", {
        vessel: heroLabel,
      }),
    };
  }
  if (source === "session") {
    return {
      testID: "add-water-session-badge",
      icon: "time-outline",
      text: t("home.addWater.labels.sessionStartBadge"),
      a11y: t("home.addWater.labels.sessionStartA11y", {
        vessel: heroLabel,
      }),
    };
  }
  return null;
};

export const resolveSideCupTone = (
  isPinned: boolean,
  isCustom: boolean,
): string => {
  if (isPinned) return "bg-sky-100/90 dark:bg-sky-950/70";
  if (isCustom) return "bg-indigo-50/85 dark:bg-indigo-950/40";
  return "bg-slate-100/80 dark:bg-zinc-900";
};
