import { memo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type { MicronutrientTarget } from "@/src/types/nutritionSystem";
import { CollapsibleCard, NoticeBanner, SectionCard } from "./FormControls";

const MicronutrientRow = memo(function MicronutrientRow({
  item,
}: {
  item: MicronutrientTarget;
}) {
  const { t } = useTranslation();

  return (
    <View className="gap-1 rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
      <View className="flex-row items-center justify-between gap-2">
        <Text className="flex-1 text-xs font-bold text-gray-900 dark:text-white">
          {t(item.nameKey)}
        </Text>
        <Text className="text-xs font-bold text-emerald-700 dark:text-lime-400">
          {t("nutritionSystem.micros.targetLabel", {
            val: item.adjustedTarget,
            unit: item.unit,
          })}
        </Text>
      </View>

      <View className="flex-row items-center justify-between gap-2">
        <Text className="text-[11px] text-gray-500 dark:text-gray-400">
          {t("nutritionSystem.micros.driLabel", {
            type: item.driType,
            val: item.baseDri,
            unit: item.unit,
          })}
        </Text>
        <Text className="text-[11px] text-gray-500 dark:text-gray-400">
          {item.ul !== null
            ? t("nutritionSystem.micros.ulLabel", {
                val: item.ul,
                unit: item.unit,
              })
            : t("nutritionSystem.micros.ulNone")}
        </Text>
      </View>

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

      {item.nonExertionalNoticeKey ? (
        <Text className="text-[11px] leading-4 text-gray-600 dark:text-gray-400">
          {t(item.nonExertionalNoticeKey)}
        </Text>
      ) : null}
    </View>
  );
});

const MicronutrientsSection = memo(function MicronutrientsSection() {
  const { t } = useTranslation();
  const dailyWaterLoggedMl = useNutritionSystemStore(
    (s) => s.state.profile.dailyWaterLoggedMl,
  );
  const micros = useNutritionSystemStore((s) => s.plan.micronutrients);

  return (
    <View className="gap-4">
      <NoticeBanner
        tone="success"
        body={t("nutritionSystem.micros.hydrationBanner", {
          ml: micros.recommendedHydrationMl,
          logged: dailyWaterLoggedMl,
        })}
      />

      <NoticeBanner
        tone="warning"
        body={t(micros.clinicalLabReferenceNoticeKey)}
      />

      <SectionCard
        title={t("nutritionSystem.micros.primaryTitle")}
        subtitle={t("nutritionSystem.micros.primarySubtitle")}
      >
        <View className="gap-2">
          {micros.primaryExertion.map((item) => (
            <MicronutrientRow key={item.id} item={item} />
          ))}
        </View>
      </SectionCard>

      <CollapsibleCard
        title={t("nutritionSystem.micros.secondaryTitle", {
          count: micros.secondaryReference.length,
        })}
        summary={t("nutritionSystem.micros.secondarySubtitle")}
        defaultExpanded={false}
      >
        <Text className="text-xs leading-4 text-gray-500 dark:text-gray-400">
          {t("nutritionSystem.micros.secondarySubtitle")}
        </Text>
        <View className="gap-2">
          {micros.secondaryReference.map((item) => (
            <MicronutrientRow key={item.id} item={item} />
          ))}
        </View>
      </CollapsibleCard>
    </View>
  );
});

export default MicronutrientsSection;
