import { memo } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import type { NutritionExpandKey } from "@/src/utils/navigation/focusTarget";
import BodyFatSection from "./BodyFatSection";
import { NoticeBanner } from "./FormControls";
import MealPreferencesSection from "./MealPreferencesSection";
import { PhysiologyCoreCard } from "./physiology/PhysiologyCoreCard";
import { PhysiologyFoodSourcesCard } from "./physiology/PhysiologyFoodSourcesCard";
import { PhysiologyStatusCard } from "./physiology/PhysiologyStatusCard";
import { usePhysiologyController } from "./physiology/usePhysiologyController";

interface PhysiologySectionProps {
  focusExpand?: NutritionExpandKey;
  focusNonce?: string | null;
}

const PhysiologySection = ({
  focusExpand,
  focusNonce,
}: PhysiologySectionProps) => {
  const { t } = useTranslation();
  const c = usePhysiologyController();

  return (
    <View className="gap-4">
      <NoticeBanner
        tone="info"
        body={t("nutritionSystem.capabilities.prefillTier3Banner")}
      />

      <PhysiologyCoreCard
        sex={c.profile.sex}
        age={c.profile.age}
        heightCm={c.profile.heightCm}
        weightKg={c.profile.weightKg}
        goal={c.profile.goal}
        goalPace={c.profile.goalPace}
        highMuscleMassAthlete={c.profile.highMuscleMassAthlete}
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

      <PhysiologyStatusCard
        physiologicalStatus={c.profile.physiologicalStatus}
        healthConditions={c.profile.healthConditions}
        medications={c.profile.medications}
        labResults={c.profile.labResults}
        summary={c.physiologySummary}
        medicalConsultationRequired={c.bodyComp.medicalConsultationRequired}
        medicalNoticeBody={c.medicalNotice.body}
        pendingConflicts={c.pendingConflicts}
        statusOptions={c.options.statusOptions}
        expandTrigger={
          focusExpand === "physiology_status" ? (focusNonce ?? "open") : null
        }
        onUpdate={c.updateProfile}
      />

      <FocusHighlight id="physiology-body-fat">
        <BodyFatSection />
      </FocusHighlight>

      <PhysiologyFoodSourcesCard
        foodSources={c.profile.foodSources}
        sunExposure={c.profile.sunExposure}
        dailyWaterTargetMl={c.profile.dailyWaterTargetMl}
        dailyWaterLoggedMl={c.profile.dailyWaterLoggedMl}
        waterConsistencyDays={c.profile.waterConsistencyDays}
        recommendedHydrationMl={c.recommendedHydrationMl}
        summary={c.foodSourcesSummary}
        expandTrigger={
          focusExpand === "food_sources" ? (focusNonce ?? "open") : null
        }
        dietaryPatternOptions={c.options.dietaryPatternOptions}
        proteinOptions={c.options.proteinOptions}
        fatOptions={c.options.fatOptions}
        fiberOptions={c.options.fiberOptions}
        sunOptions={c.options.sunOptions}
        onUpdate={c.updateProfile}
        onToggleSource={c.toggleSource}
      />
    </View>
  );
};

export default memo(PhysiologySection);
