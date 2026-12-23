import { View } from "react-native";
import ScreenView from "@/src/components/ScreenView";
import { useMeasurementScreen } from "./useMeasurementScreen";
import { MeasurementHeaderSection } from "./components/MeasurementHeaderSection";
import { MeasurementRowsSection } from "./components/MeasurementRowsSection";
import { MeasurementFooterSection } from "./components/MeasurementFooterSection";

const MeasurementScreen = () => {
  const {
    t,
    isArabic,
    colorScheme,
    displayName,
    highResImage,
    categoryIconName,
    categoryTitle,
    measurements,
    totalWeight,
    totalCalories,
    isHandWidgetVisible,
    handWidgetSize,
    handWidgetFood,
    activeHandOverrideGrams,
    handleAmountChange,
    handleApplyHandEstimate,
    handleSwitchToGrams,
    handleSubmitMeal,
  } = useMeasurementScreen();

  return (
    <ScreenView padding scrollable>
      <View className="flex items-center justify-between gap-4">
        <MeasurementHeaderSection
          displayName={displayName}
          highResImage={highResImage}
          categoryIconName={categoryIconName}
          categoryTitle={categoryTitle}
          isHandWidgetVisible={isHandWidgetVisible}
          handWidgetFood={handWidgetFood}
          handWidgetSize={handWidgetSize}
          measurements={measurements}
          activeHandOverrideGrams={activeHandOverrideGrams}
          onApplyEstimateGrams={handleApplyHandEstimate}
          onSwitchToGrams={handleSwitchToGrams}
        />

        <MeasurementRowsSection
          measurements={measurements}
          isArabic={isArabic}
          isDark={colorScheme === "dark"}
          t={t}
          onAmountChange={handleAmountChange}
        />
      </View>

      <MeasurementFooterSection
        totalWeight={totalWeight}
        totalCalories={totalCalories}
        t={t}
        onSubmitMeal={handleSubmitMeal}
      />
    </ScreenView>
  );
};

export default MeasurementScreen;
