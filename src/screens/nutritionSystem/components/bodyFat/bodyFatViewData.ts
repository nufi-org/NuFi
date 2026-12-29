import type { TFunction } from "i18next";
import type { BodyFatInputMethod } from "@/src/types/nutritionSystem";
import type { BodyFatSiteInfo } from "./types";

export const buildBfMethodOptions = (
  t: TFunction,
): { value: BodyFatInputMethod; label: string }[] => [
  {
    value: "circumference",
    label: t("nutritionSystem.body.circumferenceMethod"),
  },
  { value: "direct", label: t("nutritionSystem.body.directMethod") },
];

export const buildBfSites = ({
  t,
  sex,
  circumferenceAverages,
}: {
  t: TFunction;
  sex: string;
  circumferenceAverages: {
    neckCm: number | null;
    waistCm: number | null;
    hipCm: number | null;
  };
}): BodyFatSiteInfo[] => [
  {
    key: "neck",
    label: t("nutritionSystem.body.sites.neck"),
    avg: circumferenceAverages.neckCm,
    visible: true,
  },
  {
    key: "waist",
    label: t("nutritionSystem.body.sites.waist"),
    avg: circumferenceAverages.waistCm,
    visible: true,
  },
  {
    key: "hip",
    label: t("nutritionSystem.body.sites.hip"),
    avg: circumferenceAverages.hipCm,
    visible: sex === "female",
  },
];
