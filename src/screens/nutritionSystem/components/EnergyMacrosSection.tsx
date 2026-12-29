import { memo, useMemo, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type { DayOfWeek } from "@/src/types/nutritionSystem";
import {
  EnergyBmrSection,
  EnergyCarbsSection,
  EnergyFatSection,
  EnergyFiberSection,
  EnergyProteinSection,
} from "./EnergyMacrosSections";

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

  const fat = macros.fatBreakdown;

  return (
    <View className="gap-4">
      <EnergyBmrSection energy={energy} macros={macros} />
      <EnergyProteinSection
        macros={macros}
        fat={fat}
        selectedProteinLabels={selectedProteinLabels}
      />
      <EnergyFatSection fat={fat} selectedFatLabels={selectedFatLabels} />
      <EnergyCarbsSection
        macros={macros}
        sampleDay={sampleDay}
        onSelectDay={setSampleDay}
      />
      <EnergyFiberSection
        macros={macros}
        selectedFiberLabels={selectedFiberLabels}
      />
    </View>
  );
});

export default EnergyMacrosSection;
