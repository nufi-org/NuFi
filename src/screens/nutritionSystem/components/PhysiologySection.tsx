import { memo, useCallback, useMemo } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type {
  BiologicalSex,
  DietaryPattern,
  GoalPace,
  NutritionGoal,
  PhysiologicalStatus,
  SunExposureLevel,
} from "@/src/types/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import type { NutritionExpandKey } from "@/src/utils/navigation/focusTarget";
import BodyFatSection from "./BodyFatSection";
import MealPreferencesSection from "./MealPreferencesSection";
import {
  CollapsibleCard,
  MultiSelectChips,
  NoticeBanner,
  NumericField,
  OptionChips,
  SectionCard,
  SwitchRow,
  TextField,
} from "./FormControls";

const PROTEIN_SOURCE_KEYS = [
  "chicken",
  "fish",
  "eggs",
  "red_meat",
  "greek_yogurt",
  "legumes",
  "tofu",
  "whey",
] as const;

const FAT_SOURCE_KEYS = [
  "olive_oil",
  "avocado",
  "nuts",
  "fatty_fish",
  "butter_ghee",
  "coconut",
] as const;

const FIBER_SOURCE_KEYS = [
  "oats",
  "vegetables",
  "berries",
  "lentils",
  "chia_flax",
] as const;

interface PhysiologySectionProps {
  focusExpand?: NutritionExpandKey;
  focusNonce?: string | null;
}

const PhysiologySection = ({
  focusExpand,
  focusNonce,
}: PhysiologySectionProps) => {
  const { t } = useTranslation();
  const profile = useNutritionSystemStore(
    useShallow((s) => ({
      sex: s.state.profile.sex,
      age: s.state.profile.age,
      heightCm: s.state.profile.heightCm,
      weightKg: s.state.profile.weightKg,
      goal: s.state.profile.goal,
      goalPace: s.state.profile.goalPace,
      highMuscleMassAthlete: s.state.profile.highMuscleMassAthlete,
      physiologicalStatus: s.state.profile.physiologicalStatus,
      healthConditions: s.state.profile.healthConditions,
      medications: s.state.profile.medications,
      labResults: s.state.profile.labResults,
      foodSources: s.state.profile.foodSources,
      sunExposure: s.state.profile.sunExposure,
      dailyWaterTargetMl: s.state.profile.dailyWaterTargetMl,
      dailyWaterLoggedMl: s.state.profile.dailyWaterLoggedMl,
      waterConsistencyDays: s.state.profile.waterConsistencyDays,
    })),
  );
  const bodyComp = useNutritionSystemStore((s) => s.plan.bodyComposition);
  const recommendedHydrationMl = useNutritionSystemStore(
    (s) => s.plan.micronutrients.recommendedHydrationMl,
  );
  const auditLog = useNutritionSystemStore((s) => s.state.auditLog);
  const pendingConflicts = useMemo(
    () => (auditLog ?? []).filter((e) => e.status === "needs_confirmation"),
    [auditLog],
  );
  const updateProfile = useNutritionSystemStore((s) => s.updateProfile);

  const toggleSource = useCallback(
    (
      field: "proteinSources" | "fatSources" | "fiberSources",
      item: string,
    ) => {
      const existing = profile.foodSources[field];
      const next = existing.includes(item)
        ? existing.filter((v) => v !== item)
        : [...existing, item];
      updateProfile({
        foodSources: {
          ...profile.foodSources,
          [field]: next,
        },
      });
    },
    [profile.foodSources, updateProfile],
  );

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

  const dietaryPatternOptions = useMemo<
    { value: DietaryPattern; label: string }[]
  >(
    () => [
      {
        value: "omnivore",
        label: t("nutritionSystem.body.patterns.omnivore"),
      },
      {
        value: "pescatarian",
        label: t("nutritionSystem.body.patterns.pescatarian"),
      },
      {
        value: "vegetarian",
        label: t("nutritionSystem.body.patterns.vegetarian"),
      },
      { value: "vegan", label: t("nutritionSystem.body.patterns.vegan") },
    ],
    [t],
  );

  const sunOptions = useMemo<{ value: SunExposureLevel; label: string }[]>(
    () => [
      { value: "minimal", label: t("nutritionSystem.body.sunLevels.minimal") },
      {
        value: "moderate",
        label: t("nutritionSystem.body.sunLevels.moderate"),
      },
      { value: "high", label: t("nutritionSystem.body.sunLevels.high") },
    ],
    [t],
  );

  const proteinOptions = useMemo(
    () =>
      PROTEIN_SOURCE_KEYS.map((key) => ({
        value: key,
        label: t(`nutritionSystem.body.sourceOptions.${key}`),
      })),
    [t],
  );

  const fatOptions = useMemo(
    () =>
      FAT_SOURCE_KEYS.map((key) => ({
        value: key,
        label: t(`nutritionSystem.body.sourceOptions.${key}`),
      })),
    [t],
  );

  const fiberOptions = useMemo(
    () =>
      FIBER_SOURCE_KEYS.map((key) => ({
        value: key,
        label: t(`nutritionSystem.body.sourceOptions.${key}`),
      })),
    [t],
  );

  const statusLabel = t(
    `nutritionSystem.body.statuses.${profile.physiologicalStatus}`,
  );
  const medicalReasonsList = bodyComp.medicalConsultationReasons.map((reason) =>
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
      ? t(medicalNoticeKey, {
          reasons: medicalReasonsText,
        })
      : t("nutritionSystem.body.medicalNoticeBody");

  const physiologySummary =
    medicalReasonsList.length > 0
      ? `${t("nutritionSystem.body.medicalNoticeTitle")}: ${medicalReasonsText}`
      : t("nutritionSystem.body.physiologySummaryToggle", {
          status: statusLabel,
        });
  const foodSourcesSummary = t("nutritionSystem.body.foodSourcesSummaryToggle", {
    pattern: t(
      `nutritionSystem.body.patterns.${profile.foodSources.dietaryPattern}`,
    ),
    logged: profile.dailyWaterLoggedMl,
    target: profile.dailyWaterTargetMl,
  });

  return (
    <View className="gap-4">
      <NoticeBanner
        tone="info"
        body={t("nutritionSystem.capabilities.prefillTier3Banner")}
      />

      <FocusHighlight id="physiology-core">
        <SectionCard title={t("nutritionSystem.body.coreTitle")}>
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

        <SwitchRow
          label={t("nutritionSystem.body.highMuscleMass")}
          value={profile.highMuscleMassAthlete}
          onValueChange={(highMuscleMassAthlete) =>
            updateProfile({ highMuscleMassAthlete })
          }
        />
        </SectionCard>
      </FocusHighlight>

      <MealPreferencesSection
        expandTrigger={
          focusExpand === "meal_prefs" ? (focusNonce ?? "open") : null
        }
      />

      <FocusHighlight id="physiology-status">
        <CollapsibleCard
          title={t("nutritionSystem.body.physiologyTitle")}
          summary={physiologySummary}
          defaultExpanded={bodyComp.medicalConsultationRequired}
          expandTrigger={
            focusExpand === "physiology_status" ? (focusNonce ?? "open") : null
          }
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
        <TextField
          label={t("nutritionSystem.body.medications")}
          value={profile.medications}
          onChangeText={(medications) => updateProfile({ medications })}
          placeholder={t("nutritionSystem.body.medicationsPlaceholder")}
          commitOnBlurOrSubmit
        />
        <TextField
          label={t("nutritionSystem.body.labResults")}
          value={profile.labResults}
          onChangeText={(labResults) => updateProfile({ labResults })}
          placeholder={t("nutritionSystem.body.labResultsPlaceholder")}
          multiline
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

        {bodyComp.medicalConsultationRequired ? (
          <NoticeBanner
            tone="warning"
            title={t("nutritionSystem.body.medicalNoticeTitle")}
            body={medicalNoticeBody}
          />
        ) : null}
        </CollapsibleCard>
      </FocusHighlight>

      <FocusHighlight id="physiology-body-fat">
        <BodyFatSection />
      </FocusHighlight>

      <FocusHighlight id="physiology-food-sources">
        <CollapsibleCard
          title={t("nutritionSystem.body.foodSourcesTitle")}
          summary={foodSourcesSummary}
          defaultExpanded={false}
          expandTrigger={
            focusExpand === "food_sources" ? (focusNonce ?? "open") : null
          }
        >
        <OptionChips<DietaryPattern>
          label={t("nutritionSystem.body.dietaryPattern")}
          value={profile.foodSources.dietaryPattern}
          onChange={(dietaryPattern) =>
            updateProfile({
              foodSources: { ...profile.foodSources, dietaryPattern },
            })
          }
          options={dietaryPatternOptions}
        />

        <MultiSelectChips
          label={t("nutritionSystem.body.proteinSourcesLabel")}
          selectedValues={profile.foodSources.proteinSources}
          onToggle={(item) => toggleSource("proteinSources", item)}
          options={proteinOptions}
        />

        <MultiSelectChips
          label={t("nutritionSystem.body.fatSourcesLabel")}
          selectedValues={profile.foodSources.fatSources}
          onToggle={(item) => toggleSource("fatSources", item)}
          options={fatOptions}
        />

        <MultiSelectChips
          label={t("nutritionSystem.body.fiberSourcesLabel")}
          selectedValues={profile.foodSources.fiberSources}
          onToggle={(item) => toggleSource("fiberSources", item)}
          options={fiberOptions}
        />

        <OptionChips<SunExposureLevel>
          label={t("nutritionSystem.body.sunExposure")}
          value={profile.sunExposure}
          onChange={(sunExposure) => updateProfile({ sunExposure })}
          options={sunOptions}
        />

        <View className="flex-row gap-2.5">
          <View className="flex-1">
            <NumericField
              label={t("nutritionSystem.body.waterTargetMl")}
              value={profile.dailyWaterTargetMl}
              decimal={false}
              min={500}
              max={8000}
              onChangeNumber={(v) =>
                updateProfile({ dailyWaterTargetMl: v ?? 2500 })
              }
            />
          </View>
          <View className="flex-1">
            <NumericField
              label={t("nutritionSystem.body.waterLoggedMl")}
              value={profile.dailyWaterLoggedMl}
              decimal={false}
              min={0}
              max={10000}
              onChangeNumber={(v) =>
                updateProfile({ dailyWaterLoggedMl: v ?? 0 })
              }
            />
          </View>
        </View>

        <NumericField
          label={t("nutritionSystem.body.waterConsistencyDays")}
          value={profile.waterConsistencyDays}
          decimal={false}
          min={0}
          max={7}
          onChangeNumber={(v) =>
            updateProfile({
              waterConsistencyDays: v ? Math.min(7, Math.max(0, v)) : 0,
            })
          }
        />

        <NoticeBanner
          tone="success"
          body={t("nutritionSystem.body.recommendedWater", {
            ml: recommendedHydrationMl,
          })}
        />
        </CollapsibleCard>
      </FocusHighlight>
    </View>
  );
};

export default memo(PhysiologySection);
