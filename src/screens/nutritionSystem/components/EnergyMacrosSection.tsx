import { memo, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { DAYS_OF_WEEK } from "@/src/utils/nutritionSystem";
import type { DayMacroAllocation, DayOfWeek } from "@/src/types/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { MetricRow, NoticeBanner, SectionCard } from "./FormControls";

const formatBullet = (text: string) => `• ${text}`;

const DayCarbRow = memo(function DayCarbRow({
  day,
  dayShortLabel,
  alloc,
  active,
  onSelect,
}: {
  day: DayOfWeek;
  dayShortLabel: string;
  alloc: DayMacroAllocation;
  active: boolean;
  onSelect: (day: DayOfWeek) => void;
}) {
    const { t } = useTranslation();
    return (
      <Pressable
        onPress={() => onSelect(day)}
        className={`rounded-xl border px-3 py-2 ${
          active
            ? "border-emerald-600 bg-emerald-50 dark:border-lime-500 dark:bg-emerald-950/40"
            : "border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-950"
        }`}
      >
        <Text
          className={`text-xs ${
            active
              ? "font-bold text-emerald-900 dark:text-lime-300"
              : "text-gray-700 dark:text-gray-300"
          }`}
        >
          {t("nutritionSystem.macros.carbBiasRow", {
            day: dayShortLabel,
            kcal: alloc.targetKcal,
            carbs: alloc.carbsGrams,
            mult: alloc.carbBiasMultiplier.toFixed(2),
            workout: alloc.workoutCarbFocusGrams,
          })}
        </Text>
      </Pressable>
    );
});

const EnergyMacrosSection = memo(function EnergyMacrosSection() {
  const { t } = useTranslation();
  const [sampleDay, setSampleDay] = useState<DayOfWeek>("saturday");
  const energy = useNutritionSystemStore((s) => s.plan.energy);
  const macros = useNutritionSystemStore((s) => s.plan.macros);
  const proteinSources = useNutritionSystemStore(
    (s) => s.state.profile.foodSources.proteinSources,
  );
  const fatSources = useNutritionSystemStore(
    (s) => s.state.profile.foodSources.fatSources,
  );
  const fiberSources = useNutritionSystemStore(
    (s) => s.state.profile.foodSources.fiberSources,
  );

  const selectedDayAllocation = macros.days[sampleDay];
  const fat = macros.fatBreakdown;

  const selectedProteinLabels = useMemo(
    () =>
      proteinSources
        .map((key) => t(`nutritionSystem.body.sourceOptions.${key}`))
        .join(" · "),
    [proteinSources, t],
  );

  const selectedFatLabels = useMemo(
    () =>
      fatSources
        .map((key) => t(`nutritionSystem.body.sourceOptions.${key}`))
        .join(" · "),
    [fatSources, t],
  );

  const selectedFiberLabels = useMemo(
    () =>
      fiberSources
        .map((key) => t(`nutritionSystem.body.sourceOptions.${key}`))
        .join(" · "),
    [fiberSources, t],
  );

  const kcalUnit = t("nutritionSystem.summaryStrip.kcalUnit");
  const gramUnit = t("General.GR");

  return (
    <View className="gap-4">
      <FocusHighlight id="macros-bmr">
        <SectionCard title={t("nutritionSystem.macros.bmrTitle")}>
          <View className="rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <MetricRow
              label={t("nutritionSystem.macros.mifflinLabel")}
              value={`${energy.mifflinBmrKcal} ${kcalUnit}`}
            />
            <MetricRow
              label={
                energy.lbmEquationUsed === "cunningham"
                  ? t("nutritionSystem.macros.lbmLabelCunningham")
                  : t("nutritionSystem.macros.lbmLabelKatch")
              }
              value={`${energy.lbmBmrKcal} ${kcalUnit}`}
            />
            <MetricRow
              label={t("nutritionSystem.macros.combinedBmrLabel")}
              value={`${energy.combinedBmrKcal} ${kcalUnit}`}
              highlight
            />
            <MetricRow
              label={t("nutritionSystem.macros.weeklyTdeeLabel")}
              value={`${energy.weeklyAverageTdeeKcal} ${kcalUnit}`}
              highlight
            />
            <MetricRow
              label={t("nutritionSystem.macros.targetCaloriesLabel")}
              value={`${macros.weeklyAverageTargetKcal} ${kcalUnit}`}
              highlight
              isLast
            />
          </View>

          {macros.safetyBoundsApplied ? (
            <NoticeBanner
              tone="warning"
              body={t("nutritionSystem.macros.safetyBoundsNotice")}
            />
          ) : null}
        </SectionCard>
      </FocusHighlight>

      <FocusHighlight id="macros-protein">
        <SectionCard
          title={t("nutritionSystem.macros.proteinTitle")}
          subtitle={
            macros.proteinBasis === "lbm"
              ? t("nutritionSystem.macros.proteinBasisLbm", {
                  mass: macros.proteinReferenceMassKg,
                  gkg: macros.proteinGramsPerKgBasis,
                })
              : t("nutritionSystem.macros.proteinBasisTarget", {
                  mass: macros.proteinReferenceMassKg,
                  gkg: macros.proteinGramsPerKgBasis,
                })
          }
        >
          <View className="rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <MetricRow
              label={t("General.PROTEIN")}
              value={`${macros.proteinGramsPerDay} ${gramUnit}`}
              highlight
            />
            <MetricRow
              label={t("General.FAT")}
              value={`${fat.totalGrams} ${gramUnit}`}
            />
            <MetricRow
              label={t("General.CARBS")}
              value={`${macros.weeklyAverageCarbsGrams} ${gramUnit}`}
              isLast={selectedProteinLabels.length === 0}
            />
            {selectedProteinLabels.length > 0 ? (
              <Text className="mt-1 text-xs font-medium text-emerald-700 dark:text-lime-300">
                {formatBullet(
                  t("nutritionSystem.macros.selectedProteinSources", {
                    sources: selectedProteinLabels,
                  }),
                )}
              </Text>
            ) : null}
          </View>
        </SectionCard>
      </FocusHighlight>

      <FocusHighlight id="macros-fat">
        <SectionCard
          title={t("nutritionSystem.macros.fatTitle")}
          subtitle={t("nutritionSystem.macros.fatFloorInfo", {
            g: fat.totalGrams,
            gkg: fat.floorGramsPerKg,
            kcal: fat.totalKcal,
          })}
        >
          <View className="gap-1.5 rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <Text className="text-xs text-gray-800 dark:text-gray-200">
              {formatBullet(
                t("nutritionSystem.macros.saturatedFat", {
                  target: fat.saturatedTargetGrams,
                  cap: fat.saturatedCapGrams,
                }),
              )}
            </Text>
            <Text className="text-xs text-gray-800 dark:text-gray-200">
              {formatBullet(t(fat.unsaturatedFocusNoteKey))}
            </Text>
            {selectedFatLabels.length > 0 ? (
              <Text className="text-xs font-medium text-sky-700 dark:text-sky-300">
                {formatBullet(
                  t("nutritionSystem.macros.selectedFatSources", {
                    sources: selectedFatLabels,
                  }),
                )}
              </Text>
            ) : null}
            <Text className="text-xs font-semibold text-emerald-700 dark:text-lime-400">
              {formatBullet(t("nutritionSystem.macros.transFat"))}
            </Text>
          </View>
        </SectionCard>
      </FocusHighlight>

      <FocusHighlight id="macros-carbs">
        <SectionCard
          title={t("nutritionSystem.macros.carbsTitle")}
          subtitle={t("nutritionSystem.macros.carbsWeeklyAvg", {
            g: macros.weeklyAverageCarbsGrams,
          })}
        >
          <View className="gap-1.5">
            {DAYS_OF_WEEK.map((day) => (
              <DayCarbRow
                key={day}
                day={day}
                dayShortLabel={t(`nutritionSystem.schedule.days.${day}`)}
                alloc={macros.days[day]}
                active={day === sampleDay}
                onSelect={setSampleDay}
              />
            ))}
          </View>

          <Text className="mt-1 text-xs font-bold text-gray-800 dark:text-gray-200">
            {t("nutritionSystem.macros.mealDistributionTitle", {
              day: t(`nutritionSystem.schedule.fullDays.${sampleDay}`),
            })}
          </Text>
          <View className="rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
            {selectedDayAllocation.meals.map((meal, idx) => (
              <MetricRow
                key={meal.mealIndex}
                label={t("nutritionSystem.macros.mealLabel", {
                  num: meal.mealIndex,
                })}
                value={`${meal.proteinGrams}P · ${meal.carbsGrams}C · ${meal.fatGrams}F · ${meal.fiberGrams}Fib (${meal.kcal} ${kcalUnit})`}
                isLast={idx === selectedDayAllocation.meals.length - 1}
              />
            ))}
          </View>
        </SectionCard>
      </FocusHighlight>

      <FocusHighlight id="macros-fiber">
        <SectionCard
          title={t("nutritionSystem.macros.fiberTitle")}
          subtitle={t("nutritionSystem.macros.fiberTarget", {
            g: macros.fiberTargetGrams,
            min: macros.fiberRange.min,
            max: macros.fiberRange.max,
          })}
        >
          <View className="gap-1.5 rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <Text className="text-xs leading-5 text-gray-700 dark:text-gray-300">
              {t("nutritionSystem.macros.fiberGuidance1")}
            </Text>
            <Text className="text-xs leading-5 text-gray-700 dark:text-gray-300">
              {t("nutritionSystem.macros.fiberGuidance2")}
            </Text>
            <Text className="text-xs leading-5 text-gray-700 dark:text-gray-300">
              {t("nutritionSystem.macros.fiberGuidance3")}
            </Text>
            {selectedFiberLabels.length > 0 ? (
              <Text className="mt-1 text-xs font-medium text-emerald-700 dark:text-lime-300">
                {formatBullet(
                  t("nutritionSystem.macros.selectedFiberSources", {
                    sources: selectedFiberLabels,
                  }),
                )}
              </Text>
            ) : null}
          </View>
        </SectionCard>
      </FocusHighlight>
    </View>
  );
});

export default EnergyMacrosSection;
