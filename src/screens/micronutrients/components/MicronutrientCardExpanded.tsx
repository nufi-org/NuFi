import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { MicronutrientAnalyzedItem } from "@/src/types/nutritionSystem";

const resolveGuidanceClass = (item: MicronutrientAnalyzedItem, isCritical: boolean): string => {
  if (isCritical) return "bg-rose-50 dark:bg-rose-950/35";
  if (item.status === "optimal") return "bg-emerald-50/70 dark:bg-emerald-950/30";
  return "bg-amber-50 dark:bg-amber-950/35";
};

const resolveGuidanceTextClass = (item: MicronutrientAnalyzedItem, isCritical: boolean): string => {
  if (isCritical) return "text-rose-900 dark:text-rose-200";
  if (item.status === "optimal") return "text-emerald-900 dark:text-emerald-200";
  return "text-amber-900 dark:text-amber-200";
};

const GuidanceBox = ({ item, isCritical }: {
  item: MicronutrientAnalyzedItem;
  isCritical: boolean;
}) => {
  const { t } = useTranslation();
  if (!item.guidanceKey) return null;
  return (
    <View className={`rounded-xl p-2.5 ${resolveGuidanceClass(item, isCritical)}`}>
      <Text className={`text-xs font-semibold leading-5 ${resolveGuidanceTextClass(item, isCritical)}`}>
        {t(item.guidanceKey)}
      </Text>
    </View>
  );
};

const EarRow = ({ item, unitLabel }: {
  item: MicronutrientAnalyzedItem;
  unitLabel: string;
}) => {
  const { t } = useTranslation();
  const earText =
    item.ear !== null ? `${item.ear} ${unitLabel}` : t("nutritionSystem.micros.hub.notEstablished");
  return (
    <View className="flex-row flex-wrap items-center justify-between gap-2">
      <Text className="text-[11px] font-medium text-gray-600 dark:text-gray-300">
        {t("nutritionSystem.micros.hub.driAndEarRow", {
          driType: item.driType,
          dri: item.baseDri,
          ear: earText,
          unit: unitLabel,
        })}
      </Text>
      <Text className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
        {t("nutritionSystem.micros.hub.loggedZeroDaysRow", {
          logged: item.loggedDaysCount,
          zeroDays: item.loggedZeroDays,
        })}
      </Text>
    </View>
  );
};

const FoodSupplementRows = ({ item, unitLabel }: {
  item: MicronutrientAnalyzedItem;
  unitLabel: string;
}) => {
  const { t } = useTranslation();
  const showFoodVsSupplement =
    item.evaluatedFoodIntake !== null && item.evaluatedSupplementalIntake > 0;
  const showSupplementBreakdown =
    item.evaluatedSupplementalIntake > 0 || item.ulScope === "supplement_or_fortified";
  return (
    <>
      {showFoodVsSupplement ? (
        <Text className="text-[11px] leading-4 text-teal-700 dark:text-teal-300">
          {t("nutritionSystem.micros.hub.foodVsSupplementRow", {
            food: item.evaluatedFoodIntake,
            supp: item.evaluatedSupplementalIntake,
            unit: unitLabel,
          })}
        </Text>
      ) : null}
      {showSupplementBreakdown ? (
        <Text className="text-[11px] leading-4 text-sky-700 dark:text-sky-300">
          {t("nutritionSystem.micros.hub.supplementBreakdownRow", {
            supp: item.evaluatedSupplementalIntake,
            unit: unitLabel,
          })}
        </Text>
      ) : null}
    </>
  );
};

const NoteRows = ({ item }: { item: MicronutrientAnalyzedItem }) => {
  const { t } = useTranslation();
  return (
    <>
      {item.exertionUpliftNoteKey ? (
        <Text className="text-[11px] leading-4 text-sky-700 dark:text-sky-300">
          {t(item.exertionUpliftNoteKey)}
        </Text>
      ) : null}
      {item.bioavailabilityNoteKey ? (
        <Text className="text-[11px] leading-4 text-amber-700 dark:text-amber-300">
          {t(item.bioavailabilityNoteKey)}
        </Text>
      ) : null}
      {item.nonExertionalNoticeKey && item.category === "secondary_reference" ? (
        <Text className="text-[11px] leading-4 text-gray-600 dark:text-gray-400">
          {t(item.nonExertionalNoticeKey)}
        </Text>
      ) : null}
    </>
  );
};

export const MicronutrientCardExpanded = ({ item, unitLabel, isCritical }: {
  item: MicronutrientAnalyzedItem;
  unitLabel: string;
  isCritical: boolean;
}) => {
  const { t } = useTranslation();
  return (
    <View className="mt-3 gap-2 border-t border-gray-100 pt-3 dark:border-zinc-800">
      <GuidanceBox item={item} isCritical={isCritical} />
      <EarRow item={item} unitLabel={unitLabel} />
      <FoodSupplementRows item={item} unitLabel={unitLabel} />
      <NoteRows item={item} />
      <View className="rounded-xl bg-slate-50 px-2.5 py-2 dark:bg-zinc-950">
        <Text className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
          {t("nutritionSystem.micros.hub.foodSourcesLabel")}
        </Text>
        <Text className="mt-0.5 text-xs leading-4 text-slate-800 dark:text-slate-200">
          {t(item.foodSourcesKey)}
        </Text>
      </View>
    </View>
  );
};
