import React from "react";
import { View } from "react-native";
import AnimatedFloatingButton from "@/src/components/AnimatedFloatingButton";
import ScreenView from "@/src/components/ScreenView";
import { EditMealItemModal } from "./components/EditMealItemModal";
import { useDaySummaryController } from "./daySummaryModel";
import { DaySummaryHeaderBar, MealSection } from "./MealSectionAndItem";

type DaySummaryProps = {
  startDate: string;
  endDate: string;
};

const DaySummary = ({ startDate, endDate }: DaySummaryProps) => {
  const { headerModel, sections, openAiRecommendation, modalProps } =
    useDaySummaryController({ startDate, endDate });

  return (
    <View className="flex-1 bg-white dark:bg-black">
      <ScreenView scrollable>
        <View className="gap-3 p-4 pb-24">
          <DaySummaryHeaderBar model={headerModel} />
          {sections.map((section) => (
            <MealSection
              key={section.type}
              section={section}
              onAddMeal={section.onAddMeal}
            />
          ))}
        </View>
      </ScreenView>

      <AnimatedFloatingButton onButtonPress={openAiRecommendation} />
      <EditMealItemModal {...modalProps} />
    </View>
  );
};

export default DaySummary;
