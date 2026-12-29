import { memo, useMemo } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import ActivityLevelSlider from "@/src/components/ActivityLevelSlider";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import type {
  BiologicalSex,
  GoalPace,
  NutritionGoal,
} from "@/src/types/nutritionSystem";
import { NumericField, OptionChips, SectionCard } from "./FormControls";
import {
  buildGoalOptions,
  buildPaceOptions,
  buildSexOptions,
  type StandardTierProfile,
  type StandardTierSummary,
  type UpdateStandardProfile,
} from "./StandardTierSectionModel";

const BodyMetricsRow = memo(function BodyMetricsRow({
  profile,
  updateProfile,
}: {
  profile: StandardTierProfile;
  updateProfile: UpdateStandardProfile;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row gap-2.5">
      <View className="flex-1">
        <NumericField
          label={t("nutritionSystem.body.age")}
          value={profile.age}
          decimal={false}
          min={10}
          max={110}
          onChangeNumber={(v) => updateProfile({ age: v && v > 0 ? v : 18 })}
        />
      </View>
      <View className="flex-1">
        <NumericField
          label={t("nutritionSystem.body.heightCm")}
          value={profile.heightCm}
          decimal={true}
          min={80}
          max={260}
          onChangeNumber={(v) => updateProfile({ heightCm: v && v > 0 ? v : 170 })}
        />
      </View>
      <View className="flex-1">
        <NumericField
          label={t("nutritionSystem.body.weightKg")}
          value={profile.weightKg}
          decimal={true}
          min={25}
          max={350}
          onChangeNumber={(v) => updateProfile({ weightKg: v && v > 0 ? v : 70 })}
        />
      </View>
    </View>
  );
});

export const StandardCoreSection = memo(function StandardCoreSection({
  profile,
  updateProfile,
}: {
  profile: StandardTierProfile;
  updateProfile: UpdateStandardProfile;
}) {
  const { t } = useTranslation();
  const sexOptions = useMemo(
    () => buildSexOptions(t),
    [t],
  );
  const goalOptions = useMemo(
    () => buildGoalOptions(t),
    [t],
  );
  const paceOptions = useMemo(
    () => buildPaceOptions(t),
    [t],
  );
  return (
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
        <BodyMetricsRow profile={profile} updateProfile={updateProfile} />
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
  );
});

export const StandardActivitySection = memo(function StandardActivitySection({
  profile,
  summary,
  updateProfile,
}: {
  profile: StandardTierProfile;
  summary: StandardTierSummary;
  updateProfile: UpdateStandardProfile;
}) {
  const { t } = useTranslation();
  return (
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
  );
});
