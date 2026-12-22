import { memo, useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type {
  BiologicalSex,
  GoalPace,
  NutritionGoal,
  PhysiologicalStatus,
  Tier2DailyWorkLevel,
  Tier2EatingHabit,
  Tier2ExerciseIntensity,
  Tier2ExerciseType,
} from "@/src/types/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import {
  buildFocusNonce,
  type NutritionExpandKey,
} from "@/src/utils/navigation/focusTarget";
import BodyFatSection from "./BodyFatSection";
import MealPreferencesSection from "./MealPreferencesSection";
import ProfileBedtimeCard from "./ProfileBedtimeCard";
import {
  CollapsibleCard,
  MetricRow,
  NoticeBanner,
  NumericField,
  OptionChips,
  SectionCard,
  SwitchRow,
  TextField,
} from "./FormControls";

type YesNoValue = "yes" | "no";

const EXERCISE_TYPE_KEYS: Tier2ExerciseType[] = [
  "resistance",
  "endurance",
  "explosive",
  "mixed",
  "mobility",
];

const EXERCISE_INTENSITY_KEYS: Tier2ExerciseIntensity[] = [
  "light",
  "moderate",
  "heavy",
  "very_heavy",
];

const WORK_LEVEL_KEYS: Tier2DailyWorkLevel[] = [
  "desk",
  "standing",
  "light_movement",
  "moderate_active",
  "heavy_physical",
];

const EATING_HABIT_KEYS: Tier2EatingHabit[] = [
  "healthy_balanced",
  "high_protein_clean",
  "typical_mixed",
  "frequent_fast_food",
  "vegan_plant",
];

interface RecommendedTierSectionProps {
  focusExpand?: NutritionExpandKey;
  focusNonce?: string | null;
}

const RecommendedTierSection = memo(function RecommendedTierSection({
  focusExpand,
  focusNonce,
}: RecommendedTierSectionProps) {
  const { t } = useTranslation();
  const profile = useNutritionSystemStore(
    useShallow((s) => ({
      sex: s.state.profile.sex,
      age: s.state.profile.age,
      heightCm: s.state.profile.heightCm,
      weightKg: s.state.profile.weightKg,
      goal: s.state.profile.goal,
      goalPace: s.state.profile.goalPace,
      physiologicalStatus: s.state.profile.physiologicalStatus,
      healthConditions: s.state.profile.healthConditions,
      medications: s.state.profile.medications,
      healthStatusConfirmed: s.state.profile.healthStatusConfirmed,
      doesExercise: s.state.profile.doesExercise,
      exerciseType: s.state.profile.exerciseType,
      exerciseIntensity: s.state.profile.exerciseIntensity,
      dailyWorkLevel: s.state.profile.dailyWorkLevel,
      currentEatingHabit: s.state.profile.currentEatingHabit,
    })),
  );
  const summary = useNutritionSystemStore((s) => s.plan.recommended);
  const bodyComp = useNutritionSystemStore((s) => s.plan.bodyComposition);
  const auditLog = useNutritionSystemStore((s) => s.state.auditLog);
  const pendingConflicts = useMemo(
    () => (auditLog ?? []).filter((e) => e.status === "needs_confirmation"),
    [auditLog],
  );
  const updateProfile = useNutritionSystemStore((s) => s.updateProfile);

  const sexOptions = useMemo<{ value: BiologicalSex; label: string }[]>(
    () => [
      { value: "male", label: t("nutritionSystem.body.male") },
      { value: "female", label: t("nutritionSystem.body.female") },
    ],
    [t],
  );

  const goalOptions = useMemo<{ value: NutritionGoal; label: string }[]>(
    () => [
      { value: "cut", label: t("nutritionSystem.body.goals.cut") },
      { value: "maintain", label: t("nutritionSystem.body.goals.maintain") },
      { value: "bulk", label: t("nutritionSystem.body.goals.bulk") },
    ],
    [t],
  );

  const paceOptions = useMemo<{ value: GoalPace; label: string }[]>(
    () => [
      {
        value: "conservative",
        label: t("nutritionSystem.recommended.paces.conservative"),
      },
      {
        value: "moderate",
        label: t("nutritionSystem.recommended.paces.moderate"),
      },
      {
        value: "aggressive",
        label: t("nutritionSystem.recommended.paces.aggressive"),
      },
    ],
    [t],
  );

  const statusOptions = useMemo<
    { value: PhysiologicalStatus; label: string }[]
  >(() => {
    const base: { value: PhysiologicalStatus; label: string }[] = [
      {
        value: "standard",
        label: t("nutritionSystem.body.statuses.standard"),
      },
    ];
    if (profile.sex === "female") {
      base.push(
        {
          value: "pregnant",
          label: t("nutritionSystem.body.statuses.pregnant"),
        },
        {
          value: "lactating",
          label: t("nutritionSystem.body.statuses.lactating"),
        },
        {
          value: "postpartum",
          label: t("nutritionSystem.body.statuses.postpartum"),
        },
      );
    }
    base.push({
      value: "medical_condition",
      label: t("nutritionSystem.body.statuses.medical_condition"),
    });
    return base;
  }, [profile.sex, t]);

  const yesNoOptions = useMemo<{ value: YesNoValue; label: string }[]>(
    () => [
      { value: "yes", label: t("nutritionSystem.recommended.yes") },
      { value: "no", label: t("nutritionSystem.recommended.no") },
    ],
    [t],
  );

  const exerciseTypeOptions = useMemo(
    () =>
      EXERCISE_TYPE_KEYS.map((key) => ({
        value: key,
        label: t(`nutritionSystem.recommended.exerciseTypes.${key}`),
      })),
    [t],
  );

  const exerciseIntensityOptions = useMemo(
    () =>
      EXERCISE_INTENSITY_KEYS.map((key) => ({
        value: key,
        label: t(`nutritionSystem.recommended.intensities.${key}`),
      })),
    [t],
  );

  const workLevelOptions = useMemo(
    () =>
      WORK_LEVEL_KEYS.map((key) => ({
        value: key,
        label: t(`nutritionSystem.recommended.workLevels.${key}`),
      })),
    [t],
  );

  const eatingHabitOptions = useMemo(
    () =>
      EATING_HABIT_KEYS.map((key) => ({
        value: key,
        label: t(`nutritionSystem.recommended.eatingHabits.${key}`),
      })),
    [t],
  );

  const statusLabel = t(
    `nutritionSystem.body.statuses.${profile.physiologicalStatus}`,
  );
  const medicalReasonsList = summary.medicalConsultationReasons.map((reason) =>
    t(`nutritionSystem.body.medicalReasons.${reason}`, { status: statusLabel }),
  );
  const medicalReasonsText = medicalReasonsList.join(
    t("nutritionSystem.body.medicalReasonSeparator"),
  );
  const hasMedications = profile.medications.trim().length > 0;
  const isDeficitGoal = profile.goal === "cut";
  const medicalNoticeKey =
    isDeficitGoal && hasMedications
      ? "nutritionSystem.body.medicalNoticeWithReasons"
      : isDeficitGoal
        ? "nutritionSystem.body.medicalNoticeDeficitOnly"
        : hasMedications
          ? "nutritionSystem.body.medicalNoticeSupplementsOnly"
          : "nutritionSystem.body.medicalNoticeMedicalConditionOnly";
  const medicalNoticeBody =
    medicalReasonsList.length > 0
      ? t(medicalNoticeKey, { reasons: medicalReasonsText })
      : t("nutritionSystem.body.medicalNoticeBody");

  const kcalUnit = t("nutritionSystem.summaryStrip.kcalUnit");
  const gramUnit = t("nutritionSystem.standard.gramUnit");
  const kgUnit = t("nutritionSystem.summaryStrip.kgUnit");

  const weeklyChangeText =
    summary.estimatedWeeklyWeightChangeKg > 0
      ? `+${summary.estimatedWeeklyWeightChangeKg} ${t("nutritionSystem.recommended.kgPerWeek")}`
      : `${summary.estimatedWeeklyWeightChangeKg} ${t("nutritionSystem.recommended.kgPerWeek")}`;

  return (
    <View className="gap-4">
      <NoticeBanner
        tone="info"
        body={t("nutritionSystem.capabilities.prefillTier2Banner")}
      />

      {/* 1. Core Inputs, Goal & Pace/Style */}
      <FocusHighlight id="recommended-core">
        <SectionCard
          title={t("nutritionSystem.recommended.coreTitle")}
          subtitle={t("nutritionSystem.recommended.coreSubtitle")}
        >
          <OptionChips<BiologicalSex>
            label={t("nutritionSystem.body.sex")}
            value={profile.sex}
            onChange={(sex) => updateProfile({ sex })}
            options={sexOptions}
          />

          <View className="flex-row gap-2.5">
            <View className="flex-1">
              <NumericField
                label={t("nutritionSystem.body.age")}
                value={profile.age}
                decimal={false}
                min={10}
                max={110}
                onChangeNumber={(v) =>
                  updateProfile({ age: v && v > 0 ? v : 18 })
                }
              />
            </View>
            <View className="flex-1">
              <NumericField
                label={t("nutritionSystem.body.heightCm")}
                value={profile.heightCm}
                decimal={true}
                min={80}
                max={260}
                onChangeNumber={(v) =>
                  updateProfile({ heightCm: v && v > 0 ? v : 170 })
                }
              />
            </View>
            <View className="flex-1">
              <NumericField
                label={t("nutritionSystem.body.weightKg")}
                value={profile.weightKg}
                decimal={true}
                min={25}
                max={350}
                onChangeNumber={(v) =>
                  updateProfile({ weightKg: v && v > 0 ? v : 70 })
                }
              />
            </View>
          </View>

          <OptionChips<NutritionGoal>
            label={t("nutritionSystem.body.goal")}
            value={profile.goal}
            onChange={(goal) => updateProfile({ goal })}
            options={goalOptions}
          />

          {profile.goal !== "maintain" ? (
            <OptionChips<GoalPace>
              label={t("nutritionSystem.recommended.paceLabel")}
              value={profile.goalPace}
              onChange={(goalPace) => updateProfile({ goalPace })}
              options={paceOptions}
            />
          ) : null}
        </SectionCard>
      </FocusHighlight>

      <MealPreferencesSection
        expandTrigger={
          focusExpand === "meal_prefs" ? (focusNonce ?? "open") : null
        }
      />

      <ProfileBedtimeCard
        focusId="recommended-bedtime"
        testIDPrefix="recommended-bedtime"
        expandTrigger={
          focusExpand === "sleep_bedtime" ? (focusNonce ?? "open") : null
        }
      />

      {/* 2. Health Status & Confirmation */}
      <FocusHighlight id="recommended-health">
        <SectionCard
          title={t("nutritionSystem.standard.healthTitle")}
          subtitle={t("nutritionSystem.standard.healthSubtitle")}
        >
          <OptionChips<PhysiologicalStatus>
            label={t("nutritionSystem.body.status")}
            value={profile.physiologicalStatus}
            onChange={(physiologicalStatus) =>
              updateProfile({ physiologicalStatus })
            }
            options={statusOptions}
          />

          <TextField
            label={t("nutritionSystem.body.healthConditions")}
            value={profile.healthConditions}
            onChangeText={(healthConditions) =>
              updateProfile({ healthConditions })
            }
            placeholder={t("nutritionSystem.body.healthConditionsPlaceholder")}
            commitOnBlurOrSubmit
          />

          {pendingConflicts.length > 0 ? (
            <NoticeBanner
              tone="warning"
              title={t("nutritionSystem.conflicts.needsConfirmationTitle")}
              body={pendingConflicts
                .slice(-3)
                .map(
                  (c) =>
                    `${t("nutritionSystem.conflicts.precedencePrefix", {
                      tier: c.precedence,
                    })} ${t(c.messageKey)}`,
                )
                .join("\n")}
            />
          ) : null}

          <View className="rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950">
            <SwitchRow
              label={t("nutritionSystem.standard.healthConfirmLabel")}
              value={profile.healthStatusConfirmed}
              onValueChange={(healthStatusConfirmed) =>
                updateProfile({ healthStatusConfirmed })
              }
            />
            <Text
              className={`mt-1 text-[11px] font-medium ${
                profile.healthStatusConfirmed
                  ? "text-emerald-700 dark:text-lime-400"
                  : "text-amber-700 dark:text-amber-300"
              }`}
            >
              {profile.healthStatusConfirmed
                ? t("nutritionSystem.standard.healthConfirmedBadge")
                : t("nutritionSystem.standard.healthPendingBadge")}
            </Text>
          </View>

          {summary.medicalConsultationRequired ? (
            <NoticeBanner
              tone="warning"
              title={t("nutritionSystem.body.medicalNoticeTitle")}
              body={medicalNoticeBody}
            />
          ) : null}
        </SectionCard>
      </FocusHighlight>

      {/* 3. Exercise & Daily Work (Quick-Select Lists) */}
      <FocusHighlight id="recommended-activity">
        <SectionCard
          title={t("nutritionSystem.recommended.activityWorkTitle")}
          subtitle={t("nutritionSystem.recommended.activityWorkSubtitle")}
        >
          <OptionChips<YesNoValue>
            label={t("nutritionSystem.recommended.exerciseQuestion")}
            value={profile.doesExercise ? "yes" : "no"}
            onChange={(val) => updateProfile({ doesExercise: val === "yes" })}
            options={yesNoOptions}
          />

          {profile.doesExercise ? (
            <View className="gap-3 rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
              <OptionChips<Tier2ExerciseType>
                label={t("nutritionSystem.recommended.exerciseTypeLabel")}
                value={profile.exerciseType}
                onChange={(exerciseType) => updateProfile({ exerciseType })}
                options={exerciseTypeOptions}
              />
              <OptionChips<Tier2ExerciseIntensity>
                label={t("nutritionSystem.recommended.exerciseIntensityLabel")}
                value={profile.exerciseIntensity}
                onChange={(exerciseIntensity) =>
                  updateProfile({ exerciseIntensity })
                }
                options={exerciseIntensityOptions}
              />
            </View>
          ) : null}

          <OptionChips<Tier2DailyWorkLevel>
            label={t("nutritionSystem.recommended.dailyWorkQuestion")}
            value={profile.dailyWorkLevel}
            onChange={(dailyWorkLevel) => updateProfile({ dailyWorkLevel })}
            options={workLevelOptions}
          />
        </SectionCard>
      </FocusHighlight>

      {/* 4. Body Fat Measurement (Reused Identically from Tier 3) */}
      <FocusHighlight id="recommended-body-fat">
        <BodyFatSection />
      </FocusHighlight>

      {/* 5. Current Diet / Eating Pattern */}
      <FocusHighlight id="recommended-diet">
        <SectionCard
          title={t("nutritionSystem.recommended.dietTitle")}
          subtitle={t("nutritionSystem.recommended.dietSubtitle")}
        >
          <OptionChips<Tier2EatingHabit>
            value={profile.currentEatingHabit}
            onChange={(currentEatingHabit) =>
              updateProfile({ currentEatingHabit })
            }
            options={eatingHabitOptions}
          />
          <NoticeBanner
            tone={
              profile.currentEatingHabit === "frequent_fast_food"
                ? "warning"
                : "info"
            }
            body={t(summary.dietInsightKey)}
          />
        </SectionCard>
      </FocusHighlight>

      {/* 6. Outputs: Energy, Macros & Fiber */}
      <FocusHighlight id="recommended-outputs">
        <SectionCard
          title={t("nutritionSystem.recommended.outputsTitle")}
          subtitle={t("nutritionSystem.recommended.outputsSubtitle")}
        >
          <View className="rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <MetricRow
              label={t("nutritionSystem.macros.mifflinLabel")}
              value={`${summary.mifflinBmrKcal} ${kcalUnit}`}
            />
            <MetricRow
              label={
                summary.lbmEquationUsed === "cunningham"
                  ? t("nutritionSystem.macros.lbmLabelCunningham")
                  : t("nutritionSystem.macros.lbmLabelKatch")
              }
              value={`${summary.lbmBmrKcal} ${kcalUnit}`}
            />
            <MetricRow
              label={t("nutritionSystem.macros.combinedBmrLabel")}
              value={`${summary.combinedBmrKcal} ${kcalUnit}`}
              highlight
            />
            <MetricRow
              label={t("nutritionSystem.recommended.workNeatRow")}
              value={`${summary.workNeatKcal} ${kcalUnit}`}
            />
            <MetricRow
              label={t("nutritionSystem.recommended.exerciseAvgRow")}
              value={`${summary.exerciseDailyKcal} ${kcalUnit}`}
            />
            <MetricRow
              label={t("nutritionSystem.recommended.tdeeRow")}
              value={`${summary.tdeeKcal} ${kcalUnit}`}
              highlight
            />
            <MetricRow
              label={t("nutritionSystem.summaryStrip.dailyTarget")}
              value={`${summary.targetCalories} ${kcalUnit}`}
              highlight
            />
            <MetricRow
              label={t("nutritionSystem.recommended.weeklyChangeRow")}
              value={weeklyChangeText}
              isLast
            />
          </View>

          {summary.safetyBoundsApplied ? (
            <NoticeBanner
              tone="warning"
              body={t("nutritionSystem.macros.safetyBoundsNotice")}
            />
          ) : null}

          <View className="rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <MetricRow
              label={t("nutritionSystem.standard.proteinRow")}
              value={`${summary.proteinGrams} ${gramUnit} (${summary.proteinGramsPerKgWeight} ${t("nutritionSystem.recommended.gPerKgUnit")})`}
              highlight
            />
            <MetricRow
              label={t("nutritionSystem.standard.fatRow")}
              value={`${summary.fatGrams} ${gramUnit} (≤ ${summary.saturatedCapGrams} ${gramUnit} ${t("nutritionSystem.recommended.satFatTag")})`}
            />
            <MetricRow
              label={t("nutritionSystem.standard.carbsRow")}
              value={`${summary.carbsGrams} ${gramUnit}`}
            />
            <MetricRow
              label={t("nutritionSystem.recommended.fiberRow")}
              value={`${summary.fiberGrams} ${gramUnit} (${summary.fiberRange.min}–${summary.fiberRange.max})`}
            />
            <MetricRow
              label={t("nutritionSystem.recommended.hydrationRow")}
              value={`${summary.recommendedHydrationMl} ${t("nutritionSystem.recommended.mlUnit")}`}
              isLast
            />
          </View>
        </SectionCard>
      </FocusHighlight>

      {/* Derived Body & Health Insights */}
      <FocusHighlight id="recommended-insights">
        <SectionCard title={t("nutritionSystem.recommended.insightsTitle")}>
          <View className="rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <MetricRow
              label={t("nutritionSystem.recommended.bmiRow")}
              value={`${summary.bmi} (${t(`nutritionSystem.recommended.bmiCategories.${summary.bmiCategoryKey}`)})`}
            />
            <MetricRow
              label={t("nutritionSystem.recommended.ffmiRow")}
              value={String(summary.ffmi)}
            />
            <MetricRow
              label={t("nutritionSystem.body.resultsLbm")}
              value={`${bodyComp.lbmKg} ${kgUnit}`}
              highlight
            />
            <MetricRow
              label={t("nutritionSystem.body.resultsFm")}
              value={`${bodyComp.fmKg} ${kgUnit}`}
              isLast={bodyComp.waistToHeightRatio === null}
            />
            {bodyComp.waistToHeightRatio !== null && summary.waistRiskKey ? (
              <MetricRow
                label={t("nutritionSystem.body.waistToHeight")}
                value={`${bodyComp.waistToHeightRatio} (${t(`nutritionSystem.recommended.waistRisk.${summary.waistRiskKey}`)})`}
                isLast
              />
            ) : null}
          </View>
        </SectionCard>
      </FocusHighlight>

      {/* Core Essential Micronutrients */}
      <FocusHighlight id="recommended-micros">
        <CollapsibleCard
          title={t("nutritionSystem.recommended.microsTitle", {
            count: summary.coreMicronutrients.length,
          })}
          summary={t("nutritionSystem.recommended.microsSummary")}
          defaultExpanded
        >
          <View className="gap-2">
            {summary.coreMicronutrients.map((item) => (
              <View
                key={item.id}
                className="gap-0.5 rounded-xl border border-gray-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-950"
              >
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
                {item.bioavailabilityNoteKey ? (
                  <Text className="text-[11px] leading-4 text-amber-700 dark:text-amber-300">
                    {t(item.bioavailabilityNoteKey)}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
          <NoticeBanner
            tone="warning"
            body={t("nutritionSystem.micros.clinicalLabNotice")}
          />
          <Pressable
            testID="tier2-open-micros-hub"
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: "/(auth)/(tabs)/(home)/micronutrients",
                params: {
                  returnTo: "/(auth)/(tabs)/(profile)/nutritionSystem",
                  focusSection: "items",
                  focusTs: buildFocusNonce(),
                },
              } as any)
            }
            className="flex-row items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 active:opacity-85 dark:border-teal-900/50 dark:bg-teal-950/40"
          >
            <View className="flex-1 flex-row items-center gap-2">
              <Ionicons name="flask-outline" size={16} color="#0F766E" />
              <Text className="flex-1 text-xs font-extrabold text-teal-900 dark:text-teal-200">
                {t("nutritionSystem.micros.hub.openHubCta")}
              </Text>
            </View>
            <Ionicons name="open-outline" size={14} color="#0F766E" />
          </Pressable>
        </CollapsibleCard>
      </FocusHighlight>
    </View>
  );
});

export default RecommendedTierSection;
