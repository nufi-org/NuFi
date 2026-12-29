import { memo } from "react";
import { View } from "react-native";
import { useShallow } from "zustand/react/shallow";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type { NutritionExpandKey } from "@/src/utils/navigation/focusTarget";
import MealPreferencesSection from "./MealPreferencesSection";
import ProfileBedtimeCard from "./ProfileBedtimeCard";
import {
  StandardActivitySection,
  StandardCoreSection,
} from "./StandardTierBodySections";
import {
  StandardHealthSection,
  StandardTargetsSection,
} from "./StandardTierHealthSections";

interface StandardTierSectionProps {
  focusExpand?: NutritionExpandKey;
  focusNonce?: string | null;
}

const StandardTierSection = memo(function StandardTierSection({
  focusExpand,
  focusNonce,
}: StandardTierSectionProps) {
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

  return (
    <View className="gap-4">
      <StandardCoreSection profile={profile} updateProfile={updateProfile} />
      <MealPreferencesSection
        expandTrigger={focusExpand === "meal_prefs" ? (focusNonce ?? "open") : null}
      />
      <ProfileBedtimeCard
        focusId="standard-bedtime"
        testIDPrefix="standard-bedtime"
        expandTrigger={
          focusExpand === "sleep_bedtime" ? (focusNonce ?? "open") : null
        }
      />
      <StandardActivitySection
        profile={profile}
        summary={summary}
        updateProfile={updateProfile}
      />
      <StandardHealthSection
        profile={profile}
        summary={summary}
        updateProfile={updateProfile}
      />
      <StandardTargetsSection summary={summary} />
    </View>
  );
});

export default StandardTierSection;
