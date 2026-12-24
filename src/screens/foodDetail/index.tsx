import ScreenView from "@/src/components/ScreenView";
import React from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  FoodDetailHero,
  FoodDetailMicronutrientsSection,
  FoodDetailPortionsCard,
  InfoCard,
  Row,
} from "./FoodDetailSections";
import { useFoodDetailController } from "./useFoodDetailController";

const FoodDetail = () => {
  const { t } = useTranslation();
  const c = useFoodDetailController();

  if (c.isLoading) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator size="large" color="#10B981" />
      </View>
    );
  }

  return (
    <ScreenView scrollable>
      <FoodDetailHero
        highResImage={c.highResImage}
        stopColor={c.stopColor}
        categoryIcon={c.categoryIcon}
        categoryTitle={c.categoryTitle}
        sourceBadge={c.sourceBadge}
        displayName={c.displayName}
        selectedServingSubtitle={c.selectedServingSubtitle}
      />

      <View
        className="flex-1 p-4"
        style={{ borderTopLeftRadius: 24, borderTopRightRadius: 24 }}
      >
        <Text className="mb-2 text-lg font-semibold text-black dark:text-white">
          {t("foods.macroNutrients")}
        </Text>
        <Row>
          {c.macroCards.map((card, index) => (
            <InfoCard
              key={card.id}
              title={card.title}
              value={card.value}
              unit={card.unit}
              icon={card.icon}
              iconColor={card.iconColor}
              delay={100 + (index + 1) * 75}
              onPress={() => c.handleOpenMacroDetail(card)}
            />
          ))}
        </Row>

        <FoodDetailPortionsCard
          measurements={c.measurements}
          activePortionId={c.activePortionId}
          isArabic={c.isArabic}
          isDark={c.isDark}
          totalWeightText={c.totalWeightText}
          quantityText={c.quantityText}
          onSelectPortion={c.handleSelectPortion}
          onDecreaseQuantity={c.handleDecreaseQuantity}
          onIncreaseQuantity={c.handleIncreaseQuantity}
          onOpenMeasurement={c.handleOpenMeasurement}
        />

        <Text className="mb-2 mt-5 text-lg font-semibold text-black dark:text-white">
          {t("foods.detail")}
        </Text>
        <View className="flex flex-col gap-1 rounded-xl bg-gray-100 p-4 dark:bg-gray-800">
          {c.categoryTitle ? (
            <Text className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              {c.categoryTitle}
            </Text>
          ) : null}
          <Text className="text-sm text-gray-800 dark:text-gray-300">
            {c.mainDesc}
          </Text>
        </View>

        <FoodDetailMicronutrientsSection
          title={c.microSectionTitle}
          groups={c.micronutrientGroups}
          groupTitleMap={c.groupTitleMap}
          isArabic={c.isArabic}
          isDark={c.isDark}
          onOpenNutrientDetail={c.handleOpenNutrientDetail}
        />
      </View>
    </ScreenView>
  );
};

export default FoodDetail;
