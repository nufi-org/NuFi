import { memo } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import type {
  BiologicalSex,
  CorePhysiologyProfile,
  GoalPace,
  NutritionGoal,
} from "@/src/types/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import {
  NumericField,
  OptionChips,
  SectionCard,
  SwitchRow,
} from "../FormControls";

interface PhysiologyCoreCardProps {
  sex: BiologicalSex;
  age: number;
  heightCm: number;
  weightKg: number;
  goal: NutritionGoal;
  goalPace: GoalPace;
  highMuscleMassAthlete: boolean;
  sexOptions: { value: BiologicalSex; label: string }[];
  goalOptions: { value: NutritionGoal; label: string }[];
  paceOptions: { value: GoalPace; label: string }[];
  onUpdate: (patch: Partial<CorePhysiologyProfile>) => void;
}

export const PhysiologyCoreCard = memo(function PhysiologyCoreCard(
  props: PhysiologyCoreCardProps,
) {
  const { t } = useTranslation();
  return (
    <FocusHighlight id="physiology-core">
      <SectionCard title={t("nutritionSystem.body.coreTitle")}>
        <OptionChips<BiologicalSex>
          label={t("nutritionSystem.body.sex")}
          value={props.sex}
          onChange={(sex) => props.onUpdate({ sex })}
          options={props.sexOptions}
        />

        <View className="flex-row gap-2.5">
          <View className="flex-1">
            <NumericField
              label={t("nutritionSystem.body.age")}
              value={props.age}
              decimal={false}
              min={10}
              max={110}
              onChangeNumber={(v) =>
                props.onUpdate({ age: v && v > 0 ? v : 18 })
              }
            />
          </View>
          <View className="flex-1">
            <NumericField
              label={t("nutritionSystem.body.heightCm")}
              value={props.heightCm}
              decimal={true}
              min={80}
              max={260}
              onChangeNumber={(v) =>
                props.onUpdate({ heightCm: v && v > 0 ? v : 170 })
              }
            />
          </View>
          <View className="flex-1">
            <NumericField
              label={t("nutritionSystem.body.weightKg")}
              value={props.weightKg}
              decimal={true}
              min={25}
              max={350}
              onChangeNumber={(v) =>
                props.onUpdate({ weightKg: v && v > 0 ? v : 70 })
              }
            />
          </View>
        </View>

        <OptionChips<NutritionGoal>
          label={t("nutritionSystem.body.goal")}
          value={props.goal}
          onChange={(goal) => props.onUpdate({ goal })}
          options={props.goalOptions}
        />

        {props.goal !== "maintain" ? (
          <OptionChips<GoalPace>
            label={t("nutritionSystem.body.goalPace")}
            value={props.goalPace}
            onChange={(goalPace) => props.onUpdate({ goalPace })}
            options={props.paceOptions}
          />
        ) : null}

        <SwitchRow
          label={t("nutritionSystem.body.highMuscleMass")}
          value={props.highMuscleMassAthlete}
          onValueChange={(highMuscleMassAthlete) =>
            props.onUpdate({ highMuscleMassAthlete })
          }
        />
      </SectionCard>
    </FocusHighlight>
  );
});
