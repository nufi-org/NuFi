import { memo } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import type {
  CorePhysiologyProfile,
  DietaryPattern,
  SunExposureLevel,
} from "@/src/types/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import {
  CollapsibleCard,
  MultiSelectChips,
  NoticeBanner,
  NumericField,
  OptionChips,
} from "../FormControls";
import type { FoodSourceField } from "./usePhysiologyController";

interface PhysiologyFoodSourcesCardProps {
  foodSources: CorePhysiologyProfile["foodSources"];
  sunExposure: SunExposureLevel;
  dailyWaterTargetMl: number;
  dailyWaterLoggedMl: number;
  waterConsistencyDays: number;
  recommendedHydrationMl: number;
  summary: string;
  expandTrigger: string | null;
  dietaryPatternOptions: { value: DietaryPattern; label: string }[];
  proteinOptions: { value: string; label: string }[];
  fatOptions: { value: string; label: string }[];
  fiberOptions: { value: string; label: string }[];
  sunOptions: { value: SunExposureLevel; label: string }[];
  onUpdate: (patch: Partial<CorePhysiologyProfile>) => void;
  onToggleSource: (field: FoodSourceField, item: string) => void;
}

export const PhysiologyFoodSourcesCard = memo(
  function PhysiologyFoodSourcesCard(props: PhysiologyFoodSourcesCardProps) {
    const { t } = useTranslation();
    return (
      <FocusHighlight id="physiology-food-sources">
        <CollapsibleCard
          title={t("nutritionSystem.body.foodSourcesTitle")}
          summary={props.summary}
          defaultExpanded={false}
          expandTrigger={props.expandTrigger}
        >
          <OptionChips<DietaryPattern>
            label={t("nutritionSystem.body.dietaryPattern")}
            value={props.foodSources.dietaryPattern}
            onChange={(dietaryPattern) =>
              props.onUpdate({
                foodSources: { ...props.foodSources, dietaryPattern },
              })
            }
            options={props.dietaryPatternOptions}
          />
          <MultiSelectChips
            label={t("nutritionSystem.body.proteinSourcesLabel")}
            selectedValues={props.foodSources.proteinSources}
            onToggle={(item) => props.onToggleSource("proteinSources", item)}
            options={props.proteinOptions}
          />
          <MultiSelectChips
            label={t("nutritionSystem.body.fatSourcesLabel")}
            selectedValues={props.foodSources.fatSources}
            onToggle={(item) => props.onToggleSource("fatSources", item)}
            options={props.fatOptions}
          />
          <MultiSelectChips
            label={t("nutritionSystem.body.fiberSourcesLabel")}
            selectedValues={props.foodSources.fiberSources}
            onToggle={(item) => props.onToggleSource("fiberSources", item)}
            options={props.fiberOptions}
          />
          <OptionChips<SunExposureLevel>
            label={t("nutritionSystem.body.sunExposure")}
            value={props.sunExposure}
            onChange={(sunExposure) => props.onUpdate({ sunExposure })}
            options={props.sunOptions}
          />
          <View className="flex-row gap-2.5">
            <View className="flex-1">
              <NumericField
                label={t("nutritionSystem.body.waterTargetMl")}
                value={props.dailyWaterTargetMl}
                decimal={false}
                min={500}
                max={8000}
                onChangeNumber={(v) =>
                  props.onUpdate({ dailyWaterTargetMl: v ?? 2500 })
                }
              />
            </View>
            <View className="flex-1">
              <NumericField
                label={t("nutritionSystem.body.waterLoggedMl")}
                value={props.dailyWaterLoggedMl}
                decimal={false}
                min={0}
                max={10000}
                onChangeNumber={(v) =>
                  props.onUpdate({ dailyWaterLoggedMl: v ?? 0 })
                }
              />
            </View>
          </View>
          <NumericField
            label={t("nutritionSystem.body.waterConsistencyDays")}
            value={props.waterConsistencyDays}
            decimal={false}
            min={0}
            max={7}
            onChangeNumber={(v) =>
              props.onUpdate({
                waterConsistencyDays: v ? Math.min(7, Math.max(0, v)) : 0,
              })
            }
          />
          <NoticeBanner
            tone="success"
            body={t("nutritionSystem.body.recommendedWater", {
              ml: props.recommendedHydrationMl,
            })}
          />
        </CollapsibleCard>
      </FocusHighlight>
    );
  },
);
