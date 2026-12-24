import { memo } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import type { NutritionExpandKey } from "@/src/utils/navigation/focusTarget";
import BodyFatSection from "./BodyFatSection";
import { NoticeBanner } from "./FormControls";
import MealPreferencesSection from "./MealPreferencesSection";
import ProfileBedtimeCard from "./ProfileBedtimeCard";
import {
  RecommendedActivityCard,
  RecommendedDietCard,
} from "./recommendedTier/RecommendedActivityAndDietCards";
import {
  RecommendedCoreCard,
  RecommendedHealthCard,
} from "./recommendedTier/RecommendedCoreAndHealthCards";
import { RecommendedMicrosCard } from "./recommendedTier/RecommendedMicrosCard";
import {
  RecommendedInsightsCard,
  RecommendedOutputsCard,
} from "./recommendedTier/RecommendedOutputsAndInsightsCards";
import { useRecommendedTierController } from "./recommendedTier/useRecommendedTierController";

interface RecommendedTierSectionProps {
  focusExpand?: NutritionExpandKey;
  focusNonce?: string | null;
}

const RecommendedTierSection = memo(function RecommendedTierSection({
  focusExpand,
  focusNonce,
}: RecommendedTierSectionProps) {
  const { t } = useTranslation();
  const c = useRecommendedTierController();

  return (
    <View className="gap-4">
      <NoticeBanner
        tone="info"
        body={t("nutritionSystem.capabilities.prefillTier2Banner")}
      />

      <RecommendedCoreCard
        sex={c.profile.sex}
        age={c.profile.age}
        heightCm={c.profile.heightCm}
        weightKg={c.profile.weightKg}
        goal={c.profile.goal}
        goalPace={c.profile.goalPace}
        sexOptions={c.options.sexOptions}
        goalOptions={c.options.goalOptions}
        paceOptions={c.options.paceOptions}
        onUpdate={c.updateProfile}
      />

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

      <RecommendedHealthCard
        physiologicalStatus={c.profile.physiologicalStatus}
        healthConditions={c.profile.healthConditions}
        healthStatusConfirmed={c.profile.healthStatusConfirmed}
        medicalConsultationRequired={c.summary.medicalConsultationRequired}
        medicalNoticeBody={c.medicalNotice.body}
        pendingConflicts={c.pendingConflicts}
        statusOptions={c.options.statusOptions}
        onUpdate={c.updateProfile}
      />

      <RecommendedActivityCard
        doesExercise={c.profile.doesExercise}
        exerciseType={c.profile.exerciseType}
        exerciseIntensity={c.profile.exerciseIntensity}
        dailyWorkLevel={c.profile.dailyWorkLevel}
        yesNoOptions={c.options.yesNoOptions}
        exerciseTypeOptions={c.options.exerciseTypeOptions}
        exerciseIntensityOptions={c.options.exerciseIntensityOptions}
        workLevelOptions={c.options.workLevelOptions}
        onUpdate={c.updateProfile}
      />

      <FocusHighlight id="recommended-body-fat">
        <BodyFatSection />
      </FocusHighlight>

      <RecommendedDietCard
        currentEatingHabit={c.profile.currentEatingHabit}
        dietInsightKey={c.summary.dietInsightKey}
        eatingHabitOptions={c.options.eatingHabitOptions}
        onUpdate={c.updateProfile}
      />

      <RecommendedOutputsCard
        energyRows={c.outputRows.energyRows}
        macroRows={c.outputRows.macroRows}
        safetyBoundsApplied={c.summary.safetyBoundsApplied}
      />

      <RecommendedInsightsCard insightRows={c.insightRows} />

      <RecommendedMicrosCard
        items={c.summary.coreMicronutrients}
        onOpenHub={c.handleOpenMicrosHub}
      />
    </View>
  );
});

export default RecommendedTierSection;
