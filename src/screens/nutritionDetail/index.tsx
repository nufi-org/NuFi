import ScreenView from "@/src/components/ScreenView";
import type { MicronutrientGroup } from "@/src/utils/micronutrients";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import nutritionInfo from "./constants";

type ParamValue = string | string[] | undefined;

function readParam(val: ParamValue): string | undefined {
  return Array.isArray(val) ? val[0] : val;
}

function normalizeGroupKey(raw?: string): MicronutrientGroup {
  switch (raw) {
    case "vitamin":
    case "mineral":
    case "carbohydrate":
    case "fatty_acid":
    case "amino_acid":
    case "other":
      return raw;
    default:
      return "other";
  }
}

const NutritionDetail = () => {
  const { t, i18n } = useTranslation();
  const isArabic = i18n.language.startsWith("ar");

  const params = useLocalSearchParams<{
    nutrientId?: ParamValue;
    nameEn?: ParamValue;
    nameAr?: ParamValue;
    amount?: ParamValue;
    unitEn?: ParamValue;
    unitAr?: ParamValue;
    group?: ParamValue;
    weightGrams?: ParamValue;
  }>();

  const nutrientId = readParam(params.nutrientId);
  const nameEn = readParam(params.nameEn);
  const nameAr = readParam(params.nameAr);
  const amount = readParam(params.amount);
  const unitEn = readParam(params.unitEn);
  const unitAr = readParam(params.unitAr);
  const groupParam = readParam(params.group);
  const weightGrams = readParam(params.weightGrams);

  const detail =
    nutrientId && nutrientId in nutritionInfo
      ? nutritionInfo[nutrientId as keyof typeof nutritionInfo]
      : undefined;

  const hasDynamicNutrient = Boolean(nameEn || nameAr);

  if (!detail && !hasDynamicNutrient) {
    return (
      <ScreenView scrollable padding>
        <Text className="text-black dark:text-white">
          {t("foods.nutritionDetail.unavailable")}
        </Text>
      </ScreenView>
    );
  }

  const groupKey = normalizeGroupKey(groupParam);

  const name = detail
    ? isArabic && detail.name_ar
      ? detail.name_ar
      : detail.name
    : isArabic
      ? nameAr || nameEn || ""
      : nameEn || nameAr || "";

  const description = detail
    ? isArabic && detail.description_ar
      ? detail.description_ar
      : detail.description
    : t(`foods.nutritionDetail.groups.${groupKey}.description`);

  const benefits = detail
    ? isArabic && detail.benefits_ar
      ? detail.benefits_ar
      : detail.benefits
    : t(`foods.nutritionDetail.groups.${groupKey}.benefits`);

  const consumption = detail
    ? isArabic && detail.consumption_ar
      ? detail.consumption_ar
      : detail.consumption
    : t(`foods.nutritionDetail.groups.${groupKey}.consumption`);

  const groupTitle = t(`foods.nutritionDetail.groups.${groupKey}.title`);
  const unitDisplay = isArabic ? unitAr || unitEn || "" : unitEn || unitAr || "";
  const formattedAmount =
    amount && Number(amount) > 0
      ? unitDisplay
        ? `${amount} ${unitDisplay}`
        : amount
      : "";
  const servingContext = weightGrams
    ? t("foods.selectedServing", { weight: weightGrams })
    : "";

  const consumptionHeading = `${t("foods.nutritionDetail.consumptionOf")}${name}`;
  const benefitsHeading = `${t("foods.nutritionDetail.benefitsOf")}${name}`;
  const groupBadgeText = `${t("foods.nutritionDetail.nutrientGroup")}: ${groupTitle}`;

  return (
    <ScreenView scrollable padding>
      <Text className="text-3xl font-bold text-black dark:text-white">
        {name}
      </Text>

      {hasDynamicNutrient && !detail ? (
        <View className="mt-2 self-start rounded-full bg-emerald-100 px-3 py-1 dark:bg-emerald-900/50">
          <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            {groupBadgeText}
          </Text>
        </View>
      ) : null}

      {formattedAmount ? (
        <View className="mt-4 rounded-xl bg-emerald-50 p-4 dark:bg-emerald-950/40">
          <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            {t("foods.nutritionDetail.amountInServing")}
          </Text>
          <Text className="mt-1 text-2xl font-extrabold text-emerald-900 dark:text-emerald-100">
            {formattedAmount}
          </Text>
          {servingContext ? (
            <Text className="mt-1 text-xs text-emerald-700/80 dark:text-emerald-300/80">
              {servingContext}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View className="mt-4 gap-2 rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
        <Text className="text-xl font-bold text-black dark:text-white">
          {t("foods.nutritionDetail.description")}
        </Text>
        <Text className="text-m font-normal text-black dark:text-white">
          {description}
        </Text>
      </View>

      <View className="mt-4 gap-2 rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
        <Text className="text-xl font-bold text-black dark:text-white">
          {consumptionHeading}
        </Text>
        <Text className="text-m font-normal text-black dark:text-white">
          {consumption}
        </Text>
      </View>

      <View className="mt-4 gap-2 rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
        <Text className="text-xl font-bold text-black dark:text-white">
          {benefitsHeading}
        </Text>
        <Text className="text-m font-normal text-black dark:text-white">
          {benefits}
        </Text>
      </View>
    </ScreenView>
  );
};
export default NutritionDetail;
