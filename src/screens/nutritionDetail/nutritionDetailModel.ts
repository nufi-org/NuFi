import type { TFunction } from "i18next";
import type { MicronutrientGroup } from "@/src/utils/micronutrients";
import type { NutrientDetailItem } from "./constants";
import nutritionInfo from "./constants";

export type NutritionParamValue = string | string[] | undefined;

export type NutritionDetailRouteParams = {
  nutrientId?: NutritionParamValue;
  nameEn?: NutritionParamValue;
  nameAr?: NutritionParamValue;
  amount?: NutritionParamValue;
  unitEn?: NutritionParamValue;
  unitAr?: NutritionParamValue;
  group?: NutritionParamValue;
  weightGrams?: NutritionParamValue;
};

const GROUP_KEYS: readonly MicronutrientGroup[] = [
  "vitamin",
  "mineral",
  "carbohydrate",
  "fatty_acid",
  "amino_acid",
  "other",
];

function readParam({ val }: { val: NutritionParamValue }): string | undefined {
  return Array.isArray(val) ? val[0] : val;
}

function normalizeGroupKey({ raw }: { raw?: string }): MicronutrientGroup {
  if (!raw) return "other";
  if ((GROUP_KEYS as readonly string[]).includes(raw)) {
    return raw as MicronutrientGroup;
  }
  return "other";
}

function resolveDetail({
  nutrientId,
}: {
  nutrientId?: string;
}): NutrientDetailItem | undefined {
  if (!nutrientId) return undefined;
  if (!(nutrientId in nutritionInfo)) return undefined;
  return nutritionInfo[nutrientId as keyof typeof nutritionInfo];
}

function resolveLocalizedValue({
  isArabic,
  primary,
  arabic,
}: {
  isArabic: boolean;
  primary: string;
  arabic?: string;
}): string {
  if (isArabic && arabic) return arabic;
  return primary;
}

type DetailTextField = "description" | "benefits" | "consumption";

function resolveDetailField({
  detail,
  isArabic,
  field,
  groupKey,
  t,
}: {
  detail: NutrientDetailItem | undefined;
  isArabic: boolean;
  field: DetailTextField;
  groupKey: MicronutrientGroup;
  t: TFunction;
}): string {
  if (!detail) return t(`foods.nutritionDetail.groups.${groupKey}.${field}`);
  const arabicKey = `${field}_ar` as `${DetailTextField}_ar`;
  return resolveLocalizedValue({
    isArabic,
    primary: detail[field],
    arabic: detail[arabicKey],
  });
}

function resolveName({
  detail,
  isArabic,
  nameEn,
  nameAr,
}: {
  detail: NutrientDetailItem | undefined;
  isArabic: boolean;
  nameEn?: string;
  nameAr?: string;
}): string {
  if (detail) {
    return resolveLocalizedValue({
      isArabic,
      primary: detail.name,
      arabic: detail.name_ar,
    });
  }
  if (isArabic) return nameAr || nameEn || "";
  return nameEn || nameAr || "";
}

function resolveUnitDisplay({
  isArabic,
  unitEn,
  unitAr,
}: {
  isArabic: boolean;
  unitEn?: string;
  unitAr?: string;
}): string {
  return isArabic ? unitAr || unitEn || "" : unitEn || unitAr || "";
}

function formatAmount({
  amount,
  unitDisplay,
}: {
  amount?: string;
  unitDisplay?: string;
}): string {
  if (!amount || Number(amount) <= 0) return "";
  if (!unitDisplay) return amount;
  return `${amount} ${unitDisplay}`;
}

function resolveServingContext({
  weightGrams,
  t,
}: {
  weightGrams?: string;
  t: TFunction;
}): string {
  if (!weightGrams) return "";
  return t("foods.selectedServing", { weight: weightGrams });
}

export function buildNutritionDetailViewModel(params: {
  routeParams: NutritionDetailRouteParams;
  isArabic: boolean;
  t: TFunction;
}) {
  const { routeParams, isArabic, t } = params;
  const nutrientId = readParam({ val: routeParams.nutrientId });
  const nameEn = readParam({ val: routeParams.nameEn });
  const nameAr = readParam({ val: routeParams.nameAr });
  const amount = readParam({ val: routeParams.amount });
  const unitEn = readParam({ val: routeParams.unitEn });
  const unitAr = readParam({ val: routeParams.unitAr });
  const groupKey = normalizeGroupKey({
    raw: readParam({ val: routeParams.group }),
  });
  const weightGrams = readParam({ val: routeParams.weightGrams });
  const detail = resolveDetail({ nutrientId });
  const hasDynamicNutrient = Boolean(nameEn || nameAr);
  const available = Boolean(detail || hasDynamicNutrient);
  const name = resolveName({ detail, isArabic, nameEn, nameAr });
  const description = resolveDetailField({
    detail,
    isArabic,
    field: "description",
    groupKey,
    t,
  });
  const benefits = resolveDetailField({
    detail,
    isArabic,
    field: "benefits",
    groupKey,
    t,
  });
  const consumption = resolveDetailField({
    detail,
    isArabic,
    field: "consumption",
    groupKey,
    t,
  });
  const groupTitle = t(`foods.nutritionDetail.groups.${groupKey}.title`);
  const unitDisplay = resolveUnitDisplay({ isArabic, unitEn, unitAr });
  return {
    available,
    name,
    description,
    benefits,
    consumption,
    showGroupBadge: hasDynamicNutrient && !detail,
    groupBadgeText: `${t("foods.nutritionDetail.nutrientGroup")}: ${groupTitle}`,
    formattedAmount: formatAmount({ amount, unitDisplay }),
    servingContext: resolveServingContext({ weightGrams, t }),
    consumptionHeading: `${t("foods.nutritionDetail.consumptionOf")}${name}`,
    benefitsHeading: `${t("foods.nutritionDetail.benefitsOf")}${name}`,
  };
}
