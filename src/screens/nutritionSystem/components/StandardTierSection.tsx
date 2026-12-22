import { memo, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import ActivityLevelSlider from "@/src/components/ActivityLevelSlider";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type {
  BiologicalSex,
  GoalPace,
  NutritionGoal,
  PhysiologicalStatus,
} from "@/src/types/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import type { NutritionExpandKey } from "@/src/utils/navigation/focusTarget";
import MealPreferencesSection from "./MealPreferencesSection";
import ProfileBedtimeCard from "./ProfileBedtimeCard";
import {
  MetricRow,
  NoticeBanner,
  NumericField,
  OptionChips,
  SectionCard,
  SwitchRow,
} from "./FormControls";

interface StandardTierSectionProps {
  focusExpand?: NutritionExpandKey;
  focusNonce?: string | null;
}

const StandardTierSection = memo(function StandardTierSection({
  focusExpand,
  focusNonce,
}: StandardTierSectionProps) {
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
      medications: s.state.profile.medications,
      standardActivityLevel: s.state.profile.standardActivityLevel,
      healthStatusConfirmed: s.state.profile.healthStatusConfirmed,
    })),
  );
  const summary = useNutritionSystemStore((s) => s.plan.standard);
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
        label: t("nutritionSystem.body.paces.conservative"),
      },
      { value: "moderate", label: t("nutritionSystem.body.paces.moderate") },
      {
        value: "aggressive",
        label: t("nutritionSystem.body.paces.aggressive"),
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

  return (
    <View className="gap-4">
      <FocusHighlight id="standard-core">
        <SectionCard
          title={t("nutritionSystem.standard.coreTitle")}
          subtitle={t("nutritionSystem.standard.coreSubtitle")}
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
              label={t("nutritionSystem.body.goalPace")}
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
        focusId="standard-bedtime"
        testIDPrefix="standard-bedtime"
        expandTrigger={
          focusExpand === "sleep_bedtime" ? (focusNonce ?? "open") : null
        }
      />

      <FocusHighlight id="standard-activity">
        <SectionCard
          title={t("nutritionSystem.standard.activityTitle")}
          subtitle={t("nutritionSystem.standard.activityMultiplierHint", {
            factor: summary.activityFactor,
          })}
        >
          <ActivityLevelSlider
            value={profile.standardActivityLevel}
            onChange={(standardActivityLevel) =>
              updateProfile({ standardActivityLevel })
            }
          />
        </SectionCard>
      </FocusHighlight>

      <FocusHighlight id="standard-health">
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

      <FocusHighlight id="standard-targets">
        <SectionCard
          title={t("nutritionSystem.standard.targetsTitle")}
          subtitle={t("nutritionSystem.standard.targetsSubtitle")}
        >
          <View className="rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <MetricRow
              label={t("nutritionSystem.macros.mifflinLabel")}
              value={`${summary.bmrKcal} ${kcalUnit}`}
            />
            <MetricRow
              label={t("nutritionSystem.standard.tdeeRowLabel", {
                factor: summary.activityFactor,
              })}
              value={`${summary.tdeeKcal} ${kcalUnit}`}
            />
            <MetricRow
              label={t("nutritionSystem.summaryStrip.dailyTarget")}
              value={`${summary.targetCalories} ${kcalUnit}`}
              highlight
            />
            <MetricRow
              label={t("nutritionSystem.standard.proteinRow")}
              value={`${summary.proteinGrams} ${gramUnit}`}
            />
            <MetricRow
              label={t("nutritionSystem.standard.fatRow")}
              value={`${summary.fatGrams} ${gramUnit}`}
            />
            <MetricRow
              label={t("nutritionSystem.standard.carbsRow")}
              value={`${summary.carbsGrams} ${gramUnit}`}
              isLast
            />
          </View>

          {summary.safetyBoundsApplied ? (
            <NoticeBanner
              tone="info"
              body={t("nutritionSystem.macros.safetyBoundsNotice")}
            />
          ) : null}
        </SectionCard>
      </FocusHighlight>
    </View>
  );
});

export default StandardTierSection;
